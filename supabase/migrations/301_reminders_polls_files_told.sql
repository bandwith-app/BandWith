-- ============================================================================
-- 301 · The day before, a poll's end, new band files (block 8 of the 12-20
-- plan, cases 283, 286, 287, 255 / 292).
--
-- 283  The day before a gig or a rehearsal (from 10 AM in the band's time
--      zone), everyone playing gets "Tomorrow: Rooftop Session · Load-in 6 PM
--      · Start 8 PM · The Roof, Brooklyn": the lineup (not who said no), the
--      subs who said yes (with an account: a push; without one: an email,
--      298's queue). Once per event and date (bw_event_reminders_sent); a
--      repeating rehearsal, for each of its dates. Every hour (pg_cron).
-- 286  A poll locked in ("Rehearsal confirmed") is pushed, not only an inbox
--      line (bw_trg_dispatch_push: 'rehearsal_poll_finalized'). Who voted for
--      that date is put on the lineup as going by the app (rehearsalPolls.ts).
-- 287  A poll deleted or cancelled while open: who voted, and who was asked
--      (had its notice), get "Poll cancelled" (pushed); its old notices go
--      (they opened a page that no longer exists).
-- 255 / 292  New band files: one inbox line for the band ("2 new band files"),
--      not one per file: files added within 30 minutes join the unread line.
--
-- Texts: 298's bw_b8_text, in the reader's language. Additive: two tables
-- (server only), new functions, four new triggers; redefines
-- bw_trg_dispatch_push (178's body plus two types). Safe to run more than once.
-- Needs 298 (bw_b8_text, bw_b8_time, bw_sub_email_enqueue), 178, 182
-- (bw_calendar_is_occurrence), 216 (bw_band_time_zone), 250, 255, pg_cron.
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_b8_text(text, text, jsonb)') IS NULL OR to_regprocedure('public.bw_sub_email_enqueue(uuid, text, text[], date, jsonb)') IS NULL THEN
    RAISE EXCEPTION '301 needs 298';
  END IF;
  IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL OR to_regprocedure('public.bw_calendar_is_occurrence(jsonb, date, date)') IS NULL THEN
    RAISE EXCEPTION '301 needs 216 (bw_band_time_zone) and 182 (bw_calendar_is_occurrence)';
  END IF;
END
$g$;

-- ── 1. 283: the day before ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.bw_event_reminders_sent (
  event_id uuid NOT NULL,
  day date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, day)
);
ALTER TABLE public.bw_event_reminders_sent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bw_event_reminders_sent FROM PUBLIC, anon, authenticated;

-- One event's reminder for p_day (tomorrow where the band is). Returns how
-- many people were told; 0 when it was sent already.
CREATE OR REPLACE FUNCTION public.bw_event_remind(p_event uuid, p_day date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  e record;
  v_kind text;
  v_ids uuid[];
  v_lang text;
  v_title text;
  v_body text;
  v_n integer := 0;
  u uuid;
  r record;
BEGIN
  SELECT ev.id, ev.band_id, coalesce(nullif(btrim(ev.title), ''), 'Gig') AS title, ev.event_type::text AS event_type,
         coalesce(ev.start_time, ev."time") AS start, ev.load_in_time,
         nullif(concat_ws(', ', nullif(btrim(coalesce(ev.venue_name, ev.venue)), ''), nullif(btrim(ev.venue_city), '')), '') AS place
    INTO e FROM public.events ev WHERE ev.id = p_event;
  IF NOT FOUND OR e.band_id IS NULL THEN RETURN 0; END IF;
  INSERT INTO public.bw_event_reminders_sent (event_id, day) VALUES (p_event, p_day) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_kind := CASE WHEN lower(coalesce(e.event_type, '')) = 'rehearsal' THEN 'rehearsal' ELSE 'gig' END;

  -- Who plays: the lineup but who said no; no lineup at all: the band.
  SELECT coalesce(array_agg(DISTINCT em.user_id), '{}'::uuid[]) INTO v_ids
    FROM public.event_members em
   WHERE em.event_id = p_event
     AND lower(btrim(coalesce(em.status::text, 'pending'))) NOT IN ('declined', 'dropped_out', 'removed')
     AND public.bw_is_band_member(e.band_id, em.user_id);
  IF cardinality(v_ids) = 0 AND NOT EXISTS (SELECT 1 FROM public.event_members WHERE event_id = p_event) THEN
    v_ids := public.bw_active_band_member_ids(e.band_id, false);
  END IF;

  FOREACH u IN ARRAY v_ids LOOP
    v_lang := public.bw_series_lang(u);
    v_title := left(public.bw_b8_text('remind.' || v_kind || '.title', v_lang, jsonb_build_object('title', e.title)), 250);
    v_body := concat_ws(' · ',
      CASE WHEN e.load_in_time IS NOT NULL THEN public.bw_b8_text('remind.loadin', v_lang, jsonb_build_object('t', public.bw_b8_time(e.load_in_time, v_lang))) END,
      CASE WHEN e.start IS NOT NULL THEN public.bw_b8_text('remind.start', v_lang, jsonb_build_object('t', public.bw_b8_time(e.start, v_lang))) END,
      e.place);
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
    VALUES (u, e.band_id, CASE WHEN v_kind = 'rehearsal' THEN 'rehearsal_reminder' ELSE 'event_reminder' END, v_title, v_body,
      jsonb_build_object('kind', 'day_before', 'event_id', p_event, 'event_title', e.title, 'event_type', v_kind,
                         'event_date', p_day, 'event_time', to_char(e.start, 'HH24:MI'),
                         'b8_title', v_title, 'b8_body', nullif(v_body, ''), 'tag', 'event-' || p_event),
      false, p_event, 'event');
    v_n := v_n + 1;
  END LOOP;

  -- The subs who said yes: a push with an account, an email without one.
  FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
            WHERE q.event_id = p_event AND q.status = 'available' LOOP
    IF r.user_id IS NULL THEN
      -- That date (a repeating event's request sits on the series).
      PERFORM public.bw_sub_email_enqueue(r.id, 'reminder', NULL, p_day);
    ELSE
      v_lang := public.bw_series_lang(r.user_id);
      v_title := left(public.bw_b8_text('remind.' || v_kind || '.title', v_lang, jsonb_build_object('title', e.title)), 250);
      v_body := concat_ws(' · ',
        CASE WHEN e.load_in_time IS NOT NULL THEN public.bw_b8_text('remind.loadin', v_lang, jsonb_build_object('t', public.bw_b8_time(e.load_in_time, v_lang))) END,
        CASE WHEN e.start IS NOT NULL THEN public.bw_b8_text('remind.start', v_lang, jsonb_build_object('t', public.bw_b8_time(e.start, v_lang))) END,
        e.place);
      INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
      VALUES (r.user_id, NULL, 'deputy_gig_changed', v_title, v_body,
        jsonb_build_object('kind', 'reminder', 'deputy_request_id', r.id, 'event_title', e.title, 'event_date', p_day,
                           'b8_title', v_title, 'b8_body', nullif(v_body, '')),
        false, r.id, 'deputy_request');
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_remind(uuid, date) FROM PUBLIC, anon, authenticated;

-- Every hour: the events whose date is tomorrow where their band is, from
-- 10 AM there. p_now: the clock (tests).
CREATE OR REPLACE FUNCTION public.bw_event_reminder_sweep(p_now timestamptz DEFAULT now())
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #283: the day before, from 10 AM where the band is.
DECLARE
  e record;
  v_local timestamp;
  v_tomorrow date;
  v_n integer := 0;
BEGIN
  FOR e IN
    SELECT ev.id, ev.band_id, coalesce(ev.event_date, ev.date) AS day, ev.is_recurring, ev.recurrence_rule,
           public.bw_band_time_zone(ev.band_id) AS tz
      FROM public.events ev
     WHERE ev.band_id IS NOT NULL
       AND lower(coalesce(ev.status::text, '')) NOT IN ('draft', 'cancelled', 'canceled', 'completed')
       AND NOT public.bw_event_quote_private(ev.id, ev.status::text, ev.event_type::text, ev.quote_id)
       AND ((coalesce(ev.is_recurring, false) AND jsonb_typeof(ev.recurrence_rule) = 'object'
             AND coalesce(ev.event_date, ev.date) <= (p_now AT TIME ZONE 'UTC')::date + 2)
            OR coalesce(ev.event_date, ev.date) BETWEEN (p_now AT TIME ZONE 'UTC')::date - 1 AND (p_now AT TIME ZONE 'UTC')::date + 2)
  LOOP
    BEGIN
      v_local := p_now AT TIME ZONE coalesce(e.tz, 'America/New_York');
      CONTINUE WHEN extract(hour FROM v_local) < 10;
      v_tomorrow := v_local::date + 1;
      IF coalesce(e.is_recurring, false) AND jsonb_typeof(e.recurrence_rule) = 'object' THEN
        CONTINUE WHEN NOT coalesce(public.bw_calendar_is_occurrence(e.recurrence_rule, e.day, v_tomorrow), false);
      ELSE
        CONTINUE WHEN e.day IS DISTINCT FROM v_tomorrow;
      END IF;
      v_n := v_n + public.bw_event_remind(e.id, v_tomorrow);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'bw_event_reminder_sweep %: %', e.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_n;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_reminder_sweep(timestamptz) FROM PUBLIC, anon, authenticated;

-- ── 2. 287: a poll that goes away while open ────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_poll_gone_notify(p_poll uuid, p_band uuid, p_title text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_actor uuid := auth.uid();
  v_name text;
  v_lang text;
  v_title text;
  v_gone jsonb;
  v_key text;
  v_n integer := 0;
  u uuid;
BEGIN
  SELECT nullif(btrim(p.full_name), '') INTO v_name FROM public.profiles p WHERE p.id = v_actor;
  -- A proposal never was a poll to vote on.
  v_key := CASE WHEN EXISTS (SELECT 1 FROM public.rehearsal_polls p WHERE p.id = p_poll AND p.status = 'proposed')
                THEN 'proposal.gone' ELSE 'poll.cancelled' END;
  FOR u IN
    SELECT DISTINCT x.u FROM (
      SELECT v.user_id AS u FROM public.rehearsal_poll_votes v WHERE v.poll_id = p_poll
      UNION
      -- Who made it, voted or not (the row is still there: BEFORE DELETE). Not
      -- when the server clears it for an account that goes (180): nobody
      -- cancelled it, and it may be their own.
      SELECT p.created_by FROM public.rehearsal_polls p WHERE p.id = p_poll AND v_actor IS NOT NULL
      UNION
      SELECT n.user_id FROM public.notifications n
       WHERE n.type IN ('rehearsal_poll', 'rehearsal_proposal') AND n.data ->> 'poll_id' = p_poll::text) x
     WHERE x.u IS NOT NULL AND x.u IS DISTINCT FROM v_actor AND public.bw_is_band_member(p_band, x.u)
  LOOP
    -- Its old notices go: they opened a poll that is no longer there.
    WITH d AS (
      DELETE FROM public.notifications n
       WHERE n.user_id = u AND n.type IN ('rehearsal_poll', 'rehearsal_proposal') AND n.data ->> 'poll_id' = p_poll::text
      RETURNING n.id)
    SELECT coalesce(jsonb_agg(d.id), '[]'::jsonb) INTO v_gone FROM d;
    v_lang := public.bw_series_lang(u);
    v_title := left(public.bw_b8_text(v_key || '.title', v_lang, jsonb_build_object('title', coalesce(nullif(btrim(p_title), ''), ''))), 250);
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
    VALUES (u, p_band, 'rehearsal_poll_cancelled', v_title, NULL,
      jsonb_build_object('kind', 'poll_cancelled', 'poll_id', p_poll, 'poll_title', p_title, 'replaces', v_gone,
                         'b8_title', v_title,
                         'b8_body', public.bw_b8_text(v_key || '.body', v_lang, jsonb_build_object(
                           'name', coalesce(v_name, public.bw_b8_text('someone', v_lang))))),
      false, p_poll, 'rehearsal_poll');
    v_n := v_n + 1;
  END LOOP;
  -- Whoever is left holding one (the one who cancelled it, a former
  -- member): it would open a poll that is gone.
  DELETE FROM public.notifications n
   WHERE n.type IN ('rehearsal_poll', 'rehearsal_proposal') AND n.data ->> 'poll_id' = p_poll::text;
  RETURN v_n;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_poll_gone_notify(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_poll_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #287: a poll gone while open tells who voted or was asked.
BEGIN
  -- Only a poll still open: a locked-in one became a rehearsal (its own notices).
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('proposed', 'polling') THEN
      PERFORM public.bw_poll_gone_notify(OLD.id, OLD.band_id, OLD.title);
    END IF;
    RETURN OLD;
  END IF;
  -- A proposal declined (proposed → cancelled) is the admins' answer to it,
  -- told by its own notice: only a poll that was open to votes.
  IF NEW.status = 'cancelled' AND OLD.status = 'polling' THEN
    PERFORM public.bw_poll_gone_notify(NEW.id, NEW.band_id, NEW.title);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_poll_gone: %', SQLERRM;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_poll_gone() FROM PUBLIC, anon, authenticated;

-- BEFORE DELETE: the votes are still there (they go by cascade after).
DROP TRIGGER IF EXISTS bw_rehearsal_poll_gone_delete ON public.rehearsal_polls;
CREATE TRIGGER bw_rehearsal_poll_gone_delete
  BEFORE DELETE ON public.rehearsal_polls
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_poll_gone();
DROP TRIGGER IF EXISTS bw_rehearsal_poll_gone_cancel ON public.rehearsal_polls;
CREATE TRIGGER bw_rehearsal_poll_gone_cancel
  AFTER UPDATE OF status ON public.rehearsal_polls
  FOR EACH ROW WHEN (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION public.bw_trg_poll_gone();

-- ── 3. 255 / 292: new band files, one line ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_band_file_added()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- b8 12-20 #292: new band files, one inbox line.
DECLARE
  v_actor uuid := coalesce(NEW.uploaded_by, auth.uid());
  v_band text;
  v_lang text;
  v_files jsonb;
  v_n integer;
  v_title text;
  v_names text;
  v_prev uuid;
  v_prev_data jsonb;
  u uuid;
BEGIN
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = NEW.band_id;
  FOREACH u IN ARRAY public.bw_active_band_member_ids(NEW.band_id, false) LOOP
    CONTINUE WHEN u IS NULL OR u IS NOT DISTINCT FROM v_actor;
    SELECT x.id, x.data INTO v_prev, v_prev_data FROM public.notifications x
     WHERE x.user_id = u AND x.band_id = NEW.band_id AND x.type = 'band_files_added'
       AND NOT coalesce(x.read, false) AND x.created_at > now() - interval '30 minutes'
     ORDER BY x.created_at DESC LIMIT 1;
    v_files := coalesce(CASE WHEN jsonb_typeof(v_prev_data -> 'files') = 'array' THEN v_prev_data -> 'files' END, '[]'::jsonb)
               || jsonb_build_array(jsonb_build_object('id', NEW.id, 'name', NEW.name));
    v_n := jsonb_array_length(v_files);
    v_lang := public.bw_series_lang(u);
    v_title := CASE WHEN v_n = 1 THEN public.bw_b8_text('files.one.title', v_lang)
                    ELSE public.bw_b8_text('files.many.title', v_lang, jsonb_build_object('n', v_n)) END;
    SELECT string_agg(f ->> 'name', ', ' ORDER BY o) INTO v_names
      FROM jsonb_array_elements(v_files) WITH ORDINALITY AS t(f, o);
    IF v_prev IS NOT NULL THEN
      DELETE FROM public.notifications WHERE id = v_prev;
    END IF;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
    VALUES (u, NEW.band_id, 'band_files_added', v_title, left(v_names, 300),
      jsonb_build_object('kind', 'band_files', 'band_name', v_band, 'files', v_files,
                         'replaces', CASE WHEN v_prev IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_prev) END,
                         'b8_title', v_title, 'b8_body', left(v_names, 300)),
      false, NEW.band_id, 'band_files');
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_band_file_added: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_band_file_added() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_band_files_added_notify ON public.band_files;
CREATE TRIGGER bw_band_files_added_notify
  AFTER INSERT ON public.band_files
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_file_added();

-- ── 4. 286, 287: pushed ─────────────────────────────────────────────────────
-- 178's body; the list gains 'rehearsal_poll_finalized' (a poll locked in)
-- and 'rehearsal_poll_cancelled'. 'band_files_added' stays inbox only.
CREATE OR REPLACE FUNCTION public.bw_trg_dispatch_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  -- b8 12-20 #286 #287: a poll locked in or cancelled is pushed.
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
      'rehearsal_poll_finalized', 'rehearsal_poll_cancelled'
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
  ELSE
    v_data := coalesce(NEW.data, '{}'::jsonb) || jsonb_build_object(
      'type', NEW.type,
      'notification_id', NEW.id,
      'band_id', NEW.band_id
    );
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

-- ── 5. Every hour: the day-before reminders ─────────────────────────────────
DO $c$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule('bw-event-reminders') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-event-reminders');
    PERFORM cron.schedule('bw-event-reminders', '5 * * * *', 'SELECT public.bw_event_reminder_sweep()');
  ELSE
    RAISE WARNING '301: pg_cron is missing, bw_event_reminder_sweep is not scheduled';
  END IF;
END
$c$;

COMMIT;
