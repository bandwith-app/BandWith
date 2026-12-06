-- 224 · Paid plans L7: billing (docs/plans/paid-plans.md §0.5, §9).
--
-- One path writes a band's paid plan, whatever the provider: Paddle on the
-- web and in the GitHub APK (paddle-webhook), Apple and Google through
-- RevenueCat (revenuecat-webhook). Each edge function checks its provider's
-- signature, turns the event into the same shape and calls
-- bw_billing_apply(). The app never writes a plan and never trusts a receipt.
--
-- No price, no price id and no limit value is here (the repository is
-- public). Written by hand in plan_settings, with the owner's OK:
--   billing_products  {"<sku>": {"plan": "pro"|"bandleader",
--                      "offering": "standard"|"founder",
--                      "period": "month"|"year", "paddle_price_id": "pri_…"}}
--                     The sku is the product id in every store and Paddle's
--                     custom_data.sku.
--   billing_sandbox   {"band_ids": [...], "user_ids": [...]}: while a
--                     provider runs in its sandbox, events and checkouts are
--                     applied only to these bands (Pro) and payers
--                     (Bandleader, and only when every band the payer
--                     runs is listed); everything else is only recorded.
--
--   billing_accounts  + sku, band_id (the band a Pro subscription pays
--                     for), sandbox; founding as in 220 (same statement,
--                     idempotent)
--   billing_events    + sandbox
--   bw_billing_product(sku)        internal: the product's terms
--   bw_checkout_offer(band, plan)  the app and paddle-checkout: may the
--                                  caller buy this plan for this band now,
--                                  and at which offering (founder or not)
--   bw_billing_apply(provider, event, sandbox)  service role: the webhooks
--
-- Nothing runs by itself: no products = every event is refused and
-- recorded; plans_checkout off = no checkout outside the sandbox list.

BEGIN;

ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS founding boolean NOT NULL DEFAULT false;
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS sku text;
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL;
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS sandbox boolean NOT NULL DEFAULT false;
ALTER TABLE public.billing_events ADD COLUMN IF NOT EXISTS sandbox boolean NOT NULL DEFAULT false;

-- ----------------------------------------------------------- products --

CREATE OR REPLACE FUNCTION public.bw_billing_product(p_sku text)
 RETURNS TABLE (plan text, offering text, period text, paddle_price_id text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p ->> 'plan', COALESCE(p ->> 'offering', 'standard'), p ->> 'period', p ->> 'paddle_price_id'
    FROM plan_settings s, LATERAL (SELECT s.value -> p_sku AS p) x
   WHERE s.key = 'billing_products'
     AND p_sku IS NOT NULL
     AND jsonb_typeof(x.p) = 'object'
     AND x.p ->> 'plan' IN ('pro', 'bandleader')
     AND COALESCE(x.p ->> 'offering', 'standard') IN ('standard', 'founder')
     AND x.p ->> 'period' IN ('month', 'year');
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_product(text) FROM PUBLIC, anon, authenticated;

-- The sandbox list, parsed (empty arrays when absent or malformed).
CREATE OR REPLACE FUNCTION public.bw_billing_sandbox()
 RETURNS TABLE (band_ids uuid[], user_ids uuid[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb;
BEGIN
  SELECT s.value INTO v FROM plan_settings s WHERE s.key = 'billing_sandbox';
  band_ids := '{}';
  user_ids := '{}';
  IF jsonb_typeof(v) = 'object' THEN
    BEGIN
      band_ids := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v -> 'band_ids') = 'array' THEN v -> 'band_ids' ELSE '[]' END) x);
      user_ids := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v -> 'user_ids') = 'array' THEN v -> 'user_ids' ELSE '[]' END) x);
    EXCEPTION WHEN others THEN
      band_ids := '{}';
      user_ids := '{}';
    END;
  END IF;
  RETURN NEXT;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_sandbox() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------- checkout --

-- May the caller buy p_plan for p_band_id now? For Pro: an admin of the
-- band, and the band not already on a live paid plan. For Bandleader: an
-- admin of p_band_id and of at least one other band, with no live
-- Bandleader account. The offering is 'founder' when the founding status
-- (220) gives the founding price. ok also needs plans_checkout on; while it
-- is off, `sandbox` says whether the caller is on the sandbox list (the
-- sandbox checkout of the owner's test band). No prices here.
CREATE OR REPLACE FUNCTION public.bw_checkout_offer(p_band_id uuid, p_plan text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_reason text;
  v_founder boolean := false;
  v_sandbox boolean := false;
  v_switch boolean;
  v_status jsonb;
  sb record;
BEGIN
  IF v_uid IS NULL OR p_band_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_plan IS NULL OR p_plan NOT IN ('pro', 'bandleader') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'plan');
  END IF;
  IF NOT public.bw_is_band_admin(p_band_id, v_uid) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_admin');
  END IF;

  SELECT * INTO sb FROM public.bw_billing_sandbox();
  v_status := public.bw_founder_status_at(p_band_id, v_uid, now());

  IF p_plan = 'pro' THEN
    IF EXISTS (
      SELECT 1 FROM band_plans bp
       WHERE bp.band_id = p_band_id AND bp.source IN ('paddle', 'apple', 'google')
         AND public.bw_band_effective_plan(p_band_id, now()) <> 'free'
    ) THEN
      v_reason := 'already_paid';
    END IF;
    v_founder := COALESCE((v_status ->> 'founder')::boolean, false);
    v_sandbox := p_band_id = ANY (sb.band_ids);
  ELSE
    IF (SELECT count(*) FROM band_members m
         WHERE m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)) < 2 THEN
      v_reason := 'needs_two_bands';
    ELSIF EXISTS (
      SELECT 1 FROM billing_accounts a
       WHERE a.payer_user_id = v_uid AND a.plan = 'bandleader' AND a.status IN ('active', 'trialing', 'past_due')
    ) THEN
      v_reason := 'already_paid';
    END IF;
    v_founder := COALESCE((v_status ->> 'bandleader_founder')::boolean, false);
    v_sandbox := v_uid = ANY (sb.user_ids) AND NOT EXISTS (
      SELECT 1 FROM band_members m
       WHERE m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)
         AND NOT (m.band_id = ANY (sb.band_ids)));
  END IF;

  v_switch := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false);
  IF v_reason IS NULL AND NOT v_switch THEN
    v_reason := 'off';
  END IF;

  RETURN jsonb_build_object(
    'ok', v_reason IS NULL,
    'reason', v_reason,
    'plan', p_plan,
    'offering', CASE WHEN v_founder THEN 'founder' ELSE 'standard' END,
    'sandbox', v_sandbox AND (v_reason IS NULL OR v_reason = 'off')
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_checkout_offer(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_checkout_offer(uuid, text) TO authenticated;

-- -------------------------------------------------------------- apply --

-- A provider event, already verified and normalised by its webhook:
--   {event_id, type, occurred_at, kind: 'subscription' | 'record',
--    subscription_id, customer_id, payer_user_id, band_id, sku,
--    status: active|trialing|past_due|paused|canceled|ended,
--    period_end, cancel_at}
-- Stored once (provider, event_id): a retry is a no-op. A 'record' event
-- (payments, refunds) is only stored. A subscription event older than the
-- account's last one is stored and skipped. Pro writes the band's row
-- unless another live paid account holds it; Bandleader re-runs the
-- coverage (222). The founding price is kept only when the founding status
-- allowed it at the time of the event (a founder price bought without it is
-- applied and flagged in billing_events.error for the owner).
-- Returns {result: duplicate|recorded|stale|refused|applied, ...}.
CREATE OR REPLACE FUNCTION public.bw_billing_apply(p_provider text, p_event jsonb, p_sandbox boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id text := p_event ->> 'event_id';
  v_type text := COALESCE(p_event ->> 'type', 'unknown');
  v_at timestamptz := COALESCE((p_event ->> 'occurred_at')::timestamptz, now());
  v_sub text := p_event ->> 'subscription_id';
  v_payer uuid := NULLIF(p_event ->> 'payer_user_id', '')::uuid;
  v_band uuid := NULLIF(p_event ->> 'band_id', '')::uuid;
  v_sku text := p_event ->> 'sku';
  v_status text := p_event ->> 'status';
  v_n integer;
  v_note text;
  v_founding boolean;
  v_acct uuid;
  prod record;
  sb record;
  a billing_accounts%ROWTYPE;
  bp band_plans%ROWTYPE;
  other billing_accounts%ROWTYPE;
BEGIN
  IF p_provider IS NULL OR p_provider NOT IN ('paddle', 'apple', 'google') OR v_id IS NULL OR v_id = '' THEN
    RAISE EXCEPTION 'BW_BILLING_EVENT_INVALID';
  END IF;

  INSERT INTO billing_events (provider, event_id, type, occurred_at, payload, sandbox)
  VALUES (p_provider, v_id, v_type, v_at, p_event, COALESCE(p_sandbox, false))
  ON CONFLICT (provider, event_id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    RETURN jsonb_build_object('result', 'duplicate');
  END IF;

  IF COALESCE(p_event ->> 'kind', '') <> 'subscription' THEN
    UPDATE billing_events SET processed_at = now() WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'recorded');
  END IF;

  SELECT * INTO prod FROM public.bw_billing_product(v_sku);
  v_note := CASE
    WHEN v_sub IS NULL OR v_sub = '' THEN 'no_subscription'
    WHEN v_status IS NULL OR v_status NOT IN ('active', 'trialing', 'past_due', 'paused', 'canceled', 'ended') THEN 'status'
    WHEN prod.plan IS NULL THEN 'unknown_sku'
    WHEN v_payer IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_payer) THEN 'no_payer'
    WHEN prod.plan = 'pro' AND (v_band IS NULL OR NOT EXISTS (SELECT 1 FROM bands WHERE id = v_band)) THEN 'no_band'
  END;
  IF v_note IS NULL AND COALESCE(p_sandbox, false) THEN
    SELECT * INTO sb FROM public.bw_billing_sandbox();
    IF (prod.plan = 'pro' AND NOT (v_band = ANY (sb.band_ids)))
       OR (prod.plan = 'bandleader' AND NOT (v_payer = ANY (sb.user_ids)))
       -- Bandleader covers every band the payer runs: all of them must be test bands.
       OR (prod.plan = 'bandleader' AND EXISTS (
             SELECT 1 FROM band_members m
              WHERE m.user_id = v_payer AND m.role = 'admin' AND COALESCE(m.is_active, true)
                AND NOT (m.band_id = ANY (sb.band_ids)))) THEN
      v_note := 'sandbox_not_listed';
    END IF;
  END IF;

  SELECT * INTO a FROM billing_accounts WHERE provider = p_provider AND provider_subscription_id = v_sub FOR UPDATE;
  -- A subscription pays for the band it was bought for, whatever a later event
  -- says (RevenueCat's band attribute is per customer, not per purchase).
  IF a.band_id IS NOT NULL THEN
    v_band := a.band_id;
  END IF;
  IF v_note IS NULL AND a.id IS NOT NULL AND a.last_event_at IS NOT NULL AND a.last_event_at > v_at THEN
    UPDATE billing_events SET processed_at = now(), error = 'stale' WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'stale', 'account_id', a.id);
  END IF;
  IF v_note IS NULL AND a.id IS NULL AND prod.plan = 'pro' AND NOT public.bw_is_band_admin(v_band, v_payer) THEN
    v_note := 'payer_not_admin';
  END IF;
  IF v_note IS NOT NULL THEN
    UPDATE billing_events SET processed_at = now(), error = v_note WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'refused', 'reason', v_note);
  END IF;

  -- The founding price: kept once given; given only when the status allows it.
  v_founding := COALESCE(a.founding, false);
  IF prod.offering = 'founder' AND NOT v_founding THEN
    v_founding := CASE prod.plan
      WHEN 'pro' THEN COALESCE((public.bw_founder_status_at(v_band, v_payer, v_at) ->> 'founder')::boolean, false)
      ELSE EXISTS (
        SELECT 1 FROM band_members m
         WHERE m.user_id = v_payer AND m.role = 'admin' AND COALESCE(m.is_active, true)
           AND COALESCE((public.bw_founder_status_at(m.band_id, v_payer, v_at) ->> 'bandleader_founder')::boolean, false))
    END;
    IF NOT v_founding THEN
      v_note := 'founder_price_without_founder_status';
    END IF;
  ELSIF prod.offering = 'standard' THEN
    v_founding := false;
  END IF;

  INSERT INTO billing_accounts AS ba (payer_user_id, plan, status, provider, provider_customer_id, provider_subscription_id,
                                      current_period_end, cancel_at, last_event_at, sku, band_id, founding, sandbox, updated_at)
  VALUES (v_payer, prod.plan, v_status, p_provider, p_event ->> 'customer_id', v_sub,
          NULLIF(p_event ->> 'period_end', '')::timestamptz, NULLIF(p_event ->> 'cancel_at', '')::timestamptz, v_at,
          v_sku, CASE WHEN prod.plan = 'pro' THEN v_band END, v_founding, COALESCE(p_sandbox, false), now())
  ON CONFLICT (provider, provider_subscription_id) DO UPDATE
    SET payer_user_id = EXCLUDED.payer_user_id, plan = EXCLUDED.plan, status = EXCLUDED.status,
        provider_customer_id = COALESCE(EXCLUDED.provider_customer_id, ba.provider_customer_id),
        current_period_end = EXCLUDED.current_period_end, cancel_at = EXCLUDED.cancel_at,
        last_event_at = EXCLUDED.last_event_at, sku = EXCLUDED.sku, band_id = COALESCE(ba.band_id, EXCLUDED.band_id),
        founding = EXCLUDED.founding, sandbox = EXCLUDED.sandbox, updated_at = now()
  RETURNING id INTO v_acct;

  IF prod.plan = 'pro' THEN
    SELECT * INTO bp FROM band_plans WHERE band_id = v_band FOR UPDATE;
    IF bp.billing_account_id IS NOT NULL AND bp.billing_account_id <> v_acct THEN
      SELECT * INTO other FROM billing_accounts WHERE id = bp.billing_account_id;
    END IF;
    IF other.id IS NOT NULL AND other.status IN ('active', 'trialing', 'past_due')
       AND public.bw_band_effective_plan(v_band, now()) <> 'free' THEN
      -- Never two live paid plans on one band: recorded for the owner (refund).
      v_note := COALESCE(v_note || ',', '') || 'band_paid_by_other';
    ELSE
      INSERT INTO band_plans AS p (band_id, billing_account_id, plan, source, status, past_due_since, updated_at)
      VALUES (v_band, v_acct, 'pro', p_provider, v_status, CASE WHEN v_status = 'past_due' THEN v_at END, now())
      ON CONFLICT (band_id) DO UPDATE
        SET billing_account_id = EXCLUDED.billing_account_id, plan = 'pro', source = EXCLUDED.source, status = EXCLUDED.status,
            past_due_since = CASE WHEN EXCLUDED.status <> 'past_due' THEN NULL
                                  WHEN p.billing_account_id = EXCLUDED.billing_account_id AND p.past_due_since IS NOT NULL THEN p.past_due_since
                                  ELSE EXCLUDED.past_due_since END,
            trial_ends_at = NULL, grant_reason = NULL, grant_until = NULL, covered_until = NULL, updated_at = now()
        -- A subscription that is over never takes a band from a live grant or trial.
        WHERE EXCLUDED.status IN ('active', 'trialing', 'past_due', 'paused')
           OR p.billing_account_id = EXCLUDED.billing_account_id;
    END IF;
  ELSE
    PERFORM public.bw_bandleader_sync(v_acct);
  END IF;

  UPDATE billing_events SET processed_at = now(), error = v_note WHERE provider = p_provider AND event_id = v_id;
  RETURN jsonb_build_object('result', 'applied', 'account_id', v_acct, 'plan', prod.plan, 'status', v_status,
                            'founding', v_founding, 'note', v_note);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_apply(text, jsonb, boolean) FROM PUBLIC, anon, authenticated;

COMMIT;
