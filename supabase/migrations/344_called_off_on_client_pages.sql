-- ============================================================================
-- 344: the pages outside the app know that the gig was called off (2.0)
-- ----------------------------------------------------------------------------
-- A client accepts a quote, then the band cancels the gig. The client's page (bw_quote_link_view) stops showing how to
-- pay (168) and the balance, and says nothing else: it still thanks for the deposit with "The date is confirmed", or
-- has the deposit as the step of now. The rider asks the venue if it is all right, and the contract asks the client to
-- sign it, for a gig that is off. None of the three could know: what they read doesn't say it.
--
-- One key more, `called_off`, true or false, in what each of the three gives:
--
--   bw_quote_link_view                true on an ACCEPTED quote whose gig is cancelled. Not accepted yet: false, it has
--                                     `unavailable` (187), as before.
--   bw_rider_view, bw_contract_view   true when their gig is cancelled (no gig: false). The contract says it also while
--                                     the band is changing it (its short "updating" answer).
--
-- No sum with it: what had come in can be said right only by the band (an admin may have corrected it, or marked the gig
-- paid by another way), so the page sends there. And the client's page counts 'canceled' as 'cancelled' in all that it
-- already leaves out (how to pay, the balance): before, only the second spelling.
--
-- A gig put back on: false again by itself. A gig deleted, not cancelled, isn't called off here: the band also deletes
-- gigs already played.
--
-- Everything else is as it was: the rest of the three answers, who may call them, what is written. An app or a page from
-- before doesn't read the new key; the 2.0 pages work without it too (they say what they say today).
--
-- Additive: no row changed, no grant given or taken, no new right. Idempotent. Needs 187, 209 and 297 (it raises when
-- its lines can't go in the three live bodies). Before or after 342: they touch different lines.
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
   $w$    SELECT lower(coalesce(e.status, '')), lower(coalesce(e.payment_status, '')),$w$,
   $n$    SELECT replace(lower(coalesce(e.status, '')), 'canceled', 'cancelled'), lower(coalesce(e.payment_status, '')),$n$),
  ('public.bw_quote_link_view(text)',
   $w$    'deposit_paid_currency', CASE WHEN v_show_deposit THEN coalesce(v_link.deposit_received_currency, v_currency) END
$w$,
   $n$    'deposit_paid_currency', CASE WHEN v_show_deposit THEN coalesce(v_link.deposit_received_currency, v_currency) END,
    'called_off', coalesce(v_gig_status = 'cancelled', false) -- 344: read only for an accepted link
$n$),
  ('public.bw_rider_view(text,boolean)',
   $w$           'venue_city', e.venue_city,
$w$,
   $n$           'venue_city', e.venue_city,
           'called_off', lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled'), -- 344
$n$),
  ('public.bw_contract_view(text,boolean)',
   $w$    RETURN (SELECT jsonb_build_object('updating', true,$w$,
   $n$    RETURN (SELECT jsonb_build_object('called_off', EXISTS (SELECT 1 FROM public.events e WHERE e.id = v_c.event_id AND lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled')), 'updating', true,$n$),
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
