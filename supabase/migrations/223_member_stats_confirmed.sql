-- ============================================================================
-- 223: member stats count only closed payouts as paid (M1 follow-up)
-- ----------------------------------------------------------------------------
-- bw_member_stats (083, last redefined by 178) counted a payout as paid the
-- moment an admin marked it. Since 221 a payout is SENT when the admin marks
-- it and PAID only once it is closed, so the member page tile "Paid · year"
-- could read $600 while My money read $300 paid + $300 not confirmed.
-- Decided by the owner on 2026-12-06: «Solo confermati».
--
-- From here on, for gigs already played:
--   paid   = payouts that are closed: a row in payout_receipts (221). That is
--            the member's "Received", an admin's close after 30 days (221
--            says it counts as paid), or a payout paid before 221.
--   sent   = NEW column: marked by an admin, no receipt yet.
--   earned = unchanged (every gig played), so earned - paid - sent is what
--            nobody has paid yet.
-- Every other column and the rule of who may read a row (admins: the whole
-- band; a member: their own row) are exactly 178's.
--
-- A new output column changes the function's row type, so it is dropped and
-- created again in this transaction (CREATE OR REPLACE cannot do it), with
-- the same grants as before: authenticated only. An app from before 223
-- reads the columns by name and ignores the new one.
--
-- Needs 178 (bw_event_quote_private) and 221 (payout_receipts): the body is
-- plain SQL, so it raises without either.
-- Changes an existing function: applied with the owner's explicit OK.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.bw_member_stats(uuid, date, date, date);

CREATE FUNCTION public.bw_member_stats(
  p_band_id uuid,
  p_from date,
  p_to date,
  p_today date DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  user_id uuid,
  is_active boolean,
  gigs_played integer,
  gigs_upcoming integer,
  rehearsals integer,
  declined integer,
  pending integer,
  earned numeric,
  paid numeric,
  sent numeric
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH ev AS (
    SELECT e.id,
           e.event_date,
           (lower(coalesce(e.event_type::text, '')) = 'rehearsal') AS is_rehearsal,
           lower(coalesce(e.status::text, '')) AS ev_status
    FROM events e
    WHERE e.band_id = p_band_id
      AND e.event_date BETWEEN p_from AND p_to
      AND NOT public.bw_event_quote_private(e.id, e.status::text, e.event_type::text, e.quote_id)
  ),
  mine AS (
    SELECT em.user_id,
           lower(btrim(coalesce(em.status::text, ''))) AS answer,
           em.fee,
           em.paid_at,
           -- Closed (221): confirmed by the member, closed by an admin after 30 days, or paid before 221.
           EXISTS (SELECT 1 FROM payout_receipts pr WHERE pr.event_id = em.event_id AND pr.user_id = em.user_id) AS closed,
           ev.event_date,
           ev.is_rehearsal,
           ev.ev_status
    FROM event_members em
    JOIN ev ON ev.id = em.event_id
  ),
  marked AS (
    SELECT m.*,
           (NOT m.is_rehearsal AND m.ev_status IN ('confirmed', 'completed') AND m.answer = 'confirmed') AS booked_gig,
           (m.ev_status IN ('cancelled', 'canceled')) AS cancelled
    FROM mine m
  )
  SELECT bm.user_id,
         coalesce(bool_or(coalesce(bm.is_active, true)), true) AS is_active,
         count(*) FILTER (WHERE r.booked_gig AND r.event_date < p_today)::int AS gigs_played,
         count(*) FILTER (WHERE r.booked_gig AND r.event_date >= p_today)::int AS gigs_upcoming,
         count(*) FILTER (WHERE r.is_rehearsal AND NOT r.cancelled AND r.answer = 'confirmed' AND r.event_date < p_today)::int AS rehearsals,
         count(*) FILTER (WHERE r.answer = 'declined')::int AS declined,
         count(*) FILTER (WHERE r.answer = 'pending' AND NOT r.cancelled AND r.event_date >= p_today)::int AS pending,
         coalesce(sum(r.fee) FILTER (WHERE r.booked_gig AND r.event_date < p_today), 0)::numeric AS earned,
         coalesce(sum(r.fee) FILTER (WHERE r.booked_gig AND r.event_date < p_today AND r.paid_at IS NOT NULL AND r.closed), 0)::numeric AS paid,
         coalesce(sum(r.fee) FILTER (WHERE r.booked_gig AND r.event_date < p_today AND r.paid_at IS NOT NULL AND NOT r.closed), 0)::numeric AS sent
  FROM band_members bm
  LEFT JOIN marked r ON r.user_id = bm.user_id
  WHERE auth.uid() IS NOT NULL
    AND bm.band_id = p_band_id
    AND bm.user_id IS NOT NULL
    AND (
      public.bw_is_band_admin(p_band_id, auth.uid())
      OR (bm.user_id = auth.uid() AND public.bw_is_band_member(p_band_id, auth.uid()))
    )
  GROUP BY bm.user_id;
$$;

REVOKE ALL ON FUNCTION public.bw_member_stats(uuid, date, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_member_stats(uuid, date, date, date) TO authenticated;

COMMIT;
