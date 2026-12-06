-- 220 · Paid plans L6: founding bands (docs/plans/paid-plans.md §0.4).
--
-- A founding band created at least one gig or rehearsal during the beta
-- (an events row created before the launch), with no minimum of members;
-- test bands are left out by id. It gets Pro for the founding window; a paid
-- plan activated inside the window keeps the founding price while that
-- subscription stays active (monthly <-> yearly keeps it, a payment recovered
-- in time keeps it, back to Free ends it). An admin of a founding band gets
-- the founding Bandleader price. The partner band keeps Pro forever.
--
-- Every value lives in plan_settings.founding_rules, written by hand (the
-- repository is public):
--   {"launch_date": "YYYY-MM-DD", "window_months": n,
--    "exclude_band_ids": [...], "partner_band_ids": [...]}
-- The launch day starts at midnight in New York.
--
--   plan_founders              new: one row per founding or partner band,
--                              kept after its grant row is replaced by a
--                              subscription (the founding price needs it)
--   billing_accounts.founding  new: set by checkout (L7) when a plan is
--                              bought at the founding price
--   bw_founding_rules()        internal: the rules, parsed
--   bw_founding_candidates()   the REPORT (replaces 164's rule; service role)
--   bw_founding_grant()        the grant, run by hand on launch day with the
--                              owner's OK, after the report (service role)
--   bw_founder_status(band)    for the band's admins: founding price now?
--                              partner? the window's end; and the caller's
--                              founding Bandleader price
--
-- Nothing runs by itself: no rules = no candidates, no grant.

BEGIN;

CREATE TABLE IF NOT EXISTS public.plan_founders (
  band_id uuid PRIMARY KEY REFERENCES public.bands(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('founding', 'partner')),
  -- founding: the window's end; partner: NULL (forever, no price to offer)
  window_until timestamptz,
  granted_at timestamptz NOT NULL DEFAULT now(),
  -- ended by hand (support); NULL = in force
  ended_at timestamptz,
  CONSTRAINT plan_founders_window CHECK ((reason = 'founding') = (window_until IS NOT NULL))
);
ALTER TABLE public.plan_founders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_founders FROM PUBLIC, anon, authenticated;

ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS founding boolean NOT NULL DEFAULT false;

-- ------------------------------------------------------------- rules --

CREATE OR REPLACE FUNCTION public.bw_founding_rules()
 RETURNS TABLE (launch_at timestamptz, window_months integer, exclude_ids uuid[], partner_ids uuid[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v jsonb;
BEGIN
  SELECT s.value INTO v FROM plan_settings s WHERE s.key = 'founding_rules';
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN
    RETURN;
  END IF;
  BEGIN
    launch_at := ((v ->> 'launch_date')::date)::timestamp AT TIME ZONE 'America/New_York';
    window_months := CASE WHEN jsonb_typeof(v -> 'window_months') = 'number' AND (v ->> 'window_months')::numeric >= 1
                          THEN floor((v ->> 'window_months')::numeric)::integer END;
    exclude_ids := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v -> 'exclude_band_ids') = 'array' THEN v -> 'exclude_band_ids' ELSE '[]' END) x);
    partner_ids := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v -> 'partner_band_ids') = 'array' THEN v -> 'partner_band_ids' ELSE '[]' END) x);
  EXCEPTION WHEN others THEN
    RETURN;
  END;
  RETURN NEXT;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_rules() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------ report --

-- 164's rule (members, recent activity, no plan row) is replaced: the report
-- now lists every band that qualifies, with its current plan, and the
-- partner bands. Different columns, so the old function goes first.
DROP FUNCTION IF EXISTS public.bw_founding_candidates();
CREATE FUNCTION public.bw_founding_candidates()
 RETURNS TABLE (band_id uuid, band_name text, created_at timestamptz, members integer,
                first_event_at timestamptz, events_before_launch integer, current_plan text, partner boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r record;
BEGIN
  SELECT * INTO r FROM public.bw_founding_rules();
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
      OR (b.created_at < r.launch_at AND e.n > 0 AND NOT (b.id = ANY (r.exclude_ids)))
   ORDER BY b.created_at, b.id;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_candidates() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- grant --

-- Launch day, by hand, after the owner read the report. Idempotent. A band
-- already paying keeps its subscription (it is still recorded: founding
-- price); a trial or an ended row is replaced by the grant; a live grant
-- (founding or partner) is left as it is. Returns the counts.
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
         OR (bp.source = 'grant' AND public.bw_band_effective_plan(bp.band_id, now()) = 'free');
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_granted := v_granted + v_n;
  END LOOP;

  RETURN jsonb_build_object('founding', v_founding, 'partner', v_partner, 'granted', v_granted, 'window_until', v_until);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founding_grant() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------ status --

-- Internal, at a given moment: the band's founding status for a user, and
-- that user's founding Bandleader price (admin of a band whose status gives
-- the founding price).
CREATE OR REPLACE FUNCTION public.bw_founder_status_at(p_band_id uuid, p_user_id uuid, p_at timestamptz)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH f AS (
    SELECT pf.band_id, pf.reason, pf.window_until,
           pf.reason = 'founding' AND pf.ended_at IS NULL AND (
             pf.window_until > p_at
             OR EXISTS (
               SELECT 1 FROM band_plans bp JOIN billing_accounts a ON a.id = bp.billing_account_id
                WHERE bp.band_id = pf.band_id AND a.founding AND a.status IN ('active', 'trialing', 'past_due'))
           ) AS founder
      FROM plan_founders pf
  )
  SELECT jsonb_build_object(
    'founder', COALESCE((SELECT founder FROM f WHERE f.band_id = p_band_id), false),
    'partner', COALESCE((SELECT reason = 'partner' AND (SELECT ended_at IS NULL FROM plan_founders WHERE band_id = p_band_id) FROM f WHERE f.band_id = p_band_id), false),
    'window_until', (SELECT window_until FROM f WHERE f.band_id = p_band_id AND f.founder),
    'bandleader_founder', EXISTS (
      SELECT 1 FROM f JOIN band_members m ON m.band_id = f.band_id
       WHERE f.founder AND m.user_id = p_user_id AND m.role = 'admin' AND COALESCE(m.is_active, true))
  );
$function$;
REVOKE ALL ON FUNCTION public.bw_founder_status_at(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- For the app and checkout: the band's admins only (NULL for anyone else).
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
  RETURN public.bw_founder_status_at(p_band_id, auth.uid(), now());
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_founder_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_founder_status(uuid) TO authenticated;

COMMIT;
