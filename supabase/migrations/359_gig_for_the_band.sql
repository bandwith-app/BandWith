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
-- A change is told, quietly (a walk of 2.0, Dec 2026): one line in the inbox,
-- no sound and no phone notification, to who is on the lineup and to a sub with
-- an account who said yes or "not sure yet". It is the line 298 (#280) wrote for a new
-- name or new notes, now one for all of them: a newer change takes the place of
-- an unread one and says what that one said too. The trigger
-- bw_event_details_notice now calls bw_trg_event_band_notice; 298's function
-- stays, unused, for the undo. The subs' new name and notes were written by
-- bw_trg_deputy_gig_changed (298, feedback #280): that line took away an unread "Changed: dress
-- code". One writer now: that function no longer says them (its part is left as
-- it is, never reached, because 341 has a line in it). Never for a quote or a possible gig (178), a
-- canceled or past gig, or a residency's "all upcoming nights". Never the client.
--
-- Additive: no row changed. Idempotent. Needs 081, 247, 260, 298 (and 259's
-- bw_series_add_nights), 341 and 350.
-- One of those run again: 359 goes last, after what else it asks for. The whole
-- order for each is in docs/release-checklist.md, step 1, tried by
-- supabase/tests/run_again.pglite.mjs (253, then 359, stops: 298 goes between).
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
--   IF to_regprocedure('public.bw_359_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_359_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 359: % is not as 359 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_359_lines();
-- DROP TRIGGER IF EXISTS bw_event_details_notice ON public.events;
-- CREATE TRIGGER bw_event_details_notice
--   AFTER UPDATE OF title, notes ON public.events
--   FOR EACH ROW WHEN (NEW.title IS DISTINCT FROM OLD.title OR NEW.notes IS DISTINCT FROM OLD.notes)
--   EXECUTE FUNCTION public.bw_trg_event_details_notice();
-- DROP FUNCTION IF EXISTS public.bw_trg_event_band_notice(), public.bw_359_notice_words(text[], text);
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
  IF to_regprocedure('public.bw_trg_event_details_notice()') IS NULL
     OR to_regprocedure('public.bw_event_notice_day(date, boolean, jsonb, uuid)') IS NULL THEN
    RAISE EXCEPTION '359 needs 298 (the quiet inbox line) and 341';
  END IF;
  IF to_regprocedure('public.bw_trg_deputy_gig_changed()') IS NULL THEN
    RAISE EXCEPTION '359 needs 298 (bw_trg_deputy_gig_changed)';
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
-- What fits in a night's own fields, all of them full, and no more.
ALTER TABLE public.gig_series DROP CONSTRAINT IF EXISTS gig_series_for_band_check;
ALTER TABLE public.gig_series ADD CONSTRAINT gig_series_for_band_check
  CHECK (for_band IS NULL OR (jsonb_typeof(for_band) = 'object' AND pg_column_size(for_band) <= 5000));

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
$b$),
    -- 280's line for the subs is bw_trg_event_band_notice's: two writers, and the second took away what the first said.
    ('public.bw_trg_deputy_gig_changed()',
     $a$  IF NEW.title IS DISTINCT FROM OLD.title THEN v_details := array_append(v_details, 'title'::text); END IF;
  IF NEW.notes IS DISTINCT FROM OLD.notes AND nullif(btrim(coalesce(NEW.notes, '')), '') IS NOT NULL THEN
    v_details := array_append(v_details, 'notes'::text);
  END IF;
$a$,
     $b$  -- 359: a new name or new notes are told by bw_trg_event_band_notice, to the subs too. v_details stays empty here.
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

-- ── A change for the band, told quietly ─────────────────────────────────────
-- What changed, in the reader's language: the head and the line under it.
CREATE OR REPLACE FUNCTION public.bw_359_notice_words(p_what text[], p_lang text)
RETURNS TABLE (head text, list text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  WITH l AS (SELECT CASE p_lang WHEN 'it' THEN 2 WHEN 'es' THEN 3 WHEN 'fr' THEN 4 WHEN 'de' THEN 5 WHEN 'pt' THEN 6 ELSE 1 END AS n)
  SELECT
    (ARRAY['{title}: new details for the band', '{title}: novità per la band', '{title}: novedades para la banda',
           '{title} : du nouveau pour le groupe', '{title}: Neues für die Band', '{title}: novidades para a banda'])[l.n],
    (ARRAY['Changed: ', 'Cambiato: ', 'Cambios: ', 'Modifié : ', 'Geändert: ', 'Alterado: '])[l.n] || (
      SELECT string_agg(w.words[l.n], ', ' ORDER BY w.at)
        FROM (VALUES
          (1, 'title', ARRAY['name', 'nome', 'nombre', 'nom', 'Name', 'nome']),
          (2, 'sets', ARRAY['sets', 'set', 'pases', 'sets', 'Sets', 'sets']),
          (3, 'dress', ARRAY['dress code', 'dress code', 'vestimenta', 'tenue', 'Dresscode', 'traje']),
          (4, 'meal', ARRAY['meal', 'pasto', 'comida', 'repas', 'Essen', 'refeição']),
          (5, 'arrival', ARRAY['parking and entrance', 'parcheggio e ingresso', 'aparcamiento y entrada', 'parking et entrée', 'Parken und Eingang', 'estacionamento e entrada']),
          (6, 'there', ARRAY['what is already there', 'cosa c’è già sul posto', 'lo que ya está allí', 'ce qui est déjà sur place', 'was schon vor Ort ist', 'o que já está no local']),
          (7, 'notes', ARRAY['notes', 'note', 'notas', 'notes', 'Notizen', 'notas'])
        ) w(at, key, words)
       WHERE w.key = ANY (p_what))
    FROM l
$f$;
REVOKE ALL ON FUNCTION public.bw_359_notice_words(text[], text) FROM PUBLIC, anon, authenticated;

-- 298's bw_trg_event_details_notice (with 341's day) and what has its own field.
CREATE OR REPLACE FUNCTION public.bw_trg_event_band_notice()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- 359: a change of name, notes or anything for the band is one quiet inbox line.
DECLARE
  v_details text[] := '{}';
  v_band text[] := '{}';
  v_all text[];
  v_old jsonb;
  v_was jsonb;
  v_title_was text;
  v_title text;
  v_body text;
  v_key text;
  v_lang text;
  v_kind text;
  v_day date;
  v_actor uuid := auth.uid();
  r record;
BEGIN
  IF NEW.band_id IS NULL THEN RETURN NULL; END IF;
  IF NEW.title IS DISTINCT FROM OLD.title THEN v_details := array_append(v_details, 'title'::text); END IF;
  -- Notes taken away: nothing to read, nothing to tell.
  IF NEW.notes IS DISTINCT FROM OLD.notes AND nullif(btrim(coalesce(NEW.notes, '')), '') IS NOT NULL THEN
    v_details := array_append(v_details, 'notes'::text);
  END IF;
  -- The length alone is how long they play, not for the band's page; with sets said, it is each set's.
  IF NEW.set_count IS DISTINCT FROM OLD.set_count
     OR (coalesce(NEW.set_count, OLD.set_count) IS NOT NULL AND NEW.performance_minutes IS DISTINCT FROM OLD.performance_minutes) THEN
    v_band := array_append(v_band, 'sets'::text);
  END IF;
  IF nullif(btrim(NEW.dress_code), '') IS DISTINCT FROM nullif(btrim(OLD.dress_code), '') THEN v_band := array_append(v_band, 'dress'::text); END IF;
  IF (NEW.meal_included, NEW.meal_time, nullif(btrim(NEW.meal_place), ''))
     IS DISTINCT FROM (OLD.meal_included, OLD.meal_time, nullif(btrim(OLD.meal_place), '')) THEN
    v_band := array_append(v_band, 'meal'::text);
  END IF;
  IF nullif(btrim(NEW.arrival_notes), '') IS DISTINCT FROM nullif(btrim(OLD.arrival_notes), '') THEN v_band := array_append(v_band, 'arrival'::text); END IF;
  IF NEW.on_site IS DISTINCT FROM OLD.on_site THEN v_band := array_append(v_band, 'there'::text); END IF;
  -- The date, time or place moved in the same save: that notice says the name and the notes.
  IF public.bw_b8_event_mark(NEW.id::text) IS NOT NULL THEN v_details := '{}'; END IF;
  IF cardinality(v_details) = 0 AND cardinality(v_band) = 0 THEN RETURN NULL; END IF;
  -- A quote's are its admins' (178): not while it is one, nor in the save that confirms it.
  IF lower(coalesce(NEW.status::text, '')) IN ('draft', 'cancelled', 'canceled', 'completed')
     OR lower(coalesce(OLD.status::text, '')) IN ('draft')
     OR public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id)
     OR public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
    RETURN NULL;
  END IF;
  -- Past where the band is (at 9 PM in New York tonight is still to come).
  IF public.bw_b8_event_over(NEW) THEN RETURN NULL; END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.gig_series_bulk_marks m
                                            WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN
    RETURN NULL;
  END IF;
  v_kind := CASE WHEN lower(coalesce(NEW.event_type::text, '')) = 'rehearsal' THEN 'rehearsal' ELSE 'gig' END;
  v_day := public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id);

  -- The lineup, and the subs with an account who read it on their page (298's extras).
  FOR r IN
    SELECT u AS user_id, NULL::uuid AS request_id
      FROM unnest(public.bw_event_recipient_ids(NEW.id, NEW.band_id, false)) u
    UNION ALL
    SELECT d.user_id, q.id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
     WHERE q.event_id = NEW.id AND q.status IN ('available', 'maybe')
       AND NOT d.user_id = ANY (public.bw_event_recipient_ids(NEW.id, NEW.band_id, false))
  LOOP
    CONTINUE WHEN r.user_id IS NULL OR r.user_id IS NOT DISTINCT FROM v_actor;
    v_lang := public.bw_series_lang(r.user_id);
    -- One line per gig: what an unread one said is said again here (the app drops data.replaces from an open inbox).
    WITH gone AS (
      DELETE FROM public.notifications x
       WHERE x.user_id = r.user_id AND x.reference_id = coalesce(r.request_id, NEW.id)
         AND x.type = CASE WHEN r.request_id IS NULL THEN 'event_update' ELSE 'deputy_gig_changed' END
         AND x.data ->> 'kind' = 'details' AND NOT coalesce(x.read, false)
      RETURNING x.id, x.data)
    SELECT jsonb_agg(g.id), jsonb_agg(g.data) -> 0 INTO v_old, v_was FROM gone g;
    v_all := ARRAY(SELECT DISTINCT k FROM (SELECT unnest(v_details || v_band) AS k
                    UNION ALL SELECT jsonb_array_elements_text(coalesce(v_was -> 'details', '[]'::jsonb))) s);
    v_title_was := coalesce(v_was ->> 'title_was', CASE WHEN NEW.title IS DISTINCT FROM OLD.title THEN OLD.title END);
    IF v_all <@ ARRAY['title', 'notes'] THEN
      -- A name and notes alone: 280's words, as ever.
      v_key := CASE WHEN cardinality(v_all) = 2 THEN 'details.both.title'
                    WHEN v_all[1] = 'title' THEN 'details.name.title' ELSE 'details.notes.title' END;
      v_title := public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, '')));
      v_body := CASE WHEN 'notes' = ANY (v_all) THEN left(coalesce(NEW.notes, ''), 300)
                     ELSE public.bw_b8_text('details.name.body', v_lang, jsonb_build_object('old', v_title_was)) END;
    ELSE
      SELECT replace(w.head, '{title}', coalesce(NEW.title, '')), w.list INTO v_title, v_body
        FROM public.bw_359_notice_words(v_all, v_lang) w;
    END IF;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
    VALUES (r.user_id, CASE WHEN r.request_id IS NULL THEN NEW.band_id END,
      CASE WHEN r.request_id IS NULL THEN 'event_update' ELSE 'deputy_gig_changed' END, left(v_title, 250), NULL,
      CASE WHEN v_old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('replaces', v_old) END ||
      CASE WHEN r.request_id IS NULL THEN jsonb_build_object('event_id', NEW.id)
           ELSE jsonb_build_object('deputy_request_id', r.request_id,
                                   'band_name', (SELECT b.name FROM public.bands b WHERE b.id = NEW.band_id)) END ||
      CASE WHEN v_title_was IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('title_was', v_title_was) END ||
      jsonb_build_object('kind', 'details', 'event_title', NEW.title, 'event_type', v_kind, 'event_date', v_day,
                         'details', to_jsonb(v_all), 'skip_push', 'true', 'b8_title', left(v_title, 250), 'b8_body', v_body),
      false, coalesce(r.request_id, NEW.id), CASE WHEN r.request_id IS NULL THEN 'event' ELSE 'deputy_request' END);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_event_band_notice: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_band_notice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_details_notice ON public.events;
CREATE TRIGGER bw_event_details_notice
  AFTER UPDATE OF title, notes, set_count, performance_minutes, dress_code, meal_included, meal_time, meal_place, arrival_notes, on_site
  ON public.events
  FOR EACH ROW WHEN ((NEW.title, NEW.notes, NEW.set_count, NEW.performance_minutes, NEW.dress_code, NEW.meal_included, NEW.meal_time, NEW.meal_place, NEW.arrival_notes, NEW.on_site)
    IS DISTINCT FROM (OLD.title, OLD.notes, OLD.set_count, OLD.performance_minutes, OLD.dress_code, OLD.meal_included, OLD.meal_time, OLD.meal_place, OLD.arrival_notes, OLD.on_site))
  EXECUTE FUNCTION public.bw_trg_event_band_notice();

NOTIFY pgrst, 'reload schema';

COMMIT;
