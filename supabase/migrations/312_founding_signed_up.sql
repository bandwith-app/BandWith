-- 312 (Dec 23): the plans are shown before they start, and who gets the founding price.
--
-- 1. Who. 220: a band made before the launch day with a gig or rehearsal. The owner: whoever
--    signed up before it. Two new keys of plan_settings.founding_rules, written by hand:
--      "who":      "signed_up" = no gig or rehearsal needed, and also the bands that a person
--                  who had an account before the launch day makes later, until the window's end.
--                  Missing or anything else = 220's rule.
--      "free_pro": who gets Pro free for the window: "all" (missing = this, as in 220),
--                  "active" (only a band with a gig or rehearsal before the launch), "none".
--    window_months stays the time to choose a plan at the founding price.
-- 2. bw_founder_status also says what an admin's band will get, before the launch ('upcoming').
-- 3. bw_band_entitlements gives the launch notice to a test band too (the app then shows the date).
--
-- Nothing runs by itself: no rules = no founding band, as today. No plan row is written here.
-- Bodies: 220's (candidates, grant, status), 280's (attach) and 311's (entitlements), with the
-- lines marked 312. 311 → 312 and 280 → 312 (hard: the guard below).
-- Test: supabase/tests/founding_signed_up.pglite.mjs

BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_founding_window_open(uuid,timestamptz)') IS NULL
     OR to_regprocedure('public.bw_ios_review_band(uuid)') IS NULL THEN
    RAISE EXCEPTION '312 needs 280 and 311 first';
  END IF;
END
$guard$;

ALTER TABLE public.plan_founders ADD COLUMN IF NOT EXISTS free_pro boolean NOT NULL DEFAULT true;

-- The two new keys, read on their own: bw_founding_rules keeps its columns.
CREATE OR REPLACE FUNCTION public.bw_founding_options()
 RETURNS TABLE (signed_up boolean, free_for text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(v.r ->> 'who', '') = 'signed_up',
         CASE WHEN v.r ->> 'free_pro' IN ('active', 'none') THEN v.r ->> 'free_pro' ELSE 'all' END
    FROM (SELECT (SELECT CASE WHEN jsonb_typeof(s.value) = 'object' THEN s.value END
                    FROM plan_settings s WHERE s.key = 'founding_rules') AS r) v;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_options() FROM PUBLIC, anon, authenticated;

-- Before the launch: what this band gets when the plans start, or NULL.
CREATE OR REPLACE FUNCTION public.bw_founding_upcoming(p_band_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  o record;
  v_active boolean;
BEGIN
  SELECT * INTO r FROM public.bw_founding_rules();
  IF r.launch_at IS NULL OR r.window_months IS NULL OR r.launch_at <= now() OR p_band_id = ANY (r.partner_ids) OR p_band_id = ANY (r.exclude_ids) THEN
    RETURN NULL;
  END IF;
  -- The App Store review window's bands (311) are offered the standard price now: no promise of another one there.
  IF public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id) THEN
    RETURN NULL;
  END IF;
  SELECT * INTO o FROM public.bw_founding_options();
  v_active := EXISTS (SELECT 1 FROM events e WHERE e.band_id = p_band_id);
  IF NOT (o.signed_up OR v_active) THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    -- Days in New York, as the launch day.
    'before', to_char((r.launch_at + make_interval(months => r.window_months)) AT TIME ZONE 'America/New_York', 'YYYY-MM-DD'),
    'free_pro', o.free_for = 'all' OR (o.free_for = 'active' AND v_active));
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_upcoming(uuid) FROM PUBLIC, anon, authenticated;

-- A band made after the launch by someone who had an account before it ("who": "signed_up"),
-- until the window's end, once the founding grant has been run. The account's date is
-- auth.users': a person can't change it, as they can a band's. It never stops a new band.
CREATE OR REPLACE FUNCTION public.bw_trg_founding_new_band()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  o record;
  v_until timestamptz;
BEGIN
  SELECT * INTO o FROM public.bw_founding_options();
  IF NOT o.signed_up THEN
    RETURN NEW;
  END IF;
  SELECT * INTO r FROM public.bw_founding_rules();
  v_until := r.launch_at + make_interval(months => r.window_months);
  IF v_until IS NULL OR now() < r.launch_at OR now() >= v_until
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND u.created_at < r.launch_at)
     OR NOT EXISTS (SELECT 1 FROM plan_founders) THEN
    RETURN NEW;
  END IF;
  INSERT INTO plan_founders (band_id, reason, window_until, free_pro) VALUES (NEW.id, 'founding', v_until, o.free_for = 'all')
  ON CONFLICT (band_id) DO NOTHING;
  IF o.free_for = 'all' THEN
    INSERT INTO band_plans (band_id, plan, source, status, grant_reason, grant_until, updated_at)
    VALUES (NEW.id, 'pro', 'grant', 'active', 'founding', v_until, now())
    ON CONFLICT (band_id) DO NOTHING;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_founding_new_band %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_founding_new_band() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_founding_new_band ON public.bands;
CREATE TRIGGER bw_founding_new_band AFTER INSERT ON public.bands
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_founding_new_band();

-- The report.
CREATE OR REPLACE FUNCTION public.bw_founding_candidates()
 RETURNS TABLE (band_id uuid, band_name text, created_at timestamptz, members integer,
                first_event_at timestamptz, events_before_launch integer, current_plan text, partner boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  o record;
BEGIN
  SELECT * INTO r FROM public.bw_founding_rules();
  SELECT * INTO o FROM public.bw_founding_options(); -- 312
  IF r.launch_at IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT b.id, b.name::text, b.created_at,
         (SELECT count(*)::int FROM band_members m WHERE m.band_id = b.id AND COALESCE(m.is_active, true)),
         e.first_at, COALESCE(e.n, 0)::int,
         public.bw_band_effective_plan(b.id, now()),
         b.id = ANY (r.partner_ids)
    FROM bands b
    LEFT JOIN LATERAL (
      SELECT min(ev.created_at) AS first_at, count(*) AS n
        FROM events ev WHERE ev.band_id = b.id AND ev.created_at < r.launch_at
    ) e ON true
   WHERE b.id = ANY (r.partner_ids)
      OR (b.created_at < r.launch_at AND (o.signed_up OR e.n > 0) AND NOT (b.id = ANY (r.exclude_ids)))
      -- 312: made on the launch day before the grant was run, by someone who had an account before it
      -- (after the grant bw_trg_founding_new_band records them).
      OR (o.signed_up AND b.created_at >= r.launch_at AND b.created_at < r.launch_at + make_interval(months => r.window_months)
          AND NOT (b.id = ANY (r.exclude_ids))
          AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = b.created_by AND u.created_at < r.launch_at))
   ORDER BY b.created_at, b.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_candidates() FROM PUBLIC, anon, authenticated;

-- The grant, by hand on launch day.
CREATE OR REPLACE FUNCTION public.bw_founding_grant()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  o record;
  c record;
  v_free boolean;
  v_until timestamptz;
  v_founding integer := 0;
  v_partner integer := 0;
  v_granted integer := 0;
  v_n integer;
BEGIN
  SELECT * INTO r FROM public.bw_founding_rules();
  IF r.launch_at IS NULL OR r.window_months IS NULL THEN
    RAISE EXCEPTION 'BW_FOUNDING_RULES_MISSING'
      USING HINT = 'Write plan_settings.founding_rules with launch_date and window_months first.';
  END IF;
  SELECT * INTO o FROM public.bw_founding_options(); -- 312
  v_until := r.launch_at + make_interval(months => r.window_months);

  FOR c IN SELECT * FROM public.bw_founding_candidates() LOOP
    IF c.partner THEN
      INSERT INTO plan_founders (band_id, reason, window_until) VALUES (c.band_id, 'partner', NULL)
      ON CONFLICT (band_id) DO UPDATE SET reason = 'partner', window_until = NULL, ended_at = NULL;
      INSERT INTO band_plans AS bp (band_id, plan, source, status, grant_reason, grant_until, updated_at)
      VALUES (c.band_id, 'pro', 'grant', 'active', 'partner', NULL, now())
      ON CONFLICT (band_id) DO UPDATE
        SET plan = 'pro', source = 'grant', status = 'active', grant_reason = 'partner', grant_until = NULL,
            billing_account_id = NULL, trial_ends_at = NULL, past_due_since = NULL, updated_at = now()
        WHERE bp.source IN ('grant', 'trial') OR public.bw_band_effective_plan(bp.band_id, now()) = 'free';
      v_partner := v_partner + 1;
      CONTINUE;
    END IF;

    -- 312: the founding price for every one of them; the free months as the rules say.
    v_free := o.free_for = 'all' OR (o.free_for = 'active' AND c.events_before_launch > 0);
    INSERT INTO plan_founders (band_id, reason, window_until, free_pro) VALUES (c.band_id, 'founding', v_until, v_free)
    ON CONFLICT (band_id) DO NOTHING;
    v_founding := v_founding + 1;
    -- A band recorded before (the grant run again) keeps what it was given.
    CONTINUE WHEN NOT COALESCE((SELECT pf.free_pro FROM plan_founders pf WHERE pf.band_id = c.band_id), false);

    INSERT INTO band_plans AS bp (band_id, plan, source, status, grant_reason, grant_until, updated_at)
    VALUES (c.band_id, 'pro', 'grant', 'active', 'founding', v_until, now())
    ON CONFLICT (band_id) DO UPDATE
      SET plan = 'pro', source = 'grant', status = 'active', grant_reason = 'founding', grant_until = EXCLUDED.grant_until,
          billing_account_id = NULL, trial_ends_at = NULL, past_due_since = NULL, updated_at = now()
      WHERE bp.source = 'trial'
         OR (bp.source <> 'grant' AND public.bw_band_effective_plan(bp.band_id, now()) = 'free')
         OR (bp.source = 'grant' AND public.bw_band_effective_plan(bp.band_id, now()) = 'free');
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_granted := v_granted + v_n;
  END LOOP;

  RETURN jsonb_build_object('founding', v_founding, 'partner', v_partner, 'granted', v_granted, 'window_until', v_until);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_grant() FROM PUBLIC, anon, authenticated;

-- A band with no plan left.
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
    -- 280 (12-20 #174): no subscription waits, but the band's founding months
    -- are not over: the band goes back to them (a founding band that subscribed
    -- inside its window, then cancelled or was refunded before the window's end).
    INSERT INTO band_plans AS p (band_id, billing_account_id, plan, source, status, grant_reason, grant_until, updated_at)
    SELECT pf.band_id, NULL, 'pro', 'grant', 'active', 'founding', pf.window_until, now()
      FROM plan_founders pf
     WHERE pf.band_id = p_band_id AND public.bw_founding_window_open(p_band_id, now())
       AND pf.free_pro -- 312: a band with the founding price alone has no free months to go back to
    ON CONFLICT (band_id) DO UPDATE
      SET billing_account_id = NULL, plan = 'pro', source = 'grant', status = 'active', grant_reason = 'founding',
          grant_until = EXCLUDED.grant_until, trial_ends_at = NULL, past_due_since = NULL, covered_until = NULL, updated_at = now()
      -- A plan that took the band meanwhile (a purchase at the same time) is kept:
      -- read from the row itself, as it is now (a function would read the
      -- statement's snapshot and miss a purchase committed while this waited).
      WHERE p.billing_account_id IS NULL OR p.status NOT IN ('active', 'trialing', 'past_due')
         OR (p.covered_until IS NOT NULL AND p.covered_until <= now());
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

-- For the band's admins.
CREATE OR REPLACE FUNCTION public.bw_founder_status(p_band_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_band_id IS NULL OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(p_band_id, auth.uid()) THEN
    RETURN NULL;
  END IF;
  RETURN public.bw_founder_status_at(p_band_id, auth.uid(), now())
      || jsonb_build_object('upcoming', public.bw_founding_upcoming(p_band_id)); -- 312
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founder_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_founder_status(uuid) TO authenticated;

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
  v_switch boolean;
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
  v_switch := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_enforced'), false);
  v_enforced := v_switch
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
    'notice', CASE WHEN v_admin AND NOT v_switch AND jsonb_typeof(v_notice) = 'object' THEN v_notice END -- 312: while the plans are off for everyone, a test band's too
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_band_entitlements(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_band_entitlements(uuid) TO authenticated;

COMMIT;
