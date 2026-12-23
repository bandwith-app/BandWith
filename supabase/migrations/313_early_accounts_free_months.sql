-- 313 (Dec 23): the plans are shown before they start, and Pro free for early accounts.
--
-- 1. Free months. The founding rule and price stay 220's: a band made before the launch day
--    with a rehearsal or gig. Apart from it, whoever had an account before the launch day gets
--    Pro free on the bands they create, before it or later, until the same last day as the
--    founding months. A new key of plan_settings.founding_rules, written by hand:
--      "free_months": "all"   (missing or anything else = founding bands only, as in 220)
--    Those bands get a grant ('early_account') and no plan_founders row: never the founding
--    price. As with any offer from BandWith (244) nothing is sold on top of it: they choose
--    a plan, at the standard price, when it ends.
-- 2. The free months end with their last day in New York: "until March 31", not "April 1".
--    The daily note to the admins (216) names that day too, wherever the band is.
-- 3. bw_founder_status also says, before the launch, what the admin's band will get ('upcoming'),
--    and bw_band_entitlements the day the plans start ('starts_on', the launch day of the
--    rules), for Settings > Plan. The launch notice on Home keeps its own row (launch_notice).
--
-- Nothing runs by itself: the grant is run by hand on launch day (220). No row is written here.
-- Bodies: 220's (grant, status), 216's (ending notices) and 311's (entitlements), with the lines
-- marked 313.
-- 311 → 313 (hard: the guard below), and so 280 → 313.
-- Test: supabase/tests/early_accounts.pglite.mjs

BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_founding_window_open(uuid,timestamptz)') IS NULL
     OR to_regprocedure('public.bw_ios_review_band(uuid)') IS NULL THEN
    RAISE EXCEPTION '313 needs 280 and 311 first';
  END IF;
END
$guard$;

-- Why a band has a plan from BandWith: one more reason (160's list, widened).
ALTER TABLE public.band_plans DROP CONSTRAINT IF EXISTS band_plans_grant_reason_check;
ALTER TABLE public.band_plans ADD CONSTRAINT band_plans_grant_reason_check
  CHECK (grant_reason IS NULL OR grant_reason IN ('founding', 'partner', 'support', 'other', 'early_account'));

-- The last second of the last free day, in New York: the months are counted on its calendar
-- (counted in UTC they end at 1 AM the day after, once daylight time has started).
CREATE OR REPLACE FUNCTION public.bw_founding_months_end()
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT ((r.launch_at AT TIME ZONE 'America/New_York') + make_interval(months => r.window_months) - interval '1 second') AT TIME ZONE 'America/New_York'
    FROM public.bw_founding_rules() r;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_months_end() FROM PUBLIC, anon, authenticated;

-- When the free months of early accounts end, or NULL when the rules don't give them.
CREATE OR REPLACE FUNCTION public.bw_early_months_until()
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.bw_founding_months_end()
   WHERE EXISTS (SELECT 1 FROM plan_settings s WHERE s.key = 'founding_rules' AND s.value ->> 'free_months' = 'all');
$function$;
REVOKE ALL ON FUNCTION public.bw_early_months_until() FROM PUBLIC, anon, authenticated;

-- The day the plans start, while they are off and it has not come: for Settings > Plan.
CREATE OR REPLACE FUNCTION public.bw_plans_start_on()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT to_char(r.launch_at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD')
    FROM public.bw_founding_rules() r
   WHERE r.launch_at > now()
     AND NOT COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_enforced'), false);
$function$;
REVOKE ALL ON FUNCTION public.bw_plans_start_on() FROM PUBLIC, anon, authenticated;

-- Before the launch: what this band gets when the plans start, or NULL.
CREATE OR REPLACE FUNCTION public.bw_founding_upcoming(p_band_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_founding boolean;
BEGIN
  SELECT * INTO r FROM public.bw_founding_rules();
  IF r.launch_at IS NULL OR r.window_months IS NULL OR r.launch_at <= now()
     OR p_band_id = ANY (r.partner_ids) OR p_band_id = ANY (r.exclude_ids) THEN
    RETURN NULL;
  END IF;
  -- The App Store review window's bands (311) can buy now, at the standard price: no promise there.
  IF public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id) THEN
    RETURN NULL;
  END IF;
  -- 220's rule, as of now.
  v_founding := EXISTS (SELECT 1 FROM events e WHERE e.band_id = p_band_id);
  IF NOT v_founding AND public.bw_early_months_until() IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'founding', v_founding,
    'starts_on', to_char(r.launch_at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD'),
    'free_until', to_char(public.bw_founding_months_end() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD'));
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_upcoming(uuid) FROM PUBLIC, anon, authenticated;

-- The free months of early accounts, on launch day: called by bw_founding_grant, after the
-- founding bands. Whose band: its creator's account, by auth.users' own date (a band's date
-- can be written by its admin). A creator who deleted the account: the band's date.
-- As the founding months: over a trial, an ended plan or an offer that ends sooner, never over a
-- paid plan or a longer offer.
CREATE OR REPLACE FUNCTION public.bw_early_months_grant()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  v_until timestamptz := public.bw_early_months_until();
  v_n integer;
BEGIN
  IF v_until IS NULL OR v_until <= now() THEN
    RETURN 0;
  END IF;
  SELECT * INTO r FROM public.bw_founding_rules();
  INSERT INTO band_plans AS bp (band_id, plan, source, status, grant_reason, grant_until, updated_at)
  SELECT b.id, 'pro', 'grant', 'active', 'early_account', v_until, now()
    FROM bands b
    LEFT JOIN auth.users u ON u.id = b.created_by
   WHERE COALESCE(u.created_at, b.created_at) < r.launch_at
     AND NOT (b.id = ANY (r.exclude_ids)) AND NOT (b.id = ANY (r.partner_ids))
     AND NOT EXISTS (SELECT 1 FROM plan_founders pf WHERE pf.band_id = b.id)
  ON CONFLICT (band_id) DO UPDATE
    SET plan = 'pro', source = 'grant', status = 'active', grant_reason = 'early_account', grant_until = EXCLUDED.grant_until,
        billing_account_id = NULL, trial_ends_at = NULL, past_due_since = NULL, updated_at = now()
    WHERE bp.source = 'trial' OR public.bw_band_effective_plan(bp.band_id, now()) = 'free'
       OR (bp.source = 'grant' AND bp.grant_until < EXCLUDED.grant_until); -- an offer that ends sooner
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_early_months_grant() FROM PUBLIC, anon, authenticated;

-- A band made after the launch by someone who had an account before it, until the last day,
-- once the grant has been run. It never stops a new band.
CREATE OR REPLACE FUNCTION public.bw_trg_early_months_new_band()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_launch timestamptz;
  v_until timestamptz;
BEGIN
  v_until := public.bw_early_months_until();
  IF v_until IS NULL OR v_until <= now() THEN
    RETURN NEW;
  END IF;
  SELECT launch_at INTO v_launch FROM public.bw_founding_rules();
  IF v_launch > now()
     OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND u.created_at < v_launch)
     OR NOT EXISTS (SELECT 1 FROM band_plans WHERE grant_reason IN ('founding', 'early_account')) THEN
    RETURN NEW;
  END IF;
  INSERT INTO band_plans (band_id, plan, source, status, grant_reason, grant_until, updated_at)
  VALUES (NEW.id, 'pro', 'grant', 'active', 'early_account', v_until, now())
  ON CONFLICT (band_id) DO NOTHING;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_early_months_new_band %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_early_months_new_band() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_early_months_new_band ON public.bands;
CREATE TRIGGER bw_early_months_new_band AFTER INSERT ON public.bands
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_early_months_new_band();

-- The grant, by hand on launch day.
CREATE OR REPLACE FUNCTION public.bw_founding_grant()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
  c record;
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
  v_until := public.bw_founding_months_end(); -- 313: the end of the last day itself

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

    INSERT INTO plan_founders (band_id, reason, window_until) VALUES (c.band_id, 'founding', v_until)
    ON CONFLICT (band_id) DO NOTHING;
    v_founding := v_founding + 1;

    INSERT INTO band_plans AS bp (band_id, plan, source, status, grant_reason, grant_until, updated_at)
    VALUES (c.band_id, 'pro', 'grant', 'active', 'founding', v_until, now())
    ON CONFLICT (band_id) DO UPDATE
      SET plan = 'pro', source = 'grant', status = 'active', grant_reason = 'founding', grant_until = EXCLUDED.grant_until,
          billing_account_id = NULL, trial_ends_at = NULL, past_due_since = NULL, updated_at = now()
      WHERE bp.source = 'trial'
         OR (bp.source <> 'grant' AND public.bw_band_effective_plan(bp.band_id, now()) = 'free')
         OR (bp.source = 'grant' AND public.bw_band_effective_plan(bp.band_id, now()) = 'free')
         OR (bp.source = 'grant' AND bp.grant_reason IS DISTINCT FROM 'founding' AND bp.grant_until < EXCLUDED.grant_until); -- 313: an offer that ends sooner
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_granted := v_granted + v_n;
  END LOOP;

  -- 313: then the free months of the other bands (never a founding price: no plan_founders row).
  RETURN jsonb_build_object('founding', v_founding, 'partner', v_partner, 'granted', v_granted, 'window_until', v_until,
                            'early_accounts', public.bw_early_months_grant());
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_grant() FROM PUBLIC, anon, authenticated;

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
      || jsonb_build_object('upcoming', public.bw_founding_upcoming(p_band_id)); -- 313
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founder_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_founder_status(uuid) TO authenticated;

-- The daily note 7 days and 1 day before a trial or an offer ends.
CREATE OR REPLACE FUNCTION public.bw_plan_ending_notices()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer := 0;
  r record;
  v_lang text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.platform_switches s WHERE s.key = 'plans_enforced' AND s.enabled IS TRUE) THEN
    RETURN 0;
  END IF;
  FOR r IN
    SELECT p.band_id, b.name AS band_name, m.user_id, x.ends, x.kind, (x.ends - x.today) AS days
      FROM public.band_plans p
      JOIN public.bands b ON b.id = p.band_id
      CROSS JOIN LATERAL (SELECT public.bw_band_time_zone(p.band_id) AS tz) z
      CROSS JOIN LATERAL (
        SELECT (now() AT TIME ZONE z.tz)::date AS today,
               CASE WHEN p.source = 'trial' AND p.status = 'trialing' THEN (p.trial_ends_at AT TIME ZONE z.tz)::date
                    WHEN p.source = 'grant' AND p.status = 'active' THEN (p.grant_until AT TIME ZONE 'America/New_York')::date -- 313: the day everyone reads
               END AS ends,
               CASE WHEN p.source = 'trial' THEN 'trial' ELSE 'grant' END AS kind
      ) x
      JOIN public.band_members m ON m.band_id = p.band_id AND m.role = 'admin' AND COALESCE(m.is_active, true)
     WHERE x.ends IS NOT NULL AND (x.ends - x.today) IN (7, 1)
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.notifications n
       WHERE n.user_id = r.user_id AND n.band_id = r.band_id AND n.type = 'system'
         AND n.data ->> 'kind' = 'plan_ending' AND n.data ->> 'ends' = r.ends::text AND n.data ->> 'days' = r.days::text
    ) THEN
      CONTINUE;
    END IF;
    SELECT COALESCE(NULLIF(pr.preferred_language, ''), 'en') INTO v_lang FROM public.profiles pr WHERE pr.id = r.user_id;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
    VALUES (
      r.user_id, r.band_id, 'system',
      public.bw_plan_ending_text('title.' || r.days, COALESCE(v_lang, 'en'), r.band_name, r.ends),
      public.bw_plan_ending_text('body.' || r.kind, COALESCE(v_lang, 'en'), r.band_name, r.ends),
      jsonb_build_object('kind', 'plan_ending', 'source', r.kind, 'ends', r.ends::text, 'days', r.days)
    );
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_plan_ending_notices() FROM PUBLIC, anon, authenticated;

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
    'notice', CASE WHEN v_admin AND NOT v_enforced AND jsonb_typeof(v_notice) = 'object' THEN v_notice END,
    'starts_on', CASE WHEN v_admin THEN public.bw_plans_start_on() END -- 313: Settings > Plan, a test band's too
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_band_entitlements(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_band_entitlements(uuid) TO authenticated;

COMMIT;
