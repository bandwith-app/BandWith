-- 244 · Paid plans: one payment, one plan (external review 12-13, F5 + F6 +
-- F14 + F15 + F12).
--
--   F5  Bandleader is not offered while the caller pays a Pro on the web or
--       on Play that is not set to end (nothing would cancel or credit it:
--       reason pro_running). An App Store Pro is upgraded inside its
--       subscription group, so it does not count. When a Bandleader ends,
--       the Pro still paid for one of its bands takes that band back.
--   F6  a second admin's subscription for a band that is already paid is
--       still only flagged (band_paid_by_other, for a refund), and now takes
--       the band when the first one ends (bw_billing_attach_waiting, also in
--       the daily bw_billing_reconcile).
--   F14 Bandleader is not offered when it would cover no band now (every
--       band held by BandWith's offer or another admin's plan:
--       nothing_to_cover).
--   F15 Pro is not offered for a band BandWith offers a plan to (granted);
--       a payment that arrives anyway never replaces the offer (flag
--       band_granted) and takes the band when the offer ends.
--   F12 a full refund or chargeback (Paddle adjustment, kind 'refund') ends
--       the subscription's plan now, as the Terms say.
-- Everything else as in 224 (bw_checkout_offer), 241 (bw_billing_reconcile)
-- and 243 (bw_billing_apply).

BEGIN;

-- A band that reads Free goes to a live Pro subscription bought for it, if
-- one is waiting (F6: a second admin's; F5: the Pro under an ended
-- Bandleader; F15: one bought while BandWith's offer held the band). The
-- payer must still run the band. Returns the account it attached, or null.
CREATE OR REPLACE FUNCTION public.bw_billing_attach_waiting(p_band_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_days double precision;
  w billing_accounts%ROWTYPE;
BEGIN
  IF p_band_id IS NULL OR public.bw_band_effective_plan(p_band_id, now()) <> 'free' THEN
    RETURN NULL;
  END IF;
  SELECT (s.value #>> '{}')::double precision INTO v_days
    FROM plan_settings s WHERE s.key = 'grace_days' AND jsonb_typeof(s.value) = 'number';
  SELECT * INTO w FROM billing_accounts a
   WHERE a.band_id = p_band_id AND a.plan = 'pro' AND a.status IN ('active', 'trialing', 'past_due')
     AND NOT public.bw_billing_account_over(a.cancel_at, a.current_period_end, v_days, now())
     AND public.bw_is_band_admin(p_band_id, a.payer_user_id)
   ORDER BY a.created_at, a.id
   LIMIT 1;
  IF w.id IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO band_plans AS p (band_id, billing_account_id, plan, source, status, past_due_since, updated_at)
  VALUES (p_band_id, w.id, 'pro', w.provider, w.status, CASE WHEN w.status = 'past_due' THEN now() END, now())
  ON CONFLICT (band_id) DO UPDATE
    SET billing_account_id = EXCLUDED.billing_account_id, plan = 'pro', source = EXCLUDED.source, status = EXCLUDED.status,
        past_due_since = EXCLUDED.past_due_since, trial_ends_at = NULL, grant_reason = NULL, grant_until = NULL,
        covered_until = NULL, updated_at = now();
  RETURN w.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_attach_waiting(uuid) FROM PUBLIC, anon, authenticated;

-- 224, plus F15 (granted), F5 (pro_running) and F14 (nothing_to_cover).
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
    -- 244 (F15): a band BandWith offers a plan to is never paid on top of it
    -- (the payment would replace the offer, and its end would leave Free).
    ELSIF EXISTS (
      SELECT 1 FROM band_plans bp
       WHERE bp.band_id = p_band_id AND bp.source = 'grant'
         AND public.bw_band_effective_plan(p_band_id, now()) <> 'free'
    ) THEN
      v_reason := 'granted';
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
    -- 244 (F5): a Pro the caller pays on the web or on Play runs to its end
    -- first: nothing would cancel or credit it (an App Store Pro is upgraded
    -- in its subscription group, so it is not counted here).
    ELSIF EXISTS (
      SELECT 1 FROM billing_accounts a
       WHERE a.payer_user_id = v_uid AND a.plan = 'pro' AND a.provider IN ('paddle', 'google')
         AND a.status IN ('active', 'trialing', 'past_due') AND a.cancel_at IS NULL
    ) THEN
      v_reason := 'pro_running';
    -- 244 (F14): Bandleader must cover a band now: not one held by an offer
    -- from BandWith, a trial apart, or by another admin's live plan.
    ELSIF NOT EXISTS (
      SELECT 1 FROM band_members m
        LEFT JOIN band_plans bp ON bp.band_id = m.band_id
        LEFT JOIN billing_accounts o ON o.id = bp.billing_account_id
       WHERE m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)
         AND (bp.band_id IS NULL OR bp.plan = 'free' OR bp.source = 'trial'
              OR o.payer_user_id = v_uid
              OR public.bw_band_effective_plan(m.band_id, now()) = 'free')
    ) THEN
      v_reason := 'nothing_to_cover';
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

-- 241, plus (F5, F6, F15) waiting subscriptions take their band.
CREATE OR REPLACE FUNCTION public.bw_billing_reconcile()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_days double precision;
  v_n integer := 0;
  r record;
BEGIN
  SELECT (s.value #>> '{}')::double precision INTO v_days
    FROM plan_settings s WHERE s.key = 'grace_days' AND jsonb_typeof(s.value) = 'number';
  FOR r IN
    SELECT * FROM billing_accounts a
     WHERE a.status IN ('active', 'trialing', 'past_due', 'paused')
       AND public.bw_billing_account_over(a.cancel_at, a.current_period_end, v_days, now())
     ORDER BY a.created_at
     FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      UPDATE billing_accounts SET status = 'ended', updated_at = now() WHERE id = r.id;
      UPDATE band_plans
         SET status = 'ended', past_due_since = NULL, updated_at = now()
       WHERE billing_account_id = r.id AND source IN ('paddle', 'apple', 'google');
      INSERT INTO billing_events (provider, event_id, type, occurred_at, payload, sandbox, processed_at, error)
      VALUES (r.provider, 'reconcile:' || r.id || ':' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'), 'RECONCILE_ENDED', now(),
              jsonb_build_object('account_id', r.id, 'subscription_id', r.provider_subscription_id, 'status_was', r.status,
                                 'cancel_at', r.cancel_at, 'current_period_end', r.current_period_end),
              r.sandbox, now(), 'period_end_backstop')
      ON CONFLICT (provider, event_id) DO NOTHING;
      v_n := v_n + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'bw_billing_reconcile %: %', r.id, SQLERRM;
    END;
  END LOOP;
  -- 244 (F5, F6, F15): a live Pro subscription whose band reads Free takes it
  -- (the plan that held it ended, or BandWith's offer did).
  FOR r IN
    SELECT DISTINCT a.band_id FROM billing_accounts a
     WHERE a.plan = 'pro' AND a.band_id IS NOT NULL AND a.status IN ('active', 'trialing', 'past_due')
  LOOP
    BEGIN
      PERFORM public.bw_billing_attach_waiting(r.band_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'bw_billing_reconcile attach %: %', r.band_id, SQLERRM;
    END;
  END LOOP;
  RETURN v_n;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_reconcile() FROM PUBLIC, anon, authenticated;

-- 243, plus F12 (refund), F15 (band_granted) and F5/F6 (a waiting subscription takes the band).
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
  v_customer text := NULLIF(p_event ->> 'customer_id', '');
  v_payer_gone boolean := false;
  v_keep boolean := COALESCE((p_event ->> 'keep_status')::boolean, false);
  v_from text[];
  v_who uuid;
  v_pick uuid;
  v_moved_from uuid;
  v_flags text[] := '{}';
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

  -- 244 (F12): a full refund (or chargeback) ends the subscription's plan now
  -- (Terms: the band goes back to Free). Paddle keeps the subscription itself:
  -- a later renewal there would apply as usual.
  IF p_event ->> 'kind' = 'refund' THEN
    SELECT * INTO a FROM billing_accounts WHERE provider = p_provider AND provider_subscription_id = v_sub FOR UPDATE;
    IF a.id IS NULL THEN
      UPDATE billing_events SET processed_at = now(), error = 'refund_no_account' WHERE provider = p_provider AND event_id = v_id;
      RETURN jsonb_build_object('result', 'recorded');
    END IF;
    UPDATE billing_accounts
       SET status = 'ended', last_event_at = GREATEST(COALESCE(last_event_at, v_at), v_at), updated_at = now()
     WHERE id = a.id;
    IF a.plan = 'bandleader' THEN
      PERFORM public.bw_bandleader_sync(a.id);
    ELSE
      UPDATE band_plans SET status = 'ended', past_due_since = NULL, updated_at = now() WHERE billing_account_id = a.id;
    END IF;
    PERFORM public.bw_billing_attach_waiting(x.band_id) FROM band_plans x WHERE x.billing_account_id = a.id;
    UPDATE billing_events SET processed_at = now(), error = 'refunded' WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'applied', 'account_id', a.id, 'status', 'ended', 'note', 'refunded');
  END IF;

  IF COALESCE(p_event ->> 'kind', '') <> 'subscription' THEN
    UPDATE billing_events SET processed_at = now() WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'recorded');
  END IF;

  -- 240 (F1): Paddle's plan is the price paid, never the checkout's metadata.
  IF p_provider = 'paddle' THEN
    v_sku := public.bw_billing_sku_for_price(p_event ->> 'price_id');
    IF v_sku IS NOT NULL AND NULLIF(p_event ->> 'metadata_sku', '') <> v_sku THEN
      v_flags := array_append(v_flags, 'sku_mismatch');
    END IF;
    IF COALESCE(NULLIF(p_event ->> 'item_count', '')::integer, 1) > 1 THEN
      v_flags := array_append(v_flags, 'multiple_items');
    END IF;
  END IF;

  SELECT * INTO prod FROM public.bw_billing_product(v_sku);

  SELECT * INTO a FROM billing_accounts WHERE provider = p_provider AND provider_subscription_id = v_sub FOR UPDATE;
  -- 243 (F3): a TRANSFER names the subscription by RevenueCat's latest transaction, not
  -- by the original one the webhooks key by: it is the account of a user it moved from.
  IF a.id IS NULL AND v_type = 'TRANSFER' AND jsonb_typeof(p_event -> 'transfer_from') = 'array' THEN
    SELECT array_agg(x) INTO v_from FROM jsonb_array_elements_text(p_event -> 'transfer_from') x WHERE x <> '';
    SELECT * INTO a FROM billing_accounts o
     WHERE o.provider = p_provider AND o.sandbox = COALESCE(p_sandbox, false)
       AND (o.payer_user_id::text = ANY (COALESCE(v_from, '{}')) OR o.provider_customer_id = ANY (COALESCE(v_from, '{}')))
     ORDER BY (o.sku = v_sku) DESC, (o.status IN ('active', 'trialing', 'past_due', 'paused')) DESC,
              o.last_event_at DESC NULLS LAST, o.created_at DESC
     LIMIT 1
     FOR UPDATE;
    IF a.id IS NOT NULL THEN
      v_sub := a.provider_subscription_id;
      v_flags := array_append(v_flags, 'transfer_matched');
    END IF;
  END IF;
  -- 241 (F7): an existing account takes its events even when its payer's profile is gone.
  IF a.id IS NOT NULL AND (v_payer IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_payer)) THEN
    v_payer := CASE WHEN EXISTS (SELECT 1 FROM profiles WHERE id = a.payer_user_id) THEN a.payer_user_id END;
    v_payer_gone := v_payer IS NULL;
  END IF;
  -- 243 (F8, F9): a cancellation or a scheduled pause never changes the status
  -- (a billing issue stays past due, an ended subscription stays ended): its date ends it.
  IF v_keep AND a.id IS NOT NULL THEN
    v_status := a.status;
  END IF;
  -- A subscription pays for the band it was bought for, whatever a later event
  -- says (RevenueCat's band attribute is per customer, not per purchase)...
  IF a.id IS NOT NULL AND prod.plan = 'pro'
     AND ((v_payer IS NOT NULL AND a.payer_user_id IS DISTINCT FROM v_payer) OR a.plan = 'bandleader' OR a.band_id IS NULL) THEN
    -- ...243 (F4, F13): unless it moved to another payer (a restore on another account)
    -- or down from Bandleader: then the band its payer runs: the account's own, else
    -- the event's, else (225) the first band it covers that its payer still runs.
    v_who := COALESCE(v_payer, a.payer_user_id);
    IF a.band_id IS NOT NULL AND public.bw_is_band_admin(a.band_id, v_who) THEN
      v_band := a.band_id;
    ELSIF v_band IS NULL OR NOT public.bw_is_band_admin(v_band, v_who) THEN
      SELECT x.band_id INTO v_pick
        FROM band_plans x JOIN bands b ON b.id = x.band_id
       WHERE x.billing_account_id = a.id
         AND public.bw_is_band_admin(x.band_id, v_who)
       ORDER BY (x.covered_until IS NULL) DESC, b.created_at, b.id
       LIMIT 1;
      v_band := COALESCE(v_pick, a.band_id);
      IF v_pick IS NULL AND a.band_id IS NOT NULL THEN
        v_flags := array_append(v_flags, 'payer_not_admin_of_band');
      END IF;
    END IF;
  ELSIF a.band_id IS NOT NULL THEN
    v_band := a.band_id;
  END IF;
  IF a.band_id IS NOT NULL AND prod.plan = 'pro' AND v_band IS DISTINCT FROM a.band_id THEN
    v_moved_from := a.band_id;
  END IF;
  v_note := CASE
    WHEN v_sub IS NULL OR v_sub = '' THEN 'no_subscription'
    WHEN v_status IS NULL OR v_status NOT IN ('active', 'trialing', 'past_due', 'paused', 'canceled', 'ended') THEN 'status'
    WHEN prod.plan IS NULL AND p_provider = 'paddle' THEN 'unknown_price'
    WHEN prod.plan IS NULL THEN 'unknown_sku'
    WHEN NOT v_payer_gone AND (v_payer IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_payer)) THEN 'no_payer'
    WHEN prod.plan = 'pro' AND (v_band IS NULL OR NOT EXISTS (SELECT 1 FROM bands WHERE id = v_band)) THEN 'no_band'
  END;
  -- 241 (F10): an existing account's ending events apply whatever the listing says now.
  IF v_note IS NULL AND COALESCE(p_sandbox, false)
     AND NOT (a.id IS NOT NULL AND v_status IN ('past_due', 'paused', 'canceled', 'ended')) THEN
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

  IF v_note IS NULL AND a.id IS NOT NULL AND a.last_event_at IS NOT NULL
     AND (a.last_event_at > v_at
          -- 241 (F9): an ended subscription is not reopened by a live event of the same moment.
          OR (a.last_event_at = v_at AND a.status = 'ended' AND v_status <> 'ended')) THEN
    UPDATE billing_events SET processed_at = now(), error = 'stale' WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'stale', 'account_id', a.id);
  END IF;
  IF v_note IS NULL AND a.id IS NULL AND prod.plan = 'pro' AND NOT public.bw_is_band_admin(v_band, v_payer) THEN
    v_note := 'payer_not_admin';
  END IF;
  IF v_note IS NOT NULL THEN
    UPDATE billing_events SET processed_at = now(), error = array_to_string(array_prepend(v_note, v_flags), ',')
     WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'refused', 'reason', v_note);
  END IF;

  -- 240 (F2): a Paddle customer held by another payer's account is not this payer's.
  IF p_provider = 'paddle' AND v_customer IS NOT NULL AND EXISTS (
       SELECT 1 FROM billing_accounts o
        WHERE o.provider = 'paddle' AND o.provider_customer_id = v_customer
          AND o.id IS DISTINCT FROM a.id
          AND o.payer_user_id IS NOT NULL AND o.payer_user_id IS DISTINCT FROM v_payer) THEN
    v_flags := array_append(v_flags, 'customer_of_other_payer');
    v_customer := NULL;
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
      v_flags := array_append(v_flags, 'founder_price_without_founder_status');
    END IF;
  ELSIF prod.offering = 'standard' THEN
    v_founding := false;
  END IF;

  INSERT INTO billing_accounts AS ba (payer_user_id, plan, status, provider, provider_customer_id, provider_subscription_id,
                                      current_period_end, cancel_at, last_event_at, sku, band_id, founding, sandbox, updated_at)
  VALUES (v_payer, prod.plan, v_status, p_provider, v_customer, v_sub,
          NULLIF(p_event ->> 'period_end', '')::timestamptz, NULLIF(p_event ->> 'cancel_at', '')::timestamptz, v_at,
          v_sku, CASE WHEN prod.plan = 'pro' THEN v_band END, v_founding, COALESCE(p_sandbox, false), now())
  ON CONFLICT (provider, provider_subscription_id) DO UPDATE
    SET payer_user_id = EXCLUDED.payer_user_id, plan = EXCLUDED.plan, status = EXCLUDED.status,
        -- 240: the first customer an account stores is kept (Paddle); the stores' customer follows the payer.
        provider_customer_id = CASE WHEN ba.provider = 'paddle' THEN COALESCE(ba.provider_customer_id, EXCLUDED.provider_customer_id)
                                    ELSE COALESCE(EXCLUDED.provider_customer_id, ba.provider_customer_id) END,
        current_period_end = EXCLUDED.current_period_end, cancel_at = EXCLUDED.cancel_at,
        last_event_at = EXCLUDED.last_event_at, sku = EXCLUDED.sku,
        -- 243 (F4, F13): the band moves with the payer; otherwise the first band stays.
        band_id = CASE WHEN v_moved_from IS NOT NULL THEN EXCLUDED.band_id ELSE COALESCE(ba.band_id, EXCLUDED.band_id) END,
        founding = EXCLUDED.founding, sandbox = EXCLUDED.sandbox, updated_at = now()
    -- 241 (R6): two first events at once: the older never overwrites the newer.
    WHERE ba.last_event_at IS NULL OR ba.last_event_at < EXCLUDED.last_event_at
       OR (ba.last_event_at = EXCLUDED.last_event_at AND NOT (ba.status = 'ended' AND EXCLUDED.status <> 'ended'))
  RETURNING id INTO v_acct;
  IF v_acct IS NULL THEN
    UPDATE billing_events SET processed_at = now(), error = 'stale' WHERE provider = p_provider AND event_id = v_id;
    RETURN jsonb_build_object('result', 'stale');
  END IF;

  IF prod.plan = 'pro' THEN
    -- 243 (F4, F13): the band it paid for until now goes back to Free.
    IF v_moved_from IS NOT NULL THEN
      UPDATE band_plans SET status = 'ended', past_due_since = NULL, updated_at = now()
       WHERE band_id = v_moved_from AND billing_account_id = v_acct AND plan = 'pro';
      v_flags := array_append(v_flags, 'band_moved');
    END IF;
    -- 225: the account was Bandleader (a store downgrade): its other bands are released now.
    UPDATE band_plans
       SET covered_until = now(), updated_at = now()
     WHERE billing_account_id = v_acct AND band_id <> v_band AND plan = 'bandleader'
       AND (covered_until IS NULL OR covered_until > now());
    SELECT * INTO bp FROM band_plans WHERE band_id = v_band FOR UPDATE;
    IF bp.billing_account_id IS NOT NULL AND bp.billing_account_id <> v_acct THEN
      SELECT * INTO other FROM billing_accounts WHERE id = bp.billing_account_id;
    END IF;
    IF other.id IS NOT NULL AND other.status IN ('active', 'trialing', 'past_due')
       AND public.bw_band_effective_plan(v_band, now()) <> 'free' THEN
      -- Never two live paid plans on one band: recorded for the owner (refund).
      -- 244 (F6): it waits, and takes the band when the other one ends.
      v_flags := array_append(v_flags, 'band_paid_by_other');
    ELSIF bp.source = 'grant' AND bp.billing_account_id IS DISTINCT FROM v_acct
          AND public.bw_band_effective_plan(v_band, now()) <> 'free' THEN
      -- 244 (F15): an offer from BandWith is never replaced by a payment: recorded
      -- for the owner (refund); the subscription takes the band when the offer ends.
      v_flags := array_append(v_flags, 'band_granted');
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

  -- 244 (F5, F6): a band this account no longer holds goes to a subscription waiting for it.
  PERFORM public.bw_billing_attach_waiting(x.band_id) FROM band_plans x WHERE x.billing_account_id = v_acct;
  IF v_moved_from IS NOT NULL THEN
    PERFORM public.bw_billing_attach_waiting(v_moved_from);
  END IF;

  IF v_payer_gone THEN
    v_flags := array_append(v_flags, 'payer_deleted');
  END IF;
  v_note := NULLIF(array_to_string(v_flags, ','), '');
  UPDATE billing_events SET processed_at = now(), error = v_note WHERE provider = p_provider AND event_id = v_id;
  RETURN jsonb_build_object('result', 'applied', 'account_id', v_acct, 'plan', prod.plan, 'status', v_status,
                            'founding', v_founding, 'note', v_note);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_apply(text, jsonb, boolean) FROM PUBLIC, anon, authenticated;


COMMIT;
