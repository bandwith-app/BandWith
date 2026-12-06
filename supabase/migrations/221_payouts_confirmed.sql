-- ============================================================================
-- 221: payouts really paid, confirmed by who receives them (plans 12-05, M1)
-- ----------------------------------------------------------------------------
-- Until now a payout was "paid" the moment an admin ticked it (057 / 093 /
-- 207). From here on:
--   1. the musicians' shares stay locked until the client has paid the gig
--      in full (events.payment_status = 'paid'; a gig with no fee to collect
--      is never locked);
--   2. the admin pays from a "Pay" button: the app opens the member's own
--      payment link or copies their details, and the payout is recorded as
--      SENT (paid_at, as before);
--   3. each member says once how they want to be paid (method + handle);
--   4. the payout is CLOSED only when the member taps "Received";
--   5. a payout sent and never confirmed can be closed by an admin once 30
--      days have passed (decided 2026-12-06), and the record says an admin
--      closed it, not the musician.
-- BandWith still never moves money: it opens links and keeps the record.
--
-- Privacy (decided 2026-11-13: a member sees only their own fee and payout).
-- Nothing here is readable as a column or a table by a member about anyone
-- else, and the client's payment is never shown to members: the lock is
-- checked on the server and told only to who manages the gig.
--
-- What is added
--   payout_receipts            one row per closed payout (event, user, when,
--                              who closed it, the amount): confirmed by the
--                              member, or closed by an admin after 30 days.
--                              RLS on, NO grant and NO policy: read and
--                              written only through the functions below.
--                              Payouts already marked paid before this
--                              migration get a row with confirmed_by NULL:
--                              they stay closed, as they were (once, when
--                              the table is created; never on a second run).
--   member_payout_prefs        one row per person: preferred method + handle.
--                              RLS: a person reads their own row and nothing
--                              else. GRANT SELECT only; written through
--                              bw_set_my_payout_pref. Admins read it only
--                              through bw_event_payout_prefs, for the lineup
--                              of a band gig they manage.
--   bw_payout_receipts(event ids)         read, same rule as 207's
--                              bw_event_member_payouts: every row of the
--                              events the caller manages, their own elsewhere.
--   bw_confirm_payout_received(event)     the member, for their own payout
--                              that was marked paid. Idempotent.
--   bw_close_unconfirmed_payout(event, user)   who manages the gig, for a
--                              payout sent 30 days ago or more that the
--                              member never confirmed (SQLSTATE BW222 before
--                              that). The receipt keeps the admin in
--                              confirmed_by: read as by_admin, never as
--                              by_member. The whole rule is in this one
--                              function. Idempotent; it never rewrites a
--                              confirmation the member gave.
--   bw_pay_member / bw_pay_event_members  207's bw_set_member_payout(paid) /
--                              bw_mark_event_payouts with the new methods
--                              and the lock (SQLSTATE BW221 when the client
--                              has not paid in full). Correcting a payout
--                              already sent is never locked. An admin who
--                              pays their own share has nothing to confirm:
--                              it is closed at once.
--   bw_set_my_payout_pref(method, handle) / bw_event_payout_prefs(event)
--   trigger bw_payout_receipt_follows_payout on event_members: a payout
--                              unmarked, removed, or whose amount changed
--                              after it was closed (by the member or by an
--                              admin) loses its receipt: it is open again.
--
-- What is changed (the only change to something existing)
--   event_members_paid_method_known (207) accepts the new methods too:
--     cashapp, revolut, wise, upi, bizum, satispay, interac, payid, other.
--   Wider only: every value accepted before still is.
--
-- What is NOT changed: 093 / 186 / 207 functions, the guard (071 / 207), the
-- policies and grants of event_members and events. Apps already installed
-- keep marking payouts as before (no lock, the six old methods); those
-- payouts wait for the member's "Received" like any other.
--
-- Idempotent: safe to run more than once. Not applied by the app.
-- ============================================================================

BEGIN;

-- 207 must be there: the columns and the constraint this migration widens.
DO $$
BEGIN
  IF to_regprocedure('public.bw_set_member_payout(uuid, uuid, boolean, text, date, text)') IS NULL THEN
    RAISE EXCEPTION '221: 207 (payout method and date) is missing; apply it first';
  END IF;
END $$;

-- 1. The methods a payout may carry -------------------------------------------
ALTER TABLE public.event_members DROP CONSTRAINT IF EXISTS event_members_paid_method_known;
ALTER TABLE public.event_members ADD CONSTRAINT event_members_paid_method_known CHECK (
  paid_method IS NULL OR paid_method IN (
    'zelle', 'venmo', 'paypal', 'cash', 'check', 'bank',
    'cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other'
  )
);

-- 2. Receipts: the member's "Received" ----------------------------------------
DO $$
DECLARE
  v_new boolean := to_regclass('public.payout_receipts') IS NULL;
BEGIN
  CREATE TABLE IF NOT EXISTS public.payout_receipts (
    event_id     uuid NOT NULL,
    user_id      uuid NOT NULL,
    received_at  timestamptz NOT NULL DEFAULT now(),
    -- Who closed it: the member themselves ("Received"), or an admin after
    -- 30 days with no answer. NULL: paid before 221, closed as it was.
    confirmed_by uuid,
    -- What was closed (the fee at that moment).
    amount       numeric(10,2),
    PRIMARY KEY (event_id, user_id),
    FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE
  );
  -- Payouts marked paid before this migration stay closed. Only when the
  -- table is new: a second run must not close payouts still waiting.
  IF v_new THEN
    INSERT INTO public.payout_receipts (event_id, user_id, received_at, confirmed_by, amount)
    SELECT em.event_id, em.user_id, em.paid_at, NULL, em.fee
      FROM public.event_members em
     WHERE em.paid_at IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

COMMENT ON TABLE public.payout_receipts IS
  'A closed payout (221). confirmed_by = user_id: the member tapped Received; another user: an admin closed it after 30 days; NULL: paid before 221. No grant, no policy: read through bw_payout_receipts, written by bw_confirm_payout_received and bw_close_unconfirmed_payout.';

ALTER TABLE public.payout_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payout_receipts FROM PUBLIC;
REVOKE ALL ON public.payout_receipts FROM anon, authenticated;

-- A payout unmarked, or whose amount changed after it was closed, is no
-- longer the payout that was closed. (A row removed takes its
-- receipt with it: the foreign key.) Payouts from before 221 keep theirs
-- when only the amount is corrected, as they always could be.
CREATE OR REPLACE FUNCTION public.bw_payout_receipt_follows_payout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.paid_at IS NULL AND OLD.paid_at IS NOT NULL THEN
    DELETE FROM payout_receipts r WHERE r.event_id = NEW.event_id AND r.user_id = NEW.user_id;
  ELSIF NEW.fee IS DISTINCT FROM OLD.fee THEN
    DELETE FROM payout_receipts r
     WHERE r.event_id = NEW.event_id AND r.user_id = NEW.user_id AND r.confirmed_by IS NOT NULL;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_payout_receipt_follows_payout() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_payout_receipt_follows_payout ON public.event_members;
CREATE TRIGGER bw_payout_receipt_follows_payout
  AFTER UPDATE OF paid_at, fee ON public.event_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_payout_receipt_follows_payout();

-- Read: receipts of events (managers: every row; members: their own).
CREATE OR REPLACE FUNCTION public.bw_payout_receipts(p_event_ids uuid[] DEFAULT NULL)
RETURNS TABLE (event_id uuid, user_id uuid, received_at timestamptz, by_member boolean, by_admin boolean)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT r.event_id, r.user_id, r.received_at,
         r.confirmed_by IS NOT NULL AND r.confirmed_by = r.user_id,
         r.confirmed_by IS NOT NULL AND r.confirmed_by <> r.user_id
  FROM payout_receipts r
  WHERE auth.uid() IS NOT NULL
    AND (
      (p_event_ids IS NULL AND r.user_id = auth.uid())
      OR (
        p_event_ids IS NOT NULL
        AND r.event_id = ANY (p_event_ids)
        AND (r.user_id = auth.uid() OR public.bw_can_manage_event(r.event_id))
      )
    );
$$;

REVOKE ALL ON FUNCTION public.bw_payout_receipts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_payout_receipts(uuid[]) TO authenticated;

-- Write: "Received", by the member the payout is for.
CREATE OR REPLACE FUNCTION public.bw_confirm_payout_received(p_event_id uuid)
RETURNS TABLE (event_id uuid, user_id uuid, received_at timestamptz, by_member boolean, by_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_fee numeric;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in to confirm a payout' USING ERRCODE = '42501';
  END IF;
  SELECT em.fee INTO v_fee
    FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = v_me AND em.paid_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No payout to confirm on this event' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO payout_receipts AS r (event_id, user_id, received_at, confirmed_by, amount)
  VALUES (p_event_id, v_me, now(), v_me, v_fee)
  ON CONFLICT ON CONSTRAINT payout_receipts_pkey DO NOTHING;
  RETURN QUERY
    SELECT r.event_id, r.user_id, r.received_at,
           r.confirmed_by IS NOT NULL AND r.confirmed_by = r.user_id,
           r.confirmed_by IS NOT NULL AND r.confirmed_by <> r.user_id
      FROM payout_receipts r
     WHERE r.event_id = p_event_id AND r.user_id = v_me;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_confirm_payout_received(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_confirm_payout_received(uuid) TO authenticated;

-- Write: an admin closes a payout the member never confirmed. The whole rule
-- lives here (who, and after how long), so it is one place to change:
-- whoever manages the gig, once the payout has been sent for 30 days
-- (paid_at: when it was marked, not the day typed on it). The receipt keeps
-- the admin, so it never reads as confirmed by the member; a confirmation the
-- member already gave is left as it is.
CREATE OR REPLACE FUNCTION public.bw_close_unconfirmed_payout(p_event_id uuid, p_user_id uuid)
RETURNS TABLE (event_id uuid, user_id uuid, received_at timestamptz, by_member boolean, by_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  c_after CONSTANT interval := interval '30 days';
  v_me uuid := auth.uid();
  v_fee numeric;
  v_sent timestamptz;
BEGIN
  IF v_me IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can close a payout' USING ERRCODE = '42501';
  END IF;
  SELECT em.fee, em.paid_at INTO v_fee, v_sent
    FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = p_user_id AND em.paid_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No payout sent to close on this event' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = p_event_id AND r.user_id = p_user_id) THEN
    IF v_sent > now() - c_after THEN
      RAISE EXCEPTION 'A payout can be closed 30 days after it was sent' USING ERRCODE = 'BW222';
    END IF;
    INSERT INTO payout_receipts (event_id, user_id, received_at, confirmed_by, amount)
    VALUES (p_event_id, p_user_id, now(), v_me, v_fee)
    ON CONFLICT ON CONSTRAINT payout_receipts_pkey DO NOTHING;
  END IF;
  RETURN QUERY
    SELECT r.event_id, r.user_id, r.received_at,
           r.confirmed_by IS NOT NULL AND r.confirmed_by = r.user_id,
           r.confirmed_by IS NOT NULL AND r.confirmed_by <> r.user_id
      FROM payout_receipts r
     WHERE r.event_id = p_event_id AND r.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_close_unconfirmed_payout(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_close_unconfirmed_payout(uuid, uuid) TO authenticated;

-- 3. Locked shares and the "Pay" writes ---------------------------------------
-- Locked: a band gig with a fee to collect that the client has not paid in
-- full. Internal: who manages the gig learns it from bw_pay_member's answer
-- (and already reads the client's payment); members never do.
CREATE OR REPLACE FUNCTION public.bw_event_shares_locked(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM events e
     WHERE e.id = p_event_id
       AND e.band_id IS NOT NULL
       AND coalesce(e.fee, 0) > 0
       AND lower(coalesce(e.payment_status::text, '')) <> 'paid'
  );
$$;

REVOKE ALL ON FUNCTION public.bw_event_shares_locked(uuid) FROM PUBLIC, anon, authenticated;

-- What a payout may carry: 207's bw_check_payout_details with the new methods.
CREATE OR REPLACE FUNCTION public.bw_check_payout_details_v2(p_method text, p_paid_on date, p_note text)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
BEGIN
  IF p_method IS NOT NULL AND p_method NOT IN (
       'zelle', 'venmo', 'paypal', 'cash', 'check', 'bank',
       'cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other') THEN
    RAISE EXCEPTION 'Unknown payout method' USING ERRCODE = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_note, ''))) > 120 THEN
    RAISE EXCEPTION 'The payout note is 120 characters at most' USING ERRCODE = '22001';
  END IF;
  -- One day ahead: the admin's "today" can be tomorrow in UTC.
  IF p_paid_on IS NOT NULL AND (p_paid_on < DATE '2000-01-01' OR p_paid_on > (now() AT TIME ZONE 'utc')::date + 1) THEN
    RAISE EXCEPTION 'The payout date is out of range' USING ERRCODE = '22008';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_check_payout_details_v2(text, date, text) FROM PUBLIC, anon, authenticated;

-- The caller's own payout of an event, when it is marked paid, gets its
-- receipt: who pays themselves is who receives. Internal.
CREATE OR REPLACE FUNCTION public.bw_receipt_for_own_payout(p_event_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  INSERT INTO payout_receipts (event_id, user_id, received_at, confirmed_by, amount)
  SELECT em.event_id, em.user_id, now(), em.user_id, em.fee
    FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = auth.uid() AND em.paid_at IS NOT NULL
  ON CONFLICT ON CONSTRAINT payout_receipts_pkey DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.bw_receipt_for_own_payout(uuid) FROM PUBLIC, anon, authenticated;

-- One musician paid (sent), or the details of a payout already sent corrected.
CREATE OR REPLACE FUNCTION public.bw_pay_member(
  p_event_id uuid,
  p_user_id uuid,
  p_method text DEFAULT NULL,
  p_paid_on date DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS TABLE (user_id uuid, paid_at timestamptz, paid_method text, paid_on date, paid_note text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_paid_at timestamptz;
BEGIN
  IF NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can mark payouts' USING ERRCODE = '42501';
  END IF;
  PERFORM public.bw_check_payout_details_v2(p_method, p_paid_on, p_note);
  SELECT em.paid_at INTO v_paid_at
    FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = p_user_id AND COALESCE(em.status, '') <> 'declined';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such musician on this event' USING ERRCODE = 'P0002';
  END IF;
  -- A new payout waits for the client's money; a correction never does.
  IF v_paid_at IS NULL AND public.bw_event_shares_locked(p_event_id) THEN
    RAISE EXCEPTION 'The client has not paid this gig in full yet' USING ERRCODE = 'BW221';
  END IF;
  RETURN QUERY
    UPDATE event_members em
       SET paid_at = coalesce(em.paid_at, now()),
           paid_method = p_method,
           paid_on = coalesce(p_paid_on, (now() AT TIME ZONE 'utc')::date),
           paid_note = nullif(btrim(coalesce(p_note, '')), '')
     WHERE em.event_id = p_event_id
       AND em.user_id = p_user_id
       AND COALESCE(em.status, '') <> 'declined'
    RETURNING em.user_id, em.paid_at, em.paid_method, em.paid_on, em.paid_note;
  -- An admin paying their own share is the one who receives it: nothing to confirm.
  IF p_user_id = auth.uid() THEN
    PERFORM public.bw_receipt_for_own_payout(p_event_id);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_pay_member(uuid, uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_pay_member(uuid, uuid, text, date, text) TO authenticated;

-- Everyone owed (confirmed, a fee above 0, unpaid: 186) paid with one method and date.
CREATE OR REPLACE FUNCTION public.bw_pay_event_members(
  p_event_id uuid,
  p_method text DEFAULT NULL,
  p_paid_on date DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS TABLE (user_id uuid, paid_at timestamptz, paid_method text, paid_on date, paid_note text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can mark payouts' USING ERRCODE = '42501';
  END IF;
  PERFORM public.bw_check_payout_details_v2(p_method, p_paid_on, p_note);
  IF public.bw_event_shares_locked(p_event_id) THEN
    RAISE EXCEPTION 'The client has not paid this gig in full yet' USING ERRCODE = 'BW221';
  END IF;
  RETURN QUERY
    UPDATE event_members em
       SET paid_at = now(),
           paid_method = p_method,
           paid_on = coalesce(p_paid_on, (now() AT TIME ZONE 'utc')::date),
           paid_note = nullif(btrim(coalesce(p_note, '')), '')
     WHERE em.event_id = p_event_id
       AND em.paid_at IS NULL
       AND lower(COALESCE(em.status, '')) = 'confirmed'
       AND COALESCE(em.fee, 0) > 0
    RETURNING em.user_id, em.paid_at, em.paid_method, em.paid_on, em.paid_note;
  -- The admin's own share, when it was among them: nothing to confirm.
  PERFORM public.bw_receipt_for_own_payout(p_event_id);
END;
$$;

REVOKE ALL ON FUNCTION public.bw_pay_event_members(uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_pay_event_members(uuid, text, date, text) TO authenticated;

-- 4. How each member wants to be paid -----------------------------------------
CREATE TABLE IF NOT EXISTS public.member_payout_prefs (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  method     text NOT NULL,
  -- PayPal.Me name, Venmo name, $cashtag, IBAN, phone, UPI id…; none for cash or check.
  handle     text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT member_payout_prefs_method_known CHECK (method IN (
    'zelle', 'venmo', 'paypal', 'cash', 'check', 'bank',
    'cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other')),
  CONSTRAINT member_payout_prefs_handle_short CHECK (handle IS NULL OR char_length(handle) BETWEEN 1 AND 140),
  CONSTRAINT member_payout_prefs_handle_needed CHECK (handle IS NOT NULL OR method IN ('cash', 'check'))
);

COMMENT ON TABLE public.member_payout_prefs IS
  'How a person wants to be paid: method + handle (221). RLS: a person reads only their own row; written by bw_set_my_payout_pref; admins read through bw_event_payout_prefs, for the lineup of a gig they manage.';

ALTER TABLE public.member_payout_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_payout_prefs_select_own ON public.member_payout_prefs;
CREATE POLICY member_payout_prefs_select_own ON public.member_payout_prefs
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Read your own row (the policy above); every write goes through the function.
REVOKE ALL ON public.member_payout_prefs FROM PUBLIC;
REVOKE ALL ON public.member_payout_prefs FROM anon, authenticated;
GRANT SELECT ON public.member_payout_prefs TO authenticated;

-- The signed-in person sets (or, with no method, removes) their preference.
CREATE OR REPLACE FUNCTION public.bw_set_my_payout_pref(p_method text, p_handle text DEFAULT NULL)
RETURNS TABLE (method text, handle text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_method text := nullif(btrim(coalesce(p_method, '')), '');
  v_handle text := nullif(btrim(coalesce(p_handle, '')), '');
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in to say how you want to be paid' USING ERRCODE = '42501';
  END IF;
  IF v_method IS NULL THEN
    DELETE FROM member_payout_prefs p WHERE p.user_id = v_me;
    RETURN;
  END IF;
  IF v_method NOT IN (
       'zelle', 'venmo', 'paypal', 'cash', 'check', 'bank',
       'cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other') THEN
    RAISE EXCEPTION 'Unknown payout method' USING ERRCODE = '22023';
  END IF;
  IF v_method IN ('cash', 'check') THEN
    v_handle := NULL;
  ELSIF v_handle IS NULL THEN
    RAISE EXCEPTION 'Say where to send the money' USING ERRCODE = '22023';
  ELSIF char_length(v_handle) > 140 THEN
    RAISE EXCEPTION 'That is too long (140 characters at most)' USING ERRCODE = '22001';
  END IF;
  INSERT INTO member_payout_prefs AS p (user_id, method, handle, updated_at)
  VALUES (v_me, v_method, v_handle, now())
  ON CONFLICT ON CONSTRAINT member_payout_prefs_pkey DO UPDATE
    SET method = EXCLUDED.method, handle = EXCLUDED.handle, updated_at = now();
  RETURN QUERY SELECT v_method, v_handle;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_set_my_payout_pref(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_set_my_payout_pref(text, text) TO authenticated;

-- Who manages a band gig reads how its lineup wants to be paid. Nobody else,
-- and never outside a gig: a personal gig or an event of another band gives
-- no rows.
CREATE OR REPLACE FUNCTION public.bw_event_payout_prefs(p_event_id uuid)
RETURNS TABLE (user_id uuid, method text, handle text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT p.user_id, p.method, p.handle
  FROM member_payout_prefs p
  JOIN event_members em ON em.user_id = p.user_id AND em.event_id = p_event_id
  JOIN events e ON e.id = em.event_id
  WHERE auth.uid() IS NOT NULL
    AND e.band_id IS NOT NULL
    AND public.bw_is_band_admin(e.band_id, auth.uid())
    AND COALESCE(em.status, '') <> 'declined';
$$;

REVOKE ALL ON FUNCTION public.bw_event_payout_prefs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_payout_prefs(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
