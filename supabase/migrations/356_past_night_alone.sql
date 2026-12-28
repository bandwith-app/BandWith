-- ============================================================================
-- 356: one past night of a repeating rehearsal, changed on its own (2.0)
-- ----------------------------------------------------------------------------
-- The day after a rehearsal an admin opens it and writes the studio cost, or a note. On a weekly one that could only be
-- saved on "All dates": 195 refuses "Only this date" when the date is past, also when the date doesn't change.
--
-- Now a night gone by can leave its series on its own day (bw_move_rehearsal_date, p_new_date = p_date). Moving anything
-- to a past day is refused as before.
--   Nobody is told, nor asked again: the band's "updated" (195, 350) isn't sent for a night gone by. The others already
--   hold back there: 258's and 350's questions, 291's notices and the subs' emails (291, 292), 301's reminder, 178's offline copies.
--   What was of that night goes with it (bw_night_goes):
--     the answers     who had said yes for it is in, also who has said no since or is off the series (339's kept nights); with
--                     355, who had said "I can't" for that night is out. Nobody gains or loses a night played (223, 339).
--     the subs        those asked by that night (291 copies their request); who was asked later wasn't on it
--     the session, its songs and notes, the costs written on that day, "Add to calendar" and a notice about that night
--     the to-dos      the ones done, due by that night and after the night before. One still open stays on the series:
--                     on a night gone by the apps' to-do lists don't show it any more
--   The session, the notes, the costs and the links go also when it is changed later that same evening.
--
-- And on a night still to come: a cost or a note on it told its subs that it had moved, to the same day and time. Only a new
-- day, start or place is told them (the band's own notice does so since 350).
--
-- Additive: no table, no column, no grant, no row changed by itself. Lines in six live bodies: bw_move_rehearsal_date (195),
-- bw_trg_events_skip_notice (195, 323, 350), bw_trg_rehearsal_subs_changed (291, 350), bw_trg_event_dates_sub_email (298), and the two guards that hold a session (131, 196) and a note (132) on their event.
-- Old apps: they offer "This date" on a past one and got a refusal; now it is saved. An app that meets a server without 356
-- says "This date is past, so it can't be changed on its own".
-- Idempotent. Needs 131, 132, 195, 291, 298, 339 and 350. Run 131, 132, 195, 196, 291, 298 or 323 again: run 356 again.
-- With 355 (one night's answer) any order, on and off: they change other lines of bw_move_rehearsal_date.
--
-- To take it off (the nights already on their own stay so):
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
--   IF to_regprocedure('public.bw_356_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_356_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_356_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 356: % is not as 356 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_night_lineup(uuid, uuid, date), public.bw_night_goes(uuid, uuid, date), public.bw_356_lines();
-- COMMIT;
-- @end
-- Check: supabase/checks/356_past_night_alone.sql. Test: supabase/tests/past_night_alone.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(x, ', ') INTO v_missing FROM unnest(ARRAY[
    'public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', 'public.bw_trg_events_skip_notice()',
    'public.bw_trg_rehearsal_session_guard()', 'public.bw_trg_rehearsal_note_guard()', 'public.bw_sub_email_today(uuid)',
    'public.bw_trg_rehearsal_subs_changed()', 'public.bw_trg_event_dates_sub_email()', 'public.bw_nights_zone(uuid)', 'public.bw_event_nights(date, boolean, jsonb, date, date)', 'public.bw_350_lines()']) x
   WHERE to_regprocedure(x) IS NULL;
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '356 needs 131, 132, 195, 291, 298, 339 and 350: % is missing', v_missing;
  END IF;
END
$guard$;

-- Whose answer for that night isn't the one they give the series now: written first, so 195's copy leaves it.
CREATE OR REPLACE FUNCTION public.bw_night_lineup(p_series uuid, p_copy uuid, p_night date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
BEGIN
  IF p_night >= (SELECT public.bw_sub_email_today(e.band_id) FROM events e WHERE e.id = p_series) THEN RETURN; END IF;
  -- "I can't", for that night alone (355, where it is).
  IF to_regprocedure('public.bw_cant_on(uuid, uuid, date)') IS NOT NULL THEN
    EXECUTE 'INSERT INTO public.event_members (event_id, user_id, status, fee, role, notes)
             SELECT $2, em.user_id, ''declined'', em.fee, em.role, em.notes FROM public.event_members em
              WHERE em.event_id = $1 AND public.bw_cant_on($1, em.user_id, $3) ON CONFLICT DO NOTHING' USING p_series, p_copy, p_night;
  END IF;
  -- They had said yes, and it was played (339): in, whatever they said after.
  INSERT INTO event_members (event_id, user_id, status, fee, role, notes)
  SELECT p_copy, k.user_id, 'confirmed', em.fee, em.role, em.notes
    FROM event_member_nights k LEFT JOIN event_members em ON em.event_id = k.event_id AND em.user_id = k.user_id
   WHERE k.event_id = p_series AND p_night = ANY (k.nights)
  ON CONFLICT DO NOTHING;
END;
$f$;

-- What was of that night goes with it, once it is out of the series.
CREATE OR REPLACE FUNCTION public.bw_night_goes(p_series uuid, p_copy uuid, p_night date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_day text := to_char(p_night, 'YYYY-MM-DD');
  v_zone text;
  v_before date;
  e record;
BEGIN
  SELECT ev.band_id, ev.event_date AS first, ev.recurrence_rule - 'skip_dates' AS rule, p_night < public.bw_sub_email_today(ev.band_id) AS past
    INTO e FROM events ev WHERE ev.id = p_series;
  -- One going on now stays where the phones are writing it.
  IF NOT e.past AND EXISTS (SELECT 1 FROM rehearsal_sessions s WHERE s.event_id = p_series AND s.occurrence_date = p_night AND s.ended_at IS NULL) THEN RETURN; END IF;

  -- The session and its notes: their guards let them go to this one only.
  PERFORM set_config('bw.night_goes_to', p_copy::text, true);
  UPDATE rehearsal_sessions s SET event_id = p_copy WHERE s.event_id = p_series AND s.occurrence_date = p_night;
  UPDATE rehearsal_notes n SET event_id = p_copy WHERE n.event_id = p_series AND n.occurrence_date = p_night;
  PERFORM set_config('bw.night_goes_to', '', true);
  UPDATE transactions x SET event_id = p_copy WHERE x.event_id = p_series AND x.date = p_night;
  UPDATE calendar_event_links l SET event_id = p_copy WHERE l.event_id = p_series AND l.occurrence = p_night;
  UPDATE notifications n
     SET data = n.data || jsonb_build_object('event_id', p_copy), reference_id = CASE WHEN n.reference_id = p_series THEN p_copy ELSE n.reference_id END
   WHERE n.band_id = e.band_id AND n.data ->> 'event_id' = p_series::text AND n.data ->> 'occurrence_date' = v_day;
  IF NOT e.past THEN RETURN; END IF;

  -- The to-dos done for that night: due by it, after the one before (all the earlier ones, on the first).
  v_before := (SELECT max(d) FROM unnest(public.bw_event_nights(e.first, true, e.rule, p_night - 400, p_night - 1)) AS d);
  UPDATE rehearsal_tasks t SET event_id = p_copy WHERE t.event_id = p_series AND t.is_completed AND t.due_date <= p_night AND (v_before IS NULL OR t.due_date > v_before);

  -- A sub asked after it wasn't on it.
  v_zone := public.bw_nights_zone(e.band_id);
  DELETE FROM deputy_requests r
   WHERE r.event_id = p_copy AND NOT EXISTS (SELECT 1 FROM deputy_requests q
           WHERE q.event_id = p_series AND q.deputy_id = r.deputy_id AND (q.created_at AT TIME ZONE v_zone)::date <= p_night);

  -- 339: a yes given later, or by who wasn't in the band yet, doesn't count for that night here either.
  INSERT INTO event_member_nights (event_id, user_id, since)
  SELECT p_copy, em.user_id, p_night + 1
    FROM event_members em
    LEFT JOIN event_member_nights k ON k.event_id = p_series AND k.user_id = em.user_id
    LEFT JOIN band_members bm ON bm.band_id = e.band_id AND bm.user_id = em.user_id
   WHERE em.event_id = p_copy AND lower(btrim(em.status::text)) = 'confirmed' AND NOT coalesce(p_night = ANY (k.nights), false)
     AND (p_night < k.since OR p_night < (bm.joined_at AT TIME ZONE v_zone)::date OR p_night > (bm.left_at AT TIME ZONE v_zone)::date)
  ON CONFLICT DO NOTHING;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_night_lineup(uuid, uuid, date), public.bw_night_goes(uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- What changes in the live functions. Kept, so the undo and the check read the same lines.
CREATE OR REPLACE FUNCTION public.bw_356_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', $a$  IF p_new_date < v_today THEN
$a$, $b$  IF p_new_date < v_today AND p_new_date <> p_date THEN -- 356: a night gone by can be changed where it is
$b$),
    ('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', $a$  INSERT INTO public.events SELECT (v_new).*;
$a$, $b$  INSERT INTO public.events SELECT (v_new).*;
  IF p_new_date = p_date THEN PERFORM public.bw_night_lineup(p_event_id, v_id, p_date); END IF; -- 356
$b$),
    ('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', $a$  PERFORM set_config('bw.skip_moved_to', '', true);
$a$, $b$  PERFORM set_config('bw.skip_moved_to', '', true);
  IF p_new_date = p_date THEN PERFORM public.bw_night_goes(p_event_id, v_id, p_date); END IF; -- 356
$b$),
    ('public.bw_trg_events_skip_notice()', $a$        INTO v_new_ev FROM public.events WHERE id = v_moved::uuid;
$a$, $b$        INTO v_new_ev FROM public.events WHERE id = v_moved::uuid;
      CONTINUE WHEN v_new_ev.event_date < least(v_today, public.bw_sub_email_today(NEW.band_id)); -- 356: gone by
$b$),
    -- The same day, start and place: nothing a sub hears about.
    ('public.bw_trg_rehearsal_subs_changed()', $a$                  ORDER BY x LOOP
$a$, $b$                  ORDER BY x LOOP
      CONTINUE WHEN NOT v_restoring AND v_to ->> 'day' = v_day AND NOT (v_to ? 'place') AND v_to ->> 'time' IS NOT DISTINCT FROM left(coalesce(NEW.start_time, NEW.time)::text, 5); -- 356
$b$),
    ('public.bw_trg_event_dates_sub_email()', $a$      INTO v_to_day, v_to_start, v_to_place, v_usual FROM public.events e WHERE e.id = v_moved::uuid AND e.band_id = NEW.band_id;
$a$, $b$      INTO v_to_day, v_to_start, v_to_place, v_usual FROM public.events e WHERE e.id = v_moved::uuid AND e.band_id = NEW.band_id;
    IF to_char(v_to_day, 'YYYY-MM-DD') = ALL (v_days) AND v_to_place IS NOT DISTINCT FROM v_usual AND v_to_start IS NOT DISTINCT FROM coalesce(NEW.start_time, NEW."time")::time THEN RETURN NULL; END IF; -- 356
$b$),
    ('public.bw_trg_rehearsal_session_guard()', $a$    NEW.event_id := OLD.event_id;
$a$, $b$    IF NEW.event_id::text IS DISTINCT FROM current_setting('bw.night_goes_to', true) THEN NEW.event_id := OLD.event_id; END IF; -- 356
$b$),
    ('public.bw_trg_rehearsal_note_guard()', $a$    NEW.event_id := OLD.event_id;
$a$, $b$    IF NEW.event_id::text IS DISTINCT FROM current_setting('bw.night_goes_to', true) THEN NEW.event_id := OLD.event_id; END IF; -- 356
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_356_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_356_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_356_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
        RAISE EXCEPTION '356: % is not as expected (%)', r.fn, r.was;
      END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
