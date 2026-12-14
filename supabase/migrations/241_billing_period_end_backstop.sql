-- 241 · Paid plans: an end always ends (external review 12-13, R7 + F7 + F10,
-- with R6 and the equal-timestamp half of F9).
--
-- Until now a paid band read Pro for as long as its account said 'active':
-- if the last webhook never applied (refused, lost, keyed differently), the
-- band kept Pro for good. Now:
--   R7  bw_band_effective_plan: a paid row whose account is past its end
--       reads as Free: past cancel_at by a day, or, with no cancel_at, past
--       current_period_end by the grace days (at least one). The webhooks stay
--       the primary signal; this only bounds what a missing one can cost.
--       bw_billing_reconcile() (daily, pg_cron 'bw-billing-reconcile'): the
--       promised reconciliation on our side: every live account past that
--       point is set to 'ended', its bands follow, and a RECONCILE_ENDED row
--       in billing_events records it for the owner. A later real event (a
--       late renewal) still applies: last_event_at is not moved.
--   F7  an existing account takes its events even when its payer's profile
--       is gone (the FK nulled payer_user_id): only a NEW account needs a
--       payer. The payer stays null (delete-account also cancels the
--       deleted user's Paddle subscriptions at the period's end).
--   F10 in the sandbox, an existing account's ending events (past_due,
--       paused, canceled, ended) apply even when the listing no longer
--       matches; bw_bandleader_sync never covers a band off the sandbox list
--       with a sandbox account, and stops covering one at once.
--   R6  two first events of one subscription at once: the upsert writes only
--       when the event is not older than the row (else the event is stale).
--   F9  an ended account is not reopened by a live event with the same
--       timestamp (stale).
-- Everything else as in 240 (bw_billing_apply) and 222 (resolver, sync).

BEGIN;

-- ----------------------------------------------------------- backstop --

-- Is a subscription over at p_at, whatever its status says? Past cancel_at by
-- a day; with no cancel_at, past the period's end by the grace days (at least
-- one, so a renewal a few hours late never drops a band). No dates: not over.
CREATE OR REPLACE FUNCTION public.bw_billing_account_over(p_cancel_at timestamptz, p_period_end timestamptz, p_grace_days double precision, p_at timestamptz)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN p_cancel_at IS NOT NULL THEN p_cancel_at + interval '1 day' <= p_at
    WHEN p_period_end IS NOT NULL THEN p_period_end + GREATEST(COALESCE(p_grace_days, 0), 1) * interval '1 day' <= p_at
    ELSE false
  END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_account_over(timestamptz, timestamptz, double precision, timestamptz) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------- resolver --

-- 222, plus (R7): a paid row past its account's end reads as Free.
CREATE OR REPLACE FUNCTION public.bw_band_effective_plan(p_band_id uuid, p_at timestamptz DEFAULT now())
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE((
    SELECT CASE
      WHEN bp.plan NOT IN ('pro', 'bandleader') THEN 'free'
      WHEN bp.source = 'trial' THEN
        CASE WHEN bp.status = 'trialing' AND bp.trial_ends_at > p_at THEN bp.plan ELSE 'free' END
      WHEN bp.source = 'grant' THEN
        CASE WHEN bp.status = 'active' AND (bp.grant_until IS NULL OR bp.grant_until > p_at) THEN bp.plan ELSE 'free' END
      WHEN bp.covered_until IS NOT NULL AND bp.covered_until <= p_at THEN 'free'
      -- 241 (R7): whatever the last webhook said, a subscription past its end is over.
      WHEN public.bw_billing_account_over(a.cancel_at, a.current_period_end, g.days, p_at) THEN 'free'
      WHEN bp.status IN ('active', 'trialing') THEN bp.plan
      WHEN bp.status = 'past_due' THEN
        CASE
          WHEN bp.past_due_since IS NULL OR g.days IS NULL THEN bp.plan
          WHEN bp.past_due_since + g.days * interval '1 day' > p_at THEN bp.plan
          ELSE 'free'
        END
      ELSE 'free'
    END
    FROM band_plans bp
    LEFT JOIN billing_accounts a ON a.id = bp.billing_account_id
    LEFT JOIN LATERAL (
      SELECT (s.value #>> '{}')::double precision AS days
      FROM plan_settings s
      WHERE s.key = 'grace_days' AND jsonb_typeof(s.value) = 'number'
    ) g ON true
    WHERE bp.band_id = p_band_id
  ), 'free');
$function$;
REVOKE ALL ON FUNCTION public.bw_band_effective_plan(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------- reconcile --

-- Daily (R7, plan "Ops"): every live account past its end is ended here, its
-- bands follow, and the owner finds a RECONCILE_ENDED row in billing_events
-- (error 'period_end_backstop'). last_event_at stays: a late real event
-- (a renewal) still applies. Returns how many accounts it ended.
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
  RETURN v_n;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_reconcile() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- sync --

-- 222, plus (F10): a sandbox account covers only the sandbox list's bands,
-- and a band of it that is off the list now stops at once.
CREATE OR REPLACE FUNCTION public.bw_bandleader_sync(p_account_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  a billing_accounts%ROWTYPE;
  v_cap integer;
  v_live boolean;
  v_end timestamptz;
  v_n integer := 0;
  v_listed uuid[];
  r record;
BEGIN
  SELECT * INTO a FROM billing_accounts WHERE id = p_account_id FOR UPDATE;
  IF NOT FOUND OR a.plan <> 'bandleader' THEN
    RETURN 0;
  END IF;
  v_live := a.status IN ('active', 'trialing', 'past_due') AND a.payer_user_id IS NOT NULL;
  IF a.sandbox THEN
    SELECT band_ids INTO v_listed FROM public.bw_billing_sandbox();
    -- 241 (F10): a band off the sandbox list is never a sandbox account's, not even to the period's end.
    UPDATE band_plans bp
       SET covered_until = now(), updated_at = now()
     WHERE bp.billing_account_id = a.id AND (bp.covered_until IS NULL OR bp.covered_until > now())
       AND NOT (bp.band_id = ANY (COALESCE(v_listed, '{}')));
  END IF;

  -- Every row of the account follows its status; past_due keeps its first day.
  UPDATE band_plans bp
     SET status = a.status,
         source = a.provider,
         past_due_since = CASE WHEN a.status = 'past_due' THEN COALESCE(bp.past_due_since, now()) END,
         updated_at = now()
   WHERE bp.billing_account_id = a.id
     AND (bp.status IS DISTINCT FROM a.status OR bp.source IS DISTINCT FROM a.provider
          OR (a.status = 'past_due') <> (bp.past_due_since IS NOT NULL));
  IF NOT v_live THEN
    RETURN 0;
  END IF;

  v_cap := public.bw_bandleader_cap();
  IF v_cap IS NULL THEN
    RAISE EXCEPTION 'BW_BANDLEADER_CAP_MISSING'
      USING HINT = 'Write plan_settings.bandleader_band_cap before a Bandleader account is live.';
  END IF;
  v_end := COALESCE(a.current_period_end, now());

  -- Bands of the account whose payer is no longer their admin: to the end of the period.
  UPDATE band_plans bp
     SET covered_until = v_end, updated_at = now()
   WHERE bp.billing_account_id = a.id AND bp.covered_until IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM band_members m
        WHERE m.band_id = bp.band_id AND m.user_id = a.payer_user_id AND m.role = 'admin' AND COALESCE(m.is_active, true));

  -- The payer's admin bands, in the order they are covered.
  FOR r IN
    SELECT b.id AS band_id, bp.billing_account_id AS acct, bp.covered_until,
           (bp.billing_account_id = a.id) AS mine
      FROM bands b
      JOIN band_members m ON m.band_id = b.id AND m.user_id = a.payer_user_id AND m.role = 'admin' AND COALESCE(m.is_active, true)
      LEFT JOIN band_plans bp ON bp.band_id = b.id
      LEFT JOIN billing_accounts o ON o.id = bp.billing_account_id
     WHERE (NOT a.sandbox OR b.id = ANY (COALESCE(v_listed, '{}')))
       AND (bp.band_id IS NULL
        OR bp.billing_account_id = a.id
        OR bp.plan = 'free'
        OR bp.source = 'trial'
        OR (bp.source = 'grant' AND public.bw_band_effective_plan(b.id, now()) = 'free')
        OR (bp.source NOT IN ('trial', 'grant') AND bp.billing_account_id IS DISTINCT FROM a.id
            AND (o.payer_user_id = a.payer_user_id OR public.bw_band_effective_plan(b.id, now()) = 'free')))
     ORDER BY (bp.billing_account_id = a.id AND bp.covered_until IS NULL) DESC NULLS LAST,
              (bp.billing_account_id = a.id) DESC NULLS LAST,
              (o.payer_user_id = a.payer_user_id) DESC NULLS LAST,
              b.created_at NULLS LAST, b.id
  LOOP
    IF v_n >= v_cap THEN
      -- Over the cap (the cap went down): a band of the account runs to the period's end.
      UPDATE band_plans SET covered_until = v_end, updated_at = now()
       WHERE band_id = r.band_id AND billing_account_id = a.id AND covered_until IS NULL;
      CONTINUE;
    END IF;
    INSERT INTO band_plans AS bp (band_id, billing_account_id, plan, source, status, trial_ends_at, past_due_since,
                                  grant_reason, grant_until, covered_until, updated_at)
    VALUES (r.band_id, a.id, 'bandleader', a.provider, a.status, NULL,
            CASE WHEN a.status = 'past_due' THEN now() END, NULL, NULL, NULL, now())
    ON CONFLICT (band_id) DO UPDATE
      SET billing_account_id = EXCLUDED.billing_account_id, plan = 'bandleader', source = EXCLUDED.source,
          status = EXCLUDED.status, trial_ends_at = NULL,
          past_due_since = CASE WHEN bp.billing_account_id = a.id THEN bp.past_due_since ELSE EXCLUDED.past_due_since END,
          grant_reason = NULL, grant_until = NULL, covered_until = NULL, updated_at = now();
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_bandleader_sync(uuid) FROM PUBLIC, anon, authenticated;

-- -------------------------------------------------------------- apply --

-- 240, plus F7, F10, F9 (same moment) and R6 (above).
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
  -- 241 (F7): an existing account takes its events even when its payer's profile is gone.
  IF a.id IS NOT NULL AND (v_payer IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_payer)) THEN
    v_payer := CASE WHEN EXISTS (SELECT 1 FROM profiles WHERE id = a.payer_user_id) THEN a.payer_user_id END;
    v_payer_gone := v_payer IS NULL;
  END IF;
  -- A subscription pays for the band it was bought for, whatever a later event
  -- says (RevenueCat's band attribute is per customer, not per purchase).
  IF a.band_id IS NOT NULL THEN
    v_band := a.band_id;
  ELSIF a.id IS NOT NULL AND prod.plan = 'pro'
        AND (v_band IS NULL OR NOT public.bw_is_band_admin(v_band, COALESCE(v_payer, a.payer_user_id))) THEN
    -- 225: a Bandleader subscription that becomes Pro (a store downgrade)
    -- keeps the first band it covers that its payer still runs.
    SELECT x.band_id INTO v_band
      FROM band_plans x JOIN bands b ON b.id = x.band_id
     WHERE x.billing_account_id = a.id
       AND public.bw_is_band_admin(x.band_id, COALESCE(v_payer, a.payer_user_id))
     ORDER BY (x.covered_until IS NULL) DESC, b.created_at, b.id
     LIMIT 1;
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
        last_event_at = EXCLUDED.last_event_at, sku = EXCLUDED.sku, band_id = COALESCE(ba.band_id, EXCLUDED.band_id),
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

-- Daily, after the Bandleader sync (222, 08:20 UTC): accounts past their end.
DO $$
BEGIN
  PERFORM cron.unschedule('bw-billing-reconcile')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-billing-reconcile');
  PERFORM cron.schedule('bw-billing-reconcile', '40 8 * * *', 'SELECT public.bw_billing_reconcile()');
END;
$$;

COMMIT;
