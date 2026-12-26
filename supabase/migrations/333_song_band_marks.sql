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
--
-- "Take their changes" in My songs (326) is the band's version of the song, so
-- it brings what the band wrote on it, once my words are the band's words. What
-- I wrote myself since stays; where both changed the same thing, the band's.
-- song_links.base and what the app is told of the band's song now carry
-- band_marks (bw_song_fields), to tell the two apart. It is no part to propose:
-- a proposal still doesn't carry them.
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
--     ('public.bw_trg_live_pack_stale_song()', $o$'tempo_map', 'track_arrangement'$o$, $n$'tempo_map', 'track_arrangement', 'band_marks'$n$),
--     ('public.bw_song_fields(public.songs)', $o$'notes', s.notes)$o$, $n$'notes', s.notes, 'band_marks', s.band_marks)$n$),
--     ('public.bw_take_band_song(uuid, uuid, text[], jsonb)', $o$  UPDATE song_links SET base = v_now,$o$, $n$  v_now := public.bw_take_band_marks(p_song_id, k.base, v_now, p_parts); UPDATE song_links SET base = v_now,$n$)
--   ) v(fn, old, new) LOOP
--     v_def := pg_get_functiondef(to_regprocedure(r.fn));
--     CONTINUE WHEN strpos(v_def, r.new) = 0 AND strpos(v_def, r.old) > 0;
--     IF v_def IS NULL OR strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION 'undo 333: the columns are not where they were in %', r.fn; END IF;
--     EXECUTE replace(v_def, r.new, r.old);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_take_band_marks(uuid, jsonb, jsonb, text[]), public.bw_merge_band_marks(jsonb, jsonb, jsonb, boolean, boolean),
--   public.bw_marks_by_word(jsonb), public.bw_merge_keys(jsonb, jsonb, jsonb);
-- UPDATE public.song_links SET base = base - 'band_marks' WHERE base ? 'band_marks';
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
     OR to_regprocedure('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)') IS NULL
     OR to_regprocedure('public.bw_take_band_song(uuid, uuid, text[], jsonb)') IS NULL THEN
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

-- ── The band's version of a song of mine (326) ──────────────────────────────
/** Key by key: what the band changed since p_base is the band's, the rest is mine (bandMarks.ts mergeMarks). */
CREATE OR REPLACE FUNCTION public.bw_merge_keys(p_base jsonb, p_mine jsonb, p_band jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_object_agg(x.k, x.v) FILTER (WHERE x.v IS NOT NULL), '{}')
    FROM (SELECT k, CASE WHEN p_band -> k IS NOT DISTINCT FROM p_base -> k THEN p_mine -> k ELSE p_band -> k END AS v
            FROM jsonb_object_keys(p_mine || p_band) k) x;
$$;

/** A list of signs by the word each is on; two that lost their word may share a name: each is its own. */
CREATE OR REPLACE FUNCTION public.bw_marks_by_word(p_list jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_object_agg(x.a || '#' || x.n, x.v), '{}')
    FROM (SELECT e.v, coalesce(e.v ->> 'a', '') AS a, row_number() OVER (PARTITION BY coalesce(e.v ->> 'a', '') ORDER BY e.o) AS n
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_list) = 'array' THEN p_list ELSE '[]' END) WITH ORDINALITY e(v, o)) x;
$$;

/** p_words, p_chart: mine are the band's now. A sign on a word goes with the words, the copy of a chart's signs with the chart. */
CREATE OR REPLACE FUNCTION public.bw_merge_band_marks(p_base jsonb, p_mine jsonb, p_band jsonb, p_words boolean, p_chart boolean)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  b jsonb := CASE WHEN jsonb_typeof(p_base) = 'object' THEN p_base ELSE '{}' END - 'bars';
  m jsonb := CASE WHEN jsonb_typeof(p_mine) = 'object' THEN p_mine ELSE '{}' END - 'bars';
  t jsonb := CASE WHEN jsonb_typeof(p_band) = 'object' THEN p_band ELSE '{}' END - 'bars';
  v_out jsonb := m;
  v_bars jsonb := CASE WHEN p_chart THEN p_band -> 'bars' ELSE p_mine -> 'bars' END;
  k text;
  v jsonb;
BEGIN
  IF p_words THEN
    v_out := public.bw_merge_keys(b, m, t);
    -- Each name, color and shape on its own.
    FOREACH k IN ARRAY ARRAY['names', 'inks', 'shapes'] LOOP
      v := public.bw_merge_keys(coalesce(b -> k, '{}'), coalesce(m -> k, '{}'), coalesce(t -> k, '{}'));
      v_out := (v_out - k) || CASE WHEN v = '{}' THEN '{}' ELSE jsonb_build_object(k, v) END;
    END LOOP;
    -- Each sign and each colored word, by the word it is on.
    FOREACH k IN ARRAY ARRAY['signs', 'tints'] LOOP
      v := public.bw_merge_keys(public.bw_marks_by_word(b -> k), public.bw_marks_by_word(m -> k), public.bw_marks_by_word(t -> k));
      v := (SELECT jsonb_agg(x.value ORDER BY x.value -> 'l' NULLS LAST, x.key) FROM jsonb_each(v) x);
      v_out := (v_out - k) || CASE WHEN v IS NULL THEN '{}' ELSE jsonb_build_object(k, v) END;
    END LOOP;
  END IF;
  IF v_bars IS NOT NULL THEN v_out := v_out || jsonb_build_object('bars', v_bars); END IF;
  RETURN nullif(v_out, '{}');
END;
$$;

/** The parts are taken: the band's signs on my song too. Gives back the base to keep. */
CREATE OR REPLACE FUNCTION public.bw_take_band_marks(p_song_id uuid, p_base jsonb, p_now jsonb, p_parts text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  m public.songs%ROWTYPE;
  v_words boolean;
  v_marks jsonb;
  v_kept jsonb := p_now || jsonb_build_object('band_marks', p_base -> 'band_marks');
BEGIN
  -- "Keep mine", signs included.
  IF cardinality(coalesce(p_parts, '{}')) = 0 THEN RETURN v_kept; END IF;
  SELECT * INTO m FROM songs WHERE id = p_song_id;
  v_words := public.bw_same_song_part(public.bw_song_fields(m), p_now, 'words');
  v_marks := public.bw_merge_band_marks(p_base -> 'band_marks', m.band_marks, p_now -> 'band_marks', v_words,
                                        public.bw_same_song_part(public.bw_song_fields(m), p_now, 'chart'));
  -- More than a song can hold: mine as they are, and the song is taken all the same.
  IF octet_length(v_marks::text) > 65536 THEN RETURN v_kept; END IF;
  UPDATE songs SET band_marks = v_marks WHERE id = p_song_id AND band_marks IS DISTINCT FROM v_marks;
  RETURN CASE WHEN v_words THEN p_now ELSE v_kept END;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_merge_keys(jsonb, jsonb, jsonb), public.bw_marks_by_word(jsonb), public.bw_merge_band_marks(jsonb, jsonb, jsonb, boolean, boolean),
  public.bw_take_band_marks(uuid, jsonb, jsonb, text[]) FROM PUBLIC, anon, authenticated;

-- The two copies of a song and 235's "not ready any more": one name more in each list, in the live bodies.
-- 326's compared song and its "take": the marks too.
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
    ('public.bw_trg_live_pack_stale_song()', $o$'tempo_map', 'track_arrangement'$o$, $n$'tempo_map', 'track_arrangement', 'band_marks'$n$),
    ('public.bw_song_fields(public.songs)', $o$'notes', s.notes)$o$, $n$'notes', s.notes, 'band_marks', s.band_marks)$n$),
    ('public.bw_take_band_song(uuid, uuid, text[], jsonb)', $o$  UPDATE song_links SET base = v_now,$o$, $n$  v_now := public.bw_take_band_marks(p_song_id, k.base, v_now, p_parts); UPDATE song_links SET base = v_now,$n$)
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
