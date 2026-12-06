-- 216 · Paid plans, revision of 2026-12-05 (docs/plans/paid-plans.md §0, phase L1)
--
-- 1. Maestro becomes Bandleader: one person's subscription that gives Pro to
--    several bands that person runs. The plan value 'maestro' (160) is
--    renamed 'bandleader' in the three CHECK constraints and in the resolver.
--    Production has no 'maestro' row (the tables are empty): the migration
--    stops if it finds one instead of rewriting it.
-- 2. Every band gets a time zone (bands.time_zone, IANA name). The monthly
--    plan counts and the plan-ending notices use it instead of the
--    hard-coded Europe/Rome of 160–164. Existing bands: the creator's device
--    zone (profiles.timezone, synced by the app at sign-in), else an active
--    admin's, else none (= America/New_York). New bands: the app sends the
--    creating device's zone.
--
-- Changes existing constraints, functions and grants: applied only with the
-- owner's explicit OK, after a rollback dry run.

BEGIN;

-- ------------------------------------------------------- 1. bandleader --

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.plan_limits WHERE plan = 'maestro')
     OR EXISTS (SELECT 1 FROM public.band_plans WHERE plan = 'maestro')
     OR EXISTS (SELECT 1 FROM public.billing_accounts WHERE plan = 'maestro') THEN
    RAISE EXCEPTION '216: a maestro row exists; convert it by hand before renaming the plan';
  END IF;
END $$;

-- Drop the CHECK constraints on "plan" that still name maestro (160 left
-- them unnamed, so they are found by their definition).
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
      FROM pg_constraint c
     WHERE c.contype = 'c'
       AND c.conrelid IN ('public.plan_limits'::regclass, 'public.band_plans'::regclass, 'public.billing_accounts'::regclass)
       AND pg_get_constraintdef(c.oid) ILIKE '%maestro%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;

ALTER TABLE public.plan_limits DROP CONSTRAINT IF EXISTS plan_limits_plan_known;
ALTER TABLE public.plan_limits ADD CONSTRAINT plan_limits_plan_known CHECK (plan IN ('free', 'pro', 'bandleader'));
ALTER TABLE public.band_plans DROP CONSTRAINT IF EXISTS band_plans_plan_known;
ALTER TABLE public.band_plans ADD CONSTRAINT band_plans_plan_known CHECK (plan IN ('free', 'pro', 'bandleader'));
ALTER TABLE public.billing_accounts DROP CONSTRAINT IF EXISTS billing_accounts_plan_known;
ALTER TABLE public.billing_accounts ADD CONSTRAINT billing_accounts_plan_known CHECK (plan IN ('pro', 'bandleader'));

-- Same rules as 160, with bandleader in place of maestro.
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
    LEFT JOIN LATERAL (
      SELECT (s.value #>> '{}')::double precision AS days
      FROM plan_settings s
      WHERE s.key = 'grace_days' AND jsonb_typeof(s.value) = 'number'
    ) g ON true
    WHERE bp.band_id = p_band_id
  ), 'free');
$function$;
REVOKE ALL ON FUNCTION public.bw_band_effective_plan(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------ 2. time zone --

-- A name Postgres knows (pg_timezone_names), checked on write.
CREATE OR REPLACE FUNCTION public.bw_is_time_zone(p_tz text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT p_tz IS NOT NULL AND btrim(p_tz) <> '' AND EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_tz);
$function$;
REVOKE ALL ON FUNCTION public.bw_is_time_zone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_is_time_zone(text) TO authenticated;

ALTER TABLE public.bands ADD COLUMN IF NOT EXISTS time_zone text;

CREATE OR REPLACE FUNCTION public.bw_trg_band_time_zone()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.time_zone IS NOT NULL THEN
    NEW.time_zone := btrim(NEW.time_zone);
    IF NOT public.bw_is_time_zone(NEW.time_zone) THEN
      RAISE EXCEPTION 'BW_TIME_ZONE_INVALID' USING HINT = 'Use a time zone name such as America/New_York.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_band_time_zone() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_band_time_zone ON public.bands;
CREATE TRIGGER bw_band_time_zone BEFORE INSERT OR UPDATE OF time_zone ON public.bands
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_time_zone();

-- Existing bands: the creator's zone, else an active admin's (valid names only).
UPDATE public.bands b
   SET time_zone = z.tz
  FROM (
    SELECT b2.id,
           COALESCE(
             (SELECT btrim(p.timezone) FROM public.profiles p
               WHERE p.id = b2.created_by AND public.bw_is_time_zone(btrim(p.timezone))),
             (SELECT btrim(p.timezone) FROM public.band_members m JOIN public.profiles p ON p.id = m.user_id
               WHERE m.band_id = b2.id AND m.role = 'admin' AND COALESCE(m.is_active, true)
                 AND public.bw_is_time_zone(btrim(p.timezone))
               ORDER BY m.user_id LIMIT 1)
           ) AS tz
      FROM public.bands b2
     WHERE b2.time_zone IS NULL
  ) z
 WHERE b.id = z.id AND z.tz IS NOT NULL;

-- Members read it (the renewal day of the monthly allowance); admins set it.
GRANT SELECT (time_zone), INSERT (time_zone), UPDATE (time_zone) ON public.bands TO authenticated;

-- The band's zone, America/New_York when unknown.
CREATE OR REPLACE FUNCTION public.bw_band_time_zone(p_band_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT b.time_zone FROM bands b WHERE b.id = p_band_id AND public.bw_is_time_zone(b.time_zone)),
    'America/New_York');
$function$;
REVOKE ALL ON FUNCTION public.bw_band_time_zone(uuid) FROM PUBLIC, anon, authenticated;

-- The start of the band's current calendar month, in the band's zone.
CREATE OR REPLACE FUNCTION public.bw_plan_month_start(p_band_id uuid)
 RETURNS timestamptz
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT date_trunc('month', now() AT TIME ZONE public.bw_band_time_zone(p_band_id))
         AT TIME ZONE public.bw_band_time_zone(p_band_id);
$function$;
REVOKE ALL ON FUNCTION public.bw_plan_month_start(uuid) FROM PUBLIC, anon, authenticated;

-- 183's counts, with the band's month.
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
    WHEN 'quotes_sent_month' THEN
      (SELECT count(*) FROM quote_links l WHERE l.band_id = p_band_id AND l.sent_at >= v_month)
      + (SELECT count(*) FROM quote_link_retired r WHERE r.band_id = p_band_id AND r.sent_at >= v_month)
    WHEN 'contracts_sent_month' THEN
      (SELECT count(*) FROM contracts c WHERE c.band_id = p_band_id AND COALESCE(c.type, 'contract') <> 'rider'
         AND c.sent_at >= v_month)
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

-- 164's daily notices, with each band's own "today" and end date.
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
                    WHEN p.source = 'grant' AND p.status = 'active' THEN (p.grant_until AT TIME ZONE z.tz)::date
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

COMMIT;
