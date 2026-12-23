-- 311 (Dec 23): the App Store review window.
--
-- A store reviewer may sign up with a new account and make a band of their own, and
-- must find the subscriptions there. While plans_checkout is off only the bands of
-- plan_settings.billing_sandbox (224) are offered the store's sandbox purchases.
-- With the window open a band made from its start on is offered them too, in the
-- iPhone and iPad app only, and Apple's sandbox events for it are accepted. Bandleader, which
-- is for people with two or more bands, is offered there with one: a reviewer looks for every
-- subscription and makes one band.
--
-- Off by default. The owner opens and closes it by hand (service role), never a migration:
--   plan_settings 'ios_review_window' = {"since": "2026-01-31T09:00:00-05:00"}
--   optional "until": the window closes by itself at that time.
-- Both are a date and a time with its zone. Missing or malformed = closed, never an error.
-- CLOSE IT BEFORE THE APP IS RELEASED: a customer's App Store app looks the same to
-- the server as the reviewer's, so with the window open a new band would be offered
-- the plans, and pay for real, before plans_checkout is on. A TestFlight tester's looks the
-- same too: one who makes a band in the window is offered free test purchases.
-- "Made since" is bands.created_at, which a band's admin can write (002): the most they get
-- is a test plan on a band of their own, never one of someone else's or a real payment.
--
-- Not changed: plans_checkout and plans_enforced; bands from before the window and listed
-- bands; real (production) events, Google's and Paddle's; signatures and grants.
-- When the window closes a new band is off the list again: renewals are only recorded,
-- a sandbox Bandleader stops covering at its next sync, an end always applies (241).
--
-- Bodies: 280's (offer, writer, Bandleader sync and offer) and 227's (entitlements), with
-- the lines marked 311. 280 → 311 and 227 → 311 (hard: the guard below).
-- Undo: close the window; the functions then answer as before.
-- Test: supabase/tests/ios_review_window.pglite.mjs

BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_founding_sole_admin(uuid,uuid)') IS NULL
     OR to_regprocedure('public.bw_billing_sandbox()') IS NULL
     OR to_regprocedure('public.bw_band_entitlements(uuid)') IS NULL THEN
    RAISE EXCEPTION '311 needs 224, 227 and 280 first';
  END IF;
END
$guard$;

-- When the open window started, or NULL when it is closed.
CREATE OR REPLACE FUNCTION public.bw_ios_review_window()
 RETURNS timestamptz
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- A date and a time with its zone, nothing else ('soon', 'infinity' and a time without a zone are refused).
  c_when constant text := '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$';
  v jsonb;
  v_since timestamptz;
BEGIN
  SELECT s.value INTO v FROM plan_settings s WHERE s.key = 'ios_review_window';
  IF v IS NULL OR jsonb_typeof(v) <> 'object' OR COALESCE(v ->> 'since', '') !~ c_when THEN
    RETURN NULL;
  END IF;
  v_since := (v ->> 'since')::timestamptz;
  IF v_since > now() THEN
    RETURN NULL;
  END IF;
  -- An "until" that is there but can't be read closes the window too.
  IF v ? 'until' AND (COALESCE(v ->> 'until', '') !~ c_when OR (v ->> 'until')::timestamptz <= now()) THEN
    RETURN NULL;
  END IF;
  RETURN v_since;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_ios_review_window() FROM PUBLIC, anon, authenticated;

-- This request comes from the iPhone or iPad app: its web view's user agent, whole.
-- Safari, other browsers and other apps add their own words to it. The web app on the
-- Home Screen has the same one: its pages are on the web, the app's are not
-- (capacitor://localhost), so a web origin or referer is refused.
CREATE OR REPLACE FUNCTION public.bw_ios_app_request()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  h jsonb;
BEGIN
  h := nullif(current_setting('request.headers', true), '')::jsonb; -- in the body: headers that can't be read answer false
  RETURN COALESCE(h ->> 'user-agent', '')
           ~ '^Mozilla/5\.0 \((iPhone|iPad|iPod touch); [^()]*\) AppleWebKit/[0-9.]+ \(KHTML, like Gecko\) Mobile/[0-9A-Za-z]+$'
     AND COALESCE(h ->> 'origin', '') !~* '^https?:'
     AND COALESCE(h ->> 'referer', '') !~* '^https?:';
EXCEPTION WHEN others THEN
  RETURN false;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_ios_app_request() FROM PUBLIC, anon, authenticated;

-- The window is open and the band was made since it started.
CREATE OR REPLACE FUNCTION public.bw_ios_review_band(p_band_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM bands b WHERE b.id = p_band_id AND b.created_at >= public.bw_ios_review_window());
$function$;
REVOKE ALL ON FUNCTION public.bw_ios_review_band(uuid) FROM PUBLIC, anon, authenticated;

-- Who may buy a sandbox Bandleader in the window. It covers every band the payer runs,
-- so all of them must be new (or listed, for a listed account that made a new band).
CREATE OR REPLACE FUNCTION public.bw_ios_review_payer(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(bool_and(public.bw_ios_review_band(m.band_id)
                           OR (p_user_id = ANY (sb.user_ids) AND m.band_id = ANY (sb.band_ids))), false)
         AND public.bw_ios_review_window() IS NOT NULL
    FROM band_members m CROSS JOIN public.bw_billing_sandbox() sb
   WHERE m.user_id = p_user_id AND m.role = 'admin' AND COALESCE(m.is_active, true);
$function$;
REVOKE ALL ON FUNCTION public.bw_ios_review_payer(uuid) FROM PUBLIC, anon, authenticated;

-- The bands a sandbox account may cover: the listed ones and, for an App Store account
-- in the window, the new ones among its own and its payer's. Never one with a real plan
-- running: a test purchase must not take its place.
CREATE OR REPLACE FUNCTION public.bw_billing_sandbox_bands(p_account_id uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (SELECT sb.band_ids FROM public.bw_billing_sandbox() sb)
      || ARRAY(SELECT x.band_id
                 FROM billing_accounts a
                CROSS JOIN LATERAL (
                  SELECT bp.band_id FROM band_plans bp WHERE bp.billing_account_id = a.id
                  UNION
                  SELECT m.band_id FROM band_members m
                   WHERE m.user_id = a.payer_user_id AND m.role = 'admin' AND COALESCE(m.is_active, true)) x
                WHERE a.id = p_account_id AND a.provider = 'apple' AND public.bw_ios_review_band(x.band_id)
                  AND NOT EXISTS (SELECT 1 FROM band_plans q JOIN billing_accounts o ON o.id = q.billing_account_id
                                   WHERE q.band_id = x.band_id AND NOT o.sandbox AND o.status IN ('active', 'trialing', 'past_due')));
$function$;
REVOKE ALL ON FUNCTION public.bw_billing_sandbox_bands(uuid) FROM PUBLIC, anon, authenticated;

-- The app's question before a purchase.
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
    -- 280 (12-20 #174): except a founding band's free months (Terms §6: a
    -- subscription bought inside them keeps the founding price).
    ELSIF EXISTS (
      SELECT 1 FROM band_plans bp
       WHERE bp.band_id = p_band_id AND bp.source = 'grant'
         AND public.bw_band_effective_plan(p_band_id, now()) <> 'free'
         AND NOT public.bw_founding_grant_open(bp.grant_reason, p_band_id, now())
    ) THEN
      v_reason := 'granted';
    END IF;
    -- 280 (review 12-21): offered at the founding price only while the band's
    -- founding months are open, as bw_billing_apply decides it.
    v_founder := COALESCE((v_status ->> 'founder')::boolean, false)
                 AND public.bw_founding_window_open(p_band_id, now());
    v_sandbox := p_band_id = ANY (sb.band_ids)
      -- 311: or a new band, in the iPhone and iPad app, while the App Store review window is open.
      OR (public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id));
  ELSE
    IF (SELECT count(*) FROM band_members m
         WHERE m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)) < 2
       -- 311: in the review window one new band is enough, so every subscription is found.
       AND NOT (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid)) THEN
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
              OR public.bw_band_effective_plan(m.band_id, now()) = 'free'
              -- 280 (12-20 #174): a founding band's free months can be paid for,
              -- at the founding price, by its only admin (as bw_bandleader_sync).
              OR (bp.source = 'grant' AND public.bw_founding_grant_open(bp.grant_reason, m.band_id, now())
                  AND COALESCE((v_status ->> 'bandleader_founder')::boolean, false)
                  AND public.bw_founding_sole_admin(m.band_id, v_uid)))
    ) THEN
      v_reason := 'nothing_to_cover';
    END IF;
    v_founder := COALESCE((v_status ->> 'bandleader_founder')::boolean, false);
    v_sandbox := (v_uid = ANY (sb.user_ids) AND NOT EXISTS (
      SELECT 1 FROM band_members m
       WHERE m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)
         AND NOT (m.band_id = ANY (sb.band_ids))))
      -- 311: or someone who runs new bands only, in the same case.
      OR (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid));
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

-- What the app shows for a band.
CREATE OR REPLACE FUNCTION public.bw_band_entitlements(p_band_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_admin boolean;
  v_plan text;
  v_row band_plans%ROWTYPE;
  v_payer uuid;
  v_enforced boolean;
  v_checkout boolean;
  v_notice jsonb;
  v_sandbox uuid[];
BEGIN
  IF p_band_id IS NULL OR NOT public.bw_is_band_member(p_band_id) THEN
    RETURN NULL;
  END IF;

  v_admin := public.bw_is_band_admin(p_band_id);
  v_plan := public.bw_band_effective_plan(p_band_id, now());
  SELECT * INTO v_row FROM band_plans WHERE band_id = p_band_id;
  IF v_row.billing_account_id IS NOT NULL THEN
    SELECT payer_user_id INTO v_payer FROM billing_accounts WHERE id = v_row.billing_account_id;
  END IF;
  SELECT sb.band_ids INTO v_sandbox FROM public.bw_billing_sandbox() sb;
  v_enforced := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_enforced'), false)
    OR p_band_id = ANY (COALESCE(v_sandbox, '{}'))
    -- 311: the app offers Bandleader only where the plans are on; the same case as bw_checkout_offer.
    OR (v_admin AND public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id));
  v_checkout := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false);
  SELECT value INTO v_notice FROM plan_settings WHERE key = 'launch_notice';

  RETURN jsonb_build_object(
    'enforced', v_enforced,
    'plan', v_plan,
    'source', CASE WHEN v_admin THEN v_row.source END,
    'status', CASE WHEN v_admin THEN v_row.status END,
    'trial_ends_at', CASE WHEN v_admin THEN v_row.trial_ends_at END,
    'grant_until', CASE WHEN v_admin THEN v_row.grant_until END,
    'is_payer', v_payer IS NOT NULL AND v_payer = auth.uid(),
    'is_admin', v_admin,
    'limits', COALESCE((SELECT jsonb_object_agg(l.key, l.value) FROM plan_limits l WHERE l.plan = v_plan), '{}'::jsonb),
    'usage', public.bw_band_plan_usage(p_band_id),
    'checkout', v_admin AND v_checkout,
    'notice', CASE WHEN v_admin AND NOT v_enforced AND jsonb_typeof(v_notice) = 'object' THEN v_notice END
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_band_entitlements(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_band_entitlements(uuid) TO authenticated;

-- The bands a Bandleader covers.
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
    -- 311: the listed bands and, for an App Store account while the review window is open, the new ones.
    v_listed := public.bw_billing_sandbox_bands(a.id);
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
        -- 280 (12-20 #174): a founding band's free months are taken by a plan at
        -- the founding price whose payer is the band's only admin; a co-admin's
        -- founding band keeps them, and its founding price, for that admin.
        OR (bp.source = 'grant' AND a.founding AND public.bw_founding_grant_open(bp.grant_reason, b.id, now())
            AND public.bw_founding_sole_admin(b.id, a.payer_user_id))
        OR (bp.source NOT IN ('trial', 'grant') AND bp.billing_account_id IS DISTINCT FROM a.id
            AND (o.payer_user_id = a.payer_user_id OR public.bw_band_effective_plan(b.id, now()) = 'free')))
     ORDER BY (bp.billing_account_id = a.id AND bp.covered_until IS NULL) DESC NULLS LAST,
              (bp.billing_account_id = a.id) DESC NULLS LAST,
              (o.payer_user_id = a.payer_user_id) DESC NULLS LAST,
              -- 280: a band with Pro free for its founding months comes after the Free ones.
              (bp.source = 'grant' AND public.bw_founding_grant_open(bp.grant_reason, b.id, now())) NULLS FIRST,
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

-- The one writer of store and web payments.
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
  v_decide_at timestamptz;
  v_fresh boolean;
  v_lapsed boolean;
  v_end_reason text;
  v_end_at timestamptz;
  v_req_at timestamptz;
  v_req_sku text;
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
    IF ((prod.plan = 'pro' AND NOT (v_band = ANY (sb.band_ids)))
       OR (prod.plan = 'bandleader' AND NOT (v_payer = ANY (sb.user_ids)))
       -- Bandleader covers every band the payer runs: all of them must be test bands.
       OR (prod.plan = 'bandleader' AND EXISTS (
             SELECT 1 FROM band_members m
              WHERE m.user_id = v_payer AND m.role = 'admin' AND COALESCE(m.is_active, true)
                AND NOT (m.band_id = ANY (sb.band_ids)))))
       -- 311: an App Store sandbox purchase for a new band, while the review window is
       -- open (a store event has no user agent: the band's date and the provider decide).
       AND NOT (p_provider = 'apple' AND CASE prod.plan
             WHEN 'pro' THEN public.bw_ios_review_band(v_band)
             ELSE public.bw_ios_review_payer(v_payer) END) THEN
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
  -- 280: decided by the subscription's first event only (a later event of the
  -- same plan never gives it back), and for Pro only while the band's founding months are open
  -- (a founder status lent by another payer's live founding plan doesn't count).
  -- A change of plan on the same subscription (an App Store / Paddle upgrade or
  -- downgrade) is a new purchase: decided again from nothing, in both directions
  -- (review 12-21 (6): a founding kept through Bandleader and back to Pro after the window).
  -- A subscription the band left (it ended) and that starts again (the App Store keeps its
  -- id) is a new purchase too (reviews 12-21 (8)-(10)). Why it ended decides, from the
  -- subscription's latest end (end_reason, forwarded by revenuecat-webhook):
  --   a refund (CUSTOMER_SUPPORT): left, unless this is the refund reversed;
  --   a billing error: the same subscription only while the store retries (60 days);
  --   a pause: the same subscription only within its longest pause (95 days);
  --   UNKNOWN, or no reason recorded (before this release): kept, the customer's way;
  --   any other reason (UNSUBSCRIBE, PRICE_INCREASE, DEVELOPER_INITIATED…): left.
  -- An event that leaves it ended decides nothing.
  v_lapsed := false;
  IF a.id IS NOT NULL AND a.status = 'ended' AND v_status IS DISTINCT FROM 'ended' THEN
    SELECT e.payload ->> 'end_reason', e.occurred_at INTO v_end_reason, v_end_at FROM billing_events e
     WHERE e.provider = p_provider AND e.sandbox = COALESCE(p_sandbox, false)
       AND e.payload ->> 'subscription_id' = v_sub AND e.payload ? 'end_reason'
       AND e.occurred_at <= v_at
     ORDER BY e.occurred_at DESC, e.received_at DESC, e.event_id DESC LIMIT 1;
    v_lapsed := CASE
      WHEN COALESCE(v_end_reason, 'UNKNOWN') = 'UNKNOWN' THEN false
      WHEN v_end_reason = 'CUSTOMER_SUPPORT' THEN v_type IS DISTINCT FROM 'REFUND_REVERSED'
      WHEN v_end_reason = 'BILLING_ERROR' THEN v_at > v_end_at + interval '60 days'
      WHEN v_end_reason = 'SUBSCRIPTION_PAUSED' THEN v_at > v_end_at + interval '95 days'
      ELSE true END;
  END IF;
  v_fresh := a.id IS NULL OR a.plan IS DISTINCT FROM prod.plan OR COALESCE(v_lapsed, false);
  v_founding := CASE WHEN v_fresh THEN false ELSE COALESCE(a.founding, false) END;
  -- Owner decision 174 (review 12-21 (7)): a change the store applies at the next renewal
  -- (an App Store downgrade) is decided when the band asked for it: the subscription's
  -- latest PRODUCT_CHANGE record, only if it asked for this product (review 12-21 (8): an
  -- older request, or one for another product since, never counts; a change applied at
  -- once, or a subscription the band left and starts again, is decided now).
  v_decide_at := v_at;
  IF a.id IS NOT NULL AND a.plan IS DISTINCT FROM prod.plan AND NOT COALESCE(v_lapsed, false)
     AND v_type <> 'PRODUCT_CHANGE' THEN
    SELECT e.occurred_at, e.payload ->> 'requested_sku' INTO v_req_at, v_req_sku FROM billing_events e
     WHERE e.provider = p_provider AND e.sandbox = COALESCE(p_sandbox, false)
       AND e.payload ->> 'kind' = 'record' AND e.payload ->> 'subscription_id' = v_sub
       AND e.occurred_at <= v_at
     ORDER BY e.occurred_at DESC, e.received_at DESC, e.event_id DESC LIMIT 1;
    IF v_req_sku = v_sku THEN
      v_decide_at := v_req_at;
    END IF;
  END IF;
  IF prod.offering = 'founder' AND NOT v_founding AND v_fresh THEN
    v_founding := CASE prod.plan
      WHEN 'pro' THEN COALESCE((public.bw_founder_status_at(v_band, v_payer, v_decide_at) ->> 'founder')::boolean, false)
                      AND public.bw_founding_window_open(v_band, v_decide_at)
      ELSE EXISTS (
        SELECT 1 FROM band_members m
         WHERE m.user_id = v_payer AND m.role = 'admin' AND COALESCE(m.is_active, true)
           AND COALESCE((public.bw_founder_status_at(m.band_id, v_payer, v_decide_at) ->> 'bandleader_founder')::boolean, false))
    END;
    IF NOT v_founding THEN
      v_flags := array_append(v_flags, 'founder_price_without_founder_status');
    END IF;
  ELSIF prod.offering = 'founder' AND NOT v_founding THEN
    v_flags := array_append(v_flags, 'founder_price_without_founder_status');
  ELSIF prod.offering = 'standard' THEN
    v_founding := false;
  END IF;
  -- 280: a restore that moves Pro to another band takes the founding price
  -- along only to a band whose founding months are open at the event's time
  -- (a founder status lent by another payer's live plan doesn't count).
  IF v_founding AND v_moved_from IS NOT NULL AND prod.plan = 'pro'
     AND NOT public.bw_founding_window_open(v_band, v_at) THEN
    v_founding := false;
    v_flags := array_append(v_flags, 'founding_not_moved');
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
          AND public.bw_band_effective_plan(v_band, now()) <> 'free'
          -- 280 (12-20 #174): a founding band's free months are taken by the payment.
          AND NOT public.bw_founding_grant_open(bp.grant_reason, v_band, now()) THEN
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

-- The caller's Bandleader: who it covers.
CREATE OR REPLACE FUNCTION public.bw_bandleader_offer()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_acct billing_accounts%ROWTYPE;
  v_bands jsonb;
  v_count integer;
  v_listed uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_acct FROM billing_accounts
   WHERE payer_user_id = v_uid AND plan = 'bandleader' AND status IN ('active', 'trialing', 'past_due')
   ORDER BY created_at DESC LIMIT 1;

  -- 280: the bands a Bandleader would cover, in bw_bandleader_sync's order
  -- (with no account yet, as a new one at the founding price would).
  IF v_acct.sandbox THEN
    v_listed := public.bw_billing_sandbox_bands(v_acct.id); -- 311: as the sync
  END IF;
  WITH rk AS (
    SELECT b.id,
           (bp.source = 'grant' AND public.bw_founding_grant_open(bp.grant_reason, b.id, now())
            AND public.bw_founding_sole_admin(b.id, v_uid)) AS fnd,
           row_number() OVER (
             ORDER BY (bp.billing_account_id = v_acct.id AND bp.covered_until IS NULL) DESC NULLS LAST,
                      (bp.billing_account_id = v_acct.id) DESC NULLS LAST,
                      (o.payer_user_id = v_uid) DESC NULLS LAST,
                      (bp.source = 'grant' AND public.bw_founding_grant_open(bp.grant_reason, b.id, now())) NULLS FIRST,
                      b.created_at NULLS LAST, b.id) AS rn
      FROM bands b
      JOIN band_members m ON m.band_id = b.id AND m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)
      LEFT JOIN band_plans bp ON bp.band_id = b.id
      LEFT JOIN billing_accounts o ON o.id = bp.billing_account_id
     -- A sandbox account covers these bands only (as the sync).
     WHERE (NOT COALESCE(v_acct.sandbox, false) OR b.id = ANY (COALESCE(v_listed, '{}')))
       AND (bp.band_id IS NULL
        OR bp.billing_account_id = v_acct.id
        OR bp.plan = 'free'
        OR bp.source = 'trial'
        OR (bp.source = 'grant' AND public.bw_band_effective_plan(b.id, now()) = 'free')
        OR (bp.source = 'grant' AND public.bw_founding_grant_open(bp.grant_reason, b.id, now())
            AND public.bw_founding_sole_admin(b.id, v_uid))
        OR (bp.source NOT IN ('trial', 'grant') AND bp.billing_account_id IS DISTINCT FROM v_acct.id
            AND (o.payer_user_id = v_uid OR public.bw_band_effective_plan(b.id, now()) = 'free')))
  )
  SELECT count(*), COALESCE(jsonb_agg(x.j ORDER BY x.created_at NULLS LAST, x.id), '[]'::jsonb)
    INTO v_count, v_bands
    FROM (
      SELECT b.id, b.created_at, jsonb_build_object(
        'band_id', b.id,
        'name', b.name,
        'plan', e.plan,
        'paid_by', CASE
          WHEN bp.source IN ('trial') THEN NULL
          WHEN bp.source = 'grant' THEN CASE WHEN e.plan <> 'free' THEN 'bandwith' END
          WHEN e.plan = 'free' THEN NULL
          WHEN o.payer_user_id = v_uid THEN 'me'
          ELSE 'other' END,
        'covered', v_acct.id IS NOT NULL AND bp.billing_account_id = v_acct.id AND bp.covered_until IS NULL AND e.plan <> 'free',
        'covered_until', CASE WHEN v_acct.id IS NOT NULL AND bp.billing_account_id = v_acct.id THEN bp.covered_until END,
        'other_ends_at', CASE WHEN e.plan <> 'free' AND bp.source NOT IN ('trial', 'grant')
                                   AND o.payer_user_id IS DISTINCT FROM v_uid
                              THEN COALESCE(o.cancel_at, o.current_period_end) END,
        'grant_until', CASE WHEN bp.source = 'grant' AND e.plan <> 'free' THEN bp.grant_until END,
        -- 280 (12-20 #174): a Bandleader at the founding price takes these
        -- founding months (bw_bandleader_sync): said before paying. Only when
        -- it would: the plan is (or would be) at the founding price, and the
        -- band is within the cap after the Free ones.
        'founding_until', CASE WHEN e.plan <> 'free' AND rk.fnd AND rk.rn <= public.bw_bandleader_cap()
                                    AND COALESCE(v_acct.founding,
                                          (public.bw_founder_status_at(b.id, v_uid, now()) ->> 'bandleader_founder')::boolean, false)
                               THEN bp.grant_until END,
        'needs_pro', (e.plan <> 'free' AND bp.source <> 'grant') OR EXISTS (
          SELECT 1 FROM plan_limits l
           WHERE l.plan = 'free' AND l.value IS NOT NULL
             AND CASE l.key
                   WHEN 'client_events_month' THEN COALESCE((u.usage ->> l.key)::numeric, 0) >= l.value
                   WHEN 'admins' THEN COALESCE((u.usage ->> l.key)::numeric, 0) > l.value
                   WHEN 'storage_mb' THEN COALESCE((u.usage ->> l.key)::numeric, 0) > l.value
                   ELSE false
                 END)
      ) AS j
        FROM bands b
        JOIN band_members m ON m.band_id = b.id AND m.user_id = v_uid AND m.role = 'admin' AND COALESCE(m.is_active, true)
        LEFT JOIN band_plans bp ON bp.band_id = b.id
        LEFT JOIN billing_accounts o ON o.id = bp.billing_account_id
        LEFT JOIN rk ON rk.id = b.id
        CROSS JOIN LATERAL (SELECT public.bw_band_effective_plan(b.id, now()) AS plan) e
        CROSS JOIN LATERAL (SELECT public.bw_band_plan_usage(b.id) AS usage) u
    ) x;

  RETURN jsonb_build_object(
    'eligible', v_count >= 2 OR (public.bw_ios_app_request() AND public.bw_ios_review_payer(v_uid)), -- 311: as bw_checkout_offer
    'cap', public.bw_bandleader_cap(),
    'account', CASE WHEN v_acct.id IS NOT NULL THEN jsonb_build_object(
      'status', v_acct.status, 'current_period_end', v_acct.current_period_end, 'cancel_at', v_acct.cancel_at) END,
    'bands', v_bands
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_bandleader_offer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_bandleader_offer() TO authenticated;

COMMIT;
