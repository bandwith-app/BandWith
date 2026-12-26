-- ============================================================================
-- 338: what the client had paid when a gig was marked paid (2.0)
-- ----------------------------------------------------------------------------
-- What was there: a gig marked paid (events.payment_status) counts as paid in full at the price it has today.
-- Marked paid at $600, then changed to $700: $700 collected, and nobody asks for the other $100. Added:
--
--   events.paid_amount   all that the client had paid, deposit included, in the gig's currency.
--                        NULL: the price, as today (every gig marked paid before this; no row is changed here).
--
-- Kept by a trigger of its own (212's, with the days, stays as it is), so it is right whichever app writes:
--   turned paid                     the price at that moment, unless the writer says how much;
--   already paid, the price changes what it was; with nothing on record, the price of BEFORE the change, also
--                                   when the change comes from an app that doesn't know this column;
--   already paid, the writer says   that;
--   the currency changes            the same number, in the new currency (a wrong currency put right). Price and
--                                   currency together: nothing certain is left, NULL, unless the writer says;
--   not paid any more               NULL.
-- With no price there is nothing to remember: NULL. The gig stays "paid": who may be paid (221), what an ended
-- residency does with its nights (263) and what an app from before shows don't change.
--
-- Who reads it: admins, through bw_event_private (078) and bw_money_overview (212), one key more in each, which
-- older apps ignore. No column grant: a member asking for it gets an error, as for the price (081).
-- A gig made again (a copy, the nights of a residency) is a new row and starts with nothing.
--
-- Additive: no row changed, no grant given, no new right. Idempotent. Needs 078, 081, 212.
-- Run 078 or 212 again: run 338 again.
--
-- To take it off (what was paid is forgotten: a paid gig is paid at its price again):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_event_paid_amount ON public.events;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM public.bw_338_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 338: % is not as 338 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_trg_event_paid_amount(), public.bw_338_lines();
-- ALTER TABLE public.events DROP COLUMN IF EXISTS paid_amount;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/338_paid_amount.sql. Test: supabase/tests/paid_amount.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_event_private(uuid[])') IS NULL OR to_regprocedure('public.bw_money_overview(uuid, date, date)') IS NULL THEN
    RAISE EXCEPTION '338 needs 078 (bw_event_private) and 212 (bw_money_overview)';
  END IF;
END
$guard$;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS paid_amount numeric;
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_paid_amount_check;
ALTER TABLE public.events ADD CONSTRAINT events_paid_amount_check CHECK (paid_amount BETWEEN 0 AND 999999999999);

COMMENT ON COLUMN public.events.paid_amount IS
  'All the client had paid, deposit included, on a gig marked paid (338). NULL: its price. Kept by bw_event_paid_amount. No column grant: read through bw_event_private and bw_money_overview (admins).';

-- events is read column by column since 081: what a client paid must not be readable by members.
DO $closed$
BEGIN
  IF has_column_privilege('authenticated', 'public.events', 'paid_amount', 'SELECT') OR has_column_privilege('anon', 'public.events', 'paid_amount', 'SELECT') THEN
    RAISE EXCEPTION '338: events is readable table-wide; apply 081 (column grants) first';
  END IF;
END
$closed$;

-- It only sets the amount of the row being written, and reads nothing else.
CREATE OR REPLACE FUNCTION public.bw_trg_event_paid_amount()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_said boolean;
BEGIN
  IF lower(coalesce(NEW.payment_status::text, '')) <> 'paid' THEN
    NEW.paid_amount := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' OR lower(coalesce(OLD.payment_status::text, '')) <> 'paid' THEN
    NEW.paid_amount := round(coalesce(NEW.paid_amount, CASE WHEN NEW.fee > 0 THEN NEW.fee END), 2);
    RETURN NEW;
  END IF;
  -- Already paid.
  v_said := NEW.paid_amount IS NOT NULL AND NEW.paid_amount IS DISTINCT FROM OLD.paid_amount;
  IF v_said OR NEW.fee IS NOT DISTINCT FROM OLD.fee THEN
    NEW.paid_amount := round(NEW.paid_amount, 2);
  ELSIF OLD.currency IS NOT NULL AND NEW.currency IS NOT NULL AND upper(btrim(NEW.currency::text)) <> upper(btrim(OLD.currency::text)) THEN
    NEW.paid_amount := NULL;
  ELSE
    NEW.paid_amount := round(coalesce(NEW.paid_amount, CASE WHEN OLD.fee > 0 THEN OLD.fee END), 2);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_event_paid_amount() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_paid_amount ON public.events;
CREATE TRIGGER bw_event_paid_amount
  BEFORE INSERT OR UPDATE OF payment_status, fee, currency, paid_amount ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_paid_amount();

-- ── One line in each of the two live bodies that admins read ────────────────
CREATE OR REPLACE FUNCTION public.bw_338_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_event_private(uuid[])', $a$    'payment_status', e.payment_status,
$a$,
     $b$    'payment_status', e.payment_status,
    'paid_amount', e.paid_amount,
$b$),
    ('public.bw_money_overview(uuid, date, date)', $a$coalesce(e.paid_on, public.bw_money_day(l.balance_paid_at)) END AS paid_on,
$a$,
     $b$coalesce(e.paid_on, public.bw_money_day(l.balance_paid_at)) END AS paid_on,
           -- 338: what had been paid then; null: the price.
           e.paid_amount,
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_338_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_338_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '338: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
