-- 309 · The number on the app icon is the one inside the app, and goes down by
-- itself (owner, Dec 22).
--
-- Before: send-push counted the unread rows of the inbox, never less than 1.
-- A re-sent invite counted twice, a busy chat counted its notices and not its
-- messages, a push about something already read put a 1 back on the icon, and
-- what was read on another device stayed on this one's icon until it opened
-- the app.
--
--  1. bw_icon_number(user): what the bell shows plus the unread messages the
--     Chat tab shows. The same rule as the app (src/lib/iconNumber.ts), checked
--     on the same rows (supabase/tests/icon_number.fixture.json).
--  2. icon_numbers: the last number sent to a person's phones. send-push takes
--     its number from bw_icon_number_send, which keeps it there.
--  3. icon_number_changes: what was opened, deleted or withdrawn, and the chats
--     read. Only for someone whose icon shows a number: for anyone else there is
--     nothing to lower. No key and no reference, so a save never waits here.
--  4. bw_icon_number_flush, every minute: for each person with a change, the
--     number again. Lower than the last one sent: one quiet push with the new
--     number (no sound, no banner), and Android takes the notices that are gone
--     off the shade. Not lower: nothing is sent.
--
-- It travels as 'live_pack_refresh' with no event: the apps already out show an
-- empty banner for a type they don't know, and nothing for that one.
--
-- Additive: no row changed, no grant to the apps. Idempotent.
BEGIN;

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.notifications') AND attname = 'read_at' AND NOT attisdropped) THEN
    RAISE EXCEPTION '309 needs notifications.read_at';
  END IF;
  IF to_regprocedure('public.bw_chat_scope_ok_for(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '309 needs 175 (bw_chat_scope_ok_for)';
  END IF;
  IF to_regprocedure('public.bw_live_pack_on()') IS NULL THEN
    RAISE EXCEPTION '309 needs 198 (bw_live_pack_on)';
  END IF;
END
$guard$;

-- 1 · The number --------------------------------------------------------------
-- Money, applicants' emails and who declined are the band admins' alone
-- (isAdminOnlyNotice, notificationRouting.ts).
CREATE OR REPLACE FUNCTION public.bw_notice_admin_only(p_type text, p_data jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_type LIKE 'quote\_%' OR p_type LIKE 'finance%'
      OR coalesce(p_data ->> 'kind', '') IN ('join_request', 'invite_declined', 'sub_not_emailed')
      OR (p_type LIKE 'payment\_%' AND (
           coalesce(p_data ->> 'kind', '') IN ('payout_flagged', 'payout_received')
           OR coalesce(p_data ->> 'transaction_id', '') <> ''
           OR coalesce(p_data, '{}'::jsonb) ? 'amount'
           OR coalesce(nullif(p_data ->> 'event_id', ''), p_data ->> 'eventId', '') = ''))
$$;
REVOKE ALL ON FUNCTION public.bw_notice_admin_only(text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_icon_number(p_user uuid)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    -- The bell: never opened, a copy of another one once (inviteKey, inboxKey).
    SELECT count(DISTINCT CASE
             WHEN n.type = 'event_invite' AND coalesce(n.data ->> 'event_id', '') <> ''
               THEN jsonb_build_array('invite', n.data ->> 'event_id', coalesce(n.data ->> 'residency', '') NOT IN ('', 'false', '0'))
             ELSE jsonb_build_array(n.type, n.title, n.body,
               coalesce(nullif(n.data ->> 'poll_id', ''), nullif(n.data ->> 'event_id', ''), n.id::text))
           END)
      FROM public.notifications n
      LEFT JOIN LATERAL (
        SELECT coalesce(n.band_id::text, nullif(n.data ->> 'band_id', ''), nullif(n.data ->> 'bandId', '')) AS band
      ) b ON true
     WHERE n.user_id = p_user
       AND NOT coalesce(n.read, false)
       AND n.read_at IS NULL
       AND strpos(n.type, 'chat') = 0
       AND (n.type <> 'live_pack_ready' OR public.bw_live_pack_on())
       AND (NOT public.bw_notice_admin_only(n.type, n.data)
            OR EXISTS (SELECT 1 FROM public.band_members m
                        WHERE m.user_id = p_user AND m.role = 'admin' AND coalesce(m.is_active, true)
                          AND (b.band IS NULL OR m.band_id::text = b.band)))
  )::integer + (
    -- The Chat tab: messages of others since the chat was read or cleared.
    SELECT count(*)
      FROM public.chat_participants cp
      JOIN public.messages m ON m.chat_id = cp.chat_id
     WHERE cp.user_id = p_user
       AND m.sender_id IS DISTINCT FROM p_user
       AND m.created_at > greatest(coalesce(cp.last_read_at, '-infinity'), coalesce(cp.cleared_at, '-infinity'))
       AND public.bw_chat_scope_ok_for(cp.chat_id, p_user)
  )::integer
$$;
REVOKE ALL ON FUNCTION public.bw_icon_number(uuid) FROM PUBLIC, anon, authenticated;

-- 2 · The last one sent -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.icon_numbers (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  n integer NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.icon_numbers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.icon_numbers FROM PUBLIC, anon, authenticated;

-- For a push that is about to go: each person's number, kept as the last sent.
CREATE OR REPLACE FUNCTION public.bw_icon_number_send(p_users uuid[])
RETURNS TABLE (user_id uuid, n integer)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.icon_numbers AS i (user_id, n)
  SELECT u.id, public.bw_icon_number(u.id) FROM auth.users u WHERE u.id = ANY (p_users) ORDER BY u.id
  ON CONFLICT (user_id) DO UPDATE SET n = EXCLUDED.n, sent_at = now()
  RETURNING i.user_id, i.n
$$;
REVOKE ALL ON FUNCTION public.bw_icon_number_send(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_icon_number_send(uuid[]) TO service_role;

-- 3 · What may lower it -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.icon_number_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  notice_id uuid,
  chat_id uuid,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.icon_number_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.icon_number_changes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_icon_number_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'notifications' THEN
    INSERT INTO public.icon_number_changes (user_id, notice_id)
    SELECT OLD.user_id, OLD.id FROM public.icon_numbers i WHERE i.user_id = OLD.user_id AND i.n > 0;
  ELSIF TG_TABLE_NAME = 'chat_participants' THEN
    INSERT INTO public.icon_number_changes (user_id, chat_id)
    SELECT OLD.user_id, OLD.chat_id FROM public.icon_numbers i WHERE i.user_id = OLD.user_id AND i.n > 0;
  ELSE
    -- A message taken back: it no longer counts for who had not read it.
    INSERT INTO public.icon_number_changes (user_id)
    SELECT cp.user_id FROM public.chat_participants cp JOIN public.icon_numbers i ON i.user_id = cp.user_id AND i.n > 0
     WHERE cp.chat_id = OLD.chat_id AND cp.user_id IS DISTINCT FROM OLD.sender_id
       AND (cp.last_read_at IS NULL OR cp.last_read_at < OLD.created_at);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- A number is never worth a save that fails.
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_icon_number_changed: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_icon_number_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_icon_seen ON public.notifications;
CREATE TRIGGER bw_notifications_icon_seen AFTER UPDATE OF read, read_at ON public.notifications
  FOR EACH ROW WHEN (NOT coalesce(OLD.read, false) AND OLD.read_at IS NULL AND (coalesce(NEW.read, false) OR NEW.read_at IS NOT NULL))
  EXECUTE FUNCTION public.bw_trg_icon_number_changed();
DROP TRIGGER IF EXISTS bw_notifications_icon_gone ON public.notifications;
CREATE TRIGGER bw_notifications_icon_gone AFTER DELETE ON public.notifications
  FOR EACH ROW WHEN (NOT coalesce(OLD.read, false) AND OLD.read_at IS NULL)
  EXECUTE FUNCTION public.bw_trg_icon_number_changed();
DROP TRIGGER IF EXISTS bw_chat_participants_icon_seen ON public.chat_participants;
CREATE TRIGGER bw_chat_participants_icon_seen AFTER UPDATE OF last_read_at, cleared_at ON public.chat_participants
  FOR EACH ROW WHEN (OLD.last_read_at IS DISTINCT FROM NEW.last_read_at OR OLD.cleared_at IS DISTINCT FROM NEW.cleared_at)
  EXECUTE FUNCTION public.bw_trg_icon_number_changed();
DROP TRIGGER IF EXISTS bw_chat_participants_icon_gone ON public.chat_participants;
CREATE TRIGGER bw_chat_participants_icon_gone AFTER DELETE ON public.chat_participants
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_icon_number_changed();
DROP TRIGGER IF EXISTS bw_messages_icon_gone ON public.messages;
CREATE TRIGGER bw_messages_icon_gone AFTER DELETE ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_icon_number_changed();

-- 4 · Lowered, once a minute --------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_icon_number_flush()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url text;
  v_secret text;
  g record;
  v_n integer;
  v_chats uuid[];
  v_sent integer := 0;
BEGIN
  -- pg_cron keeps a row per run, for ever: keep a day of this job's (as 308).
  IF extract(minute FROM now()) = 11 AND to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE $q$
      DELETE FROM cron.job_run_details
       WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'bw-icon-number')
         AND end_time < now() - interval '1 day'
    $q$;
  END IF;
  -- Almost every minute there is nothing: one look and out.
  IF NOT EXISTS (SELECT 1 FROM public.icon_number_changes) THEN RETURN 0; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtext('bw_icon_number_flush')) THEN RETURN 0; END IF;
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'bw_project_url' LIMIT 1;
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'bw_push_dispatch_secret' LIMIT 1;

  FOR g IN
    WITH who AS (
      -- Still reading: once they pause, a minute and a half at most.
      SELECT c.user_id FROM public.icon_number_changes c GROUP BY c.user_id
      HAVING max(c.at) <= clock_timestamp() - interval '10 seconds' OR min(c.at) <= clock_timestamp() - interval '60 seconds'
      ORDER BY min(c.at) LIMIT 500
    ), gone AS (
      DELETE FROM public.icon_number_changes c USING who w WHERE c.user_id = w.user_id RETURNING c.user_id, c.notice_id, c.chat_id
    )
    SELECT gone.user_id,
           -- A push has little room: the latest fifty are plenty.
           (array_agg(DISTINCT gone.notice_id) FILTER (WHERE gone.notice_id IS NOT NULL))[1:50] AS notices,
           (array_agg(DISTINCT gone.chat_id) FILTER (WHERE gone.chat_id IS NOT NULL))[1:20] AS chats
      FROM gone GROUP BY gone.user_id
  LOOP
    BEGIN
      v_n := public.bw_icon_number(g.user_id);
      UPDATE public.icon_numbers i SET n = v_n, sent_at = now() WHERE i.user_id = g.user_id AND i.n > v_n;
      -- The same, or more by now: the icon is not too high.
      CONTINUE WHEN NOT FOUND OR v_url IS NULL OR v_secret IS NULL;
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.push_tokens k WHERE k.user_id = g.user_id AND k.is_active);
      -- A chat with something new since then keeps its notice.
      SELECT array_agg(x) INTO v_chats FROM unnest(g.chats) AS x
       WHERE NOT EXISTS (SELECT 1 FROM public.messages m JOIN public.chat_participants cp ON cp.chat_id = m.chat_id AND cp.user_id = g.user_id
                          WHERE m.chat_id = x AND m.sender_id IS DISTINCT FROM g.user_id
                            AND m.created_at > greatest(coalesce(cp.last_read_at, '-infinity'), coalesce(cp.cleared_at, '-infinity')));
      PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/send-push',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-bw-dispatch-secret', v_secret),
        body := jsonb_build_object(
          'user_id', g.user_id,
          'silent', true,
          'create_in_app', false,
          'badge', v_n,
          'data', jsonb_build_object('type', 'live_pack_refresh', 'kind', 'icon_number', 'icon_number', v_n,
            'gone', coalesce(array_to_string(g.notices, ','), ''), 'gone_chats', coalesce(array_to_string(v_chats, ','), ''))
        ),
        timeout_milliseconds := 8000
      );
      v_sent := v_sent + 1;
    EXCEPTION WHEN others THEN
      RAISE WARNING 'bw_icon_number_flush %: %', g.user_id, SQLERRM;
    END;
  END LOOP;
  RETURN v_sent;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_icon_number_flush() FROM PUBLIC, anon, authenticated;

DO $c$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING '309: pg_cron is missing, bw_icon_number_flush is not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule('bw-icon-number')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-icon-number');
  PERFORM cron.schedule('bw-icon-number', '* * * * *', 'SELECT public.bw_icon_number_flush()');
END
$c$;

COMMIT;
