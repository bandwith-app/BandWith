-- ============================================================================
-- 343: a phone behind the times can't write "sent" over a quote that moved on (2.0)
-- ----------------------------------------------------------------------------
-- "Mark as sent" and the share sheet write status = 'sent', sent_at = now() with a plain UPDATE (sendQuote, in
-- 1.1.0 and in 2.0). The app writes it only for a quote it shows as a draft, but what it shows may be old: the
-- quote was sent from another phone, opened by the client, or ACCEPTED on their page. The old write went in all the
-- same, and the client's yes was gone from the quote: "Sent" again, waiting for an answer that had already come.
--
-- Now a signed-in user's UPDATE that says "sent" over a quote that isn't a draft keeps the status and the send date
-- the quote has. No error: the app gets the row back as it is. Everything else in that write goes in as written.
--
-- Nothing an app does on purpose needs that write: it offers "Mark as sent" and marks a share only for a draft; an
-- edit never writes the status (quoteUpdateRecord); "Revert to quote", recording and undoing an answer, the client's
-- link (sent, send failed, seen, message, yes, no) are the database's own functions (SECURITY DEFINER), which run
-- as their owner and are not touched. Neither are the server's jobs, nor a write to any other status.
--
-- The trigger's name keeps it after bw_quote_recipient_changed (183), which may still turn the row's status.
--
-- Additive: one function, one trigger; no row changed, no grant given. Idempotent. Needs 099 (sent_at). No other
-- migration writes these two, so none needs this one run again after it.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_quote_sent_kept ON public.quotes;
-- DROP FUNCTION IF EXISTS public.bw_trg_quote_sent_kept();
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.bw_trg_quote_sent_kept()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  -- SECURITY INVOKER: 'authenticated' is the app writing the row itself. Inside the database's own functions
  -- current_user is their owner, and what they write stays.
  IF current_user = 'authenticated' THEN
    NEW.status := OLD.status;
    NEW.sent_at := OLD.sent_at;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_sent_kept() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER bw_quote_sent_kept
  BEFORE UPDATE OF status ON public.quotes
  FOR EACH ROW
  WHEN (lower(coalesce(OLD.status::text, 'draft')) <> 'draft' AND lower(NEW.status::text) = 'sent')
  EXECUTE FUNCTION public.bw_trg_quote_sent_kept();

COMMIT;
