-- ============================================================================
-- 299: files in the chat (feedback 12-20, cases 223, 224, 225)
-- ----------------------------------------------------------------------------
-- The chat composer sends a file: Word, Excel, PowerPoint, plain text, PDF,
-- a picture, audio or video. The owner's limits (12-20): documents up to
-- 5 MB, audio and video up to 25 MB.
--
--   messages.file_path   <chat id>/<sender id>/<file> in the private bucket
--   messages.file_name   the name as the sender's device gave it
--   messages.file_size   bytes, as STORED (read from the object, never from the app)
--   messages.file_mime   its type, as stored
--
-- Who reads a file: whoever can read the message that carries it. The
-- bucket's read policy asks messages itself, so every read rule on messages
-- applies (175's chats the caller can still use, 178's quote periods). A
-- file no message points at, or whose message was deleted for everyone, is
-- read by nobody. Who uploads: a member of the chat, into their own folder
-- of it. Nobody renames or moves a stored file; its uploader may remove it.
--
-- The size is checked by the server too, not only by the app: the bucket
-- refuses anything over 25 MB, and a message whose document is over 5 MB is
-- refused (chat_file_too_large). A message can only carry its sender's own
-- upload in that same chat, and the file stays what it was sent as.
--
-- The text of a file message is "Sent a file: <name>" in the sender's
-- language (the app writes it), so the push, the inbox and the search read
-- sensibly with send-push as it is.
--
-- Deleting means deleted: files whose band, gig, account or message was
-- deleted are removed by delete-account (deploy it right after this; the
-- job bw-chat-files-cleanup calls it), from the list bw_chat_files_orphans
-- gives. Needs 180 (its live-version filter, its dispatch secret).
--
-- Additive: four nullable columns, one index, a trigger, a bucket and its
-- policies, two server-only functions and a job. No existing row, policy or grant changes; the table-level
-- grants on messages (032: authenticated) cover the new columns, and they
-- are granted again by name below. Safe to run more than once.
-- ============================================================================

BEGIN;

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS file_path text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS file_size bigint;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS file_mime text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_file_shape') THEN
    ALTER TABLE public.messages ADD CONSTRAINT messages_file_shape CHECK (
      (file_path IS NULL OR char_length(file_path) <= 300)
      AND (file_name IS NULL OR char_length(btrim(file_name)) BETWEEN 1 AND 200)
      AND (file_mime IS NULL OR char_length(file_mime) <= 120)
      AND (file_size IS NULL OR file_size >= 0)
    );
  END IF;
END $$;

-- The bucket's read policy looks a file up by its path.
CREATE INDEX IF NOT EXISTS messages_file_path_idx ON public.messages (file_path) WHERE file_path IS NOT NULL;

GRANT SELECT (file_path, file_name, file_size, file_mime), INSERT (file_path, file_name, file_size, file_mime)
  ON public.messages TO authenticated;

-- A new message: its file is the sender's own upload in that chat, measured
-- from the stored object; a plain message has no file fields. An update
-- keeps the file as it was sent (an edit can't repoint it to another file).
CREATE OR REPLACE FUNCTION public.bw_trg_message_file()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_size bigint;
  v_mime text;
  v_found boolean;
  v_limit bigint;
  v_up timestamptz;
  v_live text := '';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- A file stays in the chat its folder names: its message can't move.
    IF OLD.file_path IS NOT NULL THEN
      NEW.chat_id := OLD.chat_id;
    END IF;
    NEW.file_path := OLD.file_path;
    IF coalesce(NEW.deleted, false) OR coalesce(OLD.deleted, false) THEN
      -- Deleted for everyone: its name, size and type go with its text (the
      -- path stays: no new upload under it, its uploader may remove it).
      NEW.file_name := NULL;
      NEW.file_size := NULL;
      NEW.file_mime := NULL;
    ELSE
      NEW.file_name := OLD.file_name;
      NEW.file_size := OLD.file_size;
      NEW.file_mime := OLD.file_mime;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.file_path IS NULL THEN
    NEW.file_name := NULL;
    NEW.file_size := NULL;
    NEW.file_mime := NULL;
    RETURN NEW;
  END IF;

  -- <chat id>/<sender id>/<file>: this chat, this sender's folder.
  IF split_part(NEW.file_path, '/', 1) <> NEW.chat_id::text
     OR NEW.sender_id IS NULL
     OR split_part(NEW.file_path, '/', 2) <> NEW.sender_id::text
     OR split_part(NEW.file_path, '/', 3) = ''
     OR split_part(NEW.file_path, '/', 4) <> '' THEN
    RAISE EXCEPTION 'chat_file_path' USING ERRCODE = '23514';
  END IF;

  -- The live object only (prod storage keeps archived versions and delete
  -- markers, as 197 found), and its size and type as stored: never what the
  -- app says. No size or type stored: refused, never trusted.
  IF EXISTS (SELECT 1 FROM pg_attribute
              WHERE attrelid = 'storage.objects'::regclass AND attname = 'archived_at' AND attnum > 0 AND NOT attisdropped) THEN
    v_live := v_live || ' AND o.archived_at IS NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute
              WHERE attrelid = 'storage.objects'::regclass AND attname = 'is_delete_marker' AND attnum > 0 AND NOT attisdropped) THEN
    v_live := v_live || ' AND NOT coalesce(o.is_delete_marker, false)';
  END IF;
  EXECUTE 'SELECT true, (o.metadata ->> ''size'')::bigint, nullif(o.metadata ->> ''mimetype'', ''''), o.created_at
             FROM storage.objects o
            WHERE o.bucket_id = ''chat-files'' AND o.name = $1' || v_live || ' LIMIT 1'
     INTO v_found, v_size, v_mime, v_up
    USING NEW.file_path;
  IF NOT coalesce(v_found, false) OR v_size IS NULL OR v_mime IS NULL THEN
    RAISE EXCEPTION 'chat_file_missing' USING ERRCODE = '23514';
  END IF;
  -- A file the clean-up may have listed (bw_chat_files_orphans) starts no new
  -- message, or it would be removed just after: an upload nearly a day old, or
  -- one whose message was deleted. The app uploads it again. A message
  -- already saved (Try again after a lost answer) is not affected.
  IF NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.file_path = NEW.file_path AND NOT coalesce(m.deleted, false))
     AND (v_up < now() - interval '23 hours'
          OR EXISTS (SELECT 1 FROM public.messages m WHERE m.file_path = NEW.file_path)) THEN
    RAISE EXCEPTION 'chat_file_missing' USING ERRCODE = '23514';
  END IF;

  NEW.file_size := v_size;
  NEW.file_mime := v_mime;
  NEW.message_type := 'file';
  IF NEW.file_name IS NULL OR btrim(NEW.file_name) = '' THEN
    NEW.file_name := split_part(NEW.file_path, '/', 3);
  END IF;

  -- Feedback 12-20 #225, owner: documents up to 5 MB, audio and video up to 25 MB.
  v_limit := 5242880;
  IF lower(coalesce(NEW.file_mime, '')) ~ '^(audio|video)/' THEN
    v_limit := 26214400;
  END IF;
  IF NEW.file_size IS NULL OR NEW.file_size > v_limit THEN
    RAISE EXCEPTION 'chat_file_too_large' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_message_file() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_message_file ON public.messages;
CREATE TRIGGER bw_message_file
  BEFORE INSERT OR UPDATE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_message_file();

-- --------------------------------------------------------------- storage --

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  -- 25 MB a file (audio, video); documents are held to 5 MB by the trigger.
  -- Nothing a browser would run (no HTML, no SVG).
  'chat-files', 'chat-files', false, 26214400,
  ARRAY[
    'application/pdf', 'text/plain',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/png', 'image/jpeg', 'image/heic', 'image/webp',
    'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
    'audio/ogg', 'audio/webm', 'audio/flac', 'audio/aiff', 'audio/x-aiff',
    'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Has a message ever carried this file of mine (p_live_only: one not
-- deleted for everyone)? Definer: the uploader may not read every such
-- message (hidden for them), and the answer must not depend on it. Only
-- for the caller's own folder (that is all the policies ask): anyone
-- else's path reads as taken, so it tells nobody what was sent elsewhere.
CREATE OR REPLACE FUNCTION public.bw_chat_file_used(p_name text, p_live_only boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT split_part(coalesce(p_name, ''), '/', 2) IS DISTINCT FROM auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.messages m
         WHERE m.file_path = p_name
           AND (NOT p_live_only OR NOT coalesce(m.deleted, false))
      )
$$;
REVOKE ALL ON FUNCTION public.bw_chat_file_used(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_chat_file_used(text, boolean) TO authenticated;

-- Read: a message the caller can read carries it (the messages read rules
-- apply inside this check), and it was not deleted for everyone. Its
-- uploader sees their own upload too (Storage reads the row back after an
-- upload, and a removal must find it).
DROP POLICY IF EXISTS bw_chat_files_select ON storage.objects;
CREATE POLICY bw_chat_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-files'
    AND (
      (storage.foldername(name))[2] = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.messages m
         WHERE m.file_path = storage.objects.name
           AND NOT coalesce(m.deleted, false)
      )
    )
  );
-- Upload: into my own folder of a chat I can still use (not a quote's
-- private chat I am kept out of), under a name no message ever carried (a
-- sent file can't be swapped for another under the same name).
DROP POLICY IF EXISTS bw_chat_files_insert ON storage.objects;
CREATE POLICY bw_chat_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'chat-files'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND (storage.foldername(name))[1] IN (SELECT unnest((SELECT public.bw_my_chat_ids()))::text)
    AND (storage.foldername(name))[1] NOT IN (SELECT unnest((SELECT public.bw_hidden_quote_chat_ids()))::text)
    AND NOT public.bw_chat_file_used(name, false)
  );
-- Remove: its uploader only, and only once no live message carries it (a
-- message deleted for everyone, a send that failed): what the chat was
-- sent stays what it reads.
DROP POLICY IF EXISTS bw_chat_files_delete ON storage.objects;
CREATE POLICY bw_chat_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'chat-files'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND NOT public.bw_chat_file_used(name, true)
  );
-- No UPDATE policy: a stored file is never renamed, moved or overwritten.

-- ------------------------------------------------- deleting means deleted --
-- (hub decision 12-21.) A chat's messages go with their band or gig
-- (cascade), and a person's direct messages with their account (180); SQL
-- can't remove the stored files (Storage refuses it), so delete-account
-- does, from this list: once it has answered an account deletion, and in the
-- sweep the job below calls. A message that stays (someone who deleted their
-- account stays in band and gig chats as a former member, 180) keeps its
-- file: the others still read both. Its path keeps the former member's old
-- account id (moving the file would break what the others open); that id
-- leads nowhere once the account is gone.

-- The files no live message carries any more, by name, a page at a time
-- (p_after: from the name after this one).
-- At once when their message was deleted for everyone, their chat is gone or
-- their sender is; otherwise a day after the upload (an upload whose message
-- is still being sent, or waits for Try again). An upload of unknown age is never listed.
-- (An earlier draft of this migration had it without p_after.)
DROP FUNCTION IF EXISTS public.bw_chat_files_orphans(integer);
CREATE OR REPLACE FUNCTION public.bw_chat_files_orphans(p_limit integer DEFAULT 1000, p_after text DEFAULT NULL)
RETURNS SETOF text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY EXECUTE
    $q$SELECT o.name::text
         FROM storage.objects o
        WHERE o.bucket_id = 'chat-files'
          AND NOT EXISTS (SELECT 1 FROM public.messages m
                           WHERE m.file_path = o.name AND NOT coalesce(m.deleted, false))
          AND (o.created_at < now() - interval '1 day'
               OR EXISTS (SELECT 1 FROM public.messages m WHERE m.file_path = o.name)
               OR NOT EXISTS (SELECT 1 FROM public.chats c WHERE c.id::text = split_part(o.name, '/', 1))
               OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = split_part(o.name, '/', 2)))$q$
      || public.bw_storage_live_filter()
      || $q$ AND ($2 IS NULL OR o.name > $2)
        ORDER BY o.name
        LIMIT least(greatest(coalesce($1, 1000), 1), 1000)$q$
    USING p_limit, p_after;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_chat_files_orphans(integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_chat_files_orphans(integer, text) TO service_role;

-- The job: when there is one, delete-account's sweep (180's dispatch, same
-- secret and Vault entries). A delete-account from before this only looks
-- for account deletions to finish: harmless.
CREATE OR REPLACE FUNCTION public.bw_chat_files_cleanup_dispatch()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url text;
  v_secret text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.bw_chat_files_orphans(1)) THEN
    RETURN false;
  END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'bw_project_url' LIMIT 1;
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'bw_push_dispatch_secret' LIMIT 1;
  IF v_url IS NULL OR v_secret IS NULL THEN
    RAISE WARNING 'bw_chat_files_cleanup_dispatch: files to remove but Vault has no bw_project_url or bw_push_dispatch_secret';
    RETURN false;
  END IF;
  PERFORM net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/delete-account',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bw-dispatch-secret', v_secret),
    body := jsonb_build_object('sweep', true),
    timeout_milliseconds := 120000
  );
  RETURN true;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_chat_files_cleanup_dispatch: %', SQLERRM;
  RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_chat_files_cleanup_dispatch() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('bw-chat-files-cleanup')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-chat-files-cleanup');
  PERFORM cron.schedule('bw-chat-files-cleanup', '*/10 * * * *', 'SELECT public.bw_chat_files_cleanup_dispatch()');
END;
$$;

COMMIT;
