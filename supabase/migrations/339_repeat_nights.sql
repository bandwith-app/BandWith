-- ============================================================================
-- 339: a repeating rehearsal after its first night (App 2.0, Dec 26)
-- ----------------------------------------------------------------------------
-- A weekly rehearsal is one row of events, on its first date. The offline copies and the member numbers
-- read that date only: from the second night on nobody was asked to download the songs, no phone was
-- refreshed when they changed, and a year of Tuesdays counted as one rehearsal.
--
-- One rule, 292's bw_event_next_day (= the app's src/lib/recurrenceSkips.ts): weekly, every two weeks,
-- monthly, up to its end, the dates taken out left out.
--   1. bw_event_night_from: the first night on or after a day; null when none is left.
--      bw_event_nights: every night between two days.
--   2. Offline copies. The window (178) and the refresh (170) look at the next night; a changed setlist
--      makes the copies of any series still going "not ready" (235). An invitation keeps its night in
--      data.night: a night is told once, the next one again (the day-before reminder stays for the first
--      night and for what doesn't repeat, as today). A copy downloaded for a night that has passed isn't
--      ready for the next one (235's partial): the member is asked, and the phone reports its next save.
--      "Today" is the band's day (292's bw_sub_email_today), no longer the server's: at 8 PM in New York
--      the server is on tomorrow, and tonight's rehearsal would already be next week's.
--   3. Member numbers (223). One rehearsal for each night that happened in the period, from the day the
--      member joined the band to the day they left. A series not answered yet waits while it has nights
--      to come. Gigs, money, declined, and rehearsals that don't repeat: as before.
--
-- Six live functions get a line or two in the body they have now, so what other migrations put there
-- stays: same rights, same search_path. No table, column, row or grant changes, and older apps read the
-- same columns. Idempotent. Needs 170, 178, 182, 198, 216, 223, 235 and 292.
-- Run one of 170, 178, 198, 223 or 235 again: run 339 again.
--
-- To take it off:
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
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_339_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_339_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_339_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 339: % is not as 339 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_339_lines(), public.bw_event_nights(date, boolean, jsonb, date, date), public.bw_event_night_from(date, boolean, jsonb, date);
-- COMMIT;
-- @end
-- Check: supabase/checks/339_repeat_nights.sql. Test: supabase/tests/repeat_nights.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_event_next_day(date, boolean, jsonb, date)') IS NULL OR to_regprocedure('public.bw_sub_email_today(uuid)') IS NULL
     OR to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL OR to_regprocedure('public.bw_live_pack_on()') IS NULL
     OR to_regprocedure('public.bw_live_pack_mark_stale(uuid, uuid, uuid)') IS NULL OR to_regprocedure('public.bw_member_stats(uuid, date, date, date)') IS NULL THEN
    RAISE EXCEPTION '339 needs 198 (bw_live_pack_on), 216 (bw_band_time_zone), 223 (bw_member_stats), 235 (bw_live_pack_mark_stale) and 292 (bw_event_next_day, bw_sub_email_today)';
  END IF;
END
$guard$;

-- The first night on or after p_from. A first date that was taken out is no night (292 answers with it
-- while it is still ahead). Null: none left.
CREATE OR REPLACE FUNCTION public.bw_event_night_from(p_first date, p_repeats boolean, p_rule jsonb, p_from date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN x.night >= x.day THEN x.night END
    FROM (SELECT f.day, public.bw_event_next_day(p_first, p_repeats, p_rule, f.day) AS night
            FROM (SELECT CASE WHEN p_repeats AND p_first >= p_from AND jsonb_typeof(p_rule -> 'skip_dates') = 'array'
                               AND p_rule -> 'skip_dates' ? to_char(p_first, 'YYYY-MM-DD') THEN p_first + 1 ELSE p_from END AS day) f) x;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_night_from(date, boolean, jsonb, date) FROM PUBLIC, anon, authenticated;

-- Every night from p_from to p_to, both included, in order. 400 at most (a year of any rehearsal has
-- fewer): a made-up period of a thousand years can't keep the server busy.
CREATE OR REPLACE FUNCTION public.bw_event_nights(p_first date, p_repeats boolean, p_rule jsonb, p_from date, p_to date)
RETURNS date[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $f$
DECLARE
  v_nights date[] := '{}';
  v_night date := public.bw_event_night_from(p_first, p_repeats, p_rule, p_from);
BEGIN
  WHILE v_night <= p_to AND cardinality(v_nights) < 400 LOOP
    v_nights := v_nights || v_night;
    v_night := public.bw_event_night_from(p_first, p_repeats, p_rule, v_night + 1);
  END LOOP;
  RETURN v_nights;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_nights(date, boolean, jsonb, date, date) FROM PUBLIC, anon, authenticated;

-- What changes in the live functions, line by line. Kept, so the undo and the check read the same list.
CREATE OR REPLACE FUNCTION public.bw_339_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- The window: the next night, by the band's day.
    ('public.bw_live_pack_window_events(uuid)', $a$  SELECT e.id, e.band_id, coalesce(e.event_date, e.date),
$a$,
     $b$  SELECT e.id, e.band_id, n.night,
$b$),
    ('public.bw_live_pack_window_events(uuid)', $a$    FROM public.events e
   WHERE e.band_id IS NOT NULL
$a$,
     $b$    FROM public.events e
    -- 339: the next night of one that repeats.
    CROSS JOIN LATERAL (SELECT public.bw_sub_email_today(e.band_id) AS today) d
    CROSS JOIN LATERAL (SELECT public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, d.today) AS night) n
   WHERE e.band_id IS NOT NULL
$b$),
    -- The app offers "Remind" by the server's day: up to the later of the two, so it is never refused.
    ('public.bw_live_pack_window_events(uuid)', $a$     AND coalesce(e.event_date, e.date) BETWEEN current_date AND current_date + 7
$a$,
     $b$     AND (e.is_recurring OR coalesce(e.event_date, e.date) >= current_date - 1)
     AND n.night <= greatest(d.today, current_date) + 7
$b$),
    -- The refresh after a change: the same window.
    ('public.bw_live_pack_queue(uuid, uuid)', $a$    FROM public.events e
   WHERE e.band_id IS NOT NULL
$a$,
     $b$    FROM public.events e
    -- 339: the next night of one that repeats.
    CROSS JOIN LATERAL (SELECT public.bw_sub_email_today(e.band_id) AS today) d
    CROSS JOIN LATERAL (SELECT public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, d.today) AS night) n
   WHERE e.band_id IS NOT NULL
$b$),
    ('public.bw_live_pack_queue(uuid, uuid)', $a$     AND coalesce(e.event_date, e.date) BETWEEN current_date AND current_date + 7
$a$,
     $b$     AND (e.is_recurring OR coalesce(e.event_date, e.date) >= current_date - 1)
     AND n.night <= greatest(d.today, current_date) + 7
$b$),
    -- A copy of a changed setlist isn't ready while the series still has a night.
    ('public.bw_live_pack_mark_stale(uuid, uuid, uuid)', $a$          AND coalesce(e.event_date, e.date) >= current_date - 1
$a$,
     $b$          AND public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, current_date - 1) IS NOT NULL
$b$),
    -- The invitation says which night it is about.
    ('public.bw_live_pack_invite_row(uuid, uuid, uuid, date, boolean, text, int, text, int)', $a$      'event_id', p_event,
      'songs', p_songs,
$a$,
     $b$      'event_id', p_event,
      'night', to_char(p_date, 'YYYY-MM-DD'),
      'songs', p_songs,
$b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$  FOR r IN
    SELECT w.*, m.u, coalesce(pr.live_pack_auto, false) AS auto,
$a$,
     $b$  -- 339: a copy downloaded for a night that has passed isn't ready for the next one.
  UPDATE public.live_pack_status s
     SET partial = true
    FROM public.bw_live_pack_window_events(p_event_id) w
    JOIN public.events e ON e.id = w.event_id AND e.is_recurring
   WHERE s.event_id = w.event_id
     AND NOT s.partial
     AND public.bw_event_night_from(coalesce(e.event_date, e.date), true, e.recurrence_rule,
           (s.downloaded_at AT TIME ZONE public.bw_band_time_zone(w.band_id))::date) < w.event_date;
  FOR r IN
    SELECT w.*, m.u, coalesce(pr.live_pack_auto, false) AS auto,
           public.bw_sub_email_today(w.band_id) AS today,
           coalesce(e.is_recurring, false) AND w.event_date > coalesce(e.event_date, e.date) AS later_night,
$b$),
    -- One that repeats is told night by night. An invitation from before 339 has no night: it was the first one's.
    ('public.bw_live_pack_invite_sweep(uuid)', $a$ AND o.data ->> 'event_id' = w.event_id::text) AS sent,
$a$,
     $b$ AND o.data ->> 'event_id' = w.event_id::text
               AND (NOT coalesce(e.is_recurring, false) OR coalesce(o.data ->> 'night', to_char(coalesce(e.event_date, e.date), 'YYYY-MM-DD')) = to_char(w.event_date, 'YYYY-MM-DD'))) AS sent,
$b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$      FROM public.bw_live_pack_window_events(p_event_id) w
      CROSS JOIN LATERAL unnest($a$,
     $b$      FROM public.bw_live_pack_window_events(p_event_id) w
      JOIN public.events e ON e.id = w.event_id
      CROSS JOIN LATERAL unnest($b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$    ELSIF r.sent = 1 AND r.event_date = current_date + 1 AND $a$,
     $b$    ELSIF r.sent = 1 AND NOT r.later_night AND r.event_date = r.today + 1 AND $b$),
    -- Member numbers: a rehearsal that repeats brings its nights in the period.
    ('public.bw_member_stats(uuid, date, date, date)', $a$           lower(coalesce(e.status::text, '')) AS ev_status
    FROM events e
    WHERE e.band_id = p_band_id
      AND e.event_date BETWEEN p_from AND p_to
$a$,
     $b$           lower(coalesce(e.status::text, '')) AS ev_status,
           s.nights
    FROM events e
    -- 339: its nights in the period; null for a gig and for one that doesn't repeat.
    CROSS JOIN LATERAL (
      SELECT CASE WHEN e.is_recurring AND lower(coalesce(e.event_type::text, '')) = 'rehearsal'
                  THEN public.bw_event_nights(e.event_date, true, e.recurrence_rule, p_from, p_to) END AS nights
    ) s
    WHERE e.band_id = p_band_id
      AND CASE WHEN s.nights IS NULL THEN e.event_date BETWEEN p_from AND p_to ELSE cardinality(s.nights) > 0 END
$b$),
    -- What is still to answer: up to its last night in the period.
    ('public.bw_member_stats(uuid, date, date, date)', $a$           ev.event_date,
           ev.is_rehearsal,
$a$,
     $b$           coalesce(ev.nights[cardinality(ev.nights)], ev.event_date) AS event_date,
           ev.nights,
           ev.is_rehearsal,
$b$),
    ('public.bw_member_stats(uuid, date, date, date)', $a$         count(*) FILTER (WHERE r.is_rehearsal AND NOT r.cancelled AND r.answer = 'confirmed' AND r.event_date < p_today)::int AS rehearsals,
$a$,
     $b$         -- 339: the nights that happened while they were in the band.
         coalesce(sum(CASE WHEN r.nights IS NULL THEN (r.event_date < p_today)::int
                           ELSE (SELECT count(*)::int FROM unnest(r.nights) AS n(night)
                                  WHERE n.night < p_today
                                    AND n.night >= coalesce((bm.joined_at AT TIME ZONE public.bw_band_time_zone(p_band_id))::date, n.night)
                                    AND n.night <= coalesce((bm.left_at AT TIME ZONE public.bw_band_time_zone(p_band_id))::date, n.night)) END)
                  FILTER (WHERE r.is_rehearsal AND NOT r.cancelled AND r.answer = 'confirmed'), 0)::int AS rehearsals,
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_339_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  -- A function's lines go in together: one alone names what another brings.
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_339_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_339_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
        RAISE EXCEPTION '339: % is not as expected (%)', r.fn, r.was;
      END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

COMMIT;
