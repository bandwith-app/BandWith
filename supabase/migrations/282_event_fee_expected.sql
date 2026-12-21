-- ============================================================================
-- 282 · The fee sheet must not save an old fee over a newer one (12-20 #118(b)).
--
-- Two admins open the gig's fee: A reads $1,000, B changes it to $1,200, A
-- saves their sheet and B's fee is gone without a word. The app has to say
-- "Changed elsewhere" instead, but events.fee is not readable by clients (081
-- grants only the public columns), so an UPDATE ... WHERE fee = <loaded fee>
-- from the app fails with "permission denied".
--
-- Adds bw_set_event_fee(p_event_id, p_expected, p_fee): sets the gig's fee only
-- if it is still p_expected (NULL matches an empty fee, and so does 0: the app shows
-- an empty fee as $0) and answers how many
-- rows it changed: 1 saved (also when the fee already is p_fee: a replay), 0 changed
-- elsewhere (nothing written). Only an
-- admin of the gig's band (bw_can_manage_event, as every event write) may call
-- it; anyone else gets 42501.
-- A new function, signed-in users only; no table, column, policy or table
-- grant changes and no row is changed by the migration itself. Re-runnable.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.events') IS NULL
     OR to_regprocedure('public.bw_can_manage_event(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION '282 needs events and bw_can_manage_event (071/073)';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.bw_set_event_fee(p_event_id uuid, p_expected numeric, p_fee numeric)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can change the fee' USING ERRCODE = '42501';
  END IF;
  -- 12-20 #118(b): only over the fee the sheet loaded. The app shows an empty
  -- fee as 0, so an expected 0 matches a NULL fee too (else it could never save).
  -- Idempotent: a fee that already is p_fee counts as saved (1 row, nothing changes), so a
  -- call that committed but whose reply was lost, replayed later, is not refused as stale.
  UPDATE events SET fee = p_fee
   WHERE id = p_event_id
     AND (fee IS NOT DISTINCT FROM p_expected OR (fee IS NULL AND p_expected = 0)
          OR fee IS NOT DISTINCT FROM p_fee);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_set_event_fee(uuid, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_set_event_fee(uuid, numeric, numeric) TO authenticated;

COMMIT;
