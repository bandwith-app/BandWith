-- ============================================================================
-- 282 · A fee must not be saved over a newer one (12-20 #118(b)).
--
-- Two admins open the gig's fee: A reads $1,000, B changes it to $1,200, A
-- saves their sheet and B's fee is gone without a word. The same goes for the
-- musicians' fees: A's sheet writes Leo's old $200 over the $250 B just agreed.
-- The app has to say "Changed elsewhere" instead, but the fees are not readable
-- by clients (071 and 081 grant only the public columns), so the check has to
-- live in the database.
--
-- Adds bw_save_event_fees(p_event_id, p_request, p_save): the fee sheet's save
-- (and the musicians' fees of the lineup sheet) in one transaction. p_save holds
-- only what is saved:
--   expected_fee    the gig's fee the sheet loaded (null = empty, the same as 0)
--   fee, payment_status, internal_notes   the gig's new values
--   members         [{user_id, expected, fee}]: the fee each one had in the sheet
--                   and the new one
--   added           [{user_id, fee}]: who the sheet adds, whose fee is in the gig's
--                   new one. Saved with the lineup, not here.
-- Answers:
--   1 saved
--   0 changed elsewhere, nothing written: a fee is not the expected one any more,
--     someone in members is off the lineup by now, or someone in added was added
--     meanwhile with another fee (the gig's fee would count one nobody gets)
--   2 this request was saved before (its reply was lost, and the app's queue
--     sends it again): nothing is written, so nobody's later change is undone.
-- The app gives every save its own id (p_request); event_fee_saves remembers the
-- ones saved, for 90 days. Only an admin of the gig's band may call it
-- (bw_can_manage_event, as every event write); anyone else gets 42501.
--
-- A new function (signed-in users only) and a new table that clients cannot
-- read or write; no other table, column, policy or grant changes, and no row is
-- changed by the migration itself. Re-runnable.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.events') IS NULL
     OR to_regclass('public.event_members') IS NULL
     OR to_regprocedure('public.bw_can_manage_event(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION '282 needs events, event_members and bw_can_manage_event (071/073)';
  END IF;
END;
$guard$;

CREATE TABLE IF NOT EXISTS public.event_fee_saves (
  request_id uuid PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES public.events (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_fee_saves_event_idx ON public.event_fee_saves (event_id);
CREATE INDEX IF NOT EXISTS event_fee_saves_user_idx ON public.event_fee_saves (user_id, saved_at);
ALTER TABLE public.event_fee_saves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_fee_saves FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_save_event_fees(p_event_id uuid, p_request uuid, p_save jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fee numeric;
  v_members jsonb;
  v_added jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can change the fee' USING ERRCODE = '42501';
  END IF;
  IF p_request IS NULL OR jsonb_typeof(p_save) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_save) k
                 WHERE k NOT IN ('expected_fee', 'fee', 'payment_status', 'internal_notes', 'members', 'added')) THEN
    RAISE EXCEPTION 'Invalid fee save' USING ERRCODE = '22023';
  END IF;
  -- A new fee always says which one it replaces.
  IF p_save ? 'fee' AND NOT p_save ? 'expected_fee' THEN
    RAISE EXCEPTION 'A fee needs the fee it replaces' USING ERRCODE = '22023';
  END IF;
  v_members := COALESCE(NULLIF(p_save -> 'members', 'null'::jsonb), '[]'::jsonb);
  IF jsonb_typeof(v_members) <> 'array' THEN
    RAISE EXCEPTION 'members must be an array' USING ERRCODE = '22023';
  END IF;
  v_added := COALESCE(NULLIF(p_save -> 'added', 'null'::jsonb), '[]'::jsonb);
  IF jsonb_typeof(v_added) <> 'array' THEN
    RAISE EXCEPTION 'added must be an array' USING ERRCODE = '22023';
  END IF;

  -- One save of this gig's fees at a time: the same request sent twice at once
  -- (two tabs) waits here, then finds itself saved.
  -- (NO KEY UPDATE: a musician being added at the same time does not wait on it.)
  SELECT e.fee INTO v_fee FROM events e WHERE e.id = p_event_id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM event_fee_saves s
              WHERE s.request_id = p_request AND s.event_id = p_event_id AND s.user_id = v_uid) THEN
    RETURN 2;
  END IF;

  -- 12-20 #118(b): only over the fees the sheet loaded. The app shows an empty
  -- fee as 0, so the two are the same here. Fees are stored in cents.
  IF p_save ? 'expected_fee'
     AND COALESCE(v_fee, 0) <> round(COALESCE((p_save ->> 'expected_fee')::numeric, 0), 2) THEN
    RETURN 0;
  END IF;
  PERFORM 1 FROM event_members m WHERE m.event_id = p_event_id ORDER BY m.user_id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1
               FROM jsonb_to_recordset(v_members) AS r(user_id uuid, expected numeric, fee numeric)
               LEFT JOIN event_members m ON m.event_id = p_event_id AND m.user_id = r.user_id
              WHERE m.user_id IS NULL OR COALESCE(m.fee, 0) <> round(COALESCE(r.expected, 0), 2)) THEN
    RETURN 0;
  END IF;
  IF EXISTS (SELECT 1
               FROM jsonb_to_recordset(v_added) AS r(user_id uuid, fee numeric)
               JOIN event_members m ON m.event_id = p_event_id AND m.user_id = r.user_id
              WHERE COALESCE(m.fee, 0) <> round(COALESCE(r.fee, 0), 2)) THEN
    RETURN 0;
  END IF;

  IF p_save ?| ARRAY['fee', 'payment_status', 'internal_notes'] THEN
    UPDATE events e
       SET fee = CASE WHEN p_save ? 'fee' THEN round((p_save ->> 'fee')::numeric, 2) ELSE e.fee END,
           payment_status = CASE WHEN p_save ? 'payment_status' THEN p_save ->> 'payment_status' ELSE e.payment_status END,
           internal_notes = CASE WHEN p_save ? 'internal_notes' THEN p_save ->> 'internal_notes' ELSE e.internal_notes END
     WHERE e.id = p_event_id;
  END IF;
  -- Only the fees that change (each one that does tells its musician, 068).
  UPDATE event_members m
     SET fee = round(COALESCE(r.fee, 0), 2)
    FROM jsonb_to_recordset(v_members) AS r(user_id uuid, expected numeric, fee numeric)
   WHERE m.event_id = p_event_id AND m.user_id = r.user_id
     AND COALESCE(m.fee, 0) <> round(COALESCE(r.fee, 0), 2);

  -- Someone else's request with this id fails here (23505) and nothing is saved.
  INSERT INTO event_fee_saves (request_id, event_id, user_id) VALUES (p_request, p_event_id, v_uid);
  DELETE FROM event_fee_saves s WHERE s.user_id = v_uid AND s.saved_at < now() - interval '90 days';
  RETURN 1;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_save_event_fees(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_save_event_fees(uuid, uuid, jsonb) TO authenticated;

COMMIT;
