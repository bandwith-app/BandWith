-- ============================================================================
-- 346: the band's transpose takes the digital score along
-- ----------------------------------------------------------------------------
-- An admin transposes a song for the band: key, chart and the chords in the lyrics move, the notes of its digital
-- score (320) stayed in the file's key. One number on the song says how far the band has moved it since its score was
-- added:
--
--   songs.score_shift    semitones, -11..11. 0: as the file has it. The app writes it in the same update as the key, and
--                        draws the score that far from its file.
--
-- It moves by an INTERVAL, never by copying another song's number (bw_trg_score_shift_follow, when a write moves the
-- song and leaves the number as it was):
--   - an app from before transposes: the key moves in its mode and the chords (lyrics or chart) move with it. A key
--     corrected by hand, with the chords where they were, moves nothing;
--   - no key on the song: all its chords moved together say how far;
--   - a change accepted from My songs (bw_write_song_parts): the key's interval, or the chords' when the key doesn't
--     move, and nothing when one of the two only catches up with the other (accepted in two goes). No number travels,
--     so one waiting to be reviewed holds none that could be old;
--   - a change taken onto a song of mine that shows the band's score: the band's number, and as far as my chords are
--     from theirs (the same: their number).
--
-- A score file added, replaced or removed puts it back to 0 (trigger on song_scores), also from an app that doesn't
-- know the column; the My songs copies linked to that song then stand as far as their key is from the band's. A song of
-- mine linked to a band's song (brought, or by its name) takes the band's number, moved as far as its chords are from
-- theirs (it shows the band's file: the oldest link with a score among my bands, as the app picks it). A song copied
-- to another band starts at 0 (no score travels).
--
-- It is in the members' offline copies: a change to it refreshes them (215's trigger, 235's list).
--
-- Additive: one column with a default, so no row changes and apps from before save as they did. Idempotent. Needs 215,
-- 235, 320, 326 and 327 (it raises when its lines can't go in). Run 215, 235 or 326 again: run 346 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_346_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_346_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 346: % is not as 346 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_346_lines();
-- DROP TRIGGER IF EXISTS bw_score_shift_reset ON public.song_scores;
-- DROP TRIGGER IF EXISTS bw_score_shift_replaced ON public.song_scores;
-- DROP FUNCTION IF EXISTS public.bw_trg_score_shift_reset();
-- DROP TRIGGER IF EXISTS bw_score_shift_linked ON public.song_links;
-- DROP FUNCTION IF EXISTS public.bw_trg_score_shift_linked();
-- DROP TRIGGER IF EXISTS bw_score_shift_follow ON public.songs;
-- DROP FUNCTION IF EXISTS public.bw_trg_score_shift_follow();
-- DROP TRIGGER IF EXISTS bw_score_shift_member ON public.band_members;
-- DROP FUNCTION IF EXISTS public.bw_trg_score_shift_member();
-- DROP FUNCTION IF EXISTS public.bw_score_shift_lent(uuid);
-- DROP FUNCTION IF EXISTS public.bw_score_shift_source(uuid);
-- DROP FUNCTION IF EXISTS public.bw_score_shift_apart(public.songs, public.songs);
-- DROP FUNCTION IF EXISTS public.bw_in_key(jsonb, text, text);
-- DROP FUNCTION IF EXISTS public.bw_chords_moved(integer[], integer[], boolean);
-- DROP FUNCTION IF EXISTS public.bw_chart_roots(jsonb);
-- DROP FUNCTION IF EXISTS public.bw_lyric_roots(text);
-- DROP FUNCTION IF EXISTS public.bw_key_move(text, text);
-- DROP FUNCTION IF EXISTS public.bw_note_pc(text);
-- DROP FUNCTION IF EXISTS public.bw_fold_semitones(integer);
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
-- ALTER TABLE public.songs DROP COLUMN IF EXISTS score_shift;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS score_shift smallint NOT NULL DEFAULT 0;
ALTER TABLE public.songs DROP CONSTRAINT IF EXISTS songs_score_shift_range;
ALTER TABLE public.songs ADD CONSTRAINT songs_score_shift_range CHECK (score_shift BETWEEN -11 AND 11);
GRANT SELECT (score_shift), INSERT (score_shift), UPDATE (score_shift) ON public.songs TO authenticated;

-- 215's silent refresh of the members' offline copies (as 333 left it), with this column.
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
     OR OLD.score_shift IS DISTINCT FROM NEW.score_shift)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

-- ── How far a song moved ────────────────────────────────────────────────────
/** The nearest way round, -5..6 (src/lib/transpose.ts foldSemitones). */
CREATE OR REPLACE FUNCTION public.bw_fold_semitones(p integer)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT CASE WHEN ((p % 12) + 12) % 12 > 6 THEN ((p % 12) + 12) % 12 - 12 ELSE ((p % 12) + 12) % 12 END $$;

/** The pitch class of a note name ("Bb" 10, "F#" 6). */
CREATE OR REPLACE FUNCTION public.bw_note_pc(p text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT ((CASE upper(left(p, 1)) WHEN 'C' THEN 0 WHEN 'D' THEN 2 WHEN 'E' THEN 4 WHEN 'F' THEN 5 WHEN 'G' THEN 7 WHEN 'A' THEN 9 WHEN 'B' THEN 11 END)
          + CASE substr(p, 2, 1) WHEN '#' THEN 1 WHEN '♯' THEN 1 WHEN 'b' THEN -1 WHEN '♭' THEN -1 ELSE 0 END + 12) % 12;
$$;

/** From one key to another in the same mode, -5..6. Null: one is no key, or major became minor. */
CREATE OR REPLACE FUNCTION public.bw_key_move(p_from text, p_to text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  WITH k AS (
    SELECT o, public.bw_note_pc(m[1]) AS pc, m[2] ~* '^\s*(-|m(?!aj)|min)' AS minor
      FROM (VALUES (1, p_from), (2, p_to)) v(o, x), LATERAL regexp_match(btrim(coalesce(v.x, '')), '^([A-Ga-g][b#♭♯]?)(.*)$') m
     WHERE m IS NOT NULL)
  SELECT public.bw_fold_semitones(b.pc - a.pc) FROM k a, k b WHERE a.o = 1 AND b.o = 2 AND a.minor = b.minor;
$$;

/** The chords of a chart, as pitch classes in order. */
CREATE OR REPLACE FUNCTION public.bw_chart_roots(p jsonb)
RETURNS integer[] LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(array_agg(public.bw_note_pc(substring(c.v FROM '^[A-G][b#♭♯]?')) ORDER BY s.o, b.o, c.o), '{}')
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p -> 'sections') = 'array' THEN p -> 'sections' ELSE '[]' END) WITH ORDINALITY s(v, o),
         jsonb_array_elements(CASE WHEN jsonb_typeof(s.v -> 'bars') = 'array' THEN s.v -> 'bars' ELSE '[]' END) WITH ORDINALITY b(v, o),
         jsonb_array_elements_text(CASE WHEN jsonb_typeof(b.v -> 'chords') = 'array' THEN b.v -> 'chords' ELSE '[]' END) WITH ORDINALITY c(v, o)
   WHERE c.v ~ '^[A-G]';
$$;

/** The chords written in the lyrics, the same way. A chord as 327's bw_without_chords knows one. */
CREATE OR REPLACE FUNCTION public.bw_lyric_roots(p text)
RETURNS integer[] LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(array_agg(public.bw_note_pc(m[1]) ORDER BY o), '{}')
    FROM regexp_matches(coalesce(p, ''), '\[(?=[^]\s\u00a0]{1,16}\])([A-G][b#♭♯]?)(?:maj|min|dim|aug|sus|add|alt|M|m|o|h|ø|°|\+|-|\^|[0-9]|[b#♭♯]|\(|\)|,)*(?:/[A-G][b#♭♯]?)?\]', 'g') WITH ORDINALITY x(m, o);
$$;

/** How far the same chords moved, -5..6: p_all, every one of them; else most of them. Null: they can't say. */
CREATE OR REPLACE FUNCTION public.bw_chords_moved(p_from integer[], p_to integer[], p_all boolean)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT public.bw_fold_semitones(d)
    FROM (SELECT (b - a + 12) % 12 AS d, count(*) AS n FROM unnest(p_from, p_to) u(a, b) GROUP BY 1) x
   WHERE cardinality(p_from) = cardinality(p_to)
     AND CASE WHEN p_all THEN n = cardinality(p_from) ELSE 2 * n > cardinality(p_from) END;
$$;

/** The chords stand in this key: its tonic is the first or the last of them. */
CREATE OR REPLACE FUNCTION public.bw_in_key(p_chart jsonb, p_lyrics text, p_key text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(public.bw_note_pc(substring(btrim(coalesce(p_key, '')) FROM '^[A-Ga-g][b#♭♯]?')) IN (r[1], r[cardinality(r)]), false)
    FROM (SELECT CASE WHEN cardinality(public.bw_chart_roots(p_chart)) > 0 THEN public.bw_chart_roots(p_chart) ELSE public.bw_lyric_roots(p_lyrics) END AS r) x;
$$;

/** How far my song is from the band's: by the chords on the page (the chart, else the words), else the keys. */
CREATE OR REPLACE FUNCTION public.bw_score_shift_apart(p_band public.songs, p_mine public.songs)
RETURNS integer LANGUAGE sql STABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(public.bw_chords_moved(public.bw_chart_roots(p_band.chord_chart), public.bw_chart_roots(p_mine.chord_chart), false),
                  public.bw_chords_moved(public.bw_lyric_roots(p_band.lyrics), public.bw_lyric_roots(p_mine.lyrics), false),
                  public.bw_key_move(p_band.key, p_mine.key), 0);
$$;

/** The band's song whose score a song of mine shows, having none of its own: the app's pick (bandFilesOf on
    bw_my_song_links): the oldest link with a score among the bands I'm in. Null: none. */
CREATE OR REPLACE FUNCTION public.bw_score_shift_source(p_song_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT s.id FROM song_links k
    JOIN songs s ON s.id = k.source_song_id AND s.band_id = k.band_id AND s.status IS DISTINCT FROM 'archived'
   WHERE k.song_id = p_song_id AND public.bw_is_band_member(k.band_id, k.owner_id)
     AND EXISTS (SELECT 1 FROM song_scores c WHERE c.song_id = s.id)
     AND NOT EXISTS (SELECT 1 FROM song_scores c WHERE c.song_id = p_song_id)
   ORDER BY k.created_at, k.id LIMIT 1;
$$;

/** A write that moves the song and leaves its number as it was: the number follows. */
CREATE OR REPLACE FUNCTION public.bw_trg_score_shift_follow()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  -- Between My songs and the band (bw_write_song_parts says so).
  v_parts boolean := coalesce(current_setting('bw.score_parts', true), '') = '1';
  v_source public.songs%ROWTYPE;
  v_key integer;
  v_nokey boolean := coalesce(btrim(OLD.key), '') = '' AND coalesce(btrim(NEW.key), '') = '';
  v_chart integer;
  v_words integer;
  v_by integer;
BEGIN
  IF v_parts THEN
    -- A song of mine on the band's file: from what it holds now, however many takes brought it there.
    SELECT * INTO v_source FROM songs s WHERE s.id = public.bw_score_shift_source(NEW.id);
    IF v_source.id IS NOT NULL THEN
      NEW.score_shift := public.bw_fold_semitones(v_source.score_shift + public.bw_score_shift_apart(v_source, NEW));
      RETURN NEW;
    END IF;
  END IF;
  IF OLD.key IS DISTINCT FROM NEW.key THEN v_key := public.bw_key_move(OLD.key, NEW.key); END IF;
  v_chart := public.bw_chords_moved(public.bw_chart_roots(OLD.chord_chart), public.bw_chart_roots(NEW.chord_chart), v_nokey);
  v_words := public.bw_chords_moved(public.bw_lyric_roots(OLD.lyrics), public.bw_lyric_roots(NEW.lyrics), v_nokey);
  IF v_parts THEN
    IF v_key IS NOT NULL THEN
      v_by := v_key;
      -- The key catches up with chords that stand in it already.
      IF OLD.chord_chart IS NOT DISTINCT FROM NEW.chord_chart AND OLD.lyrics IS NOT DISTINCT FROM NEW.lyrics
         AND public.bw_in_key(NEW.chord_chart, NEW.lyrics, NEW.key) AND NOT public.bw_in_key(NEW.chord_chart, NEW.lyrics, OLD.key) THEN
        v_by := 0;
      END IF;
    ELSE
      -- The chart first: the score follows it.
      v_by := coalesce(v_chart, v_words);
      -- The chords catch up with a key that says so already.
      IF public.bw_in_key(NEW.chord_chart, NEW.lyrics, NEW.key) AND NOT public.bw_in_key(OLD.chord_chart, OLD.lyrics, NEW.key) THEN
        v_by := 0;
      END IF;
    END IF;
  ELSIF v_key IS NOT NULL THEN
    -- A transpose moves the chords as far as the key; a key put right leaves them.
    IF v_key IS NOT DISTINCT FROM v_chart OR v_key IS NOT DISTINCT FROM v_words THEN v_by := v_key; END IF;
  ELSIF v_nokey THEN
    v_by := coalesce(v_chart, v_words);
  END IF;
  IF coalesce(v_by, 0) <> 0 THEN
    NEW.score_shift := public.bw_fold_semitones(OLD.score_shift + v_by);
  END IF;
  RETURN NEW;
END;
$$;

/** A song of mine that shows a band's score: as far as the band's, and as far as my chords are from theirs. */
CREATE OR REPLACE FUNCTION public.bw_score_shift_lent(p_song_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
  UPDATE songs m SET score_shift = public.bw_fold_semitones(s.score_shift + public.bw_score_shift_apart(s, m))
    FROM songs s
   WHERE m.id = p_song_id AND s.id = public.bw_score_shift_source(p_song_id)
     AND m.score_shift <> public.bw_fold_semitones(s.score_shift + public.bw_score_shift_apart(s, m));
$$;

/** Another score file, or none: nothing has moved it yet. */
CREATE OR REPLACE FUNCTION public.bw_trg_score_shift_reset()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_song uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.song_id ELSE NEW.song_id END;
  r record;
BEGIN
  UPDATE songs SET score_shift = 0 WHERE id = v_song AND score_shift <> 0;
  PERFORM public.bw_score_shift_lent(v_song);
  -- The copies that showed this file.
  FOR r IN SELECT k.song_id FROM song_links k WHERE k.source_song_id = v_song LOOP
    UPDATE songs m SET score_shift = 0 WHERE m.id = r.song_id AND m.score_shift <> 0
       AND NOT EXISTS (SELECT 1 FROM song_scores c WHERE c.song_id = m.id);
    PERFORM public.bw_score_shift_lent(r.song_id);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.bw_trg_score_shift_linked()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.bw_score_shift_lent(NEW.song_id);
  RETURN NULL;
END;
$$;

/** Out of a band, or back: the app lends another band's score, or that one again. */
CREATE OR REPLACE FUNCTION public.bw_trg_score_shift_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.bw_score_shift_lent(k.song_id) FROM song_links k WHERE k.owner_id = OLD.user_id AND k.band_id = OLD.band_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_in_key(jsonb, text, text), public.bw_score_shift_apart(public.songs, public.songs), public.bw_score_shift_source(uuid),
  public.bw_trg_score_shift_member(), public.bw_fold_semitones(integer), public.bw_note_pc(text), public.bw_key_move(text, text), public.bw_chart_roots(jsonb),
  public.bw_lyric_roots(text), public.bw_chords_moved(integer[], integer[], boolean), public.bw_trg_score_shift_follow(),
  public.bw_score_shift_lent(uuid), public.bw_trg_score_shift_reset(), public.bw_trg_score_shift_linked() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_score_shift_follow ON public.songs;
CREATE TRIGGER bw_score_shift_follow
  BEFORE UPDATE ON public.songs
  FOR EACH ROW
  WHEN (OLD.score_shift = NEW.score_shift
    AND (OLD.key IS DISTINCT FROM NEW.key OR OLD.chord_chart IS DISTINCT FROM NEW.chord_chart OR OLD.lyrics IS DISTINCT FROM NEW.lyrics))
  EXECUTE FUNCTION public.bw_trg_score_shift_follow();

DROP TRIGGER IF EXISTS bw_score_shift_reset ON public.song_scores;
CREATE TRIGGER bw_score_shift_reset
  AFTER INSERT OR DELETE ON public.song_scores
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_score_shift_reset();
-- The same file saved again (bw_save_score) keeps it.
DROP TRIGGER IF EXISTS bw_score_shift_replaced ON public.song_scores;
CREATE TRIGGER bw_score_shift_replaced
  AFTER UPDATE OF path ON public.song_scores
  FOR EACH ROW WHEN (OLD.path IS DISTINCT FROM NEW.path) EXECUTE FUNCTION public.bw_trg_score_shift_reset();

DROP TRIGGER IF EXISTS bw_score_shift_linked ON public.song_links;
CREATE TRIGGER bw_score_shift_linked
  AFTER INSERT OR UPDATE OF source_song_id ON public.song_links
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_score_shift_linked();

DROP TRIGGER IF EXISTS bw_score_shift_member ON public.band_members;
CREATE TRIGGER bw_score_shift_member
  AFTER DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_score_shift_member();

-- The lines, once: the block below puts them in, the undo above takes them out.
CREATE OR REPLACE FUNCTION public.bw_346_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  -- 235/333: and the members' offline copies are old
  ('public.bw_trg_live_pack_stale_song()', $w$'tempo_map', 'track_arrangement', 'band_marks'$w$, $n$'tempo_map', 'track_arrangement', 'band_marks', 'score_shift'$n$),
  -- 326: what is written between My songs and a band says so to the trigger on songs
  ('public.bw_write_song_parts(uuid, jsonb, text[])',
   $w$IF cardinality(f) = 0 THEN RETURN; END IF;$w$,
   $n$IF cardinality(f) = 0 THEN RETURN; END IF; PERFORM set_config('bw.score_parts', '1', true);$n$),
  ('public.bw_write_song_parts(uuid, jsonb, text[])',
   $w$WHERE s.id = p_song_id;$w$,
   $n$WHERE s.id = p_song_id; PERFORM set_config('bw.score_parts', '', true);$n$);
$l$;
REVOKE ALL ON FUNCTION public.bw_346_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_346_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '346: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
