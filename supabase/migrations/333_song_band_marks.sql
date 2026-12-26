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
-- once my words are the band's words:
--   I never touched the signs: the band's come, whole.
--   I did (one sign, name, color or shape is enough): mine stay, all of them,
--   and what is new in the band's is added only where I have nothing. Nothing of
--   mine is replaced, and nothing I took off comes back.
-- Touched: the signs themselves (word, text, color) differ from the ones in
-- song_links.base. A line written above, or a word more in the line, is no
-- change of a sign; with the same words, a sign on another word is.
-- For this song_links.base and what the app is told of the band's song carry
-- band_marks (bw_song_fields); a song of mine that was linked by its name has a
-- base with none, so the first take brings the band's. It is no part to propose:
-- a proposal still doesn't carry them. Anything in the column that isn't as the
-- app writes it counts as nothing there: a take never fails for it.
-- Known: a band's change of its signs alone is no news in My songs; it comes
-- with the next take. The same rule in the app (demo): bandMarks.ts takeMarks,
-- one list of cases for both (supabase/tests/fixtures/marks-take.json).
-- "Alex updated ..." (107) is unchanged: with only this changed it says that
-- the song was updated, with no field named.
--
-- Additive, idempotent, no row is written. Needs 215, 235, 284, 326, 327: after
-- running one of them again, run this again, or copies silently lose the signs;
-- then 334 and 335, which change some of the same functions.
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
--     ('public.bw_take_band_song(uuid, uuid, text[], jsonb)', $o$  PERFORM public.bw_write_song_parts(p_song_id, v_now,$o$, $n$  v_now := public.bw_take_band_marks(p_song_id, k.base, v_now, p_parts); PERFORM public.bw_write_song_parts(p_song_id, v_now,$n$),
--     ('public.bw_bring_songs(uuid, uuid[], uuid)', $o$v_id, public.bw_song_fields(src), src.$o$, $n$v_id, public.bw_link_base(src, v_mine), src.$n$),
--     ('public.bw_bring_songs(uuid, uuid[], uuid)', $o$base = public.bw_song_fields(src), recording$o$, $n$base = public.bw_link_base(src, v_mine), recording$n$),
--     ('public.bw_propose_song(uuid, uuid, text, jsonb)', $o$s.id, public.bw_song_fields(s))$o$, $n$s.id, public.bw_link_base(s, m.id))$n$)
--   ) v(fn, old, new) LOOP
--     v_def := pg_get_functiondef(to_regprocedure(r.fn));
--     CONTINUE WHEN strpos(v_def, r.new) = 0 AND strpos(v_def, r.old) > 0;
--     IF v_def IS NULL OR strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION 'undo 333: the columns are not where they were in %', r.fn; END IF;
--     EXECUTE replace(v_def, r.new, r.old);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_take_band_marks(uuid, jsonb, jsonb, text[]), public.bw_link_base(public.songs, uuid),
--   public.bw_merge_band_marks(jsonb, jsonb, jsonb, boolean), public.bw_new_marks(jsonb, jsonb, jsonb), public.bw_said_marks(jsonb, boolean),
--   public.bw_mark_said(jsonb), public.bw_clean_marks(jsonb);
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
     OR to_regprocedure('public.bw_take_band_song(uuid, uuid, text[], jsonb)') IS NULL
     OR to_regprocedure('public.bw_propose_song(uuid, uuid, text, jsonb)') IS NULL THEN
    RAISE EXCEPTION '333 needs 215, 235, 284, 326 and 327 first';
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
/** The column as the app writes it; what isn't, isn't there. Without the copy of the chart's signs, which goes with the chart. */
CREATE OR REPLACE FUNCTION public.bw_clean_marks(p jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_object_agg(x.key, x.v) FILTER (WHERE x.v NOT IN ('null', 'false', '{}', '[]')), '{}')
    FROM (SELECT e.key, CASE
                   WHEN e.key IN ('signs', 'tints') THEN
                     (SELECT coalesce(jsonb_agg(i.v ORDER BY i.o), '[]')
                        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.value) = 'array' THEN e.value ELSE '[]' END) WITH ORDINALITY i(v, o)
                       WHERE jsonb_typeof(i.v) = 'object' AND jsonb_typeof(i.v -> 'a') = 'string')
                   WHEN e.key IN ('names', 'inks', 'shapes') AND jsonb_typeof(e.value) <> 'object' THEN 'null'
                   ELSE e.value END AS v
            FROM jsonb_each(CASE WHEN jsonb_typeof(p) = 'object' THEN p ELSE '{}' END) e
           WHERE e.key <> 'bars') x;
$$;

/** The sign itself, wherever it is: its word (a section's sign: the section's name) and what it says. */
CREATE OR REPLACE FUNCTION public.bw_mark_said(p jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT CASE WHEN p ->> 'a' ~ '\|-1$' THEN (p - 'l' - 'w') || jsonb_build_object('a', regexp_replace(p ->> 'a', '\|[^|]*\|-1$', '')) ELSE p - 'l' - 'a' END;
$$;

/** All that is said, to compare. p_there: which word counts too (the two songs have the same words). */
CREATE OR REPLACE FUNCTION public.bw_said_marks(p jsonb, p_there boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_object_agg(e.key, CASE WHEN e.key NOT IN ('signs', 'tints') THEN e.value ELSE
           (SELECT jsonb_agg(x.v ORDER BY x.v) FROM (SELECT CASE WHEN p_there THEN i - 'l' ELSE public.bw_mark_said(i) END AS v FROM jsonb_array_elements(e.value) i) x) END), '{}')
    FROM jsonb_each(public.bw_clean_marks(p)) e;
$$;

/** Mine, then the band's that are new since p_base, on words where I have none. */
CREATE OR REPLACE FUNCTION public.bw_new_marks(p_base jsonb, p_mine jsonb, p_band jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  WITH b AS (SELECT v ->> 'a' AS a, public.bw_mark_said(v) AS said FROM jsonb_array_elements(coalesce(p_base, '[]')) v),
       t AS (SELECT v, o, v ->> 'a' AS a, public.bw_mark_said(v) AS said FROM jsonb_array_elements(coalesce(p_band, '[]')) WITH ORDINALITY e(v, o)),
       -- The ones that are not where they were: as many as before are only on a line that reads otherwise.
       moved AS (SELECT t.*, row_number() OVER (PARTITION BY t.said ORDER BY t.o) AS n FROM t WHERE NOT EXISTS (SELECT 1 FROM b WHERE b.a = t.a AND b.said = t.said)),
       gone AS (SELECT b.said, count(*) AS n FROM b WHERE NOT EXISTS (SELECT 1 FROM t WHERE b.a = t.a AND b.said = t.said) GROUP BY b.said)
  SELECT coalesce(p_mine, '[]') || coalesce(jsonb_agg(m.v ORDER BY m.o), '[]')
    FROM moved m LEFT JOIN gone g ON g.said = m.said
   WHERE m.n > coalesce(g.n, 0)
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_mine, '[]')) x WHERE x ->> 'a' = m.a);
$$;

/** The rule above, all but the chart's. p_there: my words are still the ones of p_base. */
CREATE OR REPLACE FUNCTION public.bw_merge_band_marks(p_base jsonb, p_mine jsonb, p_band jsonb, p_there boolean)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  b jsonb := public.bw_clean_marks(p_base);
  m jsonb := public.bw_clean_marks(p_mine);
  t jsonb := public.bw_clean_marks(p_band);
  k text;
BEGIN
  IF public.bw_said_marks(p_base, p_there) = public.bw_said_marks(p_mine, p_there) THEN RETURN t; END IF;
  FOR k IN SELECT jsonb_object_keys(t) LOOP
    IF k IN ('signs', 'tints') THEN
      m := m || jsonb_build_object(k, public.bw_new_marks(b -> k, m -> k, t -> k));
    ELSIF k IN ('names', 'inks', 'shapes') THEN
      m := m || jsonb_build_object(k, (SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}') FROM jsonb_each(t -> k) e WHERE e.value IS DISTINCT FROM b -> k -> e.key) || coalesce(m -> k, '{}'));
    ELSIF NOT m ? k AND t -> k IS DISTINCT FROM b -> k THEN
      m := m || jsonb_build_object(k, t -> k);
    END IF;
  END LOOP;
  RETURN public.bw_clean_marks(m);
END;
$$;

/** The band's signs on my song, just before the parts are written on it. Gives back the base to keep. */
CREATE OR REPLACE FUNCTION public.bw_take_band_marks(p_song_id uuid, p_base jsonb, p_now jsonb, p_parts text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  m public.songs%ROWTYPE;
  v_mine jsonb;
  v_words boolean;
  v_marks jsonb;
  v_bars jsonb;
  v_kept jsonb := p_now || jsonb_build_object('band_marks', p_base -> 'band_marks');
BEGIN
  -- "Keep mine", signs included.
  IF cardinality(coalesce(p_parts, '{}')) = 0 THEN RETURN v_kept; END IF;
  SELECT * INTO m FROM songs WHERE id = p_song_id;
  v_mine := public.bw_song_fields(m);
  v_words := 'words' = ANY (p_parts) OR public.bw_same_song_part(v_mine, p_now, 'words');
  v_marks := CASE WHEN v_words THEN public.bw_merge_band_marks(p_base -> 'band_marks', m.band_marks, p_now -> 'band_marks', public.bw_same_song_part(p_base, v_mine, 'words'))
                  ELSE public.bw_clean_marks(m.band_marks) END;
  v_bars := CASE WHEN 'chart' = ANY (p_parts) OR public.bw_same_song_part(v_mine, p_now, 'chart') THEN p_now -> 'band_marks' -> 'bars' ELSE m.band_marks -> 'bars' END;
  IF jsonb_typeof(v_bars) = 'array' THEN v_marks := v_marks || jsonb_build_object('bars', v_bars); END IF;
  -- More than a song can hold: mine as they are, and the song is taken all the same.
  IF octet_length(v_marks::text) > 65536 THEN RETURN v_kept; END IF;
  UPDATE songs SET band_marks = nullif(v_marks, '{}') WHERE id = p_song_id AND band_marks IS DISTINCT FROM nullif(v_marks, '{}');
  RETURN CASE WHEN v_words THEN p_now ELSE v_kept END;
END;
$$;

/** The base of a new link: the band's signs are in it only if my song has them (one linked by its name never got them). */
CREATE OR REPLACE FUNCTION public.bw_link_base(s public.songs, p_mine uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $$
  SELECT public.bw_song_fields(s) || CASE WHEN m.band_marks IS DISTINCT FROM s.band_marks THEN '{"band_marks": null}' ELSE '{}' END::jsonb
    FROM songs m WHERE m.id = p_mine;
$$;

REVOKE ALL ON FUNCTION public.bw_clean_marks(jsonb), public.bw_mark_said(jsonb), public.bw_said_marks(jsonb, boolean), public.bw_new_marks(jsonb, jsonb, jsonb),
  public.bw_merge_band_marks(jsonb, jsonb, jsonb, boolean), public.bw_take_band_marks(uuid, jsonb, jsonb, text[]), public.bw_link_base(public.songs, uuid) FROM PUBLIC, anon, authenticated;

-- The two copies of a song and 235's "not ready any more": one name more in each list, in the live bodies.
-- 326's compared song and its "take": the marks too; the links it and 327 write: their base.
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
    ('public.bw_take_band_song(uuid, uuid, text[], jsonb)', $o$  PERFORM public.bw_write_song_parts(p_song_id, v_now,$o$, $n$  v_now := public.bw_take_band_marks(p_song_id, k.base, v_now, p_parts); PERFORM public.bw_write_song_parts(p_song_id, v_now,$n$),
    ('public.bw_bring_songs(uuid, uuid[], uuid)', $o$v_id, public.bw_song_fields(src), src.$o$, $n$v_id, public.bw_link_base(src, v_mine), src.$n$),
    ('public.bw_bring_songs(uuid, uuid[], uuid)', $o$base = public.bw_song_fields(src), recording$o$, $n$base = public.bw_link_base(src, v_mine), recording$n$),
    ('public.bw_propose_song(uuid, uuid, text, jsonb)', $o$s.id, public.bw_song_fields(s))$o$, $n$s.id, public.bw_link_base(s, m.id))$n$)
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
