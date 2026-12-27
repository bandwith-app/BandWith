-- ============================================================================
-- 344: the pages outside the app know that the gig was called off (2.0)
-- ----------------------------------------------------------------------------
-- A client accepts a quote, then the band cancels the gig. The client's page (bw_quote_link_view) stops showing how to
-- pay (168) and the balance, and says nothing else: it still thanks for the deposit with "The date is confirmed", or
-- has the deposit as the step of now. The rider asks the venue if it is all right, and the contract asks the client to
-- sign it, for a gig that is off. None of the three could know: what they read doesn't say it.
--
-- One key more, `called_off`, in what each of the three gives:
--
--   bw_rider_view, bw_contract_view   true when their gig is cancelled, else false (no gig: false).
--   bw_quote_link_view                null, or on an ACCEPTED quote whose gig is cancelled what the client had paid, as
--                                     the band had recorded it, so that the page can go on saying it:
--                                       deposit   the amount of the deposit received. Less than the one asked when an
--                                                 admin said so: 342's sum while the gig is on, and here the two places
--                                                 that keep it once it is off (events.paid_amount, or the line that the
--                                                 app writes in the admins' notes, src/lib/paidAmount.ts). Null: no
--                                                 deposit, or no amount recorded (deposit_paid tells them apart).
--                                       paid      the whole sum, when the balance sent had been received; else null.
--                                       paid_at   and when it was recorded.
--                                     Never how much the band kept: it is the admins' (338), and the page promises nothing.
--
-- A quote not accepted yet has `unavailable` (187), as before. A gig put back on: `called_off` goes away by itself. A
-- gig deleted, not cancelled, isn't called off here: the band also deletes gigs already played.
--
-- Everything else is as it was: the rest of the three answers, who may call them, what is written. An app or a page from
-- before doesn't read the new key; the 2.0 pages work without it too (they say what they say today).
--
-- Additive: no row changed, no grant given or taken, no new right. Idempotent. Needs 187, 209 and 297 (it raises when
-- its lines can't go in the three live bodies). Before or after 342: they touch different lines. It doesn't need 338's
-- columns to be there (it reads them by name from the row), so 338 can be taken off without it.
-- Run 187, 209 or 297 again: run 344 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_344_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_344_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 344: % is not as 344 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_344_lines();
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- The lines, once: the block below puts them in, the undo above takes them out.
CREATE OR REPLACE FUNCTION public.bw_344_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  ('public.bw_quote_link_view(text)',
   $w$    'deposit_paid_currency', CASE WHEN v_show_deposit THEN coalesce(v_link.deposit_received_currency, v_currency) END
$w$,
   $n$    'deposit_paid_currency', CASE WHEN v_show_deposit THEN coalesce(v_link.deposit_received_currency, v_currency) END,
    -- 344: the gig was called off, and what the client had paid (v_gig_status is read only for an accepted link).
    'called_off', CASE WHEN v_gig_status IN ('cancelled', 'canceled') THEN (
      SELECT jsonb_build_object(
               'deposit', CASE WHEN v_show_deposit THEN least(v_link.deposit_received_amount,
                            CASE WHEN v_gig_paid = 'paid' THEN round((g.r ->> 'paid_amount')::numeric - coalesce((g.r ->> 'paid_later_amount')::numeric, 0), 2)
                                 WHEN (g.r ->> 'kept_amount')::numeric <= g.came THEN g.came END) END,
               'paid', CASE WHEN g.paid THEN v_link.balance_sent -> 'total' END,
               'paid_at', CASE WHEN g.paid THEN v_link.balance_paid_at END)
        FROM (SELECT to_jsonb(e) AS r,
                     substring(e.internal_notes::text FROM '(?:^|\n)Came in of the deposit: ([0-9]+(?:\.[0-9]+)?)')::numeric AS came,
                     v_link.balance_sent IS NOT NULL AND (v_link.balance_paid_at IS NOT NULL OR v_gig_paid = 'paid') AS paid
                FROM public.events e WHERE e.id = public.bw_quote_gig_id(v_link.quote_id)) g) END
$n$),
  ('public.bw_rider_view(text,boolean)',
   $w$           'venue_city', e.venue_city,
$w$,
   $n$           'venue_city', e.venue_city,
           'called_off', lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled'), -- 344
$n$),
  ('public.bw_contract_view(text,boolean)',
   $w$           'updated_at', v_c.updated_at,
$w$,
   $n$           'updated_at', v_c.updated_at,
           'called_off', EXISTS (SELECT 1 FROM public.events e WHERE e.id = v_c.event_id AND lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled')), -- 344
$n$)
$l$;
REVOKE ALL ON FUNCTION public.bw_344_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_344_lines() LOOP
    IF to_regprocedure(r.fn) IS NULL THEN RAISE EXCEPTION '344 needs 187, 209 and 297 first: no %', r.fn; END IF;
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '344: % is not as 187, 209 or 297 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
