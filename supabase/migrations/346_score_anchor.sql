-- ============================================================================
-- 346: a digital score keeps what its song was when its file arrived
-- ----------------------------------------------------------------------------
-- The band transposes a song: its key and chords move, and the notes of its digital score (320) have to move with
-- them. Nothing on the song counts how far: the app measures it each time (src/lib/score/move.ts), the chords in the
-- score's file against the chords of the song. Where the file has no chords, or the two can't be told against each
-- other, it goes through what the song was when the file arrived:
--
--   song_scores.anchor    {"key": "F", "chart": ["F", "C7"], "lyrics": ["F", "Bb"]}
--                         the song's key label, the chords of its chart and those written over its words.
--
-- It belongs to the file: written when a score is added or its file changes, by one trigger, and never after. The
-- app may send it with the file, inside `p_form`, as the song stood when the file was picked (a transpose saved
-- together with the score comes after that); else it is the song as stored. It is read for this measure only, and
-- the app checks its shape. Scores that exist take their song as it is now.
--
-- Additive: one column, no grant (320's SELECT covers it, members of the score's band only), one trigger. No song
-- changes and no app can write it by itself. An app from before doesn't read it and shows the file's key, as today.
-- Idempotent. Needs 320.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_score_anchor ON public.song_scores;
-- DROP FUNCTION IF EXISTS public.bw_trg_score_anchor();
-- DROP FUNCTION IF EXISTS public.bw_score_anchor(uuid);
-- ALTER TABLE public.song_scores DROP COLUMN IF EXISTS anchor;
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.song_scores ADD COLUMN IF NOT EXISTS anchor jsonb
  CONSTRAINT song_scores_anchor_shape CHECK (anchor IS NULL OR (jsonb_typeof(anchor) = 'object' AND pg_column_size(anchor) < 262144));
COMMENT ON COLUMN public.song_scores.anchor IS 'The song''s key and chords when this file arrived (346): the score is moved as far as the song has moved since.';

/** The song as it stands, in the anchor's shape; NULL when too big to keep: no anchor, never a refused save. */
CREATE OR REPLACE FUNCTION public.bw_score_anchor(p_song_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT CASE WHEN pg_column_size(a.j) < 262144 THEN a.j END FROM (SELECT jsonb_build_object(
           'key', nullif(s.key, ''),
           'chart', coalesce(jsonb_path_query_array(s.chord_chart, '$.sections[*].bars[*].chords[*] ? (@.type() == "string")'), '[]'::jsonb),
           'lyrics', coalesce((SELECT jsonb_agg(m.x[1] ORDER BY m.i)
                                 FROM regexp_matches(coalesce(s.lyrics, ''), '\[([^\]\s]{1,16})\]', 'g') WITH ORDINALITY AS m(x, i)), '[]'::jsonb)) AS j
    FROM songs s WHERE s.id = p_song_id) a;
$$;

CREATE OR REPLACE FUNCTION public.bw_trg_score_anchor()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  -- The same file saved again keeps the anchor it has.
  IF TG_OP = 'UPDATE' THEN
    IF OLD.path IS NOT DISTINCT FROM NEW.path THEN RETURN NEW; END IF;
  END IF;
  NEW.anchor := coalesce(CASE WHEN jsonb_typeof(NEW.form -> 'anchor') = 'object' AND pg_column_size(NEW.form -> 'anchor') < 262144 THEN NEW.form -> 'anchor' END,
                         public.bw_score_anchor(NEW.song_id));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_score_anchor(uuid), public.bw_trg_score_anchor() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_score_anchor ON public.song_scores;
CREATE TRIGGER bw_score_anchor
  BEFORE INSERT OR UPDATE ON public.song_scores
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_score_anchor();

-- The scores there are: their song as it is now.
UPDATE public.song_scores SET anchor = public.bw_score_anchor(song_id) WHERE anchor IS NULL;

COMMIT;
