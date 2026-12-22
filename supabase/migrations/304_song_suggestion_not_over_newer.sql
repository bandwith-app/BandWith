-- ============================================================================
-- 304 · A suggestion is never accepted over changes the admin hasn't seen
--       (audit of #725, M5).
--
-- Accepting a lyrics or chords correction (or a note "with changes") writes a
-- whole text over the song's. When another admin saved the song after this one
-- opened the suggestion, their text was replaced without a word.
--
-- bw_review_song_suggestion_seen(p_id, p_decision, p_reason, p_applied,
--                                p_edited, p_seen)
--   - p_seen: the song's texts the admin was looking at, only those the
--     review writes ({"lyrics": …, "chord_chart": …} or {"notes": …});
--   - accepting while one of them is different in the song now writes
--     nothing, the suggestion stays waiting, and the answer is
--     {"conflict": true, "current": {lyrics, chord_chart, notes}}: the app
--     shows both versions and asks;
--   - anything else goes to bw_review_song_suggestion (267), which keeps
--     every rule and refusal. The song stays locked in between, so nobody
--     can save in the middle.
--
-- 267's function is not touched: the apps already installed keep calling it.
-- Additive: one new function; no table, row, grant or other function changes.
-- Apply it before the web build that calls it. Running it twice is safe.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_review_song_suggestion(uuid, text, text, jsonb, boolean)') IS NULL THEN
    RAISE EXCEPTION '304 needs bw_review_song_suggestion (197, 267) first';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.bw_review_song_suggestion_seen(
  p_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL,
  p_applied jsonb DEFAULT NULL,
  p_edited boolean DEFAULT false,
  p_seen jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  g record;
  s record;
BEGIN
  IF p_decision = 'accept' AND jsonb_typeof(p_seen) = 'object' THEN
    -- The suggestion, then the song: 267 takes them in the same order.
    SELECT id, band_id, song_id, status, kind INTO g FROM public.song_suggestions WHERE id = p_id FOR UPDATE;
    -- Not an admin, already reviewed, another kind: 267 answers.
    IF g.id IS NOT NULL AND g.status = 'pending' AND g.kind IN ('lyrics', 'chords', 'note') AND public.bw_is_band_admin(g.band_id) THEN
      SELECT id, lyrics, chord_chart, notes INTO s FROM public.songs WHERE id = g.song_id FOR UPDATE;
      -- The song changed since the admin opened it (audit #725 M5).
      IF s.id IS NOT NULL AND (
           (p_seen ? 'lyrics' AND coalesce(s.lyrics, '') IS DISTINCT FROM coalesce(p_seen ->> 'lyrics', ''))
        OR (p_seen ? 'notes' AND coalesce(s.notes, '') IS DISTINCT FROM coalesce(p_seen ->> 'notes', ''))
        OR (p_seen ? 'chord_chart' AND coalesce(s.chord_chart, 'null'::jsonb) IS DISTINCT FROM (p_seen -> 'chord_chart'))) THEN
        RETURN jsonb_build_object('conflict', true,
          'current', jsonb_build_object('lyrics', s.lyrics, 'chord_chart', s.chord_chart, 'notes', s.notes));
      END IF;
    END IF;
  END IF;
  RETURN public.bw_review_song_suggestion(p_id, p_decision, p_reason, p_applied, p_edited);
END;
$$;

REVOKE ALL ON FUNCTION public.bw_review_song_suggestion_seen(uuid, text, text, jsonb, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_review_song_suggestion_seen(uuid, text, text, jsonb, boolean, jsonb) TO authenticated;

COMMIT;
