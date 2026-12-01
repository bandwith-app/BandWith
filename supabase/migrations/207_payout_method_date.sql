-- ============================================================================
-- 207: payouts, how and when (plan docs/plans/rider-stage-finance.md, F3)
-- ----------------------------------------------------------------------------
-- Marking a musician paid (event_members.paid_at, 057 / 093) now also records
--   paid_method  'zelle' | 'venmo' | 'paypal' | 'cash' | 'check' | 'bank'
--   paid_on      the day the money was sent (the admin's date, editable;
--                paid_at stays the moment the box was ticked)
--   paid_note    an optional short note, 120 characters at most
-- BandWith records the payment; it never moves money.
--
-- Privacy (decided 2026-11-13: a member sees only their own fee and payout).
-- event_members is readable by the whole band as a lineup, so since 071 its
-- money columns have NO column grant and are read through SECURITY DEFINER
-- functions. The three new columns follow fee / paid_at: unlike 204 / 205
-- there is deliberately no GRANT on them, to authenticated or to anon. The
-- migration stops if event_members is readable table-wide (a database
-- before 071), where they would be readable by every member.
--
-- Read:
--   bw_event_member_payouts(event ids)  bw_event_member_money (178) plus the
--     three columns, same rule: every row of the events the caller manages,
--     the caller's own row elsewhere. bw_event_member_money is left as it is
--     for apps already installed.
--   bw_member_statement(band, user, from, to)  one musician's gigs in a
--     period (the gigs bw_member_stats counts: not rehearsals, gig confirmed
--     or completed, musician confirmed) with fee, paid or not, method, date
--     and note. An admin of the band gets any musician; a member only
--     themselves; anyone else gets no rows.
-- Write (admins of the event only, as 093 / 186):
--   bw_set_member_payout(event, user, paid, method, paid_on, note)
--   bw_mark_event_payouts(event, method, paid_on, note)   who is owed (186)
-- bw_set_member_paid (093) and bw_mark_event_paid (186) are unchanged: apps
-- already installed keep marking paid without a method. A trigger empties
-- method, date and note whenever paid_at is empty, so unmarking clears them
-- whichever app does it.
--
-- bw_guard_event_member_update (071): the own-row policy lets a member
-- update their answer; the guard now refuses the three new columns too.
--
-- Additive, idempotent: safe to run more than once. Not applied by the app;
-- applied at release time.
-- ============================================================================

BEGIN;

ALTER TABLE public.event_members ADD COLUMN IF NOT EXISTS paid_method text;
ALTER TABLE public.event_members ADD COLUMN IF NOT EXISTS paid_on date;
ALTER TABLE public.event_members ADD COLUMN IF NOT EXISTS paid_note text;

COMMENT ON COLUMN public.event_members.paid_method IS
  'How the band paid this member (zelle, venmo, paypal, cash, check, bank). No column grant: read through bw_event_member_payouts / bw_member_statement.';
COMMENT ON COLUMN public.event_members.paid_on IS
  'The day the payout was sent, as the admin entered it. No column grant.';
COMMENT ON COLUMN public.event_members.paid_note IS
  'Optional note on the payout (120 characters at most); the member reads their own. No column grant.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_members_paid_method_known') THEN
    ALTER TABLE public.event_members ADD CONSTRAINT event_members_paid_method_known CHECK (
      paid_method IS NULL OR paid_method IN ('zelle', 'venmo', 'paypal', 'cash', 'check', 'bank')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_members_paid_note_short') THEN
    ALTER TABLE public.event_members ADD CONSTRAINT event_members_paid_note_short CHECK (
      paid_note IS NULL OR char_length(paid_note) <= 120
    );
  END IF;
END $$;

-- No GRANT on the new columns (see the header). Stop rather than leak them.
DO $$
BEGIN
  IF has_column_privilege('authenticated', 'public.event_members', 'paid_note', 'SELECT')
     OR has_column_privilege('anon', 'public.event_members', 'paid_note', 'SELECT') THEN
    RAISE EXCEPTION '207: event_members is readable table-wide; apply 071 (column grants) first';
  END IF;
END $$;

-- --------------------------------------------------------------------
-- Method, date and note exist only while the payout is marked paid
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_paid_details_follow_paid_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.paid_at IS NULL THEN
    NEW.paid_method := NULL;
    NEW.paid_on := NULL;
    NEW.paid_note := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- Fires after bw_guard_event_member_update (triggers run in name order).
DROP TRIGGER IF EXISTS bw_paid_details_follow_paid_at ON public.event_members;
CREATE TRIGGER bw_paid_details_follow_paid_at
  BEFORE INSERT OR UPDATE ON public.event_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_paid_details_follow_paid_at();

-- --------------------------------------------------------------------
-- Non-managers may change only their answer on their own row (071),
-- now with the three new columns among the refused ones
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_guard_event_member_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- service role / server-side jobs
  END IF;
  IF public.bw_can_manage_event(NEW.event_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.fee IS DISTINCT FROM OLD.fee
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
     OR NEW.paid_method IS DISTINCT FROM OLD.paid_method
     OR NEW.paid_on IS DISTINCT FROM OLD.paid_on
     OR NEW.paid_note IS DISTINCT FROM OLD.paid_note
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only band admins can change fees, roles or payouts' USING ERRCODE = '42501';
  END IF;
  -- status, responded_at, decline_reason, notes: the member's answer.
  RETURN NEW;
END;
$$;

-- --------------------------------------------------------------------
-- Read: payouts of events (managers: every row; members: their own)
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_event_member_payouts(p_event_ids uuid[] DEFAULT NULL)
RETURNS TABLE (
  event_id uuid,
  user_id uuid,
  fee numeric,
  paid_at timestamptz,
  paid_method text,
  paid_on date,
  paid_note text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT em.event_id, em.user_id, em.fee::numeric, em.paid_at, em.paid_method, em.paid_on, em.paid_note
  FROM event_members em
  WHERE auth.uid() IS NOT NULL
    AND NOT public.bw_event_quote_hidden(em.event_id)
    AND (
      (p_event_ids IS NULL AND em.user_id = auth.uid())
      OR (
        p_event_ids IS NOT NULL
        AND em.event_id = ANY (p_event_ids)
        AND (em.user_id = auth.uid() OR public.bw_can_manage_event(em.event_id))
      )
    );
$$;

REVOKE ALL ON FUNCTION public.bw_event_member_payouts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_member_payouts(uuid[]) TO authenticated;

-- --------------------------------------------------------------------
-- Read: one musician's statement for a period
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_member_statement(
  p_band_id uuid,
  p_user_id uuid,
  p_from date,
  p_to date
)
RETURNS TABLE (
  event_id uuid,
  title text,
  event_date date,
  venue text,
  fee numeric,
  paid_at timestamptz,
  paid_method text,
  paid_on date,
  paid_note text
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT e.id,
         e.title::text,
         e.event_date,
         coalesce(nullif(btrim(e.venue_name::text), ''), nullif(btrim(e.venue::text), '')),
         coalesce(em.fee, 0)::numeric,
         em.paid_at,
         em.paid_method,
         em.paid_on,
         em.paid_note
  FROM events e
  JOIN event_members em ON em.event_id = e.id AND em.user_id = p_user_id
  WHERE auth.uid() IS NOT NULL
    AND e.band_id = p_band_id
    AND e.event_date BETWEEN p_from AND p_to
    -- The gigs bw_member_stats (083) counts as booked.
    AND lower(coalesce(e.event_type::text, '')) <> 'rehearsal'
    AND lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed')
    AND lower(coalesce(em.status::text, '')) = 'confirmed'
    AND (
      public.bw_is_band_admin(p_band_id, auth.uid())
      OR (p_user_id = auth.uid() AND public.bw_is_band_member(p_band_id, auth.uid()))
    )
  ORDER BY e.event_date, e.id;
$$;

REVOKE ALL ON FUNCTION public.bw_member_statement(uuid, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_member_statement(uuid, uuid, date, date) TO authenticated;

-- --------------------------------------------------------------------
-- Write: what a payout may carry (shared by the two functions below)
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_check_payout_details(p_method text, p_paid_on date, p_note text)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
BEGIN
  IF p_method IS NOT NULL AND p_method NOT IN ('zelle', 'venmo', 'paypal', 'cash', 'check', 'bank') THEN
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

REVOKE ALL ON FUNCTION public.bw_check_payout_details(text, date, text) FROM PUBLIC, anon, authenticated;

-- --------------------------------------------------------------------
-- Write: one musician paid (with how and when) or not paid
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_set_member_payout(
  p_event_id uuid,
  p_user_id uuid,
  p_paid boolean,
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
  IF coalesce(p_paid, false) THEN
    PERFORM public.bw_check_payout_details(p_method, p_paid_on, p_note);
  END IF;
  RETURN QUERY
    UPDATE event_members em
       SET paid_at = CASE WHEN coalesce(p_paid, false) THEN coalesce(em.paid_at, now()) ELSE NULL END,
           -- Marking again corrects the details; not paid empties them (trigger too).
           paid_method = CASE WHEN coalesce(p_paid, false) THEN p_method ELSE NULL END,
           paid_on = CASE WHEN coalesce(p_paid, false) THEN coalesce(p_paid_on, (now() AT TIME ZONE 'utc')::date) ELSE NULL END,
           paid_note = CASE WHEN coalesce(p_paid, false) THEN nullif(btrim(coalesce(p_note, '')), '') ELSE NULL END
     WHERE em.event_id = p_event_id
       AND em.user_id = p_user_id
       AND COALESCE(em.status, '') <> 'declined'
    RETURNING em.user_id, em.paid_at, em.paid_method, em.paid_on, em.paid_note;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such musician on this event' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_set_member_payout(uuid, uuid, boolean, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_set_member_payout(uuid, uuid, boolean, text, date, text) TO authenticated;

-- --------------------------------------------------------------------
-- Write: "Mark all as paid" with one method and date; who is owed (186)
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_mark_event_payouts(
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
  PERFORM public.bw_check_payout_details(p_method, p_paid_on, p_note);
  RETURN QUERY
    UPDATE event_members em
       SET paid_at = now(),
           paid_method = p_method,
           paid_on = coalesce(p_paid_on, (now() AT TIME ZONE 'utc')::date),
           paid_note = nullif(btrim(coalesce(p_note, '')), '')
     WHERE em.event_id = p_event_id
       AND em.paid_at IS NULL
       -- 186: who is owed, as payoutsDue lists them.
       AND lower(COALESCE(em.status, '')) = 'confirmed'
       AND COALESCE(em.fee, 0) > 0
    RETURNING em.user_id, em.paid_at, em.paid_method, em.paid_on, em.paid_note;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_mark_event_payouts(uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_mark_event_payouts(uuid, text, date, text) TO authenticated;

COMMIT;
