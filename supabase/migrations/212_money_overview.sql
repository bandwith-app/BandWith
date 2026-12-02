-- ============================================================================
-- 212: money overview (plan docs/plans/rider-stage-finance.md, F6)
-- ----------------------------------------------------------------------------
-- Analytics replaces "Total revenue" with a money overview for admins:
-- Booked · Collected · To collect · Musicians · Expenses · Net, a month chart
-- on cash basis (by payment date), profit per gig, clients who owe and the
-- musicians' year totals. Every number is worked out by one pure module in
-- the app (src/lib/moneyOverview.ts) from the rows this migration returns,
-- so the overview and the gig cards cannot disagree.
--
-- What is added
--   events.deposit_paid_on / events.paid_on
--       the day the band recorded the client's deposit and the day it
--       recorded the gig as paid. Kept by a trigger, so they are right
--       whichever app (or function: 168 / 185) flips deposit_paid or
--       payment_status: set to today when it TURNS on (a new row, or the
--       flag going from off to on; unless the writer gave a day), cleared
--       when it turns off. A flag written again while already on moves
--       nothing: 185's bw_quote_balance_mark_paid writes deposit_paid =
--       true again when the balance is paid, and a deposit received weeks
--       earlier (or before this migration, with no day on record) must not
--       land on the balance's day. No column grant: since 081
--       events is read column by column and the client's payments are
--       admin-only (078); they are read only through the function below.
--       Existing rows are not rewritten: for payments recorded before this
--       migration the function falls back to the quote's timeline (the
--       deposit_received activity, balance_paid_at), and the app to the
--       gig's date.
--   bw_money_overview(band, from, to)
--       admins of the band only (it raises 42501 for anyone else, anon has
--       no EXECUTE). One JSON object: the band's gigs dated in the period
--       or with money moving in it, their musicians' fees and payouts
--       (207), the deputies who said yes, and the band's expenses (005 /
--       204). Read-only.
--
--   The overview's days without a stamp of their own (a payout with only
--       paid_at, a deposit or balance recorded before this migration) are
--       211's bw_money_day(moment): a payment at 23:30 in New York on the
--       last of the month belongs to that month, as the app shows it.
--
--   "Today" for those stamps is 211's bw_money_today(): the day where the
--       acting admin is (the device's zone when the calling function set
--       bw.user_tz, 195; else profiles.timezone, which the app keeps in
--       step with the device), else America/New_York (also for server-side
--       writes with no user). Never UTC: a payment recorded on a New York
--       evening would fall on the next day, and on December 31 in the next
--       year. Bands store no time zone of their own. 211 must be applied
--       first: this migration stops if the function is missing.
--
-- Additive and idempotent. When it is called the function reads columns of
-- 183 (quote_links.deposit_received_amount), 185 (quote_links.balance_sent),
-- 204 (distance on transactions) and 207 (paid_on, paid_method on
-- event_members): apply it after them (nothing raises at apply time).
-- ============================================================================

BEGIN;

-- 1. When the client's money was recorded -------------------------------------
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS deposit_paid_on date;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS paid_on date;

COMMENT ON COLUMN public.events.deposit_paid_on IS
  'The day the client''s deposit was recorded as received (212). Kept by bw_event_payment_days. No column grant: read through bw_money_overview (admins).';
COMMENT ON COLUMN public.events.paid_on IS
  'The day the gig was recorded as paid by the client (212). Kept by bw_event_payment_days. No column grant: read through bw_money_overview (admins).';

-- events is read column by column since 081: the new columns must not be
-- readable by members (or anyone) directly.
DO $$
BEGIN
  IF has_column_privilege('authenticated', 'public.events', 'paid_on', 'SELECT')
     OR has_column_privilege('anon', 'public.events', 'paid_on', 'SELECT')
     OR has_column_privilege('authenticated', 'public.events', 'deposit_paid_on', 'SELECT')
     OR has_column_privilege('anon', 'public.events', 'deposit_paid_on', 'SELECT') THEN
    RAISE EXCEPTION '212: events is readable table-wide; apply 081 (column grants) first';
  END IF;
END $$;

-- "Today" where the acting admin is comes from 211 (bw_money_today). Without
-- it the trigger below would fail every time a gig is saved as paid.
DO $$
BEGIN
  IF to_regprocedure('public.bw_money_today()') IS NULL OR to_regprocedure('public.bw_money_day(timestamptz)') IS NULL THEN
    RAISE EXCEPTION '212: bw_money_today() / bw_money_day() are missing; apply 211 first';
  END IF;
END $$;

-- SECURITY DEFINER: an admin saving a gig straight from the app runs this
-- trigger, and clients have no EXECUTE on bw_money_today. It only sets the
-- two days of the row being written.
CREATE OR REPLACE FUNCTION public.bw_event_payment_days()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(NEW.deposit_paid, false) THEN
    -- Only when the flag turns on. Already on: the day stays as it is (the
    -- one on record, none for a deposit from before this migration, or the
    -- one the writer set).
    IF TG_OP = 'INSERT' OR NOT coalesce(OLD.deposit_paid, false) THEN
      NEW.deposit_paid_on := coalesce(NEW.deposit_paid_on, public.bw_money_today());
    END IF;
  ELSE
    NEW.deposit_paid_on := NULL;
  END IF;
  IF lower(coalesce(NEW.payment_status::text, '')) = 'paid' THEN
    IF TG_OP = 'INSERT' OR lower(coalesce(OLD.payment_status::text, '')) <> 'paid' THEN
      NEW.paid_on := coalesce(NEW.paid_on, public.bw_money_today());
    END IF;
  ELSE
    NEW.paid_on := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_event_payment_days() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_payment_days ON public.events;
CREATE TRIGGER bw_event_payment_days
  BEFORE INSERT OR UPDATE OF deposit_paid, payment_status, deposit_paid_on, paid_on ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_event_payment_days();

-- 2. The rows of the overview (admins only) -----------------------------------
CREATE OR REPLACE FUNCTION public.bw_money_overview(p_band_id uuid, p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_out jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_band_id IS NULL OR NOT public.bw_is_band_admin(p_band_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only band admins can read the money overview' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_to - p_from > 1100 THEN
    RAISE EXCEPTION 'Invalid period' USING ERRCODE = '22023';
  END IF;

  WITH gig AS (
    SELECT e.id,
           e.title::text AS title,
           e.event_date,
           lower(coalesce(e.status::text, '')) AS status,
           lower(coalesce(e.event_type::text, '')) AS event_type,
           coalesce(nullif(btrim(e.venue_name::text), ''), nullif(btrim(e.venue::text), '')) AS venue,
           upper(nullif(btrim(coalesce(e.currency::text, '')), '')) AS currency,
           e.fee::numeric AS fee,
           e.deposit_amount::numeric AS deposit_amount,
           coalesce(e.deposit_paid, false) AS deposit_paid,
           lower(coalesce(e.payment_status::text, '')) AS payment_status,
           coalesce(nullif(btrim(q.client_name::text), ''), nullif(btrim(e.client_name::text), '')) AS client_name,
           q.id AS quote_id,
           l.deposit_received_amount::numeric AS deposit_received_amount,
           -- The day the deposit was recorded: the gig's own stamp, else the quote's timeline.
           CASE WHEN coalesce(e.deposit_paid, false) THEN coalesce(
             e.deposit_paid_on,
             public.bw_money_day((SELECT max(a.created_at) FROM quote_activity a WHERE a.quote_id = q.id AND a.kind = 'deposit_received'))
           ) END AS deposit_paid_on,
           -- The day the gig was recorded as paid: its own stamp, else the balance marked paid.
           CASE WHEN lower(coalesce(e.payment_status::text, '')) = 'paid' THEN coalesce(e.paid_on, public.bw_money_day(l.balance_paid_at)) END AS paid_on,
           -- The balance the client was sent (185), with its invoice number (211) when it has one.
           CASE WHEN jsonb_typeof(l.balance_sent) = 'object' THEN jsonb_build_object(
             'amount', l.balance_sent -> 'amount',
             'due_date', l.balance_sent -> 'dueDate',
             'invoice', l.balance_sent -> 'invoice',
             'sent_at', l.balance_sent_at,
             'paid_at', l.balance_paid_at
           ) END AS balance
    FROM events e
    LEFT JOIN LATERAL (
      SELECT qq.id, qq.client_name
        FROM quotes qq
       WHERE qq.band_id = e.band_id AND (qq.converted_to_event_id = e.id OR qq.id = e.quote_id)
       ORDER BY (qq.converted_to_event_id = e.id) DESC NULLS LAST, qq.created_at ASC
       LIMIT 1
    ) q ON true
    LEFT JOIN quote_links l ON l.quote_id = q.id
    WHERE e.band_id = p_band_id
      AND lower(coalesce(e.event_type::text, '')) NOT IN ('rehearsal', 'quote')
  ),
  shown AS (
    SELECT g.* FROM gig g
     WHERE g.event_date BETWEEN p_from AND p_to
        OR g.deposit_paid_on BETWEEN p_from AND p_to
        OR g.paid_on BETWEEN p_from AND p_to
        OR EXISTS (SELECT 1 FROM event_members em
                    WHERE em.event_id = g.id AND em.paid_at IS NOT NULL
                      AND coalesce(em.paid_on, public.bw_money_day(em.paid_at)) BETWEEN p_from AND p_to)
        OR EXISTS (SELECT 1 FROM transactions t
                    WHERE t.event_id = g.id AND t.type = 'expense' AND t.date BETWEEN p_from AND p_to)
  )
  SELECT jsonb_build_object(
    'gigs', coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.event_date, s.id) FROM shown s), '[]'::jsonb),
    'payouts', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'event_id', em.event_id,
               'user_id', em.user_id,
               'name', nullif(btrim(coalesce(p.full_name::text, '')), ''),
               'status', lower(coalesce(em.status::text, '')),
               'fee', coalesce(em.fee, 0)::numeric,
               'paid_at', em.paid_at,
               'paid_on', em.paid_on,
               'paid_method', em.paid_method
             ) ORDER BY em.event_id, em.user_id)
        FROM event_members em
        JOIN shown s ON s.id = em.event_id
        LEFT JOIN profiles p ON p.id = em.user_id
    ), '[]'::jsonb),
    'deputies', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'event_id', d.event_id,
               'deputy_id', d.deputy_id,
               'name', d.deputy_name,
               'fee', coalesce(d.fee_offered, 0)::numeric
             ) ORDER BY d.event_id, d.deputy_name)
        FROM deputy_requests d
        JOIN shown s ON s.id = d.event_id
       WHERE d.band_id = p_band_id AND d.status = 'available'
    ), '[]'::jsonb),
    'expenses', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', t.id,
               'event_id', t.event_id,
               'date', t.date,
               'title', t.title::text,
               'category', t.category::text,
               'amount', t.amount::numeric,
               'distance', t.distance,
               'distance_unit', t.distance_unit,
               'distance_rate', t.distance_rate
             ) ORDER BY t.date, t.id)
        FROM transactions t
       WHERE t.band_id = p_band_id AND t.type = 'expense'
         AND (t.date BETWEEN p_from AND p_to OR t.event_id IN (SELECT s.id FROM shown s))
    ), '[]'::jsonb)
  ) INTO v_out;

  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_money_overview(uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_money_overview(uuid, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
