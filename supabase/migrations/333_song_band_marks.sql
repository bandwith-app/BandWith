-- ============================================================================
-- 333: what a band writes on a song (Repertoire 2.0, block 9)
-- ----------------------------------------------------------------------------
-- songs.band_marks: the band's signs on the words ("Stop", "drums only"), what
-- it calls the four styles of the words on this song, its colors, its chord
-- shapes, and a copy of the signs that are on the chart's bars. One jsonb
-- object, read and written by the app (src/lib/songPage/bandMarks.ts); NULL =
-- nothing written. Each sign carries the words of its line, which line with
-- those words, its word and the line's number, so it is found again when the
-- lyrics change somewhere else, and is never shown on another word.
--
-- Who: whoever reads and writes the song (its table's own RLS): admins write a
-- band's song, everyone in the band reads it, a person writes their own.
--
-- Older installed apps read songs by the names they know and save only the
-- columns they changed: they show the song without its signs and can't erase
-- them. A chart written over by one of them gets its signs back from the copy.
--
-- Copies of a song (284 between bands, 326/327 to and from My songs) name their
-- columns: this one travels with the words it is written on. Only those two
-- lists change, in the live bodies. The members' offline copies: the silent
-- refresh (170/215) and "not ready any more" (235) name theirs too.
-- "Alex updated ..." (107) is unchanged: with only this changed it says that
-- the song was updated, with no field named.
--
-- Additive, idempotent, no row is written. Needs 215, 235, 284, 326: after
-- running one of them again, run this again, or copies silently lose the signs.
-- Before the app: without the column a song with signs could not be saved.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off (the signs on the words, the names, the colors and the shapes
-- go with it; words, chords, charts and the signs on their bars stay):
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
--      OR OLD.track_arrangement IS DISTINCT FROM NEW.track_arrangement)
--   EXECUTE FUNCTION public.bw_trg_live_pack_song();
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM (VALUES
--     ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement)$o$, $n$tempo_map, track_arrangement, band_marks)$n$),
--     ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement
-- $o$, $n$tempo_map, track_arrangement, band_marks
-- $n$),
--     ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement)$o$, $n$tempo_map, track_arrangement, band_marks)$n$),
--     ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement
-- $o$, $n$tempo_map, track_arrangement, band_marks
-- $n$),
--     ('public.bw_trg_live_pack_stale_song()', $o$'tempo_map', 'track_arrangement'$o$, $n$'tempo_map', 'track_arrangement', 'band_marks'$n$)
--   ) v(fn, old, new) LOOP
--     v_def := pg_get_functiondef(to_regprocedure(r.fn));
--     CONTINUE WHEN strpos(v_def, r.new) = 0 AND strpos(v_def, r.old) > 0;
--     IF v_def IS NULL OR strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION 'undo 333: the columns are not where they were in %', r.fn; END IF;
--     EXECUTE replace(v_def, r.new, r.old);
--   END LOOP;
-- END
-- $u$;
-- ALTER TABLE public.songs DROP COLUMN IF EXISTS band_marks;
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'track_arrangement')
     OR to_regprocedure('public.bw_trg_live_pack_song()') IS NULL
     OR to_regprocedure('public.bw_trg_live_pack_stale_song()') IS NULL
     OR to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)') IS NULL
     OR to_regprocedure('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)') IS NULL THEN
    RAISE EXCEPTION '333 needs 215, 235, 284 and 326 first';
  END IF;
END
$$;

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS band_marks jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_band_marks_shape' AND conrelid = 'public.songs'::regclass) THEN
    ALTER TABLE public.songs ADD CONSTRAINT songs_band_marks_shape
      CHECK (band_marks IS NULL OR (jsonb_typeof(band_marks) = 'object' AND octet_length(band_marks::text) <= 65536));
  END IF;
END
$$;

COMMENT ON COLUMN public.songs.band_marks IS 'The band''s signs, style names, colors and chord shapes on this song (333, src/lib/songPage/bandMarks.ts); NULL = none.';

GRANT SELECT (band_marks), INSERT (band_marks), UPDATE (band_marks) ON public.songs TO authenticated;

-- 215's silent refresh of the members' offline copies, with this column.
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
     OR OLD.band_marks IS DISTINCT FROM NEW.band_marks)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

-- The two copies of a song and 235's "not ready any more": one name more in each list, in the live bodies.
-- Run twice: nothing to do.
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement)$o$, $n$tempo_map, track_arrangement, band_marks)$n$),
    ('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)', $o$tempo_map, track_arrangement
$o$, $n$tempo_map, track_arrangement, band_marks
$n$),
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement)$o$, $n$tempo_map, track_arrangement, band_marks)$n$),
    ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)', $o$tempo_map, track_arrangement
$o$, $n$tempo_map, track_arrangement, band_marks
$n$),
    ('public.bw_trg_live_pack_stale_song()', $o$'tempo_map', 'track_arrangement'$o$, $n$'tempo_map', 'track_arrangement', 'band_marks'$n$)
  ) v(fn, old, new) LOOP
    v_def := pg_get_functiondef(to_regprocedure(r.fn));
    CONTINUE WHEN strpos(v_def, r.new) > 0;
    IF v_def IS NULL OR strpos(v_def, r.old) = 0 THEN RAISE EXCEPTION '333: the columns are not where they were in %', r.fn; END IF;
    EXECUTE replace(v_def, r.old, r.new);
  END LOOP;
END
$do$;

-- PostgREST sees the change at once.
NOTIFY pgrst, 'reload schema';

COMMIT;
