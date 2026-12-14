-- 243 · Paid plans: store events as the stores mean them (external review
-- 12-13, F3 + F4 + F13, with F8/F9/F19's mapping in the RevenueCat webhook).
--
--   F3  a TRANSFER (a restore on another account) names the subscription by
--       RevenueCat's latest transaction id (REST v2), while the webhooks key
--       it by the original one: a second account was created that no
--       EXPIRATION would ever end. A TRANSFER with no account of its own id
--       now takes the account of a user it moved from (transfer_from: the
--       event's transferred_from), keeping the original key (flag
--       transfer_matched).
--   F4  a Pro subscription that moves to another payer moves to the band
--       the new payer runs (the event's band), unless they also run the
--       first one; the first band goes back to Free (flag band_moved).
--   F13 a Bandleader subscription that becomes Pro no longer keeps a band
--       its payer stopped running: the band the payer runs, as in 225.
--   F8/F9 an event with keep_status (a cancellation, a scheduled pause)
--       never changes the account's status: a billing issue stays past due,
--       an ended subscription stays ended; its cancel_at ends it (and 241's
--       backstop if the EXPIRATION never comes).
-- Everything else as in 241.

BEGIN;

-- 241, plus F3, F4, F13 and keep_status (above).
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
      v_flags := array_append(v_flags, 'band_paid_by_other');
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
