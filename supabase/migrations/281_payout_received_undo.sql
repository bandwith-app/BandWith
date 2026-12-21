-- ============================================================================
-- 281 · "Received" can be undone (12-20 #176).
--
-- A member who taps "Received" on their payout by mistake (My money, Home,
-- the gig) could not go back: 221's bw_confirm_payout_received closes the
-- payout for good, bw_set_member_payout answers "Only band admins can mark
-- payouts", and only an admin could fix it by taking the whole payout back.
-- The app now shows "Marked as received · Undo".
--
-- Adds bw_undo_payout_received(p_event_id): the caller's own "Received" of
-- that gig is taken back, and the payout reads "sent" again, as it did before
-- the tap. Kept narrow:
--   · only the caller's own receipt, and only one they confirmed themselves
--     (an admin's close after 30 days, or a payout closed before 221, stays);
--   · only within 10 minutes of the tap (the toast lasts seconds; the margin
--     is for a slow network);
--   · the admins' "<name> received $300" notice that the tap wrote (254's
--     bw_trg_payout_received) goes with it.
-- Nothing else changes: the payout itself (paid_at, method, date, note) is
-- untouched. A new function, signed-in users only (EXECUTE as every payout
-- RPC of 221); no table, column, policy or grant on a table changes and no
-- row is changed by the migration itself.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.payout_receipts') IS NULL
     OR to_regprocedure('public.bw_confirm_payout_received(uuid)') IS NULL THEN
    RAISE EXCEPTION '281 needs 221 (payout_receipts, bw_confirm_payout_received)';
  END IF;
END;
$guard$;

-- The member: undo their own "Received" of a gig, right after tapping it.
-- Returns the payout as it is now (received_at NULL: sent, not confirmed).
CREATE OR REPLACE FUNCTION public.bw_undo_payout_received(p_event_id uuid)
RETURNS TABLE (event_id uuid, user_id uuid, received_at timestamptz, by_member boolean, by_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  -- 12-20 #176: an undo is for a tap made by mistake, not for later.
  c_window CONSTANT interval := interval '10 minutes';
  v_me uuid := auth.uid();
  v_at timestamptz;
  v_by uuid;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in to undo a payout confirmation' USING ERRCODE = '42501';
  END IF;
  DELETE FROM payout_receipts r
   WHERE r.event_id = p_event_id AND r.user_id = v_me
     AND r.confirmed_by = v_me
     AND r.received_at > now() - c_window
  RETURNING r.received_at INTO v_at;
  IF NOT FOUND THEN
    SELECT r.confirmed_by INTO v_by FROM payout_receipts r WHERE r.event_id = p_event_id AND r.user_id = v_me;
    IF NOT FOUND OR v_by IS DISTINCT FROM v_me THEN
      RAISE EXCEPTION 'No “Received” of yours to undo on this event' USING ERRCODE = 'P0002';
    END IF;
    RAISE EXCEPTION 'A “Received” can be undone only right after it was tapped' USING ERRCODE = 'BW224';
  END IF;
  -- The admins' notice of this "Received" (254), written when it was tapped.
  DELETE FROM notifications n
   WHERE n.type = 'payment_received'
     AND n.data ->> 'kind' = 'payout_received'
     AND n.data ->> 'event_id' = p_event_id::text
     AND n.data ->> 'user_id' = v_me::text
     AND n.created_at >= v_at;
  RETURN QUERY
    SELECT em.event_id, em.user_id, NULL::timestamptz, false, false
      FROM event_members em
     WHERE em.event_id = p_event_id AND em.user_id = v_me;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_undo_payout_received(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_undo_payout_received(uuid) TO authenticated;

COMMIT;
