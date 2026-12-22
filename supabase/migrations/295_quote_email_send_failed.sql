-- ============================================================================
-- 295 · An email that did not go out takes back its send (12-20 #139).
--
-- The send sheet records a quote's send before the email goes (242, F11: the
-- month's client-event limit is checked first). When the email then fails
-- (the mail service refused it, no mail server, offline), the quote read
-- "Sent" and its history "Sent via Email", for an email nobody received.
-- The app now says "We couldn't send the email" (Try again, or the mail app)
-- and calls this right after the failure.
--
-- Adds bw_quote_link_send_failed(p_quote_id, p_version): the caller's own
-- email send of that version is taken back. Kept narrow:
--   · only when it is still the link's newest event (nothing after it: no
--     other send, view, answer or message), made by the caller, by email, on
--     the version given, in the last 10 minutes;
--   · and only when the email did not go out: send-email stamps the link's
--     last_emailed_at when it takes the slot and puts it back only when
--     nothing was sent, so a stamp at or after the send's moment (5 seconds of clock margin) means the
--     email (or another device's) was delivered, and nothing is taken back
--     (a direct call can't undo a delivered send, or dodge the month's limit);
--   · its history line goes; a first send also puts the link back to draft
--     (sent_at cleared, so it is not a client event of the month) and the
--     quote too, only when that send is what made it "sent" (its sent_at is
--     the send's own moment). A reminder or a resend only loses its line.
-- Returns whether it was taken back. A new function, signed-in users only (an
-- admin of the quote's band, bw_quote_admin_band); no table, column, policy
-- or grant on a table changes and no row is changed by the migration itself.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_quote_admin_band(uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_link_mark_sent(uuid, text, text, text, integer)') IS NULL THEN
    RAISE EXCEPTION '295 needs 183 and 242 (bw_quote_admin_band, bw_quote_link_mark_sent with token and version)';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.bw_quote_link_send_failed(p_quote_id uuid, p_version int)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- 12-20 #139: an admin of the quote's band only (raises otherwise).
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  c_window CONSTANT interval := interval '10 minutes';
  v_link public.quote_links;
  v_act public.quote_activity;
BEGIN
  -- The quote first, then the link (183's order for every writer of a link).
  PERFORM 1 FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  IF v_link.id IS NULL OR p_version IS NULL OR v_link.version IS DISTINCT FROM p_version THEN
    RETURN false;
  END IF;
  -- The caller's own email send of that version, the newest one.
  SELECT * INTO v_act FROM public.quote_activity a
   WHERE a.quote_id = p_quote_id AND a.link_id = v_link.id
     AND a.band_id = v_band
     AND a.kind IN ('sent', 'resent', 'reminded')
     AND a.channel = 'email'
     AND a.version = p_version
     AND a.actor_id = auth.uid()
   ORDER BY a.created_at DESC
   LIMIT 1;
  IF v_act.id IS NULL OR v_act.created_at < now() - c_window THEN
    RETURN false;
  END IF;
  -- Review 2, M-A: send-email stamped the link after this send was recorded
  -- and kept the stamp: an email went out, so the send stands.
  -- Review 3, L1: the stamp is the edge function's clock, created_at the
  -- database's: a 5-second margin, so a slightly slow clock there doesn't
  -- read a delivered email as not sent.
  -- Review 4, L3 (accepted): the margin can also keep a send that never went
  -- out (a new version sent within 5 s of an earlier email, then refused by Resend).
  IF v_link.last_emailed_at IS NOT NULL AND v_link.last_emailed_at >= v_act.created_at - interval '5 seconds' THEN
    RETURN false;
  END IF;
  -- Still the link's newest event: no other row at or after its moment (a
  -- row at the same moment counts too: ids are random, so not an order).
  IF EXISTS (
    SELECT 1 FROM public.quote_activity b
     WHERE b.quote_id = p_quote_id AND b.link_id = v_link.id
       AND b.id <> v_act.id AND b.created_at >= v_act.created_at
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.quote_activity a WHERE a.id = v_act.id;

  -- A first send (242 wrote both in one statement time): back to draft.
  IF v_act.kind = 'sent' AND v_link.status = 'sent' AND v_link.sent_at = v_act.created_at THEN
    UPDATE public.quote_links l
       SET status = 'draft', sent_at = NULL, updated_at = now()
     WHERE l.id = v_link.id;
    UPDATE public.quotes q
       SET status = 'draft', sent_at = NULL, updated_at = now()
     WHERE q.id = p_quote_id AND q.status = 'sent' AND q.sent_at = v_act.created_at;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_link_send_failed(uuid, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_link_send_failed(uuid, int) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
