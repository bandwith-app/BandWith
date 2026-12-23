-- 308 · The to-dos someone is given are one notice and one push (Dec 22).
--
-- Before: 291 wrote an inbox row for each to-do, and none was pushed. A gig
-- made with five to-dos for Marta was five rows, and Marta's phone said nothing.
--
-- Now a to-do given to someone waits in task_notice_queue. A job looks every
-- minute: when a person's to-dos in a band have been quiet for two minutes (ten
-- at most from the first), it writes one row that says how many, and the
-- dispatch pushes it. Looked at again when it goes: still theirs, not done,
-- still in the band, the event on and not over (or the to-do due after it:
-- "Send the invoice"), not told in the last day.
--
--  1. task_notice_queue: RLS on, no grants; its rows go with the to-do (and so
--     with the event), the band and the account. task_notice_known, the same:
--     who had a to-do that was removed, for a day. The app's Undo puts it back
--     with its id, and whoever knew about it is not told twice.
--  2. bw_trg_task_assignees_notify (291's) puts them there instead of writing
--     the notice. Who a to-do is for is read as the app reads it: assignee_ids,
--     or assigned_to on a to-do written by an app from before 291, whose people
--     were not told at all.
--  3. bw_task_notice_flush and its cron job. A quote not confirmed yet is the
--     admins' alone (178): a member's to-do on it waits until it is confirmed.
--  4. bw_trg_dispatch_push (301's body) sends 'task_assigned'. With one event it
--     travels as 'event_task_assigned': the apps already out open the event for
--     any 'event_' type. With several there is no event_id and it stays
--     'task_assigned': they just open.
--
-- Additive: no row changed, no grant given. Idempotent.
BEGIN;

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.rehearsal_tasks') AND attname = 'assignee_ids' AND NOT attisdropped) THEN
    RAISE EXCEPTION '308 needs 291 (rehearsal_tasks.assignee_ids)';
  END IF;
  IF to_regprocedure('public.bw_b8_event_over(public.events)') IS NULL THEN
    RAISE EXCEPTION '308 needs 298 (bw_b8_event_over)';
  END IF;
  IF to_regprocedure('public.bw_event_quote_private(uuid, text, text, uuid)') IS NULL THEN
    RAISE EXCEPTION '308 needs 178 (bw_event_quote_private)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = to_regprocedure('public.bw_trg_dispatch_push()') AND strpos(prosrc, 'rehearsal_poll_finalized') > 0) THEN
    RAISE EXCEPTION '308 needs 301 (bw_trg_dispatch_push with the poll notices)';
  END IF;
END
$guard$;

-- 1 · What waits to be told ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.task_notice_queue (
  task_id uuid NOT NULL REFERENCES public.rehearsal_tasks (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands (id) ON DELETE CASCADE,
  first_at timestamptz NOT NULL DEFAULT now(),
  queued_at timestamptz NOT NULL DEFAULT now(),
  attempts smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX IF NOT EXISTS task_notice_queue_person ON public.task_notice_queue (user_id, band_id);
CREATE INDEX IF NOT EXISTS task_notice_queue_band ON public.task_notice_queue (band_id);
ALTER TABLE public.task_notice_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.task_notice_queue FROM PUBLIC, anon, authenticated;

-- No reference to the to-do: it outlives it.
CREATE TABLE IF NOT EXISTS public.task_notice_known (
  task_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events (id) ON DELETE CASCADE,
  removed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX IF NOT EXISTS task_notice_known_event ON public.task_notice_known (event_id);
CREATE INDEX IF NOT EXISTS task_notice_known_user ON public.task_notice_known (user_id);
ALTER TABLE public.task_notice_known ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.task_notice_known FROM PUBLIC, anon, authenticated;

-- 2 · A to-do given to someone waits there ------------------------------------
CREATE OR REPLACE FUNCTION public.bw_trg_task_assignees_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
  -- 308: put in line for one notice (bw_task_notice_flush), not told here.
DECLARE
  v_band uuid;
  v_now uuid[] := array_remove(coalesce(NEW.assignee_ids, '{}'::uuid[]), NULL);
BEGIN
  -- An app from before 291 writes only assigned_to.
  IF cardinality(v_now) = 0 AND NEW.assigned_to IS NOT NULL THEN v_now := ARRAY[NEW.assigned_to]; END IF;
  -- Taken back before they were told: nothing to tell.
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.task_notice_queue w WHERE w.task_id = NEW.id AND NOT (w.user_id = ANY (v_now));
  END IF;
  SELECT e.band_id INTO v_band FROM public.events e WHERE e.id = NEW.event_id;
  IF v_band IS NULL THEN RETURN NEW; END IF;
  INSERT INTO public.task_notice_queue (task_id, user_id, band_id)
  SELECT DISTINCT NEW.id, x, v_band FROM unnest(v_now) AS x
   WHERE x IS DISTINCT FROM auth.uid()
     AND (TG_OP = 'INSERT' OR NOT (x = ANY (coalesce(OLD.assignee_ids, '{}'::uuid[]))))
     -- Already theirs through assigned_to alone.
     AND (TG_OP = 'INSERT' OR cardinality(array_remove(coalesce(OLD.assignee_ids, '{}'::uuid[]), NULL)) > 0 OR x IS DISTINCT FROM OLD.assigned_to)
     AND public.bw_is_band_member(v_band, x)
     -- Put back by Undo: they know about it.
     AND (TG_OP <> 'INSERT' OR NOT EXISTS (
       SELECT 1 FROM public.task_notice_known b WHERE b.task_id = NEW.id AND b.user_id = x AND b.removed_at > now() - interval '1 day'))
  ON CONFLICT (task_id, user_id) DO UPDATE SET queued_at = now();
  RETURN NEW;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_task_assignees_notify: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_task_assignees_notify() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_rehearsal_tasks_assignees_notify ON public.rehearsal_tasks;
CREATE TRIGGER bw_rehearsal_tasks_assignees_notify AFTER INSERT OR UPDATE OF assignee_ids, assigned_to ON public.rehearsal_tasks
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_task_assignees_notify();

-- Removed: whoever has it knows about it, unless they still wait to be told.
CREATE OR REPLACE FUNCTION public.bw_trg_task_removed_known()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_had uuid[] := array_remove(coalesce(OLD.assignee_ids, '{}'::uuid[]), NULL);
BEGIN
  IF cardinality(v_had) = 0 AND OLD.assigned_to IS NOT NULL THEN v_had := ARRAY[OLD.assigned_to]; END IF;
  INSERT INTO public.task_notice_known (task_id, user_id, event_id)
  SELECT OLD.id, u.id, e.id
    FROM auth.users u
    JOIN public.events e ON e.id = OLD.event_id -- gone with its event: nothing to put back
   WHERE u.id = ANY (v_had)
     AND NOT EXISTS (SELECT 1 FROM public.task_notice_queue w WHERE w.task_id = OLD.id AND w.user_id = u.id)
  ON CONFLICT (task_id, user_id) DO UPDATE SET removed_at = now();
  RETURN OLD;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_task_removed_known: %', SQLERRM;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_task_removed_known() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_rehearsal_tasks_removed_known ON public.rehearsal_tasks;
-- Before: its place in line goes with it.
CREATE TRIGGER bw_rehearsal_tasks_removed_known BEFORE DELETE ON public.rehearsal_tasks
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_task_removed_known();

-- 3 · One notice for all of them ----------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_task_notice_write(p_user uuid, p_band uuid, p_tasks uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids uuid[];
  v_titles text[];
  v_events uuid[];
  v_names text[];
  v_n integer;
  v_lang text;
  v_title text;
  v_body text;
BEGIN
  -- Looked at again now: still theirs, not done, theirs to see, on and not over.
  WITH t AS (
    SELECT k.id, k.title, k.created_at, e.id AS event_id, coalesce(btrim(e.title), '') AS event_title, coalesce(e.event_date, e.date) AS day
      FROM public.rehearsal_tasks k
      JOIN public.events e ON e.id = k.event_id
     WHERE k.id = ANY (p_tasks)
       AND e.band_id = p_band
       AND NOT coalesce(k.is_completed, false)
       AND (p_user = ANY (k.assignee_ids) OR (cardinality(array_remove(k.assignee_ids, NULL)) = 0 AND k.assigned_to = p_user))
       AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled')
       -- Over: only what was for after it ("Send the final invoice"), or is still ahead of its own day.
       AND ((NOT public.bw_b8_event_over(e) AND lower(coalesce(e.status::text, '')) <> 'completed')
            OR k.due_date >= (now() AT TIME ZONE public.bw_band_time_zone(e.band_id))::date
            OR (NOT coalesce(e.is_recurring, false) AND k.due_date > coalesce(e.event_date, e.date)))
       -- Told in the last day (taken off and given back): they know.
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.user_id = p_user AND n.type = 'task_assigned' AND n.created_at > now() - interval '1 day'
                          AND (n.data ->> 'task_id' = k.id::text OR n.data -> 'task_ids' ? k.id::text))
       AND public.bw_can_view_event(e.id, p_user)
       -- A member who said no has no page to open (the app closes it).
       AND (public.bw_is_band_admin(e.band_id, p_user)
            OR NOT EXISTS (SELECT 1 FROM public.event_members m WHERE m.event_id = e.id AND m.user_id = p_user AND m.status = 'declined'))
  ), ev AS (
    SELECT DISTINCT t.event_id, t.event_title, t.day FROM t
  )
  SELECT (SELECT array_agg(t.id ORDER BY t.day, t.event_id, t.created_at, t.id) FROM t),
         (SELECT array_agg(t.title ORDER BY t.day, t.event_id, t.created_at, t.id) FROM t),
         (SELECT array_agg(ev.event_id ORDER BY ev.day, ev.event_id) FROM ev),
         (SELECT array_agg(ev.event_title ORDER BY ev.day, ev.event_id) FROM ev)
    INTO v_ids, v_titles, v_events, v_names;
  v_n := coalesce(cardinality(v_ids), 0);
  IF v_n = 0 THEN RETURN 0; END IF;

  v_lang := public.bw_series_lang(p_user);
  v_title := CASE WHEN v_n = 1 THEN
    CASE v_lang WHEN 'it' THEN 'Una cosa da fare per te' WHEN 'es' THEN 'Una tarea para ti' WHEN 'fr' THEN 'Une tâche pour toi'
                WHEN 'de' THEN 'Eine Aufgabe für dich' WHEN 'pt' THEN 'Uma tarefa para você' ELSE 'A to-do for you' END
  ELSE v_n || ' ' ||
    CASE v_lang WHEN 'it' THEN 'cose da fare per te' WHEN 'es' THEN 'tareas para ti' WHEN 'fr' THEN 'tâches pour toi'
                WHEN 'de' THEN 'Aufgaben für dich' WHEN 'pt' THEN 'tarefas para você' ELSE 'to-dos for you' END
  END;
  -- One: the to-do · the event. Several on one event: the event: each of them.
  -- On several events: which events.
  v_body := CASE
    WHEN v_n = 1 THEN concat_ws(' · ', v_titles[1], nullif(v_names[1], ''))
    WHEN cardinality(v_events) = 1 THEN concat_ws(': ', nullif(v_names[1], ''), array_to_string(v_titles, ', '))
    ELSE coalesce(nullif(array_to_string(array_remove(v_names, ''), ', '), ''), array_to_string(v_titles, ', '))
  END;

  RETURN public.bw_notify(
    ARRAY[p_user], p_band, 'task_assigned', v_title, left(v_body, 300),
    jsonb_build_object('kind', 'task', 'task_id', v_ids[1], 'task_ids', to_jsonb(v_ids), 'count', v_n, 'task_title', left(v_titles[1], 200))
      || CASE WHEN cardinality(v_events) = 1 THEN jsonb_build_object('event_id', v_events[1], 'event_title', v_names[1]) ELSE '{}'::jsonb END,
    v_ids[1], 'task');
END;
$$;
REVOKE ALL ON FUNCTION public.bw_task_notice_write(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;

-- On a quote this person can't see yet: told once it is confirmed.
CREATE OR REPLACE FUNCTION public.bw_task_notice_waits(p_task uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rehearsal_tasks k JOIN public.events e ON e.id = k.event_id
     WHERE k.id = p_task
       AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled')
       AND public.bw_event_quote_private(e.id, e.status::text, e.event_type::text, e.quote_id)
       AND NOT public.bw_b8_event_over(e)
       AND public.bw_is_band_member(e.band_id, p_user)
       AND NOT public.bw_is_band_admin(e.band_id, p_user))
$$;
REVOKE ALL ON FUNCTION public.bw_task_notice_waits(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_task_notice_flush()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  g record;
  v_tasks uuid[];
  v_n integer := 0;
BEGIN
  -- pg_cron keeps a row per run, for ever: keep a day of this job's (as 174),
  -- looked at once an hour.
  IF extract(minute FROM now()) = 7 AND to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE $q$
      DELETE FROM cron.job_run_details
       WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'bw-task-notices')
         AND end_time < now() - interval '1 day'
    $q$;
  END IF;
  IF extract(minute FROM now()) = 7 THEN
    DELETE FROM public.task_notice_known WHERE removed_at < now() - interval '1 day';
  END IF;
  -- Almost every minute there is nothing: one look and out.
  IF NOT EXISTS (SELECT 1 FROM public.task_notice_queue) THEN RETURN 0; END IF;
  -- One run at a time: a second one leaves it to the first.
  IF NOT pg_try_advisory_xact_lock(hashtext('bw_task_notice_flush')) THEN RETURN 0; END IF;
  -- What waits for a quote is kept from being old news; one being saved right now, next time.
  UPDATE public.task_notice_queue w SET queued_at = now()
    FROM (SELECT q.task_id, q.user_id FROM public.task_notice_queue q
           WHERE q.queued_at < now() - interval '1 hour' AND public.bw_task_notice_waits(q.task_id, q.user_id)
             FOR UPDATE SKIP LOCKED) l
   WHERE w.task_id = l.task_id AND w.user_id = l.user_id;
  -- The job was off for a day: that is no news any more.
  DELETE FROM public.task_notice_queue WHERE queued_at < now() - interval '1 day';
  FOR g IN
    SELECT w.user_id, w.band_id FROM public.task_notice_queue w
     WHERE NOT public.bw_task_notice_waits(w.task_id, w.user_id)
     GROUP BY w.user_id, w.band_id
    HAVING max(w.queued_at) <= now() - interval '2 minutes' OR min(w.first_at) <= now() - interval '10 minutes'
     ORDER BY min(w.first_at)
     LIMIT 500
  LOOP
    BEGIN
      -- A to-do being saved right now is left for the next run, not waited for.
      WITH l AS (
        SELECT w.task_id FROM public.task_notice_queue w WHERE w.user_id = g.user_id AND w.band_id = g.band_id
           AND NOT public.bw_task_notice_waits(w.task_id, w.user_id) FOR UPDATE SKIP LOCKED
      ), d AS (
        DELETE FROM public.task_notice_queue w USING l WHERE w.task_id = l.task_id AND w.user_id = g.user_id RETURNING w.task_id)
      SELECT array_agg(d.task_id) INTO v_tasks FROM d;
      v_n := v_n + public.bw_task_notice_write(g.user_id, g.band_id, v_tasks);
    EXCEPTION WHEN others THEN
      -- Its rows are back in line (this block is undone): five tries, then given up.
      RAISE WARNING 'bw_task_notice_flush % %: %', g.user_id, g.band_id, SQLERRM;
      DELETE FROM public.task_notice_queue w WHERE w.user_id = g.user_id AND w.band_id = g.band_id AND w.attempts >= 4
         AND NOT public.bw_task_notice_waits(w.task_id, w.user_id);
      UPDATE public.task_notice_queue w SET attempts = w.attempts + 1 WHERE w.user_id = g.user_id AND w.band_id = g.band_id
         AND NOT public.bw_task_notice_waits(w.task_id, w.user_id);
    END;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_task_notice_flush() FROM PUBLIC, anon, authenticated;

-- 4 · Pushed ------------------------------------------------------------------
-- 301's body; the list gains 'task_assigned', and its push an 'event_' type.
CREATE OR REPLACE FUNCTION public.bw_trg_dispatch_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  -- b8 12-20 #286 #287: a poll locked in or cancelled is pushed.
  -- 308: the to-dos given to someone are pushed, one push for all.
DECLARE
  v_url text;
  v_secret text;
  v_push_pref text;
  v_data jsonb;
BEGIN
  -- Rows created by send-push itself were already pushed.
  IF coalesce(NEW.data->>'skip_push', 'false') = 'true' THEN RETURN NEW; END IF;

  IF NOT (
    NEW.type IN (
      'invite_received', 'event_invite', 'event_update', 'event_cancelled',
      'event_reminder', 'rehearsal_reminder', 'member_dropped_out',
      'rehearsal_poll', 'rehearsal_proposal',
      'quote_accepted', 'payment_due', 'payment_overdue', 'fee_changed',
      'chat_message', 'chat_mention', 'deputy_reply',
      'deputy_joined', 'deputy_request', 'deputy_gig_changed',
      'quote_viewed', 'quote_declined', 'quote_message',
      'song_suggestion', 'song_suggestion_reviewed',
      -- The setlist ready for offline (170).
      'live_pack_ready',
      -- A date on hold for a possible gig (178).
      'date_hold', 'date_hold_changed', 'date_hold_released',
      -- 301: a poll locked in, or gone while open.
      'rehearsal_poll_finalized', 'rehearsal_poll_cancelled',
      -- 308: to-dos given to you (one row for several).
      'task_assigned'
    )
    -- One summary after a setlist / song save (107); the per-row notes stay inbox-only.
    OR (NEW.type IN ('setlist_updated', 'song_updated') AND coalesce(NEW.data->>'kind', '') = 'summary')
    -- An admin declined your rehearsal proposal (123).
    OR (NEW.type = 'system' AND coalesce(NEW.data->>'kind', '') = 'proposal_declined')
    -- A rehearsal session ended: what to practise (133).
    OR (NEW.type = 'rehearsal_notes_added' AND coalesce(NEW.data->>'kind', '') = 'summary')
  ) THEN
    RETURN NEW;
  END IF;

  SELECT notification_preferences->>'push' INTO v_push_pref FROM public.profiles WHERE id = NEW.user_id;
  IF coalesce(v_push_pref, 'true') = 'false' THEN RETURN NEW; END IF;

  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'bw_project_url' LIMIT 1;
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'bw_push_dispatch_secret' LIMIT 1;
  IF v_url IS NULL OR v_secret IS NULL THEN RETURN NEW; END IF;

  IF NEW.type IN ('date_hold', 'date_hold_changed', 'date_hold_released') THEN
    v_data := (coalesce(NEW.data, '{}'::jsonb) - 'event_id' - 'eventId') || jsonb_build_object(
      'type', 'event_date_hold',
      'hold_type', NEW.type,
      'hold_event_id', NEW.data->>'event_id',
      'notification_id', NEW.id,
      'band_id', NEW.band_id
    );
  ELSIF NEW.type = 'task_assigned' AND nullif(NEW.data->>'event_id', '') IS NOT NULL THEN
    -- 308: the apps out before it open nothing for 'task_assigned', and the
    -- event for any type that starts with 'event_'.
    v_data := NEW.data || jsonb_build_object(
      'type', 'event_task_assigned',
      'notice_type', NEW.type,
      'notification_id', NEW.id,
      'band_id', NEW.band_id
    );
  ELSE
    v_data := coalesce(NEW.data, '{}'::jsonb) || jsonb_build_object(
      'type', NEW.type,
      'notification_id', NEW.id,
      'band_id', NEW.band_id
    );
  END IF;

  -- A push has little room: twenty of a long list are enough to say "several"
  -- (all are in the inbox row).
  IF NEW.type = 'task_assigned' AND jsonb_array_length(jsonb_path_query_array(v_data, '$.task_ids[*]')) > 20 THEN
    v_data := v_data || jsonb_build_object('task_ids', jsonb_path_query_array(v_data, '$.task_ids[0 to 19]'));
  END IF;

  PERFORM net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bw-dispatch-secret', v_secret),
    body := jsonb_build_object(
      'user_id', NEW.user_id,
      'title', NEW.title,
      -- send-push requires a body; fall back to the title.
      'body', coalesce(nullif(NEW.body, ''), NEW.title),
      'create_in_app', false,
      'data', v_data
    ),
    timeout_milliseconds := 8000
  );
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_dispatch_push: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_dispatch_push() FROM PUBLIC, anon, authenticated;

DO $c$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING '308: pg_cron is missing, bw_task_notice_flush is not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule('bw-task-notices')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-task-notices');
  PERFORM cron.schedule('bw-task-notices', '* * * * *', 'SELECT public.bw_task_notice_flush()');
END
$c$;

COMMIT;
