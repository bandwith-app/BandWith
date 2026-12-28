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
-- A score file added, replaced or removed puts it back to 0 (trigger on song_scores), also from an app that doesn't
-- know the column. A song copied to another band starts at 0 (no score travels). A My songs copy carries it (it shows the
-- band's score), and it goes with the key when a change is taken or accepted between the two.
--
-- It is in the members' offline copies: a change to it refreshes them (215's trigger, 235's list).
--
-- Additive: one column with a default, so no row changes and apps from before save as they did (one that transposes
-- doesn't move the score). Idempotent. Needs 215, 235, 320, 327, 333 and 335 (it raises when its lines can't go in). Run 215, 235,
-- 326, 327, 333 or 335 again: run 346 again.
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

/** Another score file, or none: nothing has moved it yet. */
CREATE OR REPLACE FUNCTION public.bw_trg_score_shift_reset()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  UPDATE songs SET score_shift = 0
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.song_id ELSE NEW.song_id END AND score_shift <> 0;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_score_shift_reset() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_score_shift_reset ON public.song_scores;
CREATE TRIGGER bw_score_shift_reset
  AFTER INSERT OR DELETE ON public.song_scores
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_score_shift_reset();
-- The same file saved again (bw_save_score) keeps it.
DROP TRIGGER IF EXISTS bw_score_shift_replaced ON public.song_scores;
CREATE TRIGGER bw_score_shift_replaced
  AFTER UPDATE OF path ON public.song_scores
  FOR EACH ROW WHEN (OLD.path IS DISTINCT FROM NEW.path) EXECUTE FUNCTION public.bw_trg_score_shift_reset();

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
  -- 326/335: a My songs copy (p_track) keeps it; a song sent to a band starts at 0
  ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)',
   $w$'times_played', 0,$w$,
   $n$'score_shift', CASE WHEN p_track THEN p_src.score_shift ELSE 0 END, 'times_played', 0,$n$),
  ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)',
   $w$INSERT INTO public.songs (other_audio_url, other_audio_timing, id, band_id, title, artist,$w$,
   $n$INSERT INTO public.songs (other_audio_url, other_audio_timing, id, band_id, title, artist, score_shift,$n$),
  ('public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean)',
   $w$SELECT other_audio_url, other_audio_timing, id, band_id, title, artist,$w$,
   $n$SELECT other_audio_url, other_audio_timing, id, band_id, title, artist, score_shift,$n$),
  -- 326: the band's key taken onto my song brings how far its score had moved
  ('public.bw_take_band_song(uuid, uuid, text[], jsonb)',
   $w$  UPDATE song_links SET base = v_now,$w$,
   $n$  IF 'key' = ANY (coalesce(p_parts, '{}')) THEN UPDATE songs SET score_shift = s.score_shift WHERE id = p_song_id; END IF;
  UPDATE song_links SET base = v_now,$n$),
  -- 327: mine onto the band's song, by an admin at once
  ('public.bw_propose_song(uuid, uuid, text, jsonb)',
   $w$PERFORM public.bw_accept_song_parts(s.id, v_mine, v_parts);$w$,
   $n$PERFORM public.bw_accept_song_parts(s.id, v_mine, v_parts); IF 'key' = ANY (v_parts) THEN UPDATE songs SET score_shift = m.score_shift WHERE id = s.id; END IF;$n$),
  -- 327: or sent to them, with the number as it is now
  ('public.bw_propose_song(uuid, uuid, text, jsonb)',
   $w$public.bw_pick_song_parts(v_mine, v_parts), public.bw_pick_song_parts(k.base, v_parts)$w$,
   $n$public.bw_pick_song_parts(v_mine, v_parts) || CASE WHEN 'key' = ANY (v_parts) THEN jsonb_build_object('score_shift', m.score_shift) ELSE '{}'::jsonb END, public.bw_pick_song_parts(k.base, v_parts)$n$),
  ('public.bw_review_song_version(uuid, text, text[], text, jsonb)',
   $w$PERFORM public.bw_accept_song_parts(s.id, g.proposed, v_parts);$w$,
   $n$PERFORM public.bw_accept_song_parts(s.id, g.proposed, v_parts); IF 'key' = ANY (v_parts) AND g.proposed ? 'score_shift' THEN UPDATE songs SET score_shift = (g.proposed ->> 'score_shift')::smallint WHERE id = s.id; END IF;$n$);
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
