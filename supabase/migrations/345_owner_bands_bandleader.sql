-- ============================================================================
-- 345: the owners' own bands have Bandleader for good (2.0.1, before the plans)
-- ----------------------------------------------------------------------------
-- Every band where one of the people listed in plan_settings.owner_bands is an active admin gets Bandleader, free, with
-- no end: the ones they have today when bw_owner_bands_grant() is run with their ids, and every later one by itself, the
-- moment they make it or accept to be its admin. A band where they are only members gets nothing by itself.
--
-- Only by their own hand: any admin can write anybody down as an admin of their band, so a band where somebody else did
-- it gets nothing (it would be Bandleader for free for whoever knows an owner's id). For the same reason the grant takes
-- the bands' ids, read and confirmed one by one, and never looks for them alone. The bands to read:
--   SELECT b.id, b.name FROM bands b JOIN band_members m ON m.band_id = b.id
--    WHERE m.role = 'admin' AND COALESCE(m.is_active, true) AND m.user_id = ANY (public.bw_owner_ids());
--
--   plan_settings  key 'owner_bands'  value {"user_ids": ["…"]}      written by hand, never in the repository
--
-- With no such row nothing happens: this migration alone gives nothing to anyone.
--
-- Left out: the test bands (founding_rules.exclude_band_ids, billing_sandbox.band_ids, where purchases are tried) and a
-- band with a plan being paid, late or paused payments included (nobody's payment is touched; run the grant again once
-- it is over). A band that already
-- has a grant or a trial, the founding months included, gets this one in its place, and is on the partners' list
-- (plan_founders 'partner'), so it is offered nothing to buy. bw_founding_grant() run before or after leaves it alone:
-- it replaces a partner band of founding_rules.partner_band_ids only, so take those out of that list first (the grant
-- refuses to run while one of them is there: the two would undo each other).
--
-- Someone who stops being an admin takes nothing away: the band keeps its plan.
--
-- Additive: no row changed, no grant to the apps, no new right. Idempotent. Needs 160, 220 and 224.
--
-- To take it off (the plans already given stay):
-- BEGIN;
-- DROP TRIGGER IF EXISTS bw_owner_bands ON public.band_members;
-- DROP FUNCTION IF EXISTS public.bw_trg_owner_bands(), public.bw_owner_bands_grant(uuid[]), public.bw_owner_band_give(uuid), public.bw_owner_ids();
-- COMMIT;
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

-- The people of the list; none when it isn't written, or isn't written well.
CREATE OR REPLACE FUNCTION public.bw_owner_ids()
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb;
BEGIN
  SELECT s.value -> 'user_ids' INTO v FROM plan_settings s WHERE s.key = 'owner_bands' AND jsonb_typeof(s.value) = 'object';
  IF jsonb_typeof(v) IS DISTINCT FROM 'array' THEN
    RETURN '{}';
  END IF;
  RETURN ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v) x);
EXCEPTION WHEN others THEN
  RETURN '{}';
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_owner_ids() FROM PUBLIC, anon, authenticated;

-- One band, if it is theirs. True when it got the plan now.
CREATE OR REPLACE FUNCTION public.bw_owner_band_give(p_band_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM band_members m
                  WHERE m.band_id = p_band_id AND m.role = 'admin' AND COALESCE(m.is_active, true) AND m.user_id = ANY (public.bw_owner_ids()))
     OR EXISTS (SELECT 1 FROM public.bw_founding_rules() r WHERE p_band_id = ANY (r.exclude_ids) OR p_band_id = ANY (r.partner_ids))
     OR EXISTS (SELECT 1 FROM public.bw_billing_sandbox() s WHERE p_band_id = ANY (s.band_ids))
     -- A payment that is late or paused can start again: the band stays with it.
     OR EXISTS (SELECT 1 FROM band_plans p JOIN billing_accounts a ON a.id = p.billing_account_id
                 WHERE p.band_id = p_band_id AND a.status IN ('active', 'trialing', 'past_due', 'paused')) THEN
    RETURN false;
  END IF;

  INSERT INTO band_plans AS bp (band_id, plan, source, status, grant_reason, grant_until, updated_at)
  VALUES (p_band_id, 'bandleader', 'grant', 'active', 'partner', NULL, now())
  ON CONFLICT (band_id) DO UPDATE
    SET plan = 'bandleader', source = 'grant', status = 'active', grant_reason = 'partner', grant_until = NULL,
        billing_account_id = NULL, trial_ends_at = NULL, past_due_since = NULL, updated_at = now()
    WHERE (bp.source IN ('grant', 'trial') OR public.bw_band_effective_plan(bp.band_id, now()) = 'free')
      AND NOT (bp.source = 'grant' AND bp.status = 'active' AND bp.plan = 'bandleader' AND bp.grant_until IS NULL);
  GET DIAGNOSTICS v_n = ROW_COUNT;

  -- Its plan is given: no founding price, nothing to buy.
  IF EXISTS (SELECT 1 FROM band_plans WHERE band_id = p_band_id AND source = 'grant' AND plan = 'bandleader' AND grant_reason = 'partner') THEN
    INSERT INTO plan_founders (band_id, reason, window_until) VALUES (p_band_id, 'partner', NULL)
    ON CONFLICT (band_id) DO UPDATE SET reason = 'partner', window_until = NULL, ended_at = NULL;
  END IF;
  RETURN v_n > 0;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_owner_band_give(uuid) FROM PUBLIC, anon, authenticated;

-- By hand, once the list is written, for the bands named. Returns the ones that got it now, and the ones left out.
CREATE OR REPLACE FUNCTION public.bw_owner_bands_grant(p_band_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_given uuid[] := '{}';
  v_out uuid[] := '{}';
  b uuid;
BEGIN
  IF cardinality(public.bw_owner_ids()) = 0 THEN
    RAISE EXCEPTION 'BW_OWNER_BANDS_MISSING' USING HINT = 'Write plan_settings.owner_bands with user_ids first.';
  END IF;
  IF COALESCE(cardinality(p_band_ids), 0) = 0 THEN
    RAISE EXCEPTION 'BW_OWNER_BANDS_NONE' USING HINT = 'Name the bands: their ids, read and confirmed one by one.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bw_founding_rules() r WHERE r.partner_ids && p_band_ids) THEN
    RAISE EXCEPTION 'BW_OWNER_BANDS_TWICE' USING HINT = 'Take their bands out of founding_rules.partner_band_ids first: bw_founding_grant would put them back on Pro.';
  END IF;
  FOREACH b IN ARRAY p_band_ids LOOP
    IF public.bw_owner_band_give(b) THEN
      v_given := v_given || b;
    ELSE
      v_out := v_out || b;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('given', to_jsonb(v_given), 'left_out', to_jsonb(v_out));
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_owner_bands_grant(uuid[]) FROM PUBLIC, anon, authenticated;

-- A later band they make, or one where they accept to be an admin: the write is their own (handle_new_band and
-- bw_accept_invitation run as them). Somebody else's write gives nothing. It never stops a member's change.
CREATE OR REPLACE FUNCTION public.bw_trg_owner_bands()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.role = 'admin' AND COALESCE(NEW.is_active, true) AND NEW.user_id = auth.uid()
     -- A row that already said admin was written by somebody else (an invitation accepted as a member wakes it up).
     AND (TG_OP = 'INSERT' OR OLD.role IS DISTINCT FROM 'admin')
     AND NEW.user_id = ANY (public.bw_owner_ids()) THEN
    PERFORM public.bw_owner_band_give(NEW.band_id);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_owner_bands %: %', NEW.band_id, SQLERRM;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_owner_bands() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_owner_bands ON public.band_members;
CREATE TRIGGER bw_owner_bands AFTER INSERT OR UPDATE OF role, is_active, user_id ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_owner_bands();

COMMIT;
