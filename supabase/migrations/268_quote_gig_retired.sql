-- ============================================================================
-- 268 · A deleted or cancelled gig takes its quote's cards with it
-- (final audit 12-18 #10).
--
-- Deleting a confirmed gig keeps its accepted quote as a record (the app drops
-- only the link). 246's bw_my_quote_reminders then fell back to the quote's own
-- date: members kept the "Date confirmed" card for a gig that no longer
-- exists, and admins got "Quote accepted – create the gig" again. A cancelled
-- gig did the same.
--
-- Additive: quotes.gig_retired_at (when the quote's gig was deleted), set by a
-- BEFORE DELETE trigger on events (before 002's ON DELETE SET NULL clears the
-- link); bw_my_quote_reminders, as 246 wrote it, leaves out a quote whose gig
-- is cancelled, or was deleted and has none now. An accepted quote still
-- waiting for its first gig keeps both cards; a new gig for it brings them
-- back. A new quote never starts retired (re-audit #7: a duplicate copied the
-- mark; BEFORE INSERT trigger bw_quote_new_not_retired on quotes clears it).
-- No row is changed by the migration itself; no grant changes.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.quote_date_reminders') IS NULL
     OR to_regprocedure('public.bw_my_quote_reminders()') IS NULL
     OR to_regprocedure('public.bw_quote_gig_id(uuid)') IS NULL THEN
    RAISE EXCEPTION '268 needs 246 (quote_date_reminders, bw_my_quote_reminders) and 168 (bw_quote_gig_id)';
  END IF;
END;
$guard$;

ALTER TABLE public.quotes ADD COLUMN IF NOT EXISTS gig_retired_at timestamptz;

-- The quote's gig is going: an accepted quote left with no other event marks it.
CREATE OR REPLACE FUNCTION public.bw_trg_quote_gig_retired()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.quotes q SET gig_retired_at = now()
   WHERE q.band_id = OLD.band_id
     AND (q.converted_to_event_id = OLD.id OR q.id = OLD.quote_id)
     AND lower(coalesce(q.status::text, '')) = 'accepted'
     AND NOT EXISTS (SELECT 1 FROM public.events e
                      WHERE e.id <> OLD.id AND e.band_id = q.band_id
                        AND (e.id = q.converted_to_event_id OR e.quote_id = q.id));
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_gig_retired() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_quote_gig_retired ON public.events;
CREATE TRIGGER bw_quote_gig_retired
  BEFORE DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_quote_gig_retired();

-- Re-audit #7: a new quote never starts retired. Duplicate copied the mark of
-- a quote whose gig was deleted, and the copy's own booking lost both cards;
-- an older app sends every column, so the database clears it.
CREATE OR REPLACE FUNCTION public.bw_trg_quote_new_not_retired()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.gig_retired_at := NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_new_not_retired() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_quote_new_not_retired ON public.quotes;
CREATE TRIGGER bw_quote_new_not_retired
  BEFORE INSERT ON public.quotes
  FOR EACH ROW WHEN (NEW.gig_retired_at IS NOT NULL)
  EXECUTE FUNCTION public.bw_trg_quote_new_not_retired();

-- 246's, with the cancelled or deleted gig left out (marked 268 below).
CREATE OR REPLACE FUNCTION public.bw_my_quote_reminders()
RETURNS TABLE (
  kind text,
  quote_id uuid,
  band_id uuid,
  band_name text,
  event_id uuid,
  event_date date,
  start_time time,
  end_time time,
  venue_name text,
  venue_city text,
  client_name text,
  title text,
  accepted_at timestamptz,
  acked boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_today date;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  v_today := public.bw_date_hold_today();
  RETURN QUERY
  WITH mine AS (
    SELECT bm.band_id, bool_or(bm.role::text = 'admin') AS is_admin
      FROM public.band_members bm
     WHERE bm.user_id = v_uid AND coalesce(bm.is_active, true) AND bm.band_id IS NOT NULL
     GROUP BY bm.band_id
  ),
  cand AS (
    SELECT 'create_gig'::text AS k, q.id AS qid, NULL::timestamptz AS acked_at
      FROM public.quotes q JOIN mine m ON m.band_id = q.band_id AND m.is_admin
     WHERE lower(coalesce(q.status::text, '')) = 'accepted'
    UNION ALL
    SELECT 'date_confirmed'::text, r.quote_id, r.acked_at
      FROM public.quote_date_reminders r
      JOIN mine m ON m.band_id = r.band_id AND NOT m.is_admin
     WHERE r.user_id = v_uid
  ),
  placed AS (
    SELECT c.k, c.qid, c.acked_at, q.band_id AS bid, q.client_name AS client, q.event_name AS ename, q.accepted_at AS acc,
           q.status::text AS qstatus, g.id AS gid, g.status AS gstatus, q.gig_retired_at AS retired,
           coalesce(g.d, q.event_date) AS d,
           coalesce(g.s, q.event_time_start) AS s,
           coalesce(g.e, q.event_time_end) AS e,
           coalesce(nullif(btrim(g.v), ''), q.venue_name::text) AS v,
           coalesce(nullif(btrim(g.c), ''), q.venue_city::text) AS c
      FROM cand c
      JOIN public.quotes q ON q.id = c.qid
      LEFT JOIN LATERAL (
        SELECT e.id, lower(coalesce(e.status::text, '')) AS status, coalesce(e.event_date, e.date) AS d,
               coalesce(e.start_time, e."time") AS s, e.end_time AS e,
               coalesce(nullif(btrim(e.venue_name), ''), e.venue) AS v, e.venue_city::text AS c
          FROM public.events e WHERE e.id = public.bw_quote_gig_id(q.id)
      ) g ON true
  )
  SELECT p.k, p.qid, p.bid, b.name::text, p.gid, p.d, p.s, p.e,
         nullif(nullif(btrim(p.v), ''), 'TBD'), nullif(btrim(p.c), ''),
         CASE WHEN p.k = 'create_gig' THEN p.client::text END,
         CASE WHEN p.k = 'create_gig' THEN p.ename::text END,
         CASE WHEN p.k = 'create_gig' THEN p.acc END,
         p.acked_at IS NOT NULL
    FROM placed p
    LEFT JOIN public.bands b ON b.id = p.bid
   WHERE lower(coalesce(p.qstatus, '')) = 'accepted'
     AND (p.d IS NULL OR p.d >= v_today)
     -- The member's card needs a day; the admin's goes once the gig is confirmed.
     AND (p.k <> 'date_confirmed' OR p.d IS NOT NULL)
     AND (p.k <> 'create_gig' OR coalesce(p.gstatus, '') NOT IN ('confirmed', 'completed'))
     -- 268: a gig deleted or cancelled takes its cards with it (the quote stays
     -- as a record); a quote still waiting for its first gig keeps them.
     AND coalesce(p.gstatus, '') NOT IN ('cancelled', 'canceled')
     AND (p.gid IS NOT NULL OR p.retired IS NULL)
   ORDER BY p.d NULLS LAST, p.s NULLS FIRST, p.qid;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_my_quote_reminders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_quote_reminders() TO authenticated;

COMMIT;
