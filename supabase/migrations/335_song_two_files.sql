-- ============================================================================
-- 335: a song's recording and its backing track, two files (Repertoire 2.0, block 13)
-- ----------------------------------------------------------------------------
-- audio_url stays what it is today: the file the band plays the song with, with its timings beside it
-- (tempo_map, first_downbeat_ms, track_arrangement, line_timing); backing_track says which one it is.
--   other_audio_url      the other one: the recording, when the song is played with a track; the track,
--                        when it is played by the band only
--   other_audio_timing   the other file's own timings: {tempo_map, first_downbeat_ms, track_arrangement,
--                        line_timing}
-- So Stage, the live packs and an app from before (1.1.0), which know audio_url only, always have the
-- file that is played on stage, with its own timings. A song with one file is as it was.
--
-- One trigger keeps the two in order, whoever writes:
--   - only backing_track is turned (1.1.0's switch): the files change places, timings too;
--   - audio_url goes and the other is there: the other one takes its place, and the band plays without
--     a track: nothing the band didn't choose starts on stage;
--   - a track is uploaded in its own folder (<band>/track/): with one file there and one not, the switch
--     says which is in front, so a save with every column as it was read turns them the right way too;
--   - a save that names as audio_url the file that is now the other one (someone read the song before
--     the files changed places): they change places back, neither is lost;
--   - each file's timings follow it. A file never seen before starts with none, but the lines' beats.
-- Read twice and sent twice, a turn is made once: the second save changes nothing.
--
-- No file goes unless someone chose to lose it. An app from before shows one file: on a song with two, its
-- new recording, or its removed one, would take away a file that person never saw. So a save sent by an
-- app that doesn't name other_audio_url, and leaves one of the two files nowhere, is refused whole (ab_bw_song_files_kept). An
-- app that knows both always names both. Refused as 42501, so 1.1.0 keeps what was typed and doesn't send it
-- again and again, with the words BW_FILE_IN_USE, so it says that the file is what can't be saved. A song
-- with one file is saved as always, and so is everything else on a song with two.
-- A timing goes to the file it was made on: tempo_map, track_arrangement and (from 2.0) line_timing carry
-- its key (audio), so one made before the files changed places lands beside the other one (ac_bw_song_timing_file).
--
-- 197's files: the other file is in use like the first (never swept, never deleted while linked), is
-- checked when linked, and is collected when the song lets it go. Same bucket and folders: the band's
-- storage count and account deletion have it already.
-- My songs (326): the band's other file plays linked too, never copied.
-- The members' offline copies carry audio_url: 170's and 235's triggers see it change. No change there.
--
-- Additive, idempotent: no row is changed. Needs 197, 203, 215, 326. Run 197 or 326 again: run 335 again.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off: it stops while any song has a second file, because without the column 197's sweep would
-- delete them all a week later. Each band has to choose first which one to keep:
-- SELECT band_id, id, title, audio_url, other_audio_url FROM songs WHERE other_audio_url IS NOT NULL;
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- LOCK TABLE public.songs IN SHARE ROW EXCLUSIVE MODE;
-- DO $u$
-- BEGIN
--   IF EXISTS (SELECT 1 FROM public.songs WHERE other_audio_url IS NOT NULL) THEN
--     RAISE EXCEPTION 'undo 335: some songs have two files, and the clean-up would delete the second one';
--   END IF;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS a_bw_song_files_named ON public.songs;
-- DROP TRIGGER IF EXISTS aa_bw_song_two_files ON public.songs;
-- DROP TRIGGER IF EXISTS ab_bw_song_files_kept ON public.songs;
-- DROP TRIGGER IF EXISTS ac_bw_song_timing_file ON public.songs;
-- DROP FUNCTION IF EXISTS public.bw_trg_song_files_named(), public.bw_trg_song_two_files(), public.bw_trg_song_files_kept(),
--   public.bw_trg_song_timing_file(), public.bw_song_audio_timing(public.songs), public.bw_song_audio_key(text);
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM public.bw_335_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 335: % is not as 335 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION public.bw_335_lines();
-- DROP TRIGGER songs_file_not_removed ON public.songs;
-- CREATE TRIGGER songs_file_not_removed BEFORE INSERT OR UPDATE OF audio_url, chart_url ON public.songs
--   FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_file_not_removed();
-- DROP TRIGGER songs_file_left ON public.songs;
-- CREATE TRIGGER songs_file_left AFTER DELETE OR UPDATE OF audio_url, chart_url ON public.songs
--   FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_file_left();
-- ALTER TABLE public.songs DROP COLUMN IF EXISTS other_audio_url, DROP COLUMN IF EXISTS other_audio_timing;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/335_song_two_files.sql. Test: supabase/tests/song_two_files.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public.bw_song_file_used_by_song(text)') IS NULL
     OR to_regprocedure('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'track_arrangement') THEN
    RAISE EXCEPTION '335 needs 197, 215 and 326 first';
  END IF;
END
$$;

ALTER TABLE public.songs
  ADD COLUMN IF NOT EXISTS other_audio_url text,
  ADD COLUMN IF NOT EXISTS other_audio_timing jsonb
    CHECK (other_audio_timing IS NULL OR (jsonb_typeof(other_audio_timing) = 'object' AND pg_column_size(other_audio_timing) <= 262144));
COMMENT ON COLUMN public.songs.other_audio_url IS 'The file the song is not played with (335): the recording when backing_track is true, else the backing track. Never alone: without audio_url it takes its place.';
COMMENT ON COLUMN public.songs.other_audio_timing IS 'other_audio_url''s own tempo_map, first_downbeat_ms, track_arrangement and line_timing (335).';
GRANT SELECT (other_audio_url, other_audio_timing), INSERT (other_audio_url, other_audio_timing), UPDATE (other_audio_url, other_audio_timing) ON public.songs TO authenticated;
CREATE INDEX IF NOT EXISTS songs_other_audio_ref_idx ON public.songs (other_audio_url) WHERE other_audio_url LIKE 'sb://song-files/%';

-- ── The two in order ────────────────────────────────────────────────────────
/** audio_url's timings, as other_audio_timing keeps them; null when there are none. */
CREATE OR REPLACE FUNCTION public.bw_song_audio_timing(s public.songs)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT nullif(jsonb_strip_nulls(jsonb_build_object('first_downbeat_ms', s.first_downbeat_ms))
           || CASE WHEN s.tempo_map IS NULL THEN '{}' ELSE jsonb_build_object('tempo_map', s.tempo_map) END
           || CASE WHEN s.track_arrangement IS NULL THEN '{}' ELSE jsonb_build_object('track_arrangement', s.track_arrangement) END
           || CASE WHEN s.line_timing IS NULL THEN '{}' ELSE jsonb_build_object('line_timing', s.line_timing) END, '{}'::jsonb);
$$;
REVOKE ALL ON FUNCTION public.bw_song_audio_timing(public.songs) FROM PUBLIC, anon, authenticated;

-- Named to run before the other BEFORE triggers of songs: they see the files where they end up.
CREATE OR REPLACE FUNCTION public.bw_trg_song_two_files()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_ref text;
  v_sent text;
  v_mine jsonb;
  v_took jsonb;
  v_turn boolean := false;
  v_tracks constant text := 'sb://song-files/%/track/%';
BEGIN
  NEW.audio_url := nullif(NEW.audio_url, '');
  NEW.other_audio_url := nullif(NEW.other_audio_url, '');
  v_sent := NEW.audio_url;

  -- Where the files go. Only the switch turned: the other one comes forward.
  IF TG_OP = 'UPDATE' AND NEW.other_audio_url IS NOT DISTINCT FROM OLD.other_audio_url
     AND NEW.audio_url IS NOT DISTINCT FROM OLD.audio_url AND NEW.backing_track IS DISTINCT FROM OLD.backing_track THEN
    v_turn := NEW.other_audio_url IS NOT NULL AND NEW.audio_url IS NOT NULL;
  ELSIF NEW.other_audio_url = NEW.audio_url THEN
    NEW.other_audio_url := CASE WHEN TG_OP = 'UPDATE' AND OLD.audio_url IS DISTINCT FROM NEW.audio_url THEN OLD.audio_url END;
  END IF;
  -- One in the tracks' folder and one not: the switch says which is in front, whatever a save sent back.
  IF NEW.audio_url LIKE v_tracks <> (NEW.other_audio_url LIKE v_tracks) THEN
    v_turn := NEW.audio_url LIKE v_tracks <> NEW.backing_track;
  END IF;
  IF v_turn THEN
    v_ref := NEW.audio_url;
    NEW.audio_url := NEW.other_audio_url;
    NEW.other_audio_url := v_ref;
  ELSIF NEW.audio_url IS NULL AND NEW.other_audio_url IS NOT NULL THEN
    v_turn := true;
    NEW.audio_url := NEW.other_audio_url;
    NEW.other_audio_url := NULL;
    -- The one the band played with is gone: nothing starts on stage in its place.
    IF TG_OP = 'UPDATE' THEN NEW.backing_track := false; END IF;
  END IF;
  IF v_turn AND TG_OP = 'INSERT' THEN
    v_mine := public.bw_song_audio_timing(NEW);
    v_took := coalesce(NEW.other_audio_timing, '{}');
    NEW.other_audio_timing := v_mine;
  END IF;

  -- Their timings go with them: the file that leaves takes the ones it had, whatever this save sent back.
  IF TG_OP = 'UPDATE' THEN
    v_mine := public.bw_song_audio_timing(OLD);
    IF NEW.audio_url IS DISTINCT FROM OLD.audio_url THEN
      IF NEW.audio_url = OLD.other_audio_url THEN
        v_took := coalesce(OLD.other_audio_timing, '{}');
      ELSIF NEW.other_audio_url = OLD.audio_url THEN
        v_took := '{}'; -- a new file: nothing was timed on it yet
      END IF;
    ELSIF v_sent IS DISTINCT FROM NEW.audio_url THEN
      v_took := coalesce(v_mine, '{}'); -- sent for the other file
    END IF;
    IF NEW.other_audio_url IS DISTINCT FROM OLD.other_audio_url THEN
      IF NEW.other_audio_url = OLD.audio_url THEN
        NEW.other_audio_timing := v_mine;
      ELSIF NEW.other_audio_timing IS NOT DISTINCT FROM OLD.other_audio_timing THEN
        NEW.other_audio_timing := NULL;
      END IF;
    END IF;
  END IF;
  IF v_took IS NOT NULL THEN
    NEW.tempo_map := nullif(v_took -> 'tempo_map', 'null');
    NEW.first_downbeat_ms := (v_took ->> 'first_downbeat_ms')::integer;
    NEW.track_arrangement := nullif(v_took -> 'track_arrangement', 'null');
    -- Its own lines, unless the words changed since: then the ones that belong to these words.
    IF jsonb_typeof(v_took -> 'line_timing') = 'object'
       AND (NEW.line_timing IS NULL OR v_took #> '{line_timing,hash}' IS NOT DISTINCT FROM NEW.line_timing -> 'hash') THEN
      NEW.line_timing := v_took -> 'line_timing';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_song_two_files() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS aa_bw_song_two_files ON public.songs;
CREATE TRIGGER aa_bw_song_two_files
  BEFORE INSERT OR UPDATE OF audio_url, other_audio_url, backing_track ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_two_files();

-- ── No file lost by an app that doesn't know there are two ──────────────────
-- Before the files are put in order: this save names the second one, so whoever sent it knows it is there.
CREATE OR REPLACE FUNCTION public.bw_trg_song_files_named()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
  PERFORM set_config('bw.song_files_named', OLD.id::text, true);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_song_files_named() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_bw_song_files_named ON public.songs;
CREATE TRIGGER a_bw_song_files_named
  BEFORE UPDATE OF other_audio_url ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_files_named();

-- After: as the person signed in (not SECURITY DEFINER), so what the server moves by itself (197's copies of a
-- suggestion's files) goes on.
CREATE OR REPLACE FUNCTION public.bw_trg_song_files_kept()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
DECLARE
  v_named boolean := coalesce(current_setting('bw.song_files_named', true), '') = OLD.id::text;
BEGIN
  PERFORM set_config('bw.song_files_named', '', true);
  IF NOT v_named AND current_user = 'authenticated' AND OLD.audio_url IS NOT NULL AND OLD.other_audio_url IS NOT NULL
     AND NOT (OLD.audio_url IN (coalesce(NEW.audio_url, ''), coalesce(NEW.other_audio_url, ''))
          AND OLD.other_audio_url IN (coalesce(NEW.audio_url, ''), coalesce(NEW.other_audio_url, ''))) THEN
    RAISE EXCEPTION 'BW_FILE_IN_USE: this song has a recording and a backing track (BW_SONG_TWO_FILES). Update BandWith to change one of them'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_song_files_kept() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS ab_bw_song_files_kept ON public.songs;
CREATE TRIGGER ab_bw_song_files_kept
  BEFORE UPDATE OF audio_url, other_audio_url, backing_track ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_files_kept();

-- ── A timing beside the file it was made on ─────────────────────────────────
/** The app's key of a file (tempoMap.ts audioKey: FNV-1a of its address), as tempo_map.audio has it. */
CREATE OR REPLACE FUNCTION public.bw_song_audio_key(p_url text)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path TO 'public'
AS $$
DECLARE
  h bigint := 2166136261;
  c text;
BEGIN
  FOREACH c IN ARRAY regexp_split_to_array(split_part(split_part(p_url, '?', 1), '#', 1), '') LOOP
    CONTINUE WHEN c = '';
    h := ((h # ascii(c)) * 16777619) & 4294967295;
  END LOOP;
  RETURN lpad(to_hex(h), 8, '0');
END;
$$;
REVOKE ALL ON FUNCTION public.bw_song_audio_key(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_song_timing_file()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_other text := public.bw_song_audio_key(NEW.other_audio_url);
  v_took jsonb := coalesce(NEW.other_audio_timing, '{}');
BEGIN
  IF v_other = public.bw_song_audio_key(NEW.audio_url) THEN RETURN NEW; END IF;
  -- Bar 1 is sent with the map, which says whose it is; and so are the lines placed again with them.
  IF NEW.tempo_map IS DISTINCT FROM OLD.tempo_map AND NEW.tempo_map ->> 'audio' = v_other THEN
    v_took := (v_took - 'first_downbeat_ms') || jsonb_build_object('tempo_map', NEW.tempo_map)
           || jsonb_strip_nulls(jsonb_build_object('first_downbeat_ms', NEW.first_downbeat_ms));
    NEW.tempo_map := OLD.tempo_map;
    NEW.first_downbeat_ms := OLD.first_downbeat_ms;
    IF NEW.line_timing IS DISTINCT FROM OLD.line_timing AND NEW.lyrics IS NOT DISTINCT FROM OLD.lyrics THEN
      v_took := v_took || jsonb_build_object('line_timing', NEW.line_timing);
      NEW.line_timing := OLD.line_timing;
    END IF;
  END IF;
  IF NEW.track_arrangement IS DISTINCT FROM OLD.track_arrangement AND NEW.track_arrangement ->> 'audio' = v_other THEN
    v_took := v_took || jsonb_build_object('track_arrangement', NEW.track_arrangement);
    NEW.track_arrangement := OLD.track_arrangement;
  END IF;
  IF NEW.line_timing IS DISTINCT FROM OLD.line_timing AND NEW.line_timing ->> 'audio' = v_other THEN
    v_took := v_took || jsonb_build_object('line_timing', NEW.line_timing);
    NEW.line_timing := OLD.line_timing;
  END IF;
  IF v_took <> coalesce(NEW.other_audio_timing, '{}') THEN NEW.other_audio_timing := v_took; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_song_timing_file() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS ac_bw_song_timing_file ON public.songs;
CREATE TRIGGER ac_bw_song_timing_file
  BEFORE UPDATE OF tempo_map, first_downbeat_ms, track_arrangement, line_timing ON public.songs
  FOR EACH ROW
  WHEN (NEW.other_audio_url IS NOT NULL AND NEW.other_audio_url IS NOT DISTINCT FROM OLD.other_audio_url AND NEW.audio_url IS NOT DISTINCT FROM OLD.audio_url)
  EXECUTE FUNCTION public.bw_trg_song_timing_file();

-- ── The lines that change in live functions ─────────────────────────────────
-- Kept as a function, so the undo reads the same list.
CREATE OR REPLACE FUNCTION public.bw_335_lines()
RETURNS TABLE (fn text, was text, now text) LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- 197: whose files are in use
    ('public.bw_song_file_adopted(text)',
     $a$(s.audio_url = 'sb://song-files/' || p_name OR s.chart_url$a$,
     $b$(s.audio_url = 'sb://song-files/' || p_name OR s.other_audio_url = 'sb://song-files/' || p_name OR s.chart_url$b$),
    ('public.bw_song_file_used_by_song(text)',
     $a$  SELECT EXISTS (SELECT 1 FROM public.songs s
                  WHERE s.audio_url LIKE$a$,
     $b$  SELECT EXISTS (SELECT 1 FROM public.songs s
                  WHERE s.other_audio_url LIKE 'sb://song-files/%' AND s.other_audio_url = public.bw_song_file_ref(p_path))
      OR EXISTS (SELECT 1 FROM public.songs s
                  WHERE s.audio_url LIKE$b$),
    ('public.bw_trg_song_file_not_removed()', 'ARRAY[NEW.audio_url, NEW.chart_url]', 'ARRAY[NEW.audio_url, NEW.other_audio_url, NEW.chart_url]'),
    ('public.bw_trg_song_file_not_removed()',
     '(v_ref IS NOT DISTINCT FROM OLD.audio_url OR v_ref',
     '(v_ref IS NOT DISTINCT FROM OLD.audio_url OR v_ref IS NOT DISTINCT FROM OLD.other_audio_url OR v_ref'),
    ('public.bw_trg_song_file_not_removed()', '(o.audio_url = v_ref OR o.chart_url = v_ref)', '(o.audio_url = v_ref OR o.other_audio_url = v_ref OR o.chart_url = v_ref)'),
    ('public.bw_trg_song_file_left()', 'ARRAY[OLD.audio_url, OLD.chart_url]', 'ARRAY[OLD.audio_url, OLD.other_audio_url, OLD.chart_url]'),
    ('public.bw_trg_song_file_left()',
     '(v_ref IS NOT DISTINCT FROM NEW.audio_url OR v_ref',
     '(v_ref IS NOT DISTINCT FROM NEW.audio_url OR v_ref IS NOT DISTINCT FROM NEW.other_audio_url OR v_ref'),
    -- 326: a copy keeps a link to the web, not a band's file; its timings wait for the linked one
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)',
     $a$'status', p_status, 'audio_url', v_audio,$a$,
     $b$'status', p_status, 'audio_url', v_audio,
    'other_audio_url', CASE WHEN p_src.other_audio_url LIKE 'sb://%' OR p_src.other_audio_url LIKE '%/storage/v1/object/%' THEN NULL ELSE p_src.other_audio_url END,
    'other_audio_timing', CASE WHEN p_track THEN p_src.other_audio_timing END,$b$),
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', 'INSERT INTO public.songs (id, band_id,', 'INSERT INTO public.songs (other_audio_url, other_audio_timing, id, band_id,'),
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', '  SELECT id, band_id, title,', '  SELECT other_audio_url, other_audio_timing, id, band_id, title,'),
    ('public.bw_my_song_links(uuid)',
     $a$jsonb_build_object('audio_url', s.audio_url, 'chart_url'$a$,
     $b$jsonb_build_object('audio_url', s.audio_url, 'other_audio_url', s.other_audio_url, 'backing_track', s.backing_track, 'chart_url'$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_335_lines() FROM PUBLIC, anon, authenticated;
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_335_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '335: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

DROP TRIGGER IF EXISTS songs_file_not_removed ON public.songs;
CREATE TRIGGER songs_file_not_removed
  BEFORE INSERT OR UPDATE OF audio_url, other_audio_url, chart_url ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_file_not_removed();
DROP TRIGGER IF EXISTS songs_file_left ON public.songs;
CREATE TRIGGER songs_file_left
  AFTER DELETE OR UPDATE OF audio_url, other_audio_url, chart_url ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_file_left();

NOTIFY pgrst, 'reload schema';

COMMIT;
