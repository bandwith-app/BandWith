-- ============================================================================
-- 359: For the band, what who plays needs to know about a gig
-- ----------------------------------------------------------------------------
-- Review of 2.0, December 2026, points 5 and 6. A new gig asked for the client,
-- the fee and the guests, and nothing of what a musician asks first: how many
-- sets, what to wear, is there a meal, where to park, what is already there. It
-- went in the notes, or in the chat. Now it has its place in New gig and on the
-- gig's page, one part called "For the band".
--
--   events.set_count      how many sets. The length stays performance_minutes
--                         (247), all the sets together: 2 sets of 45 minutes are
--                         2 and 90, so an app that knows only the length still
--                         says it right.
--   events.meal_included  true: there is a meal. false: there isn't. NULL: not said.
--   events.meal_time, events.meal_place   when and where it is.
--   events.arrival_notes  parking and entrance.
--   events.on_site        what is already there: pa, drums, bass_amp, guitar_amp,
--                         keyboard, lights, and anything else in the band's words.
--
-- The dress code (dress_code), the guests (estimated_guests) and the notes are
-- the columns they always were.
--
-- Members may read them all (logistics, no money): 081 moved events to column
-- grants, so each new column gets its SELECT here. Writes go through the events
-- policies as they are; INSERT/UPDATE are table grants, unchanged.
--
-- A sub without an account read the notes on their link (298: "what to wear,
-- where to park"). What now has its own field goes there too, to the same people:
-- a sub who said yes or "not sure yet", while the request is open. One key more
-- (for_band) in the answer of bw_deputy_request_extras; older apps ignore it.
--
-- A gig that repeats every week (250): what New gig said for the band is kept on
-- the series (gig_series.for_band, no client reads it) and every night is made
-- with it, the ones added later too, as the times and the notes are. It goes in
-- the series' own call (p_series -> 'for_band'), so it is saved with the nights
-- or not at all.
--
-- It tells nobody anything: no notice is added, none changes.
-- Additive: no row changed. Idempotent. Needs 081, 247, 260, 298 (and 259's
-- bw_series_add_nights).
-- Run 253 or 298 again (they write the whole function): run 330, 337 and 359
-- again. Run 250, 259 or 260 again: run 359 again.
--
-- BEFORE the app that reads these columns: that app names them in every read of
-- a gig.
--
-- To take it off (what was written in the new fields is lost):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM public.bw_359_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 359: % is not as 359 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_359_lines();
-- ALTER TABLE public.events DROP COLUMN IF EXISTS set_count, DROP COLUMN IF EXISTS meal_included, DROP COLUMN IF EXISTS meal_time,
--   DROP COLUMN IF EXISTS meal_place, DROP COLUMN IF EXISTS arrival_notes, DROP COLUMN IF EXISTS on_site;
-- ALTER TABLE public.gig_series DROP COLUMN IF EXISTS for_band;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Test: supabase/tests/gig_for_the_band.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_deputy_request_extras(text)') IS NULL THEN
    RAISE EXCEPTION '359 needs 298 (bw_deputy_request_extras)';
  END IF;
  IF to_regprocedure('public.bw_create_gig_series(uuid, jsonb, jsonb, uuid)') IS NULL
     OR to_regprocedure('public.bw_series_add_nights(uuid, date[])') IS NULL THEN
    RAISE EXCEPTION '359 needs 260 (residencies)';
  END IF;
END
$guard$;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS set_count smallint;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS meal_included boolean;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS meal_time time;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS meal_place text;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS arrival_notes text;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS on_site text[];

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_set_count_check;
ALTER TABLE public.events ADD CONSTRAINT events_set_count_check CHECK (set_count IS NULL OR set_count BETWEEN 1 AND 20);
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_meal_place_check;
ALTER TABLE public.events ADD CONSTRAINT events_meal_place_check CHECK (meal_place IS NULL OR char_length(meal_place) <= 100);
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_arrival_notes_check;
ALTER TABLE public.events ADD CONSTRAINT events_arrival_notes_check CHECK (arrival_notes IS NULL OR char_length(arrival_notes) <= 300);
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_on_site_check;
ALTER TABLE public.events ADD CONSTRAINT events_on_site_check
  CHECK (on_site IS NULL OR (cardinality(on_site) BETWEEN 1 AND 12 AND pg_column_size(on_site) <= 2000));

COMMENT ON COLUMN public.events.set_count IS
  'How many sets the band plays (359). NULL: not said. performance_minutes (247) is all of them together.';
COMMENT ON COLUMN public.events.meal_included IS 'Is there a meal for the band (359). NULL: not said.';
COMMENT ON COLUMN public.events.meal_time IS 'When the band eats (359). Only with meal_included.';
COMMENT ON COLUMN public.events.meal_place IS 'Where the band eats (359). Only with meal_included.';
COMMENT ON COLUMN public.events.arrival_notes IS 'Parking and entrance, for who plays (359).';
COMMENT ON COLUMN public.events.on_site IS
  'What is already there (359): pa, drums, bass_amp, guitar_amp, keyboard, lights, or the band''s own words. NULL: not said.';

-- A residency's (250): written by bw_create_gig_series, read by bw_series_add_nights.
ALTER TABLE public.gig_series ADD COLUMN IF NOT EXISTS for_band jsonb;
COMMENT ON COLUMN public.gig_series.for_band IS
  'What New gig said for the band (359): every night of the series is made with it. NULL: nothing said.';

-- 081: members read events by column.
GRANT SELECT (set_count, meal_included, meal_time, meal_place, arrival_notes, on_site) ON public.events TO authenticated;

-- ── The sub's link and their Sub gigs; a residency's nights ─────────────────
CREATE OR REPLACE FUNCTION public.bw_359_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_deputy_request_extras(text)',
     $a$      SELECT left(nullif(btrim(e.notes), ''), 2000) FROM public.events e WHERE e.id = v_row.event_id));
$a$,
     $b$      SELECT left(nullif(btrim(e.notes), ''), 2000) FROM public.events e WHERE e.id = v_row.event_id));
    -- 359: what has its own field now.
    v_out := v_out || jsonb_build_object('for_band', (
      SELECT nullif(jsonb_strip_nulls(jsonb_build_object(
               'set_count', e.set_count, 'performance_minutes', e.performance_minutes,
               'dress_code', nullif(btrim(e.dress_code), ''),
               'meal_included', e.meal_included, 'meal_time', e.meal_time, 'meal_place', e.meal_place,
               'arrival_notes', e.arrival_notes, 'on_site', to_jsonb(e.on_site))), '{}'::jsonb)
        FROM public.events e WHERE e.id = v_row.event_id));
$b$),
    ('public.bw_create_gig_series(uuid,jsonb,jsonb,uuid)',
     $a$  v_ids := public.bw_series_add_nights(v_id, v_dates);
$a$,
     $b$  -- 359: what New gig said for the band, for every night.
  UPDATE gig_series SET for_band = nullif(p_series -> 'for_band', 'null'::jsonb) WHERE id = v_id;
  v_ids := public.bw_series_add_nights(v_id, v_dates);
$b$),
    -- In the night's own insert: no change of a gig to tell anyone about.
    ('public.bw_series_add_nights(uuid,date[])',
     $a$                        venue_address, venue_city, fee, price, currency, notes, series_id, created_by)
    SELECT s.band_id, s.title, 'gig', 'confirmed', d, s.start_time, s.end_time, s.venue_name, s.venue_name,
           s.venue_address, s.venue_city, coalesce(s.night_fee, 0), 0, coalesce(s.currency, 'USD'), s.notes, s.id, auth.uid()
$a$,
     $b$                        venue_address, venue_city, fee, price, currency, notes, series_id, created_by,
                        set_count, performance_minutes, dress_code, meal_included, meal_time, meal_place,
                        arrival_notes, on_site)
    SELECT s.band_id, s.title, 'gig', 'confirmed', d, s.start_time, s.end_time, s.venue_name, s.venue_name,
           s.venue_address, s.venue_city, coalesce(s.night_fee, 0), 0, coalesce(s.currency, 'USD'), s.notes, s.id, auth.uid(),
           (s.for_band ->> 'set_count')::smallint, (s.for_band ->> 'performance_minutes')::int, s.for_band ->> 'dress_code',
           (s.for_band ->> 'meal_included')::boolean, (s.for_band ->> 'meal_time')::time, s.for_band ->> 'meal_place',
           s.for_band ->> 'arrival_notes',
           CASE WHEN jsonb_typeof(s.for_band -> 'on_site') = 'array'
                THEN nullif(ARRAY(SELECT jsonb_array_elements_text(s.for_band -> 'on_site')), '{}') END
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_359_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_359_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '359: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
