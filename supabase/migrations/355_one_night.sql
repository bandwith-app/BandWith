-- ============================================================================
-- 355: "I can't" on ONE date of a repeating rehearsal (a member's walk, C1)
-- ----------------------------------------------------------------------------
-- What was there: a repeating rehearsal is one event, and each person has one answer for all of it. "I can't" on Tuesday
-- took them off every Tuesday, for the band, for the reminders and for their phone's calendar.
--
-- Now a person on it can say no to one night and stay in for the others:
--   event_night_answers   (event, person, night, answer). The band's members read it; nobody writes it but
--   bw_answer_night       the person's own answer for one night: 'declined', or 'confirmed' to take it back. Who hadn't
--                         answered yet is in for the other dates (one step, one notice), if the series is still the one they saw. The admins hear it once, with
--                         that night's day, in their language. Safe to send twice; one said before the last is refused.
--
-- An answer is for a day at a time: a row counts while the rehearsal is on that day at that time. A date taken out, the
-- series ended or on another weekday, another time: it says nothing (258 asks everybody again), and says it again if the
-- date is put back. So it never points at another night. It goes when the person says no to all of it, is taken off the
-- lineup or leaves the band (the nights gone by stay, for the numbers). A repeat turned off: a no to the date left is
-- their answer. "Only this date" on the same day at the same time: the no goes with it; on another, they are asked.
--
-- Read where the next night is counted: the day-before reminder (301), Remind (350), "download the setlist" (170, 339),
-- free days (261), the phone's calendar and "Add to calendar" (233, 354: the night is out of the series), member numbers
-- (339). A sub is never asked for a rehearsal by itself, so there is no request for one night.
-- An answer for all the dates (all_dates in the app's notice) says so in the admins' notice in the other five languages too.
--
-- The apps out before it know one answer for all the dates, and keep giving that one. Lines change in the live bodies of
-- thirteen functions (whatever wrote them last), with their rights; one table, two triggers on event_members, one on events.
-- No column, no other grant. Idempotent. Needs 195, 261, 269, 288, 301, 339, 350 and 354. Any of them run again alone:
-- run 355 again.
--
-- To take it off (an app that has it goes back to one answer for all the dates; what was said for one night is lost):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   f record;
--   r record;
--   v_was text;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_355_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_355_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_355_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 355: % is not as 355 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_event_member_one_night ON public.event_members;
-- DROP TRIGGER IF EXISTS bw_event_member_one_night_gone ON public.event_members;
-- DROP TRIGGER IF EXISTS bw_event_zz_one_night ON public.events;
-- DROP FUNCTION IF EXISTS public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid), public.bw_trg_event_member_one_night(), public.bw_trg_event_one_night(), public.bw_cant_on(uuid, uuid, date), public.bw_rule_without_cant(jsonb, uuid, uuid), public.bw_night_said_at(uuid, uuid, timestamptz), public.bw_night_text(text, text, jsonb), public.bw_355_lines();
-- DROP TABLE IF EXISTS public.event_night_answers;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/355_one_night.sql. Test: supabase/tests/one_night.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(x, ', ') INTO v_missing FROM unnest(ARRAY[
    'public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', 'public.bw_band_free_slots(uuid, date, date, time, time, integer, uuid)',
    'public.bw_answer_own_invite(uuid, text, date, text, boolean, uuid, uuid, timestamptz, boolean, timestamptz, uuid[], uuid, jsonb)',
    'public.bw_trg_app_notification_text()', 'public.bw_event_remind(uuid, date)', 'public.bw_keep_nights(public.events, uuid[], date[], date, date, date)',
    'public.bw_remind_day(uuid)', 'public.bw_354_lines()']) x
   WHERE to_regprocedure(x) IS NULL;
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '355 needs 195, 261, 269, 288, 301, 339, 350 and 354: % is missing', v_missing;
  END IF;
END
$guard$;

CREATE TABLE IF NOT EXISTS public.event_night_answers (
  event_id    uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  night       date NOT NULL,
  answer      text NOT NULL CHECK (answer IN ('declined', 'confirmed')),
  -- The rehearsal's time when it was said: at another time it is another question.
  start_time  time,
  -- When it was tapped (kept on a phone with no signal, that may be long before it got here).
  said_at     timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id, night)
);
CREATE INDEX IF NOT EXISTS idx_event_night_answers_user_id ON public.event_night_answers (user_id);
COMMENT ON TABLE public.event_night_answers IS 'A repeating rehearsal: a person''s answer for one of its nights, beside their one for all of it in event_members (355). A no counts while the rehearsal is on that day at start_time. Written by bw_answer_night, for oneself.';
ALTER TABLE public.event_night_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_night_answers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_night_answers TO authenticated;
-- Who reads the lineup reads it (178's rule for event_members).
DROP POLICY IF EXISTS event_night_answers_select ON public.event_night_answers;
CREATE POLICY event_night_answers_select ON public.event_night_answers
  FOR SELECT TO authenticated
  USING ((user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id)) OR public.bw_can_view_event(event_id));

-- An answer shows at once on the others' screens, as the lineup's do.
DO $pub$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'event_night_answers') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.event_night_answers;
  END IF;
END
$pub$;

-- They can't make it that night: said for that day, at the time it is on.
CREATE OR REPLACE FUNCTION public.bw_cant_on(p_event uuid, p_user uuid, p_night date)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT EXISTS (
    SELECT 1 FROM public.event_night_answers a JOIN public.events e ON e.id = a.event_id
     WHERE a.event_id = p_event AND a.user_id = p_user AND a.night = p_night AND a.answer = 'declined'
       AND e.is_recurring AND a.start_time IS NOT DISTINCT FROM coalesce(e.start_time, e."time")::time);
$f$;

-- The series as this person has it: without the nights they can't make.
CREATE OR REPLACE FUNCTION public.bw_rule_without_cant(p_rule jsonb, p_event uuid, p_user uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN jsonb_typeof(p_rule) = 'object' AND n.nights IS NOT NULL
              THEN p_rule || jsonb_build_object('skip_dates', (
                     SELECT jsonb_agg(DISTINCT d ORDER BY d)
                       FROM (SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_rule -> 'skip_dates') = 'array' THEN p_rule -> 'skip_dates' ELSE '[]'::jsonb END)
                             UNION SELECT unnest(n.nights)) AS x(d)))
              ELSE p_rule END
    FROM (SELECT array_agg(to_char(a.night, 'YYYY-MM-DD')) AS nights
            FROM public.event_night_answers a JOIN public.events e ON e.id = a.event_id
           WHERE a.event_id = p_event AND a.user_id = p_user AND a.answer = 'declined'
             AND a.start_time IS NOT DISTINCT FROM coalesce(e.start_time, e."time")::time) n;
$f$;

-- The calendar's entry is newer when an answer for a night is: added to what 354 writes.
CREATE OR REPLACE FUNCTION public.bw_night_said_at(p_event uuid, p_user uuid, p_updated timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN max(a.answered_at) > p_updated THEN jsonb_build_object('updated_at', max(a.answered_at)) ELSE '{}'::jsonb END
    FROM public.event_night_answers a WHERE a.event_id = p_event AND a.user_id = p_user;
$f$;

CREATE OR REPLACE FUNCTION public.bw_night_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $f$
DECLARE
  v text := (CASE p_key
    WHEN 'cant.title' THEN jsonb_build_object(
      'en', '{name} can’t make {when}', 'it', '{name} non ci sarà {when}', 'es', '{name} no puede el {when}',
      'fr', '{name} ne sera pas là {when}', 'de', '{name} kann am {when} nicht', 'pt', '{name} não pode ({when})')
    WHEN 'cant.body' THEN jsonb_build_object(
      'en', '{title}: only this date. {name} is in for the others.', 'it', '{title}: solo questa data. Alle altre {name} c’è.',
      'es', '{title}: solo esta fecha. En las demás, {name} sí está.', 'fr', '{title} : seulement cette date. Pour les autres, {name} est là.',
      'de', '{title}: nur dieser Termin. Bei den anderen ist {name} dabei.', 'pt', '{title}: só esta data. Nas outras, {name} vai.')
    -- They hadn't answered for the series, and it isn't the one they saw: nothing is said of the other dates but that.
    WHEN 'cant.open' THEN jsonb_build_object(
      'en', '{title}: only this date. {name} hasn’t answered for the others yet.', 'it', '{title}: solo questa data. Per le altre {name} non ha ancora risposto.',
      'es', '{title}: solo esta fecha. Para las demás, {name} aún no ha respondido.', 'fr', '{title} : seulement cette date. Pour les autres, {name} n’a pas encore répondu.',
      'de', '{title}: nur dieser Termin. Für die anderen hat {name} noch nicht geantwortet.', 'pt', '{title}: só esta data. Para as outras, {name} ainda não respondeu.')
    WHEN 'can.open' THEN jsonb_build_object(
      'en', '{title}: {name} hasn’t answered for the other dates yet.', 'it', '{title}: per le altre date {name} non ha ancora risposto.',
      'es', '{title}: para las demás fechas, {name} aún no ha respondido.', 'fr', '{title} : pour les autres dates, {name} n’a pas encore répondu.',
      'de', '{title}: Für die anderen Termine hat {name} noch nicht geantwortet.', 'pt', '{title}: para as outras datas, {name} ainda não respondeu.')
    WHEN 'can.title' THEN jsonb_build_object(
      'en', '{name} can make {when} after all', 'it', '{name} ci sarà anche {when}', 'es', '{name} sí puede el {when}',
      'fr', '{name} sera finalement là {when}', 'de', '{name} ist am {when} doch dabei', 'pt', '{name} pode sim ({when})')
    WHEN 'can.body' THEN jsonb_build_object(
      'en', '{title}: {name} is in for this date too.', 'it', '{title}: {name} c’è anche in questa data.', 'es', '{title}: {name} está también en esta fecha.',
      'fr', '{title} : {name} est là aussi à cette date.', 'de', '{title}: {name} ist auch bei diesem Termin dabei.', 'pt', '{title}: {name} vai também nesta data.')
    -- The app's own words (everyDate.ts): there they are not said twice.
    WHEN 'all_dates' THEN jsonb_build_object(
      'en', 'It repeats: this is for all its dates.', 'it', 'Si ripete: vale per tutte le sue date.', 'es', 'Se repite: vale para todas sus fechas.', 'fr', 'Ça se répète : c’est valable pour toutes ses dates.', 'de', 'Wiederholt sich: Das gilt für alle Termine.', 'pt', 'Repete-se: vale para todas as datas.')
  END) ->> CASE WHEN p_lang IN ('it', 'es', 'fr', 'de', 'pt') THEN p_lang ELSE 'en' END;
  k text;
  w text;
BEGIN
  FOR k, w IN SELECT * FROM jsonb_each_text(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(w, ''));
  END LOOP;
  RETURN v;
END;
$f$;

-- The person's own answer for one night. `p_answer`: 'declined', or 'confirmed' to take it back. `p_start`: the time on
-- screen. `p_said_at`: when it was tapped. `p_series`, `p_request`: for the answer to all its dates, when they had none
-- (269's own words for them): `series_open` says it wasn't taken, and they are still asked. result: saved, unchanged, moved, past, cancelled, stale, not_on_event, other_user.
CREATE OR REPLACE FUNCTION public.bw_answer_night(
  p_event uuid, p_night date, p_answer text, p_start text DEFAULT NULL, p_check_start boolean DEFAULT true,
  p_said_at timestamptz DEFAULT NULL, p_series jsonb DEFAULT NULL, p_request uuid DEFAULT NULL, p_user uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_uid uuid := auth.uid();
  v_answer text := lower(btrim(coalesce(p_answer, '')));
  v_start text := CASE WHEN nullif(btrim(coalesce(p_start, '')), '') IS NULL THEN NULL ELSE to_char(btrim(p_start)::time, 'HH24:MI') END;
  v_said timestamptz := least(coalesce(p_said_at, now()), now());
  v_status text;
  v_was text;
  v_open boolean;
  v_name text;
  v_lang text;
  v_vars jsonb;
  v_to uuid;
  e record;
  o record;
  r jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  IF p_user IS NOT NULL AND p_user IS DISTINCT FROM v_uid THEN RETURN jsonb_build_object('result', 'other_user'); END IF;
  IF v_answer NOT IN ('declined', 'confirmed') THEN RAISE EXCEPTION 'Unknown answer: %', p_answer USING ERRCODE = '22023'; END IF;

  -- As it is now, held until the answer is written (as 269): a change made meanwhile waits for it, or went first.
  SELECT ev.id, ev.band_id, ev.title, ev.event_type::text AS kind, coalesce(ev.event_date, ev.date) AS day, coalesce(ev.start_time, ev."time")::time AS start,
         public.bw_event_status_cancelled(ev.status::text) AS cancelled,
         coalesce(ev.is_recurring, false) AND jsonb_typeof(ev.recurrence_rule) = 'object' AND lower(coalesce(ev.event_type::text, '')) = 'rehearsal' AS repeats,
         ev.recurrence_rule AS rule
    INTO e FROM events ev WHERE ev.id = p_event FOR SHARE;
  IF NOT FOUND OR e.band_id IS NULL OR NOT public.bw_is_band_member(e.band_id, v_uid) OR public.bw_event_quote_hidden(p_event, v_uid) THEN
    RETURN jsonb_build_object('result', 'not_on_event');
  END IF;
  SELECT lower(btrim(coalesce(em.status::text, 'pending'))) INTO v_status FROM event_members em WHERE em.event_id = p_event AND em.user_id = v_uid FOR UPDATE;
  -- Off all of it already: there is no one night to say no to.
  IF NOT FOUND OR v_status IN ('declined', 'dropped_out', 'removed') THEN RETURN jsonb_build_object('result', 'not_on_event'); END IF;
  IF e.cancelled THEN RETURN jsonb_build_object('result', 'cancelled'); END IF;
  IF NOT e.repeats OR NOT coalesce(public.bw_calendar_is_occurrence(e.rule, e.day, p_night), false)
     OR (coalesce(p_check_start, true) AND to_char(e.start, 'HH24:MI') IS DISTINCT FROM v_start) THEN
    RETURN jsonb_build_object('result', 'moved');
  END IF;
  IF p_night < public.bw_sub_email_today(e.band_id) THEN RETURN jsonb_build_object('result', 'past'); END IF;

  SELECT a.answer, a.said_at, a.start_time IS NOT DISTINCT FROM e.start AS same INTO o
    FROM event_night_answers a WHERE a.event_id = p_event AND a.user_id = v_uid AND a.night = p_night FOR UPDATE;
  IF FOUND AND o.said_at > v_said THEN
    RETURN jsonb_build_object('result', CASE WHEN o.same AND o.answer = v_answer THEN 'unchanged' ELSE 'stale' END, 'answer', o.answer);
  END IF;
  v_was := CASE WHEN o.answer = 'declined' AND o.same THEN 'declined' ELSE 'confirmed' END;
  -- "Only this date": in for the others, if they hadn't said yet. Not over a series that isn't the one they saw.
  IF v_answer = 'declined' AND v_status <> 'confirmed' THEN
    r := public.bw_answer_own_invite(p_event => p_event, p_status => 'confirmed', p_day => p_night, p_start => p_start, p_check_start => p_check_start, p_request => p_request, p_series => p_series);
  END IF;
  v_open := v_status <> 'confirmed' AND coalesce(r ->> 'result', '') NOT IN ('saved', 'unchanged');
  INSERT INTO event_night_answers AS a (event_id, user_id, night, answer, start_time, said_at)
  VALUES (p_event, v_uid, p_night, v_answer, e.start, v_said)
  ON CONFLICT (event_id, user_id, night) DO UPDATE SET answer = excluded.answer, start_time = excluded.start_time, said_at = excluded.said_at, answered_at = now();
  IF v_was = v_answer THEN RETURN jsonb_build_object('result', 'unchanged', 'answer', v_answer, 'series_open', v_open, 'member', r -> 'member'); END IF;

  -- One notice to each admin, about that night. One that fails never blocks the answer.
  BEGIN
    v_name := public.bw_display_name(v_uid);
    FOREACH v_to IN ARRAY public.bw_active_band_member_ids(e.band_id, true) LOOP
      CONTINUE WHEN v_to = v_uid;
      v_lang := public.bw_series_lang(v_to);
      v_vars := jsonb_build_object('name', v_name, 'when', public.bw_series_date(p_night, v_lang), 'title', coalesce(nullif(btrim(e.title), ''), public.bw_server_text('rehearsal', v_lang), 'Rehearsal'));
      PERFORM public.bw_notify(ARRAY[v_to], e.band_id, CASE WHEN v_answer = 'declined' THEN 'member_dropped_out' ELSE 'event_confirmed' END,
        public.bw_night_text(CASE WHEN v_answer = 'declined' THEN 'cant.title' ELSE 'can.title' END, v_lang, v_vars),
        public.bw_night_text(CASE WHEN v_answer = 'declined' THEN 'cant.' ELSE 'can.' END || CASE WHEN v_open THEN 'open' ELSE 'body' END, v_lang, v_vars),
        jsonb_build_object('kind', 'one_night', 'answer', v_answer, 'event_id', p_event, 'event_title', e.title, 'event_type', 'rehearsal',
                           'event_date', p_night, 'occurrence_date', p_night, 'member_name', v_name, 'member_user_id', v_uid),
        p_event, 'event');
    END LOOP;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_answer_night notice: %', SQLERRM;
  END;
  RETURN jsonb_build_object('result', 'saved', 'answer', v_answer, 'series_open', v_open, 'member', r -> 'member');
END;
$f$;

-- No to all of it, taken off, out of the band: nothing is left to say of one night. The ones gone by stay (339's numbers).
CREATE OR REPLACE FUNCTION public.bw_trg_event_member_one_night()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
BEGIN
  DELETE FROM public.event_night_answers a USING public.events e
   WHERE a.event_id = OLD.event_id AND a.user_id = OLD.user_id AND e.id = a.event_id
     AND a.night >= public.bw_sub_email_today(e.band_id);
  RETURN NULL;
END;
$f$;
DROP TRIGGER IF EXISTS bw_event_member_one_night ON public.event_members;
DROP TRIGGER IF EXISTS bw_event_member_one_night_gone ON public.event_members;
CREATE TRIGGER bw_event_member_one_night AFTER UPDATE OF status ON public.event_members
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND lower(btrim(coalesce(NEW.status::text, ''))) IN ('declined', 'dropped_out', 'removed'))
  EXECUTE FUNCTION public.bw_trg_event_member_one_night();
CREATE TRIGGER bw_event_member_one_night_gone AFTER DELETE ON public.event_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_member_one_night();

-- The repeat turned off: one date is left, and who can't make that one can't make it.
CREATE OR REPLACE FUNCTION public.bw_trg_event_one_night()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
BEGIN
  UPDATE public.event_members em SET status = 'declined', responded_at = clock_timestamp()
    FROM public.event_night_answers a
   WHERE a.event_id = NEW.id AND em.event_id = NEW.id AND em.user_id = a.user_id AND a.answer = 'declined'
     AND a.night = coalesce(NEW.event_date, NEW.date) AND a.start_time IS NOT DISTINCT FROM coalesce(NEW.start_time, NEW."time")::time
     AND a.night >= public.bw_sub_email_today(NEW.band_id)
     AND lower(btrim(coalesce(em.status::text, ''))) IN ('confirmed', 'pending', 'invited', 'maybe', '');
  DELETE FROM public.event_night_answers a WHERE a.event_id = NEW.id AND a.night >= public.bw_sub_email_today(NEW.band_id);
  RETURN NULL;
END;
$f$;
DROP TRIGGER IF EXISTS bw_event_zz_one_night ON public.events;
CREATE TRIGGER bw_event_zz_one_night AFTER UPDATE OF is_recurring, recurrence_rule ON public.events
  FOR EACH ROW WHEN (OLD.is_recurring AND NEW.band_id IS NOT NULL AND NOT (coalesce(NEW.is_recurring, false) AND NEW.recurrence_rule IS NOT NULL))
  EXECUTE FUNCTION public.bw_trg_event_one_night();

REVOKE ALL ON FUNCTION public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid), public.bw_trg_event_member_one_night(), public.bw_trg_event_one_night(), public.bw_cant_on(uuid, uuid, date), public.bw_rule_without_cant(jsonb, uuid, uuid), public.bw_night_said_at(uuid, uuid, timestamptz), public.bw_night_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid) TO authenticated;

-- ── the lines in the functions that count the next night ──────────────────
CREATE OR REPLACE FUNCTION public.bw_355_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- The day before: not to who can't make that night.
    ('public.bw_event_remind(uuid, date)', $a$     AND public.bw_is_band_member(e.band_id, em.user_id);
$a$,
     $b$     AND public.bw_is_band_member(e.band_id, em.user_id)
     AND NOT public.bw_cant_on(p_event, em.user_id, p_day); -- 355
$b$),
    -- Remind: an answer for the next night is not missing.
    ('public.bw_unanswered(text, uuid)', $a$     AND public.bw_is_band_member(e.band_id, em.user_id);
$a$,
     $b$     AND public.bw_is_band_member(e.band_id, em.user_id)
     AND NOT public.bw_cant_on(p_id, em.user_id, public.bw_remind_day(p_id)); -- 355
$b$),
    -- The setlist offline for the next night: not offered, not downloaded by itself, no admin's Remind.
    ('public.bw_live_pack_invite_sweep(uuid)', $a$     WHERE public.bw_is_event_participant(w.event_id, m.u)
$a$,
     $b$     WHERE public.bw_is_event_participant(w.event_id, m.u)
       AND NOT public.bw_cant_on(w.event_id, m.u, w.event_date) -- 355
$b$),
    ('public.bw_live_pack_refresh_targets(uuid)', $a$     AND ((coalesce(p.live_pack_auto, false) AND public.bw_live_pack_on())
$a$,
     $b$     AND ((coalesce(p.live_pack_auto, false) AND public.bw_live_pack_on())
           AND NOT public.bw_cant_on(e.id, m.u, public.bw_remind_day(e.id)) -- 355
$b$),
    ('public.bw_live_pack_remind(uuid, uuid)', $a$  IF p_user_id = auth.uid() OR NOT public.bw_live_pack_can_hold(p_event_id, p_user_id) THEN RETURN false; END IF;
$a$,
     $b$  IF p_user_id = auth.uid() OR NOT public.bw_live_pack_can_hold(p_event_id, p_user_id) THEN RETURN false; END IF;
  IF public.bw_cant_on(p_event_id, p_user_id, w.event_date) THEN RETURN false; END IF; -- 355
$b$),
    -- Who's free that day: they are.
    ('public.bw_band_free_slots(uuid, date, date, time, time, integer, uuid)', $a$             AND em.user_id = m.user_id
             AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed')
$a$,
     $b$             AND em.user_id = m.user_id
             AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed')
             AND NOT public.bw_cant_on(e.id, m.user_id, coalesce(e.event_date, e.date)::date) -- 355
$b$),
    -- The phone's calendar, and "Add to calendar": the series without that night, and the entry newer.
    ('public.bw_member_calendar_feed(text)', $a$'recurrence', CASE WHEN e.is_recurring THEN e.recurrence_rule END,$a$,
     $b$'recurrence', CASE WHEN e.is_recurring THEN public.bw_rule_without_cant(e.recurrence_rule, e.id, v_uid) END, -- 355$b$),
    ('public.bw_member_calendar_feed(text)', $a$             ) ORDER BY coalesce(e.event_date, e.date))
$a$,
     $b$             ) || public.bw_night_said_at(e.id, v_uid, greatest(e.updated_at, em.responded_at)) ORDER BY coalesce(e.event_date, e.date))
$b$),
    ('public.bw_member_calendar_event(uuid, uuid)', $a$'recurrence', CASE WHEN e.is_recurring THEN e.recurrence_rule END,$a$,
     $b$'recurrence', CASE WHEN e.is_recurring THEN public.bw_rule_without_cant(e.recurrence_rule, e.id, p_uid) END, -- 355$b$),
    ('public.bw_member_calendar_event(uuid, uuid)', $a$         )
    FROM public.events e
$a$,
     $b$         ) || public.bw_night_said_at(e.id, p_uid, greatest(e.updated_at, em.responded_at))
    FROM public.events e
$b$),
    -- Member numbers: a night they said they couldn't make is not one of theirs, now and in what 339 keeps.
    ('public.bw_member_stats(uuid, date, date, date)', $a$    JOIN ev ON ev.id = em.event_id
$a$,
     $b$    JOIN ev all_ev ON all_ev.id = em.event_id
    -- 355: their own nights.
    CROSS JOIN LATERAL (
      SELECT all_ev.id, all_ev.event_date, all_ev.is_rehearsal, all_ev.ev_status,
             CASE WHEN all_ev.nights IS NOT NULL THEN ARRAY(
               SELECT n.night FROM unnest(all_ev.nights) AS n(night)
                WHERE NOT EXISTS (SELECT 1 FROM event_night_answers a WHERE a.event_id = em.event_id AND a.user_id = em.user_id AND a.night = n.night AND a.answer = 'declined')
                ORDER BY n.night) END AS nights
    ) ev
$b$),
    ('public.bw_keep_nights(public.events, uuid[], date[], date, date, date)', $a$                WHERE n.night >= coalesce(u.joined, n.night)
$a$,
     $b$                WHERE n.night >= coalesce(u.joined, n.night)
                  AND NOT EXISTS (SELECT 1 FROM public.event_night_answers a WHERE a.event_id = p_event.id AND a.user_id = u.id AND a.night = n.night AND a.answer = 'declined') -- 355
$b$),
    -- "Only this date" on the same day at the same time: a no for that night is their answer to it.
    ('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', $a$  SELECT v_id, em.user_id, em.status, em.fee, em.role, em.notes
$a$,
     $b$  SELECT v_id, em.user_id,
         CASE WHEN p_new_date = p_date AND coalesce(v_new.start_time, v_new."time") IS NOT DISTINCT FROM coalesce(v_ev.start_time, v_ev."time")
                   AND public.bw_cant_on(p_event_id, em.user_id, p_date) THEN 'declined' ELSE em.status END, -- 355
         em.fee, em.role, em.notes
$b$),
    -- An answer for all the dates says so in every language; one for a night has its own words.
    ('public.bw_trg_app_notification_text()', $a$  END CASE;

  NEW.title := left(coalesce(v_head, NEW.title), 255);
$a$,
     $b$  END CASE;

  IF NEW.type IN ('member_dropped_out', 'event_confirmed') AND d ->> 'all_dates' = 'true' THEN
    v_body := v_body || ' ' || public.bw_night_text('all_dates', v_lang); -- 355
  END IF;
  NEW.title := left(coalesce(v_head, NEW.title), 255);
$b$),
    ('public.bw_trg_server_notification_text()', $a$  IF v_lang IS NULL OR v_lang NOT IN ('it', 'es', 'fr', 'de', 'pt') THEN
$a$,
     $b$  IF v_lang IS NULL OR v_lang NOT IN ('it', 'es', 'fr', 'de', 'pt') OR d ->> 'kind' = 'one_night' THEN -- 355
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_355_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_355_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_355_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
        RAISE EXCEPTION '355: % is not as expected (%)', r.fn, r.was;
      END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
