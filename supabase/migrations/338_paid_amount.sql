-- ============================================================================
-- 338: what the client had paid, when a paid gig's price changes or the gig is cancelled (2.0)
-- ----------------------------------------------------------------------------
-- What was there: a gig marked paid (events.payment_status) counts as paid in full at the price it has today.
-- Marked paid at $600, then changed to $700: $700 collected, and nobody asks for the other $100. On a cancelled
-- gig the client's money is all there or not there at all. And a musician paid for a gig cancelled later is in
-- the payouts of the year but not on their own statement. Added to events:
--
--   paid_amount          all that the client had paid, deposit included, on a gig marked paid.
--                        NULL: the price, as today (every gig marked paid before this; no row is changed here).
--   paid_later_amount    the part of paid_amount that came after paid_on (212), once the price had gone up,
--   paid_later_on        and its day: $600 in December and $100 in January stay in their own years. There is one
--                        later payment only: a second one adds to the amount and moves the day to its own.
--   kept_amount          how much of the client's money the band has, as an admin says, where the price can't tell:
--                        a cancelled gig (how much was kept), or a price lowered under what was marked paid ($6,000
--                        typed for $600: was it all paid?). NULL: not answered. On a cancelled gig everything
--                        received then counts as it did; on the other the app counts the price and says it isn't
--                        settled. It counts on the days the money came in: the day some was given back is not recorded.
--
-- All in the gig's currency, kept by a trigger of its own (212's, with the days, stays as it is), so they are right
-- whichever app writes:
--   turned paid                     paid_amount is the price at that moment, unless the writer says how much;
--   already paid, the price changes what it was; with nothing on record, the price of BEFORE the change, also
--                                   when the change comes from an app that doesn't know this column;
--   already paid, the writer says   that; a later part is written by the writer, never guessed;
--   the currency changes            the same numbers, in the new currency (a wrong currency put right). Price and
--                                   currency in one save: nothing certain is left, NULL, unless the writer says a
--                                   number other than the one on record. The same number sent along can't be told
--                                   from a row written back whole: NULL too, so the app writes it in a save of its own;
--   not paid any more               NULL, and paid again it starts from the price of that day (an app that undoes a
--                                   mistake writes back what it had read).
-- paid_later_on is never empty beside an amount: with no day given, or taken off, it is the
-- caller's own day (bw_money_today, 211; New York only when their time zone isn't known).
-- kept_amount can't be more than what was received (an error, 22023; a deposit is the larger of the gig's and the one
-- recorded as received on its quote, 183, since either can be corrected later; with no amount on record there is nothing to keep:
-- the same error) nor less than nothing (the check). It goes back to "not answered" when what it was said of changes:
-- paid or not, the deposit received or not, its amount, what was paid, or the gig being cancelled. The gig put back on
-- keeps it: that money is still all there is.
-- Marked paid with no price: NULL. A price taken off after the payment leaves the amount: it was paid. The gig stays
-- "paid": who may be paid (221), what an ended residency does with its nights (263) and what an app from before shows
-- don't change.
--
-- Who reads them: admins, through bw_event_private (078) and bw_money_overview (212), four keys more in each (and in
-- the first paid_on, 212's day, to put back a payment taken off by mistake), which older apps ignore. No column grant: a member asking for them gets an error, as for the price (081).
-- A gig made again (a copy, the nights of a residency) is a new row and starts with nothing.
--
-- bw_member_statement (207) lists a cancelled gig too when that musician's fee was paid: the same rights, the same
-- columns. An app from before shows the row as any paid gig; the 2.0 reads the gig's status and says it was cancelled.
--
-- Additive: no row changed, no grant given, no new right. Idempotent. Needs 078, 081, 207, 211, 212.
-- Run 078, 207 or 212 again: run 338 again. It is never run over an earlier draft of itself: no database has one.
--
-- To take it off (what is in the four columns is forgotten: a paid gig is paid at its price again):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $o$
-- BEGIN
--   -- 342's client page and balance read kept_amount: without it they would fail.
--   IF to_regprocedure('public.bw_342_lines()') IS NOT NULL THEN RAISE EXCEPTION 'undo 338: take 342 off first'; END IF;
-- END
-- $o$;
-- DROP TRIGGER IF EXISTS bw_event_paid_amount ON public.events;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_338_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_338_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 338: % is not as 338 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_trg_event_paid_amount(), public.bw_338_lines();
-- ALTER TABLE public.events DROP COLUMN IF EXISTS paid_amount, DROP COLUMN IF EXISTS paid_later_amount, DROP COLUMN IF EXISTS paid_later_on, DROP COLUMN IF EXISTS kept_amount;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/338_paid_amount.sql. Test: supabase/tests/paid_amount.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_event_private(uuid[])') IS NULL OR to_regprocedure('public.bw_money_overview(uuid, date, date)') IS NULL
     OR to_regprocedure('public.bw_member_statement(uuid, uuid, date, date)') IS NULL OR to_regprocedure('public.bw_money_today()') IS NULL THEN
    RAISE EXCEPTION '338 needs 078 (bw_event_private), 207 (bw_member_statement), 211 (bw_money_today) and 212 (bw_money_overview)';
  END IF;
END
$guard$;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS paid_amount numeric, ADD COLUMN IF NOT EXISTS paid_later_amount numeric,
  ADD COLUMN IF NOT EXISTS paid_later_on date, ADD COLUMN IF NOT EXISTS kept_amount numeric;
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_paid_amount_check;
ALTER TABLE public.events ADD CONSTRAINT events_paid_amount_check
  CHECK (paid_amount BETWEEN 0 AND 999999999999 AND paid_later_amount BETWEEN 0 AND 999999999999 AND kept_amount BETWEEN 0 AND 999999999999);

COMMENT ON COLUMN public.events.paid_amount IS
  'All the client had paid, deposit included, on a gig marked paid (338). NULL: its price. Kept by bw_event_paid_amount. No column grant: read through bw_event_private and bw_money_overview (admins).';
COMMENT ON COLUMN public.events.paid_later_amount IS 'The part of paid_amount that came after paid_on (338); NULL: none. Read as paid_amount.';
COMMENT ON COLUMN public.events.paid_later_on IS 'The day of paid_later_amount, the last one if there were more (338). Read as paid_amount.';
COMMENT ON COLUMN public.events.kept_amount IS
  'How much of the client''s money the band has, as an admin says: after a cancelled gig, or with a price lowered under what was marked paid (338). NULL: not answered. Read as paid_amount.';

-- events is read column by column since 081: what a client paid must not be readable by members.
DO $closed$
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['paid_amount', 'paid_later_amount', 'paid_later_on', 'kept_amount']) c, unnest(ARRAY['authenticated', 'anon']) r
              WHERE has_column_privilege(r, 'public.events', c, 'SELECT')) THEN
    RAISE EXCEPTION '338: events is readable table-wide; apply 081 (column grants) first';
  END IF;
END
$closed$;

-- SECURITY DEFINER as 212's: clients have no EXECUTE on bw_money_today. It only sets the row being written.
CREATE OR REPLACE FUNCTION public.bw_trg_event_paid_amount()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_paid boolean := lower(coalesce(NEW.payment_status::text, '')) = 'paid';
  v_was boolean := false;
  v_said boolean := NEW.paid_amount IS NOT NULL;
  v_price boolean := false;
  v_both boolean := false;
  v_off boolean := false;
  v_got numeric;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_was := lower(coalesce(OLD.payment_status::text, '')) = 'paid';
    v_said := v_said AND NEW.paid_amount IS DISTINCT FROM OLD.paid_amount;
    v_price := NEW.fee IS DISTINCT FROM OLD.fee;
    v_off := lower(coalesce(NEW.status::text, '')) IN ('cancelled', 'canceled') AND lower(coalesce(OLD.status::text, '')) NOT IN ('cancelled', 'canceled');
    v_both := v_price AND OLD.currency IS NOT NULL AND NEW.currency IS NOT NULL AND upper(btrim(NEW.currency::text)) <> upper(btrim(OLD.currency::text));
  END IF;

  -- What the band has: only while there is money, and as long as what it was said of is the same.
  IF NOT v_paid AND NOT coalesce(NEW.deposit_paid, false) THEN
    NEW.kept_amount := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.kept_amount IS NOT DISTINCT FROM OLD.kept_amount
        AND (v_paid <> v_was OR v_said OR v_both OR v_off OR coalesce(NEW.deposit_paid, false) <> coalesce(OLD.deposit_paid, false) OR NEW.deposit_amount IS DISTINCT FROM OLD.deposit_amount) THEN
    NEW.kept_amount := NULL;
  END IF;

  IF NOT v_paid THEN
    NEW.paid_amount := NULL;
  ELSIF NOT v_was THEN
    IF NOT v_said THEN NEW.paid_amount := CASE WHEN NEW.fee > 0 THEN NEW.fee END; END IF;
  ELSIF v_both AND NOT v_said THEN
    NEW.paid_amount := NULL;
  ELSIF v_price THEN
    NEW.paid_amount := coalesce(NEW.paid_amount, CASE WHEN OLD.fee > 0 THEN OLD.fee END);
  END IF;

  -- The part that came later: only what the writer says, on the day it says or today.
  IF NEW.paid_amount IS NULL OR NOT coalesce(NEW.paid_later_amount > 0, false) THEN
    NEW.paid_later_amount := NULL;
    NEW.paid_later_on := NULL;
  ELSIF NEW.paid_later_on IS NULL
        OR (TG_OP = 'UPDATE' AND NEW.paid_later_amount IS DISTINCT FROM OLD.paid_later_amount AND NEW.paid_later_on IS NOT DISTINCT FROM OLD.paid_later_on) THEN
    NEW.paid_later_on := public.bw_money_today();
  END IF;

  NEW.paid_amount := round(NEW.paid_amount, 2);
  NEW.paid_later_amount := round(CASE WHEN NEW.paid_later_amount IS NOT NULL THEN least(NEW.paid_later_amount, NEW.paid_amount) END, 2);
  NEW.kept_amount := round(NEW.kept_amount, 2);
  -- More than what came in is a mistake: said, never saved. Only a save that writes it can be refused.
  IF NEW.kept_amount IS NOT NULL THEN
    v_got := coalesce(CASE WHEN v_paid THEN coalesce(NEW.paid_amount, NEW.fee) ELSE
      greatest(NEW.deposit_amount, (SELECT max(l.deposit_received_amount) FROM public.quote_links l JOIN public.quotes q ON q.id = l.quote_id
                                     WHERE q.band_id = NEW.band_id AND (q.id = NEW.quote_id OR q.converted_to_event_id = NEW.id))) END, 0);
    IF NEW.kept_amount > round(v_got, 2) THEN
      IF TG_OP = 'INSERT' OR NEW.kept_amount IS DISTINCT FROM OLD.kept_amount THEN
        RAISE EXCEPTION 'kept_amount is more than what the client had paid' USING ERRCODE = '22023';
      END IF;
      NEW.kept_amount := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_event_paid_amount() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_paid_amount ON public.events;
CREATE TRIGGER bw_event_paid_amount
  BEFORE INSERT OR UPDATE OF status, payment_status, deposit_paid, deposit_amount, fee, currency, paid_amount, paid_later_amount, paid_later_on, kept_amount ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_paid_amount();

-- ── A line in three live bodies: the two that admins read, and the statement ─
CREATE OR REPLACE FUNCTION public.bw_338_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_event_private(uuid[])', $a$    'payment_status', e.payment_status,
$a$,
     $b$    'payment_status', e.payment_status,
    'paid_amount', e.paid_amount, 'paid_later_amount', e.paid_later_amount, 'paid_later_on', e.paid_later_on, 'kept_amount', e.kept_amount, 'paid_on', e.paid_on,
$b$),
    ('public.bw_money_overview(uuid, date, date)', $a$coalesce(e.paid_on, public.bw_money_day(l.balance_paid_at)) END AS paid_on,
$a$,
     $b$coalesce(e.paid_on, public.bw_money_day(l.balance_paid_at)) END AS paid_on,
           -- 338: what had been paid then; null: the price.
           e.paid_amount, e.paid_later_amount, e.paid_later_on, e.kept_amount,
$b$),
    ('public.bw_money_overview(uuid, date, date)', $a$        OR g.paid_on BETWEEN p_from AND p_to
$a$,
     $b$        OR g.paid_on BETWEEN p_from AND p_to
        OR g.paid_later_on BETWEEN p_from AND p_to
$b$),
    ('public.bw_member_statement(uuid, uuid, date, date)', $a$    AND lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed')
$a$,
     $b$    -- 338: a fee already paid is on it also when the gig was cancelled later.
    AND (lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed') OR (lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled') AND em.paid_at IS NOT NULL))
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
