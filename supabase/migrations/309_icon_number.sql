-- 309 · The number on the app icon is the one inside the app, and goes down by
-- itself (owner, Dec 22).
--
-- Before: send-push counted the unread rows of the inbox, never less than 1.
-- A re-sent invite counted twice, a busy chat counted its notices and not its
-- messages, a push about something already read put a 1 back on the icon, and
-- what was read on another device stayed on this one's icon until it opened
-- the app.
--
--  1. bw_icon_numbers(users): what the bell shows plus the unread messages the
--     Chat tab shows. The same rule as the app (src/lib/iconNumber.ts), checked
--     on the same rows (supabase/tests/icon_number.fixture.json).
--  2. icon_numbers: the number on each iPhone. Written when Apple took a push
--     that sets it (send-push), and by the app for the number it shows.
--  3. icon_number_changes: what was opened, deleted or withdrawn, and the chats
--     read, of people with a phone. No key and no reference to anything, so a
--     save never waits here.
--  4. bw_icon_number_flush, every minute: for each person with a change, are
--     their iPhones above the number now? Then one quiet push (no sound, no
--     banner). send-push counts again as it sends, and until a phone's number
--     is written as lowered it is asked again, five times at most. Android,
--     whatever the number: the notices that are gone leave the shade.
--
-- It travels as 'live_pack_refresh' with no event: the apps already out show an
-- empty banner for a type they don't know, and nothing for that one.
--
-- Additive: no row changed; the apps can only say the number on their own
-- phone. Idempotent.
BEGIN;

-- The order a message being sent takes them in, and never a wait long enough
-- for a deadlock to cost somebody's save: busy now, run it again.
SET LOCAL lock_timeout = '900ms';
LOCK TABLE public.messages, public.chat_participants, public.notifications, public.push_tokens IN SHARE ROW EXCLUSIVE MODE;

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.notifications') AND attname = 'read_at' AND NOT attisdropped) THEN
    RAISE EXCEPTION '309 needs notifications.read_at';
  END IF;
  IF to_regprocedure('public.bw_chat_scope_ok_for(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '309 needs 175 (bw_chat_scope_ok_for)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.event_date_holds') AND attname = 'private_periods' AND NOT attisdropped) THEN
    RAISE EXCEPTION '309 needs 178 (event_date_holds.private_periods)';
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

-- The Chat tab: messages of others since the chat was read or cleared, in the
-- chats the list shows (getChats, chats.ts) and of the parts this person may
-- read (178's messages_quote_history_admins_only).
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
        AND NOT coalesce(m.created_at <@ mine.hidden, false)) u
$$;
REVOKE ALL ON FUNCTION public.bw_icon_unread(uuid, uuid) FROM PUBLIC, anon, authenticated;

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
  )::integer + public.bw_icon_unread(p_user)
$$;
REVOKE ALL ON FUNCTION public.bw_icon_number(uuid) FROM PUBLIC, anon, authenticated;

-- For the pushes about to go. `at`: when it was counted.
CREATE OR REPLACE FUNCTION public.bw_icon_numbers(p_users uuid[])
RETURNS TABLE (user_id uuid, n integer, at timestamptz)
LANGUAGE sql
VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, public.bw_icon_number(c.id), c.at
    FROM (SELECT DISTINCT x AS id, clock_timestamp() AS at FROM unnest(p_users) AS x WHERE x IS NOT NULL) c
$$;
REVOKE ALL ON FUNCTION public.bw_icon_numbers(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_icon_numbers(uuid[]) TO service_role;

-- 2 · The number on each iPhone -----------------------------------------------
CREATE TABLE IF NOT EXISTS public.icon_numbers (
  token_id uuid PRIMARY KEY REFERENCES public.push_tokens (id) ON DELETE CASCADE,
  n integer NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.icon_numbers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.icon_numbers FROM PUBLIC, anon, authenticated;

-- Apple took these: [{"token_id", "n", "at"}]. An older count never replaces a newer one.
CREATE OR REPLACE FUNCTION public.bw_icon_number_put(p_rows jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.icon_numbers AS i (token_id, n, at)
  SELECT DISTINCT ON (k.id) k.id, greatest(r.n, 0), r.at
    FROM jsonb_to_recordset(p_rows) AS r (token_id uuid, n integer, at timestamptz)
    JOIN public.push_tokens k ON k.id = r.token_id
   WHERE r.n IS NOT NULL AND r.at IS NOT NULL
   ORDER BY k.id, r.at DESC
  ON CONFLICT (token_id) DO UPDATE SET n = EXCLUDED.n, at = EXCLUDED.at WHERE i.at <= EXCLUDED.at
$$;
REVOKE ALL ON FUNCTION public.bw_icon_number_put(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_icon_number_put(jsonb) TO service_role;

-- The app: the number it put on the icon of this phone, p_age_ms ago. Only the caller's own.
CREATE OR REPLACE FUNCTION public.bw_my_icon_number(p_token text, p_n integer, p_age_ms integer DEFAULT 0)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.icon_numbers AS i (token_id, n, at)
  SELECT k.id, least(greatest(p_n, 0), 100000), clock_timestamp() - make_interval(secs => least(greatest(coalesce(p_age_ms, 0), 0), 3600000) / 1000.0)
    FROM public.push_tokens k
   WHERE k.token = p_token AND k.user_id = auth.uid() AND k.platform = 'ios' AND p_n IS NOT NULL
   ORDER BY k.id
  ON CONFLICT (token_id) DO UPDATE SET n = EXCLUDED.n, at = EXCLUDED.at WHERE i.at <= EXCLUDED.at
$$;
REVOKE ALL ON FUNCTION public.bw_my_icon_number(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_icon_number(text, integer, integer) TO authenticated;

-- The iPhones of this person that show more than there is, counted now.
CREATE OR REPLACE FUNCTION public.bw_icon_number_due(p_user uuid)
RETURNS TABLE (token_id uuid, n integer, at timestamptz)
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_at timestamptz := clock_timestamp();
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.push_tokens k JOIN public.icon_numbers i ON i.token_id = k.id
                  WHERE k.user_id = p_user AND k.is_active AND k.platform = 'ios' AND i.n > 0) THEN RETURN; END IF;
  v_n := public.bw_icon_number(p_user);
  RETURN QUERY
  SELECT k.id, v_n, v_at FROM public.push_tokens k JOIN public.icon_numbers i ON i.token_id = k.id
   WHERE k.user_id = p_user AND k.is_active AND k.platform = 'ios' AND i.n > v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_icon_number_due(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_icon_number_due(uuid) TO service_role;

-- 3 · What may lower it -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.icon_number_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  notice_id uuid,
  chat_id uuid,
  -- The message a chat notice is about (its push names only that).
  message_id text,
  attempt smallint NOT NULL DEFAULT 0,
  at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.icon_number_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.icon_number_changes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_icon_number_seen()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.push_tokens k WHERE k.user_id = OLD.user_id AND k.is_active) THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'notifications' THEN
    INSERT INTO public.icon_number_changes (user_id, notice_id, message_id) VALUES (OLD.user_id, OLD.id, nullif(OLD.data ->> 'message_id', ''));
  ELSIF EXISTS (SELECT 1 FROM public.messages m WHERE m.chat_id = OLD.chat_id AND m.sender_id IS DISTINCT FROM OLD.user_id
                   AND m.created_at > greatest(coalesce(OLD.last_read_at, '-infinity'), coalesce(OLD.cleared_at, '-infinity'))) THEN
    -- Opened with nothing new in it: nothing to take down.
    INSERT INTO public.icon_number_changes (user_id, chat_id) VALUES (OLD.user_id, OLD.chat_id);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- A number is never worth a save that fails.
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_icon_number_seen: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_icon_number_seen() FROM PUBLIC, anon, authenticated;

-- Deleted: once per statement, however many rows (a band, a chat, an account).
CREATE OR REPLACE FUNCTION public.bw_trg_icon_number_gone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'notifications' THEN
    INSERT INTO public.icon_number_changes (user_id, notice_id, message_id)
    SELECT o.user_id, o.id, nullif(o.data ->> 'message_id', '') FROM old_rows o
     WHERE NOT coalesce(o.read, false) AND o.read_at IS NULL
       AND EXISTS (SELECT 1 FROM public.push_tokens k WHERE k.user_id = o.user_id AND k.is_active);
  ELSIF TG_TABLE_NAME = 'chat_participants' THEN
    INSERT INTO public.icon_number_changes (user_id, chat_id)
    SELECT o.user_id, o.chat_id FROM old_rows o
     WHERE EXISTS (SELECT 1 FROM public.push_tokens k WHERE k.user_id = o.user_id AND k.is_active);
  ELSE
    -- Messages taken back: they no longer count for who had not read them.
    INSERT INTO public.icon_number_changes (user_id)
    SELECT DISTINCT cp.user_id
      FROM (SELECT o.chat_id, max(o.created_at) AS last_at FROM old_rows o GROUP BY o.chat_id) g
      JOIN public.chat_participants cp ON cp.chat_id = g.chat_id AND (cp.last_read_at IS NULL OR cp.last_read_at < g.last_at)
     WHERE EXISTS (SELECT 1 FROM public.push_tokens k WHERE k.user_id = cp.user_id AND k.is_active);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_icon_number_gone: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_icon_number_gone() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_icon_seen ON public.notifications;
CREATE TRIGGER bw_notifications_icon_seen AFTER UPDATE OF read, read_at ON public.notifications
  FOR EACH ROW WHEN (NOT coalesce(OLD.read, false) AND OLD.read_at IS NULL AND (coalesce(NEW.read, false) OR NEW.read_at IS NOT NULL))
  EXECUTE FUNCTION public.bw_trg_icon_number_seen();
DROP TRIGGER IF EXISTS bw_chat_participants_icon_seen ON public.chat_participants;
CREATE TRIGGER bw_chat_participants_icon_seen AFTER UPDATE OF last_read_at, cleared_at ON public.chat_participants
  FOR EACH ROW WHEN (OLD.last_read_at IS DISTINCT FROM NEW.last_read_at OR OLD.cleared_at IS DISTINCT FROM NEW.cleared_at)
  EXECUTE FUNCTION public.bw_trg_icon_number_seen();
DROP TRIGGER IF EXISTS bw_notifications_icon_gone ON public.notifications;
CREATE TRIGGER bw_notifications_icon_gone AFTER DELETE ON public.notifications
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.bw_trg_icon_number_gone();
DROP TRIGGER IF EXISTS bw_chat_participants_icon_gone ON public.chat_participants;
CREATE TRIGGER bw_chat_participants_icon_gone AFTER DELETE ON public.chat_participants
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.bw_trg_icon_number_gone();
DROP TRIGGER IF EXISTS bw_messages_icon_gone ON public.messages;
CREATE TRIGGER bw_messages_icon_gone AFTER DELETE ON public.messages
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.bw_trg_icon_number_gone();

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
  v_at timestamptz;
  v_chats uuid[];
  v_iphone boolean;
  v_android boolean;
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
      ORDER BY min(c.at) LIMIT 200
    ), gone AS (
      DELETE FROM public.icon_number_changes c USING who w WHERE c.user_id = w.user_id
      RETURNING c.user_id, c.notice_id, c.chat_id, c.message_id, c.attempt, c.at
    )
    SELECT gone.user_id, min(gone.attempt) AS attempt, -- something new: from the start again
           -- A push has little room: the last ones are plenty.
           (array_agg(gone.notice_id ORDER BY gone.at DESC) FILTER (WHERE gone.notice_id IS NOT NULL))[1:40] AS notices,
           (array_agg(gone.message_id ORDER BY gone.at DESC) FILTER (WHERE gone.message_id IS NOT NULL))[1:20] AS messages,
           (array_agg(gone.chat_id ORDER BY gone.at DESC) FILTER (WHERE gone.chat_id IS NOT NULL))[1:10] AS chats
      FROM gone GROUP BY gone.user_id ORDER BY gone.user_id
  LOOP
    BEGIN
      CONTINUE WHEN v_url IS NULL OR v_secret IS NULL;
      v_at := clock_timestamp();
      v_iphone := EXISTS (SELECT 1 FROM public.bw_icon_number_due(g.user_id));
      v_android := (g.notices IS NOT NULL OR g.messages IS NOT NULL OR g.chats IS NOT NULL)
        AND EXISTS (SELECT 1 FROM public.push_tokens k WHERE k.user_id = g.user_id AND k.is_active AND k.platform = 'android');
      CONTINUE WHEN NOT v_iphone AND NOT v_android;
      -- A chat with something new since then keeps its notices.
      SELECT array_agg(DISTINCT x) INTO v_chats FROM unnest(g.chats) AS x WHERE public.bw_icon_unread(g.user_id, x) = 0;
      PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/send-push',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-bw-dispatch-secret', v_secret),
        body := jsonb_build_object(
          'user_id', g.user_id,
          'silent', true,
          'create_in_app', false,
          'data', jsonb_build_object('type', 'live_pack_refresh', 'kind', 'icon_number',
            'icon_number', CASE WHEN v_android THEN public.bw_icon_number(g.user_id) END,
            'counted_at', floor(extract(epoch FROM v_at) * 1000)::bigint,
            'gone', coalesce(array_to_string(g.notices, ','), ''),
            'gone_messages', coalesce(array_to_string(g.messages, ','), ''),
            'gone_chats', coalesce(array_to_string(v_chats, ','), ''))
        ),
        timeout_milliseconds := 8000
      );
      v_sent := v_sent + 1;
      -- Looked at again next minute: lowered by then, or sent again.
      IF v_iphone AND g.attempt < 4 THEN
        INSERT INTO public.icon_number_changes (user_id, attempt) VALUES (g.user_id, g.attempt + 1);
      END IF;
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
