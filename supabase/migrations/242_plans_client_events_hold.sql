-- 242 · Paid plans: the monthly client-event limit holds (external review
-- 12-13, F11 + F16 + R8).
--
-- F11 (the app, same PR): a quote's send is recorded (bw_quote_link_mark_sent,
-- which runs the plan guard) BEFORE the link goes to any channel, and a
-- contract's first send is checked here (bw_contract_send_check) before its
-- PDF is shared. Until now both were checked after the client had them.
-- F16: a contract's sent_at is its FIRST send: a resend keeps it, so last
-- month's contract sent again never spends this month's allowance
-- (bw_trg_contract_first_sent, riders apart: a new rider version clears it).
-- R8: two sends of new engagements at the same moment can't both pass the
-- limit: the guard runs under a per-band lock (bw_client_send_lock), in the
-- quote send, the contract trigger and the contract check.
--
-- Changes existing functions (217 bodies, only the lock is new):
-- bw_trg_plan_contracts, bw_quote_link_mark_sent. No limit values written.

BEGIN;

-- Serialises a band's new client sends until the end of the transaction.
CREATE OR REPLACE FUNCTION public.bw_client_send_lock(p_band_id uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT pg_advisory_xact_lock(hashtextextended('bw_client_send:' || p_band_id::text, 0));
$function$;
REVOKE ALL ON FUNCTION public.bw_client_send_lock(uuid) FROM PUBLIC, anon, authenticated;

-- F11: may this contract go to the client now? Raises BW_PLAN_LIMIT when its
-- first send would be over the month's allowance (nothing is recorded: the
-- send is, by bw_trg_plan_contracts, once it has gone out). Riders, a
-- contract already sent and an engagement already sent never count.
-- Admins of the contract's band only.
CREATE OR REPLACE FUNCTION public.bw_contract_send_check(p_contract_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c record;
BEGIN
  SELECT id, band_id, event_id, type, sent_at INTO c FROM contracts WHERE id = p_contract_id;
  IF c.id IS NULL OR NOT public.bw_is_band_admin(c.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(c.type, 'contract') = 'rider' OR c.sent_at IS NOT NULL
     OR public.bw_client_engagement_sent(c.band_id, COALESCE(c.event_id::text, 'contract:' || c.id::text)) THEN
    RETURN true;
  END IF;
  PERFORM public.bw_client_send_lock(c.band_id);
  PERFORM public.bw_plan_guard(c.band_id, 'client_events_month', 1);
  RETURN true;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_contract_send_check(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_contract_send_check(uuid) TO authenticated;

-- F16: a contract keeps its first send date (riders apart).
CREATE OR REPLACE FUNCTION public.bw_trg_contract_first_sent()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(NEW.type, 'contract') <> 'rider' AND OLD.sent_at IS NOT NULL THEN
    NEW.sent_at := OLD.sent_at;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_contract_first_sent() FROM PUBLIC, anon, authenticated;

-- Before bw_plan_contracts (triggers fire in name order): "bw_contract…" < "bw_plan…".
DROP TRIGGER IF EXISTS bw_contract_first_sent ON public.contracts;
CREATE TRIGGER bw_contract_first_sent BEFORE UPDATE OF sent_at ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_contract_first_sent();

-- 217's body, plus (R8) the band's lock around the guard.
-- Contracts (161): only the first send of a contract, and only when its gig
-- has not reached the client yet; riders never count.
CREATE OR REPLACE FUNCTION public.bw_trg_plan_contracts()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF COALESCE(NEW.type, 'contract') = 'rider' OR NEW.band_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.sent_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.sent_at IS NULL)
     AND NOT public.bw_client_engagement_sent(NEW.band_id, COALESCE(NEW.event_id::text, 'contract:' || NEW.id::text)) THEN
    PERFORM public.bw_client_send_lock(NEW.band_id); -- 242 (R8)
    PERFORM public.bw_plan_guard(NEW.band_id, 'client_events_month', 1);
  END IF;
  RETURN NEW;
END;
$function$;

-- Quote links (183 body; only the plan guard is new).
CREATE OR REPLACE FUNCTION public.bw_quote_link_mark_sent(
  p_quote_id uuid,
  p_kind text DEFAULT 'sent'::text,
  p_channel text DEFAULT NULL::text,
  p_token text DEFAULT NULL,
  p_version int DEFAULT NULL
)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_link public.quote_links;
  v_kind text;
  v_channel text := nullif(lower(btrim(coalesce(p_channel, ''))), '');
BEGIN
  IF v_channel IS NOT NULL AND v_channel NOT IN ('whatsapp', 'sms', 'email', 'copy', 'share') THEN v_channel := NULL; END IF;
  PERFORM 1 FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE; -- 183: the quote first
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  IF v_link.id IS NULL OR v_link.snapshot IS NULL THEN
    RAISE EXCEPTION 'Publish the quote first' USING ERRCODE = 'P0002';
  END IF;
  IF p_token IS NOT NULL AND v_link.token IS DISTINCT FROM p_token THEN
    RAISE EXCEPTION 'BW_LINK_CHANGED: the quote link was replaced, open the quote again' USING ERRCODE = 'P0001';
  END IF;
  -- Round 5: an older build (no token) on a link made for a new recipient:
  -- recorded once that link is published for the client the quote has now.
  IF p_token IS NULL AND NOT public.bw_quote_link_current(v_link) THEN
    RAISE EXCEPTION '%', public.bw_quote_update_app_message() USING ERRCODE = '40001', HINT = 'BW_UPDATE_APP';
  END IF;
  IF p_version IS NOT NULL AND p_version <> v_link.version THEN
    RAISE EXCEPTION 'BW_VERSION_CHANGED: the quote was updated after this was sent' USING ERRCODE = 'P0001';
  END IF;
  IF v_link.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'The link is turned off' USING ERRCODE = '22023';
  END IF;
  -- Paid plans (217): the first send of a new client engagement counts
  -- once a month; a quote whose gig was already sent to the client (another
  -- link, a contract) never counts again.
  IF v_link.status = 'draft' AND COALESCE(p_kind, 'sent') <> 'reminded'
     AND NOT public.bw_client_engagement_sent(v_band, public.bw_client_engagement_of_quote(p_quote_id)) THEN
    PERFORM public.bw_client_send_lock(v_band); -- 242 (R8)
    PERFORM public.bw_plan_guard(v_band, 'client_events_month', 1);
  END IF;
  v_kind := CASE WHEN p_kind = 'reminded' THEN 'reminded'
                 WHEN v_link.status = 'draft' THEN 'sent' ELSE 'resent' END;

  INSERT INTO public.quote_activity (quote_id, band_id, kind, channel, version, actor_id, link_id)
  VALUES (p_quote_id, v_band, v_kind, v_channel, v_link.version, auth.uid(), v_link.id);

  IF v_link.status = 'draft' THEN
    UPDATE public.quote_links l SET status = 'sent', sent_at = now(), updated_at = now() WHERE l.id = v_link.id;
    v_link.status := 'sent';
  END IF;
  UPDATE public.quotes q SET status = 'sent', sent_at = coalesce(q.sent_at, now()), updated_at = now()
   WHERE q.id = p_quote_id AND coalesce(q.status, 'draft') = 'draft';
  RETURN v_link.status;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_quote_link_mark_sent(uuid, text, text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_link_mark_sent(uuid, text, text, text, int) TO authenticated;

COMMIT;
