-- ============================================================================
-- 211: numbered invoice and receipt (plan docs/plans/rider-stage-finance.md,
--      F5, decision D6)
-- ----------------------------------------------------------------------------
-- The final balance request (168 / 185 / 187) becomes a numbered document:
-- its own series per band and per year (2026-014, printed "INV-2026-014" in
-- English, "Richiesta di saldo n. 2026-014" in Italian), an issue date, and
-- a receipt with the same number once the band marks it paid. BandWith
-- issues no fiscal document: the app prints "not a fiscal invoice" where a
-- fiscal one exists (Italy).
--
-- What is added
--   band_invoice_counters        one row per band and year, the last number
--                                given. No grant to anyone: only the
--                                function below touches it.
--   quote_links.invoice_year / invoice_seq / invoice_issued_on
--                                the number of this quote's balance request,
--                                given once and never changed. quote_links
--                                is read by the band's admins only (099:
--                                table-wide SELECT to authenticated behind
--                                the admin-only RLS policy); anon has
--                                nothing, members get no row.
--   bw_quote_invoice_assign(quote, issued_on)
--                                admins of the quote's band only. Gives the
--                                next number of the band's series for the
--                                year of the issue date, once: a second call
--                                returns the same number. Race-safe: the
--                                quote and its link are locked (as 185),
--                                the counter moves in one upsert.
--   bw_quote_balance_stamp_invoice (trigger on quote_links.balance)
--                                the balance the client sees (jsonb written
--                                by the app) carries the number in
--                                balance.invoice. The number in it always
--                                comes from the columns above, never from
--                                the app, and an app installed before this
--                                release (which does not know the key) keeps
--                                it when it publishes the balance again
--                                (plan risk 6.1).
--
-- Existing balance requests keep working: without a number the page and the
-- app show the balance as before; a number is given the next time the
-- balance is sent from an app that knows about it.
--
-- Additive and idempotent. No data is rewritten.
-- ============================================================================

BEGIN;

-- 1. The series: one counter per band and year ------------------------------
CREATE TABLE IF NOT EXISTS public.band_invoice_counters (
  band_id     uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  year        int  NOT NULL CHECK (year BETWEEN 2000 AND 2999),
  last_number int  NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  PRIMARY KEY (band_id, year)
);

ALTER TABLE public.band_invoice_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.band_invoice_counters FROM PUBLIC;
REVOKE ALL ON public.band_invoice_counters FROM anon, authenticated;

COMMENT ON TABLE public.band_invoice_counters IS
  'Last invoice number given per band and year (211). No grants: written only by bw_quote_invoice_assign.';

-- 2. The number of a quote''s balance request --------------------------------
ALTER TABLE public.quote_links
  ADD COLUMN IF NOT EXISTS invoice_year int,
  ADD COLUMN IF NOT EXISTS invoice_seq int,
  ADD COLUMN IF NOT EXISTS invoice_issued_on date;

COMMENT ON COLUMN public.quote_links.invoice_seq IS
  'Number of this balance request in the band''s series of invoice_year (211). Given once by bw_quote_invoice_assign. Admins only (RLS, 099).';

CREATE UNIQUE INDEX IF NOT EXISTS quote_links_invoice_number
  ON public.quote_links (band_id, invoice_year, invoice_seq)
  WHERE invoice_seq IS NOT NULL;

-- quote_links must still be admin-only: the new columns ride on its grants.
DO $$
BEGIN
  IF has_table_privilege('anon', 'public.quote_links', 'SELECT')
     OR has_column_privilege('anon', 'public.quote_links', 'invoice_seq', 'SELECT') THEN
    RAISE EXCEPTION '211: quote_links is readable by anon; apply 099 / 100 first';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.quote_links'::regclass) THEN
    RAISE EXCEPTION '211: quote_links has no row level security; apply 099 first';
  END IF;
END $$;

-- 3. Give the number (admins only, once per quote) ----------------------------
CREATE OR REPLACE FUNCTION public.bw_quote_invoice_assign(p_quote_id uuid, p_issued_on date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id); -- raises 42501 for anyone but an admin of the band
  v_link public.quote_links;
  v_quote_status text;
  v_day date := coalesce(p_issued_on, (now() AT TIME ZONE 'utc')::date);
  v_year int;
  v_next int;
BEGIN
  -- The quote, then its link: the lock order of 185.
  SELECT q.status INTO v_quote_status FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  IF v_link.id IS NULL OR v_link.snapshot IS NULL THEN
    RAISE EXCEPTION 'Publish the quote first' USING ERRCODE = 'P0002';
  END IF;
  IF v_link.status <> 'accepted' AND lower(coalesce(v_quote_status, '')) <> 'accepted' THEN
    RAISE EXCEPTION 'The quote is not accepted' USING ERRCODE = '22023';
  END IF;

  IF v_link.invoice_seq IS NULL THEN
    IF v_day < DATE '2000-01-01' OR v_day > (now() AT TIME ZONE 'utc')::date + 1 THEN
      RAISE EXCEPTION 'The issue date is out of range' USING ERRCODE = '22008';
    END IF;
    v_year := extract(year FROM v_day)::int;
    INSERT INTO public.band_invoice_counters AS c (band_id, year, last_number)
    VALUES (v_band, v_year, 1)
    ON CONFLICT (band_id, year) DO UPDATE SET last_number = c.last_number + 1
    RETURNING c.last_number INTO v_next;
    UPDATE public.quote_links l
       SET invoice_year = v_year, invoice_seq = v_next, invoice_issued_on = v_day
     WHERE l.id = v_link.id
    RETURNING * INTO v_link;
  END IF;

  RETURN jsonb_build_object(
    'year', v_link.invoice_year,
    'seq', v_link.invoice_seq,
    'issued_on', v_link.invoice_issued_on
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bw_quote_invoice_assign(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_invoice_assign(uuid, date) TO authenticated;

-- 4. The balance the client sees carries the number given, and only that one --
CREATE OR REPLACE FUNCTION public.bw_quote_balance_stamp_invoice()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_invoice jsonb;
BEGIN
  IF NEW.balance IS NULL OR jsonb_typeof(NEW.balance) <> 'object' THEN
    RETURN NEW;
  END IF;
  -- What the app sent, else what the balance had (an older app drops the key).
  v_invoice := CASE
    WHEN jsonb_typeof(NEW.balance -> 'invoice') = 'object' THEN NEW.balance -> 'invoice'
    WHEN TG_OP = 'UPDATE' AND jsonb_typeof(OLD.balance -> 'invoice') = 'object' THEN OLD.balance -> 'invoice'
    ELSE NULL END;
  IF NEW.invoice_seq IS NULL THEN
    -- No number given: none shown, whatever the app sent.
    IF v_invoice IS NOT NULL THEN
      NEW.balance := jsonb_set(NEW.balance, '{invoice}', v_invoice - 'year' - 'seq');
    END IF;
    RETURN NEW;
  END IF;
  NEW.balance := jsonb_set(
    NEW.balance,
    '{invoice}',
    coalesce(v_invoice, '{}'::jsonb) || jsonb_build_object(
      'year', NEW.invoice_year,
      'seq', NEW.invoice_seq,
      'issuedOn', to_char(NEW.invoice_issued_on, 'YYYY-MM-DD')
    )
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_quote_balance_stamp_invoice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_quote_balance_stamp_invoice ON public.quote_links;
CREATE TRIGGER bw_quote_balance_stamp_invoice
  BEFORE INSERT OR UPDATE OF balance ON public.quote_links
  FOR EACH ROW EXECUTE FUNCTION public.bw_quote_balance_stamp_invoice();

COMMIT;
