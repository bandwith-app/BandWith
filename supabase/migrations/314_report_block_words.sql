-- ============================================================================
-- 314: report, block, and a word filter in the chat (App Store guideline 1.2)
-- ----------------------------------------------------------------------------
-- People write to each other and send photos and files: an app like that needs
-- a way to report something, to block somebody and to keep the worst words out.
--
--   user_blocks       who blocked whom. Closed: written and read through the
--                     functions below, only one's own. Nobody can learn that
--                     they were blocked.
--   What a block does: the blocked person's messages (and their files) are not
--                     read any more by who blocked them (a rule on messages,
--                     ANDed with the others, so the apps already out follow it
--                     too), their chat notices and pushes are not made, those
--                     in the inbox go, and the number on the app icon doesn't
--                     count them. A direct chat they open or write in works
--                     for them as always and shows nothing here. The band's
--                     work (lineup, gigs, fees) doesn't change. Unblocking
--                     brings the messages back; no message is ever deleted.
--   content_reports   one row per report, and per block made on its own (reason 'block'): a copy of what was reported, taken
--                     here from the row itself (never from the app), the ids,
--                     the reason, the note. Closed to every signed-in user:
--                     the owner reads it as the database owner.
--   bw_report_content reports a message, a band file, a rehearsal note, a song
--                     suggestion or a person: only what the caller can see. The
--                     app gives the row its id, so a report sent again after a
--                     lost answer is one report.
--   The email to support: send-email's type `content_report`, through 063's
--                     bw_dispatch_email, at once and then every 5 minutes until
--                     it went out. It names no reporter.
--   bw_has_blocked_word  the slurs that can't be sent in a message or in the
--                     name of a file: whole words, whatever the case and the
--                     accents. The same list as the app (src/lib/chatWords.ts).
--                     A trigger on messages, so an old app can't go round it.
--
-- Additive: two tables, one policy, three triggers, a job, new functions, and
-- 309's bw_icon_unread with one more line. No row is changed. Idempotent.
-- Needs 192, 194 (chat notices, push-only log), 299 (messages.file_name), 309.
-- ============================================================================

BEGIN;

-- A policy and two triggers on tables in use: never a long wait. Busy: run it again.
SET LOCAL lock_timeout = '900ms';

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.messages') AND attname = 'file_name' AND NOT attisdropped) THEN
    RAISE EXCEPTION '314 needs 299 (messages.file_name)';
  END IF;
  IF to_regclass('public.chat_push_only_log') IS NULL THEN
    RAISE EXCEPTION '314 needs 194 (chat_push_only_log)';
  END IF;
  IF to_regprocedure('public.bw_icon_unread(uuid, uuid)') IS NULL OR to_regclass('public.icon_number_changes') IS NULL THEN
    RAISE EXCEPTION '314 needs 309 (bw_icon_unread, icon_number_changes)';
  END IF;
END
$guard$;

LOCK TABLE public.messages IN ACCESS EXCLUSIVE MODE;

-- 1 · Blocks -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks (blocked_id);
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_blocks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.user_blocks TO service_role;
COMMENT ON TABLE public.user_blocks IS '314: who blocked whom; only through bw_block_user, bw_unblock_user, bw_my_blocks.';

-- The caller's own list, for the rule on messages (once per query, as 175's).
CREATE OR REPLACE FUNCTION public.bw_my_blocked_ids()
RETURNS uuid[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(array_agg(b.blocked_id), '{}'::uuid[]) FROM user_blocks b WHERE b.blocker_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.bw_my_blocked_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_blocked_ids() TO authenticated;

DROP POLICY IF EXISTS messages_not_from_blocked ON public.messages;
CREATE POLICY messages_not_from_blocked ON public.messages
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (sender_id IS NULL OR NOT (sender_id = ANY ((SELECT public.bw_my_blocked_ids())::uuid[])));

-- Somebody the caller meets in the app: in a band with them, in a chat with
-- them, or the writer of a message in one of their chats (who left since).
CREATE OR REPLACE FUNCTION public.bw_knows_person(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND p_user IS NOT NULL AND p_user <> auth.uid() AND (
    coalesce(public.bw_shares_band(p_user, auth.uid()), false)
    OR EXISTS (SELECT 1 FROM chat_participants a WHERE a.user_id = p_user AND a.chat_id = ANY (public.bw_my_chat_ids()))
    OR EXISTS (SELECT 1 FROM messages m WHERE m.sender_id = p_user AND m.chat_id = ANY (public.bw_my_chat_ids())));
$$;
REVOKE ALL ON FUNCTION public.bw_knows_person(uuid) FROM PUBLIC, anon, authenticated;

-- Who wrote the message a chat notice is about.
CREATE OR REPLACE FUNCTION public.bw_chat_notice_sender(p_data jsonb)
RETURNS uuid
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_id text := p_data ->> 'message_id';
BEGIN
  IF v_id IS NULL OR v_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT m.sender_id FROM messages m WHERE m.id = v_id::uuid);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_chat_notice_sender(jsonb) FROM PUBLIC, anon, authenticated;

-- What a block does at once. Not callable from the app: bw_block_user and
-- bw_report_content check who first.
CREATE OR REPLACE FUNCTION public.bw_block_apply(p_blocker uuid, p_blocked uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (p_blocker, p_blocked) ON CONFLICT DO NOTHING;
  -- Their chat notices leave the inbox (and the phone, 309).
  DELETE FROM notifications n
   WHERE n.user_id = p_blocker
     AND n.type IN ('chat_message', 'chat_mention')
     AND public.bw_chat_notice_sender(n.data) = p_blocked;
  -- Nor does a push still waiting for another try.
  DELETE FROM chat_push_only_log l USING messages m
   WHERE l.user_id = p_blocker AND l.pushed_at IS NULL AND m.id = l.message_id AND m.sender_id = p_blocked;
  -- The number on the icon goes down by itself also when no notice was there.
  INSERT INTO icon_number_changes (user_id)
  SELECT p_blocker WHERE EXISTS (SELECT 1 FROM push_tokens k WHERE k.user_id = p_blocker AND k.is_active);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_block_apply(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- We are told of a block too (Apple's 1.2: "Blocking should also notify the
-- developer"): a content_reports row with reason 'block', who, whom, where, and
-- no message (nothing was pointed at). Once a day for the same two people, also
-- after a report with "Also block"; within the 50 a day of all reports. The
-- block is made whatever happens here.
CREATE OR REPLACE FUNCTION public.bw_block_tell(p_blocker uuid, p_blocked uuid, p_from text, p_band uuid, p_chat uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_id uuid := gen_random_uuid();
BEGIN
  IF EXISTS (SELECT 1 FROM content_reports c
              WHERE c.reporter_id = p_blocker AND c.reported_id = p_blocked AND (c.reason = 'block' OR c.also_blocked)
                AND c.created_at > now() - interval '1 day')
     OR (SELECT count(*) FROM content_reports c WHERE c.reporter_id = p_blocker AND c.created_at > now() - interval '1 day') >= 50 THEN
    RETURN;
  END IF;
  INSERT INTO content_reports (id, reporter_id, reported_id, reported_name, kind, content_id, band_id, chat_id, reason, came_from, also_blocked)
  VALUES (v_id, p_blocker, p_blocked, (SELECT p.full_name FROM profiles p WHERE p.id = p_blocked), 'person', p_blocked,
          -- Only a band and a chat they are both in.
          (SELECT p_band WHERE public.bw_is_band_member(p_band, p_blocker) AND public.bw_is_band_member(p_band, p_blocked)),
          (SELECT p_chat WHERE p_chat = ANY (public.bw_my_chat_ids())
                           AND EXISTS (SELECT 1 FROM chat_participants a WHERE a.chat_id = p_chat AND a.user_id = p_blocked)),
          'block', CASE WHEN p_from IN ('card', 'chat') THEN p_from END, true);
  BEGIN
    PERFORM public.bw_report_dispatch(v_id);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_block_tell: %', SQLERRM;
  END;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_block_tell: %', SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_block_tell(uuid, uuid, text, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- p_from: 'card' (the person's card in a band) or 'chat' (their direct chat).
CREATE OR REPLACE FUNCTION public.bw_block_user(
  p_user uuid, p_from text DEFAULT NULL, p_band_id uuid DEFAULT NULL, p_chat_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.bw_knows_person(p_user) THEN
    RAISE EXCEPTION 'You can only block somebody from your bands or chats' USING ERRCODE = '42501';
  END IF;
  PERFORM public.bw_block_apply(auth.uid(), p_user);
  PERFORM public.bw_block_tell(auth.uid(), p_user, p_from, p_band_id, p_chat_id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_block_user(uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_block_user(uuid, text, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_unblock_user(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  DELETE FROM user_blocks WHERE blocker_id = auth.uid() AND blocked_id = p_user;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_unblock_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_unblock_user(uuid) TO authenticated;

-- Settings › Privacy & account › Blocked people. A name that is an email address is not given.
CREATE OR REPLACE FUNCTION public.bw_my_blocks()
RETURNS TABLE (user_id uuid, full_name text, avatar_url text, blocked_at timestamptz)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT b.blocked_id, CASE WHEN strpos(p.full_name, '@') = 0 THEN nullif(btrim(p.full_name), '') END, p.avatar_url, b.created_at
    FROM user_blocks b JOIN profiles p ON p.id = b.blocked_id
   WHERE b.blocker_id = auth.uid()
   ORDER BY b.created_at DESC, b.blocked_id;
$$;
REVOKE ALL ON FUNCTION public.bw_my_blocks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_blocks() TO authenticated;

-- No notice, no push: 192's bw_write_chat_notices and bw_claim_chat_push_only
-- tell only who got a row, so the row that is not made is enough (send-push
-- stays as it is).
CREATE OR REPLACE FUNCTION public.bw_trg_chat_notice_blocked()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sender uuid;
BEGIN
  IF TG_TABLE_NAME = 'notifications' THEN
    v_sender := public.bw_chat_notice_sender(NEW.data);
  ELSE
    SELECT m.sender_id INTO v_sender FROM messages m WHERE m.id = NEW.message_id;
  END IF;
  IF v_sender IS NOT NULL AND EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = NEW.user_id AND b.blocked_id = v_sender) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_chat_notice_blocked() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_notifications_00_blocked ON public.notifications;
CREATE TRIGGER bw_notifications_00_blocked
  BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type IN ('chat_message', 'chat_mention'))
  EXECUTE FUNCTION public.bw_trg_chat_notice_blocked();
DROP TRIGGER IF EXISTS bw_chat_push_only_blocked ON public.chat_push_only_log;
CREATE TRIGGER bw_chat_push_only_blocked
  BEFORE INSERT ON public.chat_push_only_log
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_chat_notice_blocked();

-- 309's body with one more line.
CREATE OR REPLACE FUNCTION public.bw_icon_unread(p_user uuid, p_chat uuid DEFAULT NULL)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH mine AS MATERIALIZED (
    SELECT c.id,
           greatest(coalesce(cp.last_read_at, '-infinity'), coalesce(cp.cleared_at, '-infinity')) AS since,
           -- What was written while the gig was a private quote: only for who runs the band.
           (SELECT h.private_periods FROM public.events e JOIN public.event_date_holds h ON h.event_id = e.id
             WHERE c.type::text = 'event' AND e.id = c.event_id AND e.band_id IS NOT NULL
               AND NOT coalesce(public.bw_is_band_admin(e.band_id, p_user), false)) AS hidden
      FROM public.chat_participants cp
      JOIN public.chats c ON c.id = cp.chat_id
     WHERE cp.user_id = p_user
       AND (p_chat IS NULL OR c.id = p_chat)
       AND public.bw_chat_scope_ok_for(c.id, p_user)
       AND CASE c.type::text
             -- On the lineup, or running the band (its creator alone is not enough).
             WHEN 'event' THEN coalesce(public.bw_is_band_admin(c.band_id, p_user), false)
               OR EXISTS (SELECT 1 FROM public.event_members em WHERE em.event_id = c.event_id AND em.user_id = p_user
                             AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed'))
             -- One of the two runs a band.
             WHEN 'direct' THEN NOT EXISTS (SELECT 1 FROM public.chat_participants o WHERE o.chat_id = c.id AND o.user_id <> p_user)
               OR EXISTS (SELECT 1 FROM public.band_members a WHERE a.user_id = p_user AND a.role = 'admin' AND coalesce(a.is_active, true)
                             AND (c.band_id IS NULL OR a.band_id = c.band_id))
               OR EXISTS (SELECT 1 FROM public.chat_participants o
                            JOIN public.band_members a ON a.user_id = o.user_id AND a.role = 'admin' AND coalesce(a.is_active, true)
                            JOIN public.band_members b ON b.band_id = a.band_id AND b.user_id = p_user AND coalesce(b.is_active, true)
                           WHERE o.chat_id = c.id AND o.user_id <> p_user)
             ELSE true
           END
  )
  -- Chat by chat, so it always goes through each chat's own index.
  SELECT coalesce(sum(u.n), 0)::integer
    FROM mine
   CROSS JOIN LATERAL (
     SELECT count(*) AS n FROM public.messages m
      WHERE m.chat_id = mine.id
        AND m.sender_id IS DISTINCT FROM p_user
        AND m.created_at > mine.since
        AND NOT coalesce(m.created_at <@ mine.hidden, false)
        -- 314: nothing from who they blocked.
        AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.blocker_id = p_user AND b.blocked_id = m.sender_id)) u
$$;
REVOKE ALL ON FUNCTION public.bw_icon_unread(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 2 · Reports ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- As they were called then: the row outlives the account.
  reported_name text,
  kind text NOT NULL CHECK (kind IN ('message', 'band_file', 'rehearsal_note', 'song_suggestion', 'person')),
  content_id uuid NOT NULL,
  band_id uuid,
  chat_id uuid,
  reason text NOT NULL CHECK (reason IN ('spam', 'harassment', 'sexual_violent', 'other', 'block')),
  -- Where a block was made ('block' is a block on its own): the person's card, their direct chat.
  came_from text CHECK (came_from IS NULL OR came_from IN ('card', 'chat')),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  content text,
  file_name text,
  file_ref text,
  written_at timestamptz,
  also_blocked boolean NOT NULL DEFAULT false,
  -- 1, then one more each time it was sent again with something changed.
  revision integer NOT NULL DEFAULT 1,
  email_tries integer NOT NULL DEFAULT 0,
  email_tried_at timestamptz,
  emailed_at timestamptz,
  -- For the owner, by hand: when it was dealt with, and how.
  handled_at timestamptz,
  outcome text
);
CREATE INDEX IF NOT EXISTS content_reports_open_idx ON public.content_reports (created_at DESC) WHERE handled_at IS NULL;
CREATE INDEX IF NOT EXISTS content_reports_reporter_idx ON public.content_reports (reporter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS content_reports_reported_idx ON public.content_reports (reported_id);
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_reports FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.content_reports TO service_role;
COMMENT ON TABLE public.content_reports IS '314: what people reported. Read by the owner only; never show who reported to anyone in the band.';

CREATE OR REPLACE FUNCTION public.bw_report_dispatch(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF to_regprocedure('public.bw_dispatch_email(text, jsonb)') IS NULL THEN RETURN; END IF;
  UPDATE content_reports SET email_tries = email_tries + 1, email_tried_at = now() WHERE id = p_id AND emailed_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM public.bw_dispatch_email('content_report', jsonb_build_object('reportId', p_id));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_report_dispatch(uuid) FROM PUBLIC, anon, authenticated;

-- Whatever didn't go out, again: every 5 minutes for an hour, then every 6 hours, for a week.
CREATE OR REPLACE FUNCTION public.bw_report_email_flush()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  r record;
  v_n integer := 0;
BEGIN
  FOR r IN SELECT c.id FROM content_reports c
            WHERE c.emailed_at IS NULL AND c.handled_at IS NULL AND c.created_at > now() - interval '7 days'
              AND (c.email_tried_at IS NULL
                   OR c.email_tried_at < now() - CASE WHEN c.email_tries < 12 THEN interval '4 minutes' ELSE interval '6 hours' END)
            ORDER BY c.created_at LIMIT 50
              FOR UPDATE SKIP LOCKED LOOP
    PERFORM public.bw_report_dispatch(r.id);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_report_email_flush() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_report_content(
  p_id uuid, p_kind text, p_content_id uuid, p_reason text, p_note text DEFAULT NULL, p_block boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_who uuid;
  v_found boolean := false;
  v_band uuid;
  v_chat uuid;
  v_text text;
  v_file text;
  v_ref text;
  v_at timestamptz;
  v_block boolean := coalesce(p_block, false);
  v_old content_reports;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_reason = 'block' THEN -- bw_block_tell's alone
    RAISE EXCEPTION 'report_incomplete' USING ERRCODE = '22004';
  END IF;
  -- Sent again after a lost answer: the same report, with what was changed
  -- meanwhile ("Also block" too). Somebody else's id is no answer.
  SELECT * INTO v_old FROM content_reports c WHERE c.id = p_id AND c.reporter_id = v_me FOR UPDATE;
  IF FOUND THEN
    v_block := v_block AND v_old.reported_id IS NOT NULL;
    IF v_block THEN
      PERFORM public.bw_block_apply(v_me, v_old.reported_id);
    END IF;
    v_text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
    IF (coalesce(p_reason, v_old.reason), v_text, v_old.also_blocked OR v_block)
       IS DISTINCT FROM (v_old.reason, v_old.note, v_old.also_blocked) THEN
      -- We may have had the email of the first one already: it goes again, a few times at most.
      UPDATE content_reports c
         SET reason = coalesce(p_reason, c.reason), note = v_text, also_blocked = c.also_blocked OR v_block,
             revision = c.revision + 1,
             emailed_at = CASE WHEN c.revision < 5 THEN NULL ELSE c.emailed_at END,
             email_tries = CASE WHEN c.revision < 5 THEN 0 ELSE c.email_tries END
       WHERE c.id = p_id;
      IF v_old.revision < 5 THEN
        BEGIN
          PERFORM public.bw_report_dispatch(p_id);
        EXCEPTION WHEN others THEN
          RAISE WARNING 'bw_report_content: %', SQLERRM;
        END;
      END IF;
    END IF;
    RETURN jsonb_build_object('id', p_id, 'blocked', v_old.also_blocked OR v_block);
  END IF;
  IF p_id IS NULL OR p_content_id IS NULL OR p_kind IS NULL OR p_reason IS NULL THEN
    RAISE EXCEPTION 'report_incomplete' USING ERRCODE = '22004';
  END IF;
  -- One person's flood never buries the others' reports.
  IF (SELECT count(*) FROM content_reports c WHERE c.reporter_id = v_me AND c.created_at > now() - interval '1 day') >= 50 THEN
    RAISE EXCEPTION 'report_too_many' USING ERRCODE = '54000';
  END IF;

  -- Only what the caller can see, copied from the row itself.
  IF p_kind = 'message' THEN
    SELECT true, m.sender_id, c.band_id, m.chat_id, m.content, m.file_name, m.file_path, m.created_at
      INTO v_found, v_who, v_band, v_chat, v_text, v_file, v_ref, v_at
      FROM messages m JOIN chats c ON c.id = m.chat_id
     WHERE m.id = p_content_id
       AND m.chat_id = ANY (public.bw_my_chat_ids())
       AND NOT (m.chat_id = ANY (public.bw_hidden_quote_chat_ids()))
       -- What was written while the gig was a private quote (178's rule).
       AND NOT coalesce(m.created_at <@ ((public.bw_quote_chat_cutoffs() ->> m.chat_id::text)::tstzmultirange), false);
  ELSIF p_kind = 'band_file' THEN
    SELECT true, f.uploaded_by, f.band_id, f.name, f.ref, f.created_at
      INTO v_found, v_who, v_band, v_file, v_ref, v_at
      FROM band_files f WHERE f.id = p_content_id AND public.bw_is_band_member(f.band_id, v_me);
  ELSIF p_kind = 'rehearsal_note' THEN
    SELECT true, n.created_by, n.band_id, n.body, n.created_at
      INTO v_found, v_who, v_band, v_text, v_at
      FROM rehearsal_notes n WHERE n.id = p_content_id AND public.bw_is_band_member(n.band_id, v_me);
  ELSIF p_kind = 'song_suggestion' THEN
    SELECT true, s.created_by, s.band_id, concat_ws(E'\n', nullif(s.song_title, ''), s.message, left(s.proposed::text, 3000)), s.created_at
      INTO v_found, v_who, v_band, v_text, v_at
      FROM song_suggestions s WHERE s.id = p_content_id AND public.bw_is_band_admin(s.band_id, v_me);
  ELSIF p_kind = 'person' THEN
    SELECT true, p.id, p.full_name, p.avatar_url
      INTO v_found, v_who, v_text, v_ref
      FROM profiles p WHERE p.id = p_content_id AND public.bw_knows_person(p.id);
  END IF;
  IF NOT coalesce(v_found, false) THEN
    RAISE EXCEPTION 'report_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_who = v_me THEN
    RAISE EXCEPTION 'report_own' USING ERRCODE = '42501';
  END IF;
  v_block := v_block AND v_who IS NOT NULL;

  INSERT INTO content_reports (id, reporter_id, reported_id, reported_name, kind, content_id, band_id, chat_id, reason, note,
                               content, file_name, file_ref, written_at, also_blocked)
  VALUES (p_id, v_me, v_who, (SELECT p.full_name FROM profiles p WHERE p.id = v_who), p_kind, p_content_id, v_band, v_chat, p_reason,
          nullif(left(btrim(coalesce(p_note, '')), 1000), ''), left(v_text, 4000), v_file, v_ref, v_at, v_block);
  IF v_block THEN
    PERFORM public.bw_block_apply(v_me, v_who);
  END IF;
  -- The report is saved whatever happens to its email.
  BEGIN
    PERFORM public.bw_report_dispatch(p_id);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_report_content: %', SQLERRM;
  END;
  RETURN jsonb_build_object('id', p_id, 'blocked', v_block);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_report_content(uuid, text, uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_report_content(uuid, text, uuid, text, text, boolean) TO authenticated;

-- A reported photo, recording or file stays until the report is dealt with
-- (handled_at), also when its sender deletes the message, the chat goes or the
-- account does: 299's list of files to remove with one more condition. So that
-- its sender can't tell a reported file from another, a file a message has
-- carried is no longer theirs to remove or to read once that message is
-- deleted: 299's job takes it, within ten minutes, or keeps it.

-- An upload of mine that no message carries (still being sent, or its send
-- failed). Not one of a chat that is gone, nor one named by an open report
-- (its message was erased with the history). Anyone else's path: no.
CREATE OR REPLACE FUNCTION public.bw_chat_file_unsent(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT NOT public.bw_chat_file_used(p_name, false)
     AND EXISTS (SELECT 1 FROM public.chats c WHERE c.id::text = split_part(p_name, '/', 1))
     AND NOT EXISTS (SELECT 1 FROM public.content_reports r
                      WHERE r.kind = 'message' AND r.file_ref = p_name AND r.handled_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.bw_chat_file_unsent(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_chat_file_unsent(text) TO authenticated;

-- A day: a message that waits longer is not sent any more, and 299's job has the file.
DROP POLICY IF EXISTS bw_chat_files_delete ON storage.objects;
CREATE POLICY bw_chat_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'chat-files'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND coalesce(created_at, now()) > now() - interval '1 day'
    AND public.bw_chat_file_unsent(name)
  );
DROP POLICY IF EXISTS bw_chat_files_select ON storage.objects;
CREATE POLICY bw_chat_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-files'
    AND (
      ((storage.foldername(name))[2] = auth.uid()::text
        AND (public.bw_chat_file_used(name, true)
             OR (coalesce(created_at, now()) > now() - interval '1 day' AND public.bw_chat_file_unsent(name))))
      OR EXISTS (
        SELECT 1 FROM public.messages m
         WHERE m.file_path = storage.objects.name
           AND NOT coalesce(m.deleted, false)
      )
    )
  );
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
          AND NOT EXISTS (SELECT 1 FROM public.content_reports r
                           WHERE r.kind = 'message' AND r.file_ref = o.name AND r.handled_at IS NULL)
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

DO $c$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING '314: pg_cron is missing, bw_report_email_flush is not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule('bw-report-emails')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-report-emails');
  PERFORM cron.schedule('bw-report-emails', '*/5 * * * *', 'SELECT public.bw_report_email_flush()');
END
$c$;

-- 3 · Words --------------------------------------------------------------------
-- Slurs nobody can take for something else, in the app's six languages. Left
-- out on purpose, as they are also a name, a place, food, an instrument or
-- plain words: see src/lib/chatWords.ts. Lower case, no accents; a space is any
-- space. One list in two places: src/lib/__tests__/chatWords.test.ts compares them.
CREATE OR REPLACE FUNCTION public.bw_blocked_words()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT ARRAY[
    -- English
    'nigger', 'niggers', 'sandnigger', 'sandniggers', 'faggot', 'faggots',
    'wetback', 'wetbacks', 'towelhead', 'towelheads', 'raghead', 'ragheads',
    'gooks', 'jigaboo', 'jigaboos', 'shemale', 'shemales', 'porch monkey',
    'porch monkeys',
    -- Italian
    'frocio', 'froci', 'ricchione', 'culattone', 'culattoni', 'sporco negro',
    'sporca negra', 'sporchi negri', 'negro di merda', 'negra di merda', 'negri di merda',
    'ebreo di merda', 'ebrei di merda', 'zingaro di merda', 'zingari di merda', 'terrone di merda',
    'terroni di merda',
    -- Spanish
    'maricones', 'puto maricon', 'maricon de mierda', 'sudaca', 'sudacas', 'negrata', 'negratas',
    'moro de mierda', 'moros de mierda', 'judio de mierda',
    'judios de mierda', 'gitano de mierda', 'gitanos de mierda',
    -- French
    'bougnoule', 'bougnoules', 'youpins', 'youpine', 'youpines', 'tarlouze',
    'tarlouzes', 'tafiole', 'tafioles', 'gouine', 'gouines', 'chinetoque',
    'chinetoques', 'niakoue', 'niakoues', 'sale juif',
    'sale juive', 'sales juifs', 'sale negre', 'sales negres', 'sale pede', 'sales pedes',
    -- German
    'schwuchtel', 'schwuchteln', 'judensau', 'drecksjude',
    'drecksjuden', 'drecksneger', 'schlitzauge', 'schlitzaugen', 'untermensch', 'untermenschen',
    -- Portuguese
    'viados', 'boiolas', 'travecos',
    'judeu de merda', 'judeus de merda',
    'cigano de merda', 'ciganos de merda'
  ]::text[];
$$;
REVOKE ALL ON FUNCTION public.bw_blocked_words() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_has_blocked_word(p_text text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  -- Accents and invisible characters out, lower case; before and after the
  -- word anything but a letter or a digit.
  SELECT coalesce(lower(regexp_replace(normalize(p_text, NFKD), '[\u0300-\u036f\u00ad\u200b-\u200d\u2060\ufeff]', '', 'g'))
    ~ ('(^|[^a-z0-9\u00c0-\u024f\u0370-\u1fff\u3040-\ud7ff])('
       || replace(array_to_string(public.bw_blocked_words(), '|'), ' ', '[[:space:]]+')
       || ')($|[^a-z0-9\u00c0-\u024f\u0370-\u1fff\u3040-\ud7ff])'), false);
$$;
REVOKE ALL ON FUNCTION public.bw_has_blocked_word(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_message_words()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- What people write; the server's own changes (an account deleted) pass.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.content IS NOT DISTINCT FROM OLD.content THEN RETURN NEW; END IF;
  IF public.bw_has_blocked_word(NEW.content) OR (TG_OP = 'INSERT' AND public.bw_has_blocked_word(NEW.file_name)) THEN
    RAISE EXCEPTION 'message_words' USING ERRCODE = '23514', HINT = 'bw_message_words';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_message_words() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_message_words ON public.messages;
CREATE TRIGGER bw_message_words
  BEFORE INSERT OR UPDATE OF content ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_message_words();

NOTIFY pgrst, 'reload schema';

COMMIT;
