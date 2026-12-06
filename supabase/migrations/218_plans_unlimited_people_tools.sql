-- 218 · Paid plans, phase L3 (docs/plans/paid-plans.md §0.3): deputies,
-- the band's own to-do templates and band gear are unlimited on every plan.
-- Their guards (161) are dropped and the keys leave the counts and the app's
-- counters. Storage keeps counting only the band's own folders (song-files/
-- <band>/, band-branding/<band>/, quotes/quotes/<band>/): members' personal
-- notes and files live in personal-files/<user>/ and never count.
--
-- Changes existing objects (explicit OK): drops three triggers and their
-- functions, replaces bw_plan_count and bw_band_plan_usage (217 bodies, three
-- keys removed). No rows are touched; plan switches stay off.

BEGIN;

DROP TRIGGER IF EXISTS bw_plan_deputies ON public.band_deputies;
DROP TRIGGER IF EXISTS bw_plan_gear ON public.inventory;
DROP TRIGGER IF EXISTS bw_plan_templates ON public.task_templates;
DROP FUNCTION IF EXISTS public.bw_trg_plan_deputies();
DROP FUNCTION IF EXISTS public.bw_trg_plan_gear();
DROP FUNCTION IF EXISTS public.bw_trg_plan_templates();

-- 217's counts without deputies, custom_templates and gear_items.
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
    WHEN 'admins' THEN
      (SELECT count(*) FROM band_members m WHERE m.band_id = p_band_id AND m.role = 'admin' AND COALESCE(m.is_active, true))
    WHEN 'storage_mb' THEN
      ceil(public.bw_plan_storage_bytes(p_band_id) / 1048576.0)::bigint
    ELSE 0
  END;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_plan_count(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_band_plan_usage(p_band_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_object_agg(k, public.bw_plan_count(p_band_id, k))
  FROM unnest(ARRAY['client_events_month', 'admins', 'storage_mb']) AS k;
$function$;
REVOKE ALL ON FUNCTION public.bw_band_plan_usage(uuid) FROM PUBLIC, anon, authenticated;

COMMIT;
