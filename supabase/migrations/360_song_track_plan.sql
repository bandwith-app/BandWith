-- ============================================================================
-- 360: Track, a song on its bars
-- ----------------------------------------------------------------------------
-- Review of 2.0, December 2026: the Track page. songs.track_plan holds what
-- the band says of a song: its tempo and where bar 1 is, its sections in bars,
-- the bar and the beat of every line, the key of the file, how loud the track
-- and the click are. One jsonb object, read and written by the app
-- (src/lib/track/plan.ts); NULL = never set. `file` is the audio it was made
-- on ('' with none): a plan of another file is shown as one to check, and
-- drives nothing.
--
-- The columns there were (tempo_map, first_downbeat_ms, line_timing) are still
-- written with it, by the app: an older app follows the song as before.
--
-- Who: whoever reads and writes the song (its table's own RLS).
-- The click the app makes comes with the paid plans: plan_limits is not filled here
-- (160), so its script needs one row more, free / click_track / 0. Without it every
-- plan has the click.
--
-- Copies of a song and the members' offline copies name their columns: this one
-- is added to those lists, in the live bodies, as 333 did for band_marks. A copy
-- to another band brings its own file: the plan of that recording names the new
-- one (284 does the same for the tempo map's key).
--
-- Additive, idempotent, no row of songs is written. Needs 333. After running 215,
-- 235, 284, 326 or 333 again, run this again.
-- Before the app: without the column a song with a Track page could not be saved.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off (the Track pages go; tempo, bar 1 and line times stay):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs;
-- CREATE TRIGGER bw_live_pack_song
--   AFTER UPDATE ON public.songs
--   FOR EACH ROW
--   WHEN (OLD.title IS DISTINCT FROM NEW.title
--      OR OLD.artist IS DISTINCT FROM NEW.artist
--      OR OLD.key IS DISTINCT FROM NEW.key
--      OR OLD.bpm IS DISTINCT FROM NEW.bpm
--      OR OLD.duration_seconds IS DISTINCT FROM NEW.duration_seconds
--      OR OLD.lyrics IS DISTINCT FROM NEW.lyrics
--      OR OLD.chord_chart IS DISTINCT FROM NEW.chord_chart
--      OR OLD.audio_url IS DISTINCT FROM NEW.audio_url
--      OR OLD.time_signature IS DISTINCT FROM NEW.time_signature
--      OR OLD.count_in_bars IS DISTINCT FROM NEW.count_in_bars
--      OR OLD.pickup_beats IS DISTINCT FROM NEW.pickup_beats
--      OR OLD.backing_track IS DISTINCT FROM NEW.backing_track
--      OR OLD.line_timing IS DISTINCT FROM NEW.line_timing
--      OR OLD.notes IS DISTINCT FROM NEW.notes
--      OR OLD.vocal_parts IS DISTINCT FROM NEW.vocal_parts
--      OR OLD.first_downbeat_ms IS DISTINCT FROM NEW.first_downbeat_ms
--      OR OLD.start_cue IS DISTINCT FROM NEW.start_cue
--      OR OLD.arrangement IS DISTINCT FROM NEW.arrangement
--      OR OLD.tempo_map IS DISTINCT FROM NEW.tempo_map
--      OR OLD.track_arrangement IS DISTINCT FROM NEW.track_arrangement
--      OR OLD.band_marks IS DISTINCT FROM NEW.band_marks)
--   EXECUTE FUNCTION public.bw_trg_live_pack_song();
-- DO $f$
-- DECLARE
--   v_def text := pg_get_functiondef(to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)'));
--   a int := strpos(v_def, '  -- 360: the plan of this recording');
--   b int := strpos(v_def, 'END IF; -- 360');
-- BEGIN
--   IF a > 0 AND b > a THEN EXECUTE left(v_def, a - 1) || substr(v_def, b + length(E'END IF; -- 360\n')); END IF;
-- END
-- $f$;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM (VALUES
--     ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement, band_marks)$o$, $n$tempo_map, track_arrangement, band_marks, track_plan)$n$),
--     ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement, band_marks
-- $o$, $n$tempo_map, track_arrangement, band_marks, track_plan
-- $n$),
--     ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement, band_marks)$o$, $n$tempo_map, track_arrangement, band_marks, track_plan)$n$),
--     ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement, band_marks
-- $o$, $n$tempo_map, track_arrangement, band_marks, track_plan
-- $n$),
--     ('public.bw_trg_live_pack_stale_song()', $o$'track_arrangement', 'band_marks'$o$, $n$'track_arrangement', 'band_marks', 'track_plan'$n$)
--   ) v(fn, old, new) LOOP
--     v_def := pg_get_functiondef(to_regprocedure(r.fn));
--     CONTINUE WHEN strpos(v_def, r.new) = 0 AND strpos(v_def, r.old) > 0;
--     IF v_def IS NULL OR strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION 'undo 360: the columns are not where they were in %', r.fn; END IF;
--     EXECUTE replace(v_def, r.new, r.old);
--   END LOOP;
-- END
-- $u$;
-- ALTER TABLE public.songs DROP COLUMN IF EXISTS track_plan;
-- COMMIT;
-- @end
-- Test: supabase/tests/song_track_plan.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'band_marks')
     OR to_regprocedure('public.bw_trg_live_pack_song()') IS NULL
     OR to_regprocedure('public.bw_trg_live_pack_stale_song()') IS NULL
     OR to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)') IS NULL
     OR to_regprocedure('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)') IS NULL THEN
    RAISE EXCEPTION '360 needs 215, 235, 284, 326 and 333 first';
  END IF;
END
$$;

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS track_plan jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_track_plan_shape' AND conrelid = 'public.songs'::regclass) THEN
    ALTER TABLE public.songs ADD CONSTRAINT songs_track_plan_shape
      CHECK (track_plan IS NULL OR (jsonb_typeof(track_plan) = 'object' AND octet_length(track_plan::text) <= 65536));
  END IF;
END
$$;

COMMENT ON COLUMN public.songs.track_plan IS 'The song on its bars: tempo, sections, lines, levels (360, src/lib/track/plan.ts); NULL = never set.';

GRANT SELECT (track_plan), INSERT (track_plan), UPDATE (track_plan) ON public.songs TO authenticated;

-- 333's silent refresh of the members' offline copies, with this column.
DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs;
CREATE TRIGGER bw_live_pack_song
  AFTER UPDATE ON public.songs
  FOR EACH ROW
  WHEN (OLD.title IS DISTINCT FROM NEW.title
     OR OLD.artist IS DISTINCT FROM NEW.artist
     OR OLD.key IS DISTINCT FROM NEW.key
     OR OLD.bpm IS DISTINCT FROM NEW.bpm
     OR OLD.duration_seconds IS DISTINCT FROM NEW.duration_seconds
     OR OLD.lyrics IS DISTINCT FROM NEW.lyrics
     OR OLD.chord_chart IS DISTINCT FROM NEW.chord_chart
     OR OLD.audio_url IS DISTINCT FROM NEW.audio_url
     OR OLD.time_signature IS DISTINCT FROM NEW.time_signature
     OR OLD.count_in_bars IS DISTINCT FROM NEW.count_in_bars
     OR OLD.pickup_beats IS DISTINCT FROM NEW.pickup_beats
     OR OLD.backing_track IS DISTINCT FROM NEW.backing_track
     OR OLD.line_timing IS DISTINCT FROM NEW.line_timing
     OR OLD.notes IS DISTINCT FROM NEW.notes
     OR OLD.vocal_parts IS DISTINCT FROM NEW.vocal_parts
     OR OLD.first_downbeat_ms IS DISTINCT FROM NEW.first_downbeat_ms
     OR OLD.start_cue IS DISTINCT FROM NEW.start_cue
     OR OLD.arrangement IS DISTINCT FROM NEW.arrangement
     OR OLD.tempo_map IS DISTINCT FROM NEW.tempo_map
     OR OLD.track_arrangement IS DISTINCT FROM NEW.track_arrangement
     OR OLD.band_marks IS DISTINCT FROM NEW.band_marks
     OR OLD.track_plan IS DISTINCT FROM NEW.track_plan)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

-- The two copies of a song and "not ready any more": one name more in each list, in the live bodies.
-- Run twice: nothing to do.
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement, band_marks)$o$, $n$tempo_map, track_arrangement, band_marks, track_plan)$n$),
    ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement, band_marks
$o$, $n$tempo_map, track_arrangement, band_marks, track_plan
$n$),
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement, band_marks)$o$, $n$tempo_map, track_arrangement, band_marks, track_plan)$n$),
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement, band_marks
$o$, $n$tempo_map, track_arrangement, band_marks, track_plan
$n$),
    ('public.bw_trg_live_pack_stale_song()', $o$'track_arrangement', 'band_marks'$o$, $n$'track_arrangement', 'band_marks', 'track_plan'$n$)
  ) v(fn, old, new) LOOP
    v_def := pg_get_functiondef(to_regprocedure(r.fn));
    CONTINUE WHEN strpos(v_def, r.new) > 0;
    IF v_def IS NULL OR strpos(v_def, r.old) = 0 THEN RAISE EXCEPTION '360: the columns are not where they were in %', r.fn; END IF;
    EXECUTE replace(v_def, r.old, r.new);
  END LOOP;
END
$do$;

-- Track's plan names its file: on a copy that brings the recording, the new one.
DO $do$
DECLARE
  v_def text := pg_get_functiondef(to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)'));
  v_at text := '  IF jsonb_typeof(v_row -> ''start_cue'' -> ''who'') = ''object''';
  v_add text := $line$  -- 360: the plan of this recording follows the file that was copied.
  IF p_audio_url IS NOT NULL AND v_row -> 'track_plan' ->> 'file' = v_src.audio_url THEN
    v_row := jsonb_set(v_row, '{track_plan,file}', to_jsonb(p_audio_url));
  END IF; -- 360
$line$;
BEGIN
  IF strpos(v_def, 'END IF; -- 360') > 0 THEN RETURN; END IF;
  IF strpos(v_def, v_at) = 0 THEN RAISE EXCEPTION '360: bw_copy_song_to_band is not as expected'; END IF;
  EXECUTE replace(v_def, v_at, v_add || v_at);
END
$do$;

-- PostgREST sees the change at once.
NOTIFY pgrst, 'reload schema';

COMMIT;
