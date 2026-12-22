-- ============================================================================
-- 289 · A residency answer is saved only for the nights as the member saw them
--       (Dec 20 feedback #103).
--
-- 263's bw_answer_gig_series / bw_answer_gig_series_invite answer every night
-- of the series (or of one invite) whatever day each night is on now: a night
-- an admin moved while the member was reading got "I'm in" for a day nobody
-- showed them.
--
-- New: bw_answer_gig_series_seen(p_series_id, p_event_ids, p_cant, p_today,
-- p_seen). p_seen is the day each night had on the member's screen
-- ({event_id: 'YYYY-MM-DD'}). The series' nights are locked first (FOR NO KEY UPDATE,
-- so a move waits for the answer or the answer sees the move); when one of
-- the nights in p_seen is on another day now, nothing is written and the
-- answer is {"moved": [{"id", "date", "was"}]}: the app shows the new day and
-- asks again. Otherwise it is 263's answer (bw_series_answer), unchanged:
-- p_event_ids NULL is the whole series (the gig page), else one invite's
-- nights (the inbox).
--
-- Additive: one new function, SECURITY DEFINER, search_path public; EXECUTE
-- for authenticated only. 263's functions, their grants and every row are left
-- as they are; an app without this function keeps calling 263's.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_series_answer(uuid, uuid[], uuid[], date)') IS NULL THEN
    RAISE EXCEPTION '289 needs 263 (bw_series_answer)';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.bw_answer_gig_series_seen(
  p_series_id uuid,
  p_event_ids uuid[],
  p_cant uuid[],
  p_today date,
  p_seen jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_band uuid;
  v_moved jsonb;
BEGIN
  -- Dec 20 feedback #103: the answer is for the nights as the member saw them.
  SELECT band_id INTO v_band FROM gig_series WHERE id = p_series_id;
  IF v_band IS NULL OR auth.uid() IS NULL OR NOT public.bw_is_band_member(v_band, auth.uid()) THEN
    RAISE EXCEPTION 'residency_not_member' USING ERRCODE = '42501';
  END IF;
  IF p_event_ids IS NOT NULL AND cardinality(p_event_ids) = 0 THEN
    RAISE EXCEPTION 'residency_invite' USING ERRCODE = '22023';
  END IF;
  IF p_seen IS NOT NULL AND jsonb_typeof(p_seen) <> 'object' THEN
    RAISE EXCEPTION 'residency_seen' USING ERRCODE = '22023';
  END IF;
  -- A move of one of these nights waits for this answer, or this answer sees it.
  PERFORM 1 FROM events e WHERE e.series_id = p_series_id AND e.band_id = v_band ORDER BY e.id FOR NO KEY UPDATE;
  SELECT jsonb_agg(jsonb_build_object('id', e.id, 'date', to_char(e.event_date, 'YYYY-MM-DD'), 'was', s.value) ORDER BY e.event_date)
    INTO v_moved
    FROM jsonb_each_text(coalesce(p_seen, '{}'::jsonb)) s
    JOIN events e ON e.id::text = s.key AND e.series_id = p_series_id AND e.band_id = v_band
   WHERE e.event_date IS DISTINCT FROM (CASE WHEN s.value ~ '^\d{4}-\d{2}-\d{2}$' THEN s.value::date END);
  IF v_moved IS NOT NULL THEN
    -- Nothing written, nobody told: the member answers again for the new day.
    RETURN jsonb_build_object('nights', 0, 'in', 0, 'out', 0, 'moved', v_moved);
  END IF;
  RETURN public.bw_series_answer(p_series_id, p_event_ids, p_cant, p_today);
END;
$f$;

REVOKE ALL ON FUNCTION public.bw_answer_gig_series_seen(uuid, uuid[], uuid[], date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_answer_gig_series_seen(uuid, uuid[], uuid[], date, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
