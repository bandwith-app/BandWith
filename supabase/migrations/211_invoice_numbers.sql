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
--   bw_quote_invoice_assign(quote, issued_on, invoice)
--                                admins of the quote's band only. Gives the
--                                next number of the band's series for the
--                                year of the issue date, once: a second call
--                                returns the same number. Race-safe: the
--                                quote and its link are locked (as 185),
--                                the counter moves in one upsert.
--                                Numbers follow the calendar: an issue date
--                                before the last invoice of the series is
--                                refused (P0001, BW_INVOICE_DATE_ORDER)
--                                and uses no number.
--                                `invoice` is the block the app will publish
--                                with the balance (who pays). A balance the
--                                client already has gets the number at once,
--                                in place: the client's page shows it (it
--                                reads balance_sent) and balance_version
--                                does not move, so the app's next publish of
--                                the same balance is not an "update".
--   bw_money_today()             "today" for a date the app did not send:
--                                the day where the acting admin is (the
--                                device's zone when the calling function set
--                                bw.user_tz, 195; else profiles.timezone,
--                                which the app keeps in step with the
--                                device), else America/New_York. Never UTC:
--                                an evening in New York is already tomorrow
--                                there. Bands store no time zone of their
--                                own. The app sends its local date as the
--                                issue date, so this is only the fallback
--                                and the upper bound. 212 and 213 use it
--                                too and stop at apply time without it
--                                (211 → 212 and 211 → 213 in the release
--                                order).
--   bw_money_day(moment)         the same rule for any moment: the day a
--                                payment made at 23:30 in New York on the
--                                last of the month belongs to (212's
--                                overview period).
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

-- 3. The day where the acting admin is (also used by 212 and 213) ----------
-- bw_money_day(moment): the calendar day of a moment where the acting admin
-- is; bw_money_today(): the same for now. One rule for both, never UTC.
CREATE OR REPLACE FUNCTION public.bw_money_day(p_at timestamptz)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tz text;
BEGIN
  IF p_at IS NULL THEN
    RETURN NULL;
  END IF;
  v_tz := nullif(btrim(current_setting('bw.user_tz', true)), '');
  IF v_tz IS NULL AND auth.uid() IS NOT NULL THEN
    SELECT nullif(btrim(p.timezone), '') INTO v_tz FROM public.profiles p WHERE p.id = auth.uid();
  END IF;
  BEGIN
    RETURN (p_at AT TIME ZONE coalesce(v_tz, 'America/New_York'))::date;
  EXCEPTION WHEN others THEN
    -- A zone Postgres does not know.
    RETURN (p_at AT TIME ZONE 'America/New_York')::date;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_money_day(timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_money_today()
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT public.bw_money_day(now()) $$;

REVOKE ALL ON FUNCTION public.bw_money_today() FROM PUBLIC, anon, authenticated;

-- 4. Give the number (admins only, once per quote) ----------------------------
DROP FUNCTION IF EXISTS public.bw_quote_invoice_assign(uuid, date);
CREATE OR REPLACE FUNCTION public.bw_quote_invoice_assign(p_quote_id uuid, p_issued_on date DEFAULT NULL, p_invoice jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id); -- raises 42501 for anyone but an admin of the band
  v_link public.quote_links;
  v_quote_status text;
  v_today date := public.bw_money_today();
  v_day date := coalesce(p_issued_on, v_today);
  v_year int;
  v_next int;
  v_last date;
  v_stamp jsonb;
BEGIN
  IF p_invoice IS NOT NULL AND (jsonb_typeof(p_invoice) <> 'object' OR octet_length(p_invoice::text) > 2000) THEN
    RAISE EXCEPTION 'Invalid invoice' USING ERRCODE = '22023';
  END IF;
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
    IF v_day < DATE '2000-01-01' OR v_day > v_today + 1 THEN
      RAISE EXCEPTION 'The issue date is out of range' USING ERRCODE = '22008';
    END IF;
    v_year := extract(year FROM v_day)::int;
    -- The counter row is the lock of the band's series for the year: the
    -- date check below and the number are one step for concurrent calls.
    INSERT INTO public.band_invoice_counters AS c (band_id, year, last_number)
    VALUES (v_band, v_year, 1)
    ON CONFLICT (band_id, year) DO UPDATE SET last_number = c.last_number + 1
    RETURNING c.last_number INTO v_next;
    -- Numbers follow the calendar (a later number never has an earlier date).
    SELECT max(l.invoice_issued_on) INTO v_last
      FROM public.quote_links l
     WHERE l.band_id = v_band AND l.invoice_year = v_year AND l.invoice_seq IS NOT NULL;
    IF v_last IS NOT NULL AND v_day < v_last THEN
      IF p_issued_on IS NULL THEN
        v_day := v_last; -- no date sent: never before the last invoice
      ELSE
        -- Raising undoes the counter too: no number is used.
        RAISE EXCEPTION 'BW_INVOICE_DATE_ORDER: the issue date is before the last invoice of the series (%)', v_last
          USING ERRCODE = 'P0001', HINT = 'BW_INVOICE_DATE_ORDER';
      END IF;
    END IF;
    UPDATE public.quote_links l
       SET invoice_year = v_year, invoice_seq = v_next, invoice_issued_on = v_day
     WHERE l.id = v_link.id
    RETURNING * INTO v_link;
  END IF;

  -- A balance without its number yet (sent before this migration, or before
  -- the number was given) gets it in place, with who pays: the client's page
  -- reads balance_sent, and balance_version stays, so nothing looks changed.
  -- A balance that has its number is never rewritten here.
  v_stamp := coalesce(p_invoice, '{}'::jsonb) - 'year' - 'seq' - 'issuedOn' || jsonb_build_object(
    'year', v_link.invoice_year,
    'seq', v_link.invoice_seq,
    'issuedOn', to_char(v_link.invoice_issued_on, 'YYYY-MM-DD')
  );
  UPDATE public.quote_links l
     SET balance = CASE
           WHEN jsonb_typeof(l.balance) = 'object' AND NOT coalesce((l.balance -> 'invoice') ? 'seq', false)
             THEN jsonb_set(l.balance, '{invoice}', coalesce(CASE WHEN jsonb_typeof(l.balance -> 'invoice') = 'object' THEN l.balance -> 'invoice' END, '{}'::jsonb) || v_stamp)
           ELSE l.balance END,
         balance_sent = CASE
           WHEN jsonb_typeof(l.balance_sent) = 'object' AND NOT coalesce((l.balance_sent -> 'invoice') ? 'seq', false)
             THEN jsonb_set(l.balance_sent, '{invoice}', coalesce(CASE WHEN jsonb_typeof(l.balance_sent -> 'invoice') = 'object' THEN l.balance_sent -> 'invoice' END, '{}'::jsonb) || v_stamp)
           ELSE l.balance_sent END
   WHERE l.id = v_link.id
     AND ((jsonb_typeof(l.balance) = 'object' AND NOT coalesce((l.balance -> 'invoice') ? 'seq', false))
       OR (jsonb_typeof(l.balance_sent) = 'object' AND NOT coalesce((l.balance_sent -> 'invoice') ? 'seq', false)));

  RETURN jsonb_build_object(
    'year', v_link.invoice_year,
    'seq', v_link.invoice_seq,
    'issued_on', v_link.invoice_issued_on
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bw_quote_invoice_assign(uuid, date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_invoice_assign(uuid, date, jsonb) TO authenticated;

-- 5. The balance the client sees carries the number given, and only that one --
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

NOTIFY pgrst, 'reload schema';

COMMIT;
