-- 227 · Paid plans: the sandbox bands see the plans as they will be.
--
-- While `plans_enforced` is off, every band reads "Free during the beta" and
-- the app hides what only exists with the plans on (Bandleader, the paid
-- plan's name after a purchase). The bands on the billing_sandbox list (224)
-- buy for real in the stores' sandboxes, so they must see the app as it
-- will be: App Store review buys Pro and Bandleader on its two review bands
-- and has to find both, and see Pro once it paid.
--
-- bw_band_entitlements (160) answers `enforced: true` for a band on the
-- sandbox list. Every other band is unchanged: the switch alone decides.
-- Same body as 160 otherwise. No limit value, no price, no switch here.

BEGIN;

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
    OR p_band_id = ANY (COALESCE(v_sandbox, '{}'));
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

COMMIT;
