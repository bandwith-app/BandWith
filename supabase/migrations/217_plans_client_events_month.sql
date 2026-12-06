-- 217 · Paid plans, phase L2 (docs/plans/paid-plans.md §0.3): one limit for
-- work with clients, client_events_month, in place of quotes_sent_month and
-- contracts_sent_month.
--
-- A client engagement is a gig (events.id). A quote belongs to its gig
-- (quotes.event_id, or the event made from it, events.quote_id), else it is
-- its own engagement; a contract (not a rider) belongs to its gig, else it is
-- its own. The engagement counts in the band's month (216) of its FIRST
-- successful send to the client: the first quote link or the first contract,
-- whichever came first. Revisions, resends, reminders, new links of the same
-- quote, the contract after the quote, the balance request, invoice and
-- receipt never count again; drafts, previews, riders and the venue page
-- never count. A gig copied from an old one has its own id: a new engagement.
--
-- Changes existing functions (explicit OK): bw_plan_count (216 body, the two
-- send keys replaced), bw_band_plan_usage (161), bw_trg_plan_contracts (161),
-- bw_quote_link_mark_sent (183 body, only the guard changed). New helpers are
-- internal (no grants). Plan switches stay off; no limit values written.

BEGIN;

-- The engagement of a quote: its gig, else the quote itself.
CREATE OR REPLACE FUNCTION public.bw_client_engagement_of_quote(p_quote_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT q.event_id FROM quotes q WHERE q.id = p_quote_id)::text,
    (SELECT e.id FROM events e WHERE e.quote_id = p_quote_id ORDER BY e.created_at, e.id LIMIT 1)::text,
    'quote:' || p_quote_id::text);
$function$;
REVOKE ALL ON FUNCTION public.bw_client_engagement_of_quote(uuid) FROM PUBLIC, anon, authenticated;

-- Every successful send to a client of the band, with its engagement.
CREATE OR REPLACE FUNCTION public.bw_client_sends(p_band_id uuid)
 RETURNS TABLE (engagement text, sent_at timestamptz)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.bw_client_engagement_of_quote(l.quote_id), l.sent_at
    FROM quote_links l WHERE l.band_id = p_band_id AND l.sent_at IS NOT NULL
  UNION ALL
  SELECT public.bw_client_engagement_of_quote(r.quote_id), r.sent_at
    FROM quote_link_retired r WHERE r.band_id = p_band_id AND r.sent_at IS NOT NULL
  UNION ALL
  SELECT COALESCE(c.event_id::text, 'contract:' || c.id::text), c.sent_at
    FROM contracts c WHERE c.band_id = p_band_id AND c.sent_at IS NOT NULL
     AND COALESCE(c.type, 'contract') <> 'rider';
$function$;
REVOKE ALL ON FUNCTION public.bw_client_sends(uuid) FROM PUBLIC, anon, authenticated;

-- Has this engagement already reached the client once (any month)?
CREATE OR REPLACE FUNCTION public.bw_client_engagement_sent(p_band_id uuid, p_engagement text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.bw_client_sends(p_band_id) s WHERE s.engagement = p_engagement);
$function$;
REVOKE ALL ON FUNCTION public.bw_client_engagement_sent(uuid, text) FROM PUBLIC, anon, authenticated;

-- 216's counts, with client_events_month in place of the two send keys.
CREATE OR REPLACE FUNCTION public.bw_plan_count(p_band_id uuid, p_key text)
 RETURNS bigint
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_month timestamptz := public.bw_plan_month_start(p_band_id);
BEGIN
  RETURN CASE p_key
    WHEN 'client_events_month' THEN
      (SELECT count(*) FROM (
         SELECT s.engagement FROM public.bw_client_sends(p_band_id) s
          GROUP BY s.engagement HAVING min(s.sent_at) >= v_month) x)
    WHEN 'deputies' THEN
      (SELECT count(*) FROM band_deputies d WHERE d.band_id = p_band_id)
    WHEN 'admins' THEN
      (SELECT count(*) FROM band_members m WHERE m.band_id = p_band_id AND m.role = 'admin' AND COALESCE(m.is_active, true))
    WHEN 'custom_templates' THEN
      (SELECT count(*) FROM task_templates t WHERE t.band_id = p_band_id AND NOT COALESCE(t.is_default, false))
    WHEN 'gear_items' THEN
      (SELECT count(*) FROM inventory i WHERE i.band_id = p_band_id AND i.owner_id IS NULL)
    WHEN 'storage_mb' THEN
      ceil(public.bw_plan_storage_bytes(p_band_id) / 1048576.0)::bigint
    ELSE 0
  END;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_plan_count(uuid, text) FROM PUBLIC, anon, authenticated;

-- The app's counters (161), with the new key.
CREATE OR REPLACE FUNCTION public.bw_band_plan_usage(p_band_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_object_agg(k, public.bw_plan_count(p_band_id, k))
  FROM unnest(ARRAY['client_events_month', 'deputies', 'admins',
                    'custom_templates', 'gear_items', 'storage_mb']) AS k;
$function$;
REVOKE ALL ON FUNCTION public.bw_band_plan_usage(uuid) FROM PUBLIC, anon, authenticated;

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
