-- 222 · Paid plans L5: Bandleader on the server (docs/plans/paid-plans.md §0.2).
--
-- A billing_accounts row with plan = 'bandleader' covers the bands where its
-- payer is an active admin, up to plan_settings.bandleader_band_cap. Each
-- covered band gets a band_plans row (plan 'bandleader', read as Pro) that
-- points at the account. Nothing here writes a price or a limit value, and
-- nothing runs until an account exists (L7 writes them from the webhooks).
--
--   band_plans.covered_until   new, nullable: a covered band whose payer is
--                              no longer its admin stays covered to the end
--                              of the paid period, then reads as Free
--   bw_band_effective_plan     160/216 plus that one rule (paid rows only)
--   bw_bandleader_sync(acct)   service role (webhook, daily job): which bands
--                              the account covers now, in band_plans
--   bw_bandleader_sync_all()   daily: every live Bandleader account (a band
--                              whose other subscription ended joins here)
--   bw_trg_bandleader_admins   the payer becomes or stops being an admin
--   bw_bandleader_offer()      the app: the caller's admin bands, which of
--                              them need Pro, who pays for each, the cap
--
-- Who is covered, in this order, up to the cap:
--   1. bands the account already covers (stable: never reshuffled), then
--      bands it covers to the period's end whose payer is their admin again;
--   2. bands on Pro paid by the same person (they join; the provider credits
--      the unused value, L7);
--   3. the other bands, oldest first.
-- Never covered: a band with an active grant (founding, partner: kept as it
-- is), a band whose plan another person pays while it lasts (it joins when
-- that subscription ends; the offer shows the date).
--
-- Bandleader bands read their limits from plan_limits rows with
-- plan = 'bandleader' (written by hand like every limit value, same values as
-- Pro).

BEGIN;

ALTER TABLE public.band_plans ADD COLUMN IF NOT EXISTS covered_until timestamptz;

-- ----------------------------------------------------------- resolver --

-- 216, plus: a paid row with covered_until reads as Free from that moment.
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

-- -------------------------------------------------------------- cap --

-- plan_settings.bandleader_band_cap: a whole number from 1, else null.
CREATE OR REPLACE FUNCTION public.bw_bandleader_cap()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN jsonb_typeof(s.value) = 'number' AND (s.value #>> '{}')::numeric >= 1
              THEN floor((s.value #>> '{}')::numeric)::integer END
    FROM plan_settings s WHERE s.key = 'bandleader_band_cap';
$function$;
REVOKE ALL ON FUNCTION public.bw_bandleader_cap() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------- sync --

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
  r record;
BEGIN
  SELECT * INTO a FROM billing_accounts WHERE id = p_account_id FOR UPDATE;
  IF NOT FOUND OR a.plan <> 'bandleader' THEN
    RETURN 0;
  END IF;
  v_live := a.status IN ('active', 'trialing', 'past_due') AND a.payer_user_id IS NOT NULL;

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
     WHERE bp.band_id IS NULL
        OR bp.billing_account_id = a.id
        OR bp.plan = 'free'
        OR bp.source = 'trial'
        OR (bp.source = 'grant' AND public.bw_band_effective_plan(b.id, now()) = 'free')
        OR (bp.source NOT IN ('trial', 'grant') AND bp.billing_account_id IS DISTINCT FROM a.id
            AND (o.payer_user_id = a.payer_user_id OR public.bw_band_effective_plan(b.id, now()) = 'free'))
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

CREATE OR REPLACE FUNCTION public.bw_bandleader_sync_all()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_n integer := 0;
  r record;
BEGIN
  FOR r IN SELECT id FROM billing_accounts WHERE plan = 'bandleader' AND status IN ('active', 'trialing', 'past_due') LOOP
    BEGIN
      v_n := v_n + public.bw_bandleader_sync(r.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'bw_bandleader_sync %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_n;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_bandleader_sync_all() FROM PUBLIC, anon, authenticated;

-- The payer becomes, or stops being, an admin of a band.
CREATE OR REPLACE FUNCTION public.bw_trg_bandleader_admins()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  r record;
BEGIN
  FOR r IN SELECT id FROM billing_accounts
            WHERE payer_user_id = v_user AND plan = 'bandleader' AND status IN ('active', 'trialing', 'past_due') LOOP
    BEGIN
      PERFORM public.bw_bandleader_sync(r.id);
    EXCEPTION WHEN OTHERS THEN
      -- Never block a membership change because of billing: the daily job retries.
      RAISE WARNING 'bw_bandleader_sync %: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_bandleader_admins() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_bandleader_admins ON public.band_members;
CREATE TRIGGER bw_bandleader_admins AFTER INSERT OR DELETE OR UPDATE OF role, is_active, band_id ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_bandleader_admins();

-- ------------------------------------------------------------ offer --

-- For the app (Settings → Plan): the caller's admin bands and what each needs.
-- Offered (eligible) only to an admin of at least two bands. needs_pro: the
-- band pays or trials now, or a Free limit is already reached.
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
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_acct FROM billing_accounts
   WHERE payer_user_id = v_uid AND plan = 'bandleader' AND status IN ('active', 'trialing', 'past_due')
   ORDER BY created_at DESC LIMIT 1;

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
        CROSS JOIN LATERAL (SELECT public.bw_band_effective_plan(b.id, now()) AS plan) e
        CROSS JOIN LATERAL (SELECT public.bw_band_plan_usage(b.id) AS usage) u
    ) x;

  RETURN jsonb_build_object(
    'eligible', v_count >= 2,
    'cap', public.bw_bandleader_cap(),
    'account', CASE WHEN v_acct.id IS NOT NULL THEN jsonb_build_object(
      'status', v_acct.status, 'current_period_end', v_acct.current_period_end, 'cancel_at', v_acct.cancel_at) END,
    'bands', v_bands
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_bandleader_offer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_bandleader_offer() TO authenticated;

-- Daily, after the plan-ending notices: bands whose other subscription ended
-- join their admin's Bandleader; covered_until rows fall to Free by the resolver.
DO $$
BEGIN
  PERFORM cron.unschedule('bw-bandleader-sync')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-bandleader-sync');
  PERFORM cron.schedule('bw-bandleader-sync', '20 8 * * *', 'SELECT public.bw_bandleader_sync_all()');
END;
$$;

COMMIT;
