-- ============================================================================
-- 347: who pays always knows where they stand, nobody pays twice, and a payment that goes wrong is told
-- ----------------------------------------------------------------------------
-- 1. The payer. `bw_band_entitlements` gives the plan's source and status to who pays also when they are not an admin
--    any more (they could neither see nor manage it), and one key more, `billing`, to the payer only: their own
--    subscription for this band {plan, source, state, until, renews_at, holds, other_pays, other_waits, founding_ends}.
--    other_pays: another admin's plan holds the band and goes on, so this one is one too many and is to be canceled.
--    other_waits: this one holds it, and another admin's Pro is paid behind it. founding_ends: it was bought at the
--    founding price, which can't be had again after it. The other admins get `refused_until`, the last day of a plan whose
--    payment failed. State:
--      active         renews on renews_at
--      cancelled      runs to `until`, then ends (also when it was canceled while its card was refused)
--      card_refused   the last payment failed; the plan stays to `until` (plan_settings.grace_days, as 241 reads it)
--      unpaid         that day is over, and the web or the store may still charge the card (60 days at most)
--      paused         at the store (Play ends it with reason SUBSCRIPTION_PAUSED: paused for 95 days, 280's number)
--      refunded       given back in full on the web, but still running there: it charges again unless it is canceled too
--    `bw_my_subscriptions` gives the caller's own ones across bands, also of a band they left (deleting an account,
--    the card on Home). A failed payment counts from its first day once: billing_accounts.past_due_since, kept until a
--    payment works (280's daily job gave it a new first day every week). In the stores the last day is the store's own
--    (grace_until, RevenueCat's grace_period_expiration_at_ms); without one there is no day to say.
-- 2. Never two by accident. `bw_checkout_offer` answers five more reasons before any other (`bw_checkout_hold`), and
--    already_paid also when the caller's own Pro for this band goes on behind another one:
--      payment_arriving       a payment was just made and its plan is not on yet (payment_waits, below)
--      payment_failed         the caller's own subscription for this band has a refused card: the card, not a new one.
--                             In a store's app, for any band: that store sells one per account
--      payment_failed_other   the same, of another admin of the band; never in a founding band's free months, whose
--                             price would be lost waiting: there the other admin can choose, and their payment holds
--      paused                 the caller's own, paused at the store
--      refund_running         the caller's own, refunded and not canceled
--    and Bandleader waits also for a Pro bought in the App Store, unless who asks is the iPhone or iPad app (only
--    there the store upgrades it): bought on the web or on Play it would be a second subscription.
--    `other_running` in the offer: another admin's Pro for this band is paused, refused or refunded and can charge again;
--    the app says it before they buy.
--    payment_waits: one row per payment just made, written by the app (`bw_payment_sent`) when the web or the store
--    says it is done, settled when its subscription arrives. The app's word holds for a day, and only who said it. One
--    Paddle confirmed (proved_at, with its transaction: paddle-checkout) holds the other admins too, until it arrives or
--    is settled (`payment_late` in the offer: for more than 15 minutes now); a second payment has its own row.
--    Test subscriptions (sandbox) and real ones never stop or replace each other (`bw_billing_here`), and a test one
--    never takes back a band somebody paid for (`bw_band_paid_for_real`).
-- 3. Told in time. Every row of billing_events with an error ('stale' apart), every payment that isn't here after 15
--    minutes, a payment function that answers with the same error three times in a day and a subscription Paddle didn't
--    cancel when its payer deleted the account (delete-account) go in an email to the owner
--    within 5 minutes (send-email's `billing_alert`), each once; every evening, what is still open. One problem of one
--    subscription is one line, however many events repeat it, and is closed once (`bw_billing_settle`). A refunded
--    subscription that still runs stays in the evening list until it is over, and its cancellation taken back never
--    brings the plan back without a new payment. Ids only: no name, no address, no amount.
--    The address is the function's own setting.
--    What was there before this migration counts as told.
--    Two admins who both pay for one band are told in their inbox, each whose is in use (`bw_two_payers_notices`, once a
--    day): once, and again when the one that isn't needed is charged another time.
-- 4. The notice before the free months end (164) says to a founding band what it can still keep, and writes an English
--    date the American way.
--
-- 5. Before a send (G11): `bw_send_counts` says whether this quote, contract or gig would be a new client event of the month,
--    by the rule that counts it (217), so the sheet can say it before and not after.
--
-- It turns nothing on: no switch, no plan, no price, no limit. An app from before reads neither the new key nor the new
-- reasons, and shows its general sentence.
--
-- Additive: three tables, three columns on billing_events and four on billing_accounts, new functions, three jobs, and
-- lines in nine functions (as 344). Needs 164, 217, 224, 241, 280, 311, 313, 315 and 325. Run one of them again: run 347 again.
--
-- To take it off (the tables and the columns stay: nothing reads them):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regclass('cron.job') IS NOT NULL THEN
--     PERFORM cron.unschedule(j) FROM unnest(ARRAY['bw-billing-alerts', 'bw-billing-alerts-nightly', 'bw-two-payers']) j
--      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = j);
--   END IF;
--   IF to_regprocedure('public.bw_347_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_347_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 347: % is not as 347 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_347_lines();
-- DROP FUNCTION IF EXISTS public.bw_send_counts(uuid, uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_billing_alerts();
-- DROP FUNCTION IF EXISTS public.bw_billing_alerts_nightly();
-- DROP FUNCTION IF EXISTS public.bw_billing_open_items();
-- DROP FUNCTION IF EXISTS public.bw_billing_settle(text, text, text);
-- DROP FUNCTION IF EXISTS public.bw_billing_trouble(text);
-- DROP FUNCTION IF EXISTS public.bw_my_subscriptions();
-- DROP FUNCTION IF EXISTS public.bw_payment_sent(uuid, text);
-- DROP FUNCTION IF EXISTS public.bw_checkout_hold(uuid, uuid, text);
-- DROP FUNCTION IF EXISTS public.bw_payment_open(uuid);
-- DROP FUNCTION IF EXISTS public.bw_payment_account(uuid);
-- DROP FUNCTION IF EXISTS public.bw_other_plan_running(uuid, uuid, text);
-- DROP FUNCTION IF EXISTS public.bw_band_paid_for_real(uuid);
-- DROP FUNCTION IF EXISTS public.bw_payer_billing(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_two_payers_notices();
-- DROP FUNCTION IF EXISTS public.bw_two_payers_text(text, text, text, timestamptz);
-- DROP FUNCTION IF EXISTS public.bw_other_waits(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_other_pays(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_billing_states(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_payment_proved(uuid, uuid, text, text, text);
-- DROP FUNCTION IF EXISTS public.bw_billing_problem(text, text, jsonb, text);
-- DROP FUNCTION IF EXISTS public.bw_band_plan_gives_way(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_billing_gives_way(uuid, boolean, text, uuid, timestamptz);
-- DROP FUNCTION IF EXISTS public.bw_billing_note_account(uuid, text, timestamptz, boolean, jsonb);
-- DROP FUNCTION IF EXISTS public.bw_refunded_status(uuid, text, jsonb);
-- DROP FUNCTION IF EXISTS public.bw_refused_until(uuid);
-- DROP FUNCTION IF EXISTS public.bw_billing_here(boolean, uuid);
-- DROP FUNCTION IF EXISTS public.bw_app_store_request();
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1 · Where a subscription stands ----------------------------------------------
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS past_due_since timestamptz;
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS grace_until timestamptz;
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS refunded_until timestamptz;
COMMENT ON COLUMN public.billing_accounts.past_due_since IS '347: the first day of the payment that is failing, until one works.';
COMMENT ON COLUMN public.billing_accounts.grace_until IS '347: the end of the store''s own grace for it (App Store, Google Play), when the store gives one.';
COMMENT ON COLUMN public.billing_accounts.refunded_until IS '347: refunded in full on the web while the subscription goes on there: the end of the period given back. Null once it is canceled or a later period is paid.';
UPDATE public.billing_accounts a
   SET past_due_since = COALESCE((SELECT min(b.past_due_since) FROM public.band_plans b WHERE b.billing_account_id = a.id), a.last_event_at, a.updated_at)
 WHERE a.status = 'past_due' AND a.past_due_since IS NULL;

-- The store whose app is asking: an App Store or Play subscription is one per store account, for any band.
CREATE OR REPLACE FUNCTION public.bw_app_store_request()
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  h jsonb;
BEGIN
  IF public.bw_ios_app_request() THEN RETURN 'apple'; END IF;
  h := nullif(current_setting('request.headers', true), '')::jsonb;
  -- The Android app's web view, from the app's own pages.
  RETURN CASE WHEN COALESCE(h ->> 'user-agent', '') ~ 'Android[^()]*; wv\)' AND COALESCE(h ->> 'origin', '') = 'https://localhost' THEN 'google' END;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_app_store_request() FROM PUBLIC, anon, authenticated;

-- Does this subscription, a test one or a real one, count for a purchase on this band now? With the plans on sale only the
-- real ones do (and the reviewer's own test ones in the iPhone app, 311); before, a test band's purchases see only test ones.
CREATE OR REPLACE FUNCTION public.bw_billing_here(p_sandbox boolean, p_band_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN p_sandbox THEN NOT x.live OR x.review ELSE x.live OR NOT (x.listed OR x.review) END
    FROM (SELECT COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false) AS live,
                 public.bw_ios_app_request() AND public.bw_ios_review_band(p_band_id) AS review,
                 COALESCE((SELECT p_band_id = ANY (sb.band_ids) FROM public.bw_billing_sandbox() sb), false) AS listed) x;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_here(boolean, uuid) FROM PUBLIC, anon, authenticated;

-- The day the resolver (241) lets the plan of a payment that is failing go: the store's own, else the first of its three ends.
CREATE OR REPLACE FUNCTION public.bw_refused_until(p_account_id uuid)
RETURNS timestamptz
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN a.grace_until IS NOT NULL AND a.cancel_at IS NULL THEN a.grace_until
              ELSE LEAST(LEAST(a.past_due_since, b.since) + g.days * interval '1 day', a.cancel_at + interval '1 day',
                         a.current_period_end + GREATEST(COALESCE(g.days, 0), 1) * interval '1 day') END
    FROM billing_accounts a
    LEFT JOIN LATERAL (SELECT min(x.past_due_since) AS since FROM band_plans x WHERE x.billing_account_id = a.id) b ON true
    LEFT JOIN LATERAL (
      SELECT (p.value #>> '{}')::double precision AS days FROM plan_settings p
       WHERE p.key = 'grace_days' AND jsonb_typeof(p.value) = 'number') g ON true
   WHERE a.id = p_account_id;
$$;
REVOKE ALL ON FUNCTION public.bw_refused_until(uuid) FROM PUBLIC, anon, authenticated;

-- Those of one payer, or those bought for one band. Not a door for the app: what calls it says whose.
CREATE OR REPLACE FUNCTION public.bw_billing_states(p_uid uuid, p_band_id uuid)
RETURNS TABLE (account_id uuid, payer_user_id uuid, band_id uuid, plan text, source text, state text,
               until timestamptz, renews_at timestamptz, sandbox boolean, created_at timestamptz)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT a.id, a.payer_user_id, a.band_id, a.plan, a.provider, s.state,
         CASE s.state WHEN 'cancelled' THEN CASE WHEN a.status = 'past_due' THEN d.last ELSE a.cancel_at END
                      -- A store that gives no grace stops it at once: no day to promise.
                      WHEN 'card_refused' THEN CASE WHEN a.provider = 'paddle' OR a.grace_until IS NOT NULL THEN d.last END
                      WHEN 'unpaid' THEN CASE WHEN a.status = 'ended' THEN e.at ELSE d.last END END,
         CASE WHEN s.state IN ('active', 'refunded') THEN a.current_period_end END,
         a.sandbox, a.created_at
    FROM billing_accounts a
    LEFT JOIN LATERAL (
      SELECT (p.value #>> '{}')::double precision AS days FROM plan_settings p
       WHERE p.key = 'grace_days' AND jsonb_typeof(p.value) = 'number') g ON true
    CROSS JOIN LATERAL (
      SELECT public.bw_refused_until(a.id) AS last,
             COALESCE(LEAST(a.past_due_since, (SELECT min(b.past_due_since) FROM band_plans b WHERE b.billing_account_id = a.id)),
                      a.last_event_at, a.updated_at) AS since) d
    -- The last word on one that is over, by the store or by our own backstop (241). A notice that the card was refused
    -- (keep_status, no end date) can come after the end and says nothing new.
    LEFT JOIN LATERAL (
      SELECT v.occurred_at AS at,
             -- Canceled by its payer while the card was refused: it ended, there is no card to update.
             COALESCE(v.payload ->> 'end_reason' = 'BILLING_ERROR' AND NOT COALESCE((
                        SELECT c.type = 'CANCELLATION' FROM billing_events c
                         WHERE c.provider = v.provider AND c.payload ->> 'subscription_id' = v.payload ->> 'subscription_id' AND c.occurred_at < v.occurred_at
                           AND c.type IN ('CANCELLATION', 'UNCANCELLATION', 'INITIAL_PURCHASE', 'RENEWAL') AND c.error IS DISTINCT FROM 'stale'
                           AND NOT (c.type = 'CANCELLATION' AND c.payload ->> 'cancel_at' IS NULL)
                         ORDER BY c.occurred_at DESC, c.received_at DESC LIMIT 1), false)
                      OR v.payload ->> 'status_was' = 'past_due' AND v.payload ->> 'cancel_at' IS NULL, false) AS refused,
             COALESCE(v.payload ->> 'end_reason' = 'SUBSCRIPTION_PAUSED' OR v.payload ->> 'status_was' = 'paused', false) AS paused
        FROM billing_events v
       WHERE a.status = 'ended' AND v.provider = a.provider AND v.payload ->> 'subscription_id' = a.provider_subscription_id
         AND (v.payload ->> 'kind' IN ('subscription', 'refund') OR v.type = 'RECONCILE_ENDED')
         AND v.error IS DISTINCT FROM 'stale'
         AND NOT (COALESCE(v.payload ->> 'keep_status', '') = 'true' AND v.payload ->> 'cancel_at' IS NULL)
       ORDER BY v.occurred_at DESC, v.received_at DESC LIMIT 1) e ON true
    CROSS JOIN LATERAL (
      SELECT CASE
        -- Known until the web says it is canceled, or its next charge is a week overdue.
        WHEN a.status = 'ended' AND a.refunded_until IS NOT NULL AND a.cancel_at IS NULL
             AND NOT public.bw_billing_account_over(NULL, a.current_period_end, g.days, now()) THEN 'refunded'
        WHEN a.status = 'paused' OR (a.status = 'ended' AND e.paused AND e.at > now() - interval '95 days') THEN 'paused'
        WHEN a.status = 'past_due' AND (d.last IS NULL OR d.last > now()) THEN CASE WHEN a.cancel_at IS NOT NULL THEN 'cancelled' ELSE 'card_refused' END
        WHEN a.status = 'past_due' AND a.cancel_at IS NULL AND d.since > now() - interval '60 days' THEN 'unpaid'
        WHEN a.status = 'ended' AND a.refunded_until IS NULL AND e.refused AND e.at > now() - interval '60 days' THEN 'unpaid'
        WHEN a.status IN ('active', 'trialing') AND NOT public.bw_billing_account_over(a.cancel_at, a.current_period_end, g.days, now())
          THEN CASE WHEN a.cancel_at IS NOT NULL THEN 'cancelled' ELSE 'active' END
      END AS state) s
   WHERE (a.payer_user_id = p_uid OR a.band_id = p_band_id) AND s.state IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_states(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The band's plan now is paid by somebody else, and goes on: one of p_uid's own for it is one too many. Canceled, or with its
-- card refused, theirs ends and p_uid's takes the band (244): not one too many.
CREATE OR REPLACE FUNCTION public.bw_other_pays(p_band_id uuid, p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM band_plans bp JOIN billing_accounts o ON o.id = bp.billing_account_id
                  WHERE bp.band_id = p_band_id AND o.payer_user_id IS DISTINCT FROM p_uid
                    AND o.status IN ('active', 'trialing') AND o.cancel_at IS NULL)
         AND public.bw_band_effective_plan(p_band_id, now()) <> 'free';
$$;
REVOKE ALL ON FUNCTION public.bw_other_pays(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The other side of it: p_uid's plan holds the band, and another admin's Pro is paid behind it (it takes the band when that ends).
CREATE OR REPLACE FUNCTION public.bw_other_waits(p_band_id uuid, p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM band_plans bp JOIN billing_accounts o ON o.id = bp.billing_account_id
                   JOIN public.bw_billing_states(NULL, p_band_id) s ON s.plan = 'pro' AND s.state = 'active' AND s.sandbox = o.sandbox
                  WHERE bp.band_id = p_band_id AND o.payer_user_id = p_uid AND s.payer_user_id <> p_uid
                    AND public.bw_is_band_admin(p_band_id, s.payer_user_id));
$$;
REVOKE ALL ON FUNCTION public.bw_other_waits(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The caller's own subscription, as the band's Plan screen shows it; null for everybody else.
CREATE OR REPLACE FUNCTION public.bw_payer_billing(p_band_id uuid, p_uid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object('id', s.account_id, 'plan', s.plan, 'source', s.source, 'state', s.state, 'until', s.until, 'renews_at', s.renews_at,
                            -- false: this band has another plan now, theirs waits for it (244).
                            'holds', COALESCE(s.account_id = bp.billing_account_id, false),
                            'other_pays', s.plan = 'pro' AND public.bw_other_pays(p_band_id, p_uid), 'other_waits', public.bw_other_waits(p_band_id, p_uid),
                            -- Still in the founding months that day: it can be bought again at the same price.
                            'founding_ends', a.founding AND NOT EXISTS (
                              SELECT 1 FROM plan_founders pf WHERE pf.reason = 'founding' AND pf.ended_at IS NULL AND pf.window_until > COALESCE(s.until, now())
                                 AND (pf.band_id = p_band_id OR public.bw_is_band_admin(pf.band_id, p_uid))))
    FROM public.bw_billing_states(p_uid, NULL) s JOIN billing_accounts a ON a.id = s.account_id
    LEFT JOIN band_plans bp ON bp.band_id = p_band_id AND (bp.covered_until IS NULL OR bp.covered_until > now())
   WHERE p_uid IS NOT NULL AND (s.account_id = bp.billing_account_id OR s.band_id = p_band_id)
   ORDER BY (s.account_id = bp.billing_account_id) DESC NULLS LAST, s.sandbox, (s.state = 'active') DESC, s.created_at DESC
   LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.bw_payer_billing(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The caller's own subscriptions, whatever their role is today and also for a band they left.
CREATE OR REPLACE FUNCTION public.bw_my_subscriptions()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', s.account_id, 'plan', s.plan, 'source', s.source, 'state', s.state, 'until', s.until, 'renews_at', s.renews_at,
           'test', s.sandbox, 'other_pays', s.plan = 'pro' AND public.bw_other_pays(s.band_id, auth.uid()),
           'other_waits', s.plan = 'pro' AND public.bw_other_waits(s.band_id, auth.uid()),
           'holds', s.plan = 'bandleader' OR EXISTS (SELECT 1 FROM band_plans h WHERE h.band_id = s.band_id AND h.billing_account_id = s.account_id),
           'bands', COALESCE((
              SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name,
                       'member', EXISTS (SELECT 1 FROM band_members m WHERE m.band_id = b.id AND m.user_id = auth.uid() AND COALESCE(m.is_active, true)))
                       ORDER BY b.name, b.id)
                FROM bands b
               WHERE b.id = s.band_id
                  OR (s.plan = 'bandleader' AND EXISTS (SELECT 1 FROM band_plans bp WHERE bp.band_id = b.id AND bp.billing_account_id = s.account_id
                                                           AND (bp.covered_until IS NULL OR bp.covered_until > now())))), '[]'::jsonb))
           ORDER BY s.created_at), '[]'::jsonb)
    FROM public.bw_billing_states(auth.uid(), NULL) s
   WHERE auth.uid() IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.bw_my_subscriptions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_subscriptions() TO authenticated;

-- 2 · A payment on its way -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_waits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('pro', 'bandleader')),
  created_at timestamptz NOT NULL DEFAULT now(),
  alerted_at timestamptz,
  settled_at timestamptz,
  proved_at timestamptz,
  transaction_id text UNIQUE,
  subscription_id text
);
-- What the app says is one row, said again or not; each payment Paddle confirmed keeps its own.
CREATE UNIQUE INDEX IF NOT EXISTS payment_waits_said_idx ON public.payment_waits (user_id, band_id, plan) WHERE proved_at IS NULL;
CREATE INDEX IF NOT EXISTS payment_waits_band_idx ON public.payment_waits (band_id);
ALTER TABLE public.payment_waits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_waits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_waits TO service_role;
COMMENT ON TABLE public.payment_waits IS '347: a payment the web or a store said is done, until its subscription is here. Written by bw_payment_sent; proved_at: Paddle confirmed it (transaction_id). subscription_id: the one it paid, once known.';
DO $g$ BEGIN
  IF to_regprocedure('public.bw_guard_personal_bands()') IS NOT NULL THEN PERFORM public.bw_guard_personal_bands(); END IF;
END $g$;

-- The subscription a payment became, once it is here. Its first event can be here before the app says it is done; one that is
-- over (refunded a minute ago, and bought again) isn't it, nor one another payment became. One Paddle confirmed without naming
-- its subscription is only a Paddle one of that day.
CREATE OR REPLACE FUNCTION public.bw_payment_account(p_id uuid)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT a.provider_subscription_id
    FROM payment_waits w JOIN billing_accounts a ON a.payer_user_id = w.user_id OR a.provider_subscription_id = w.subscription_id
   WHERE w.id = p_id
     AND CASE WHEN w.subscription_id IS NOT NULL THEN a.provider_subscription_id = w.subscription_id
              ELSE a.plan = w.plan AND (w.plan = 'bandleader' OR a.band_id = w.band_id)
                   AND a.status IN ('active', 'trialing') AND a.last_event_at > w.created_at - interval '10 minutes'
                   AND (w.proved_at IS NULL OR a.provider = 'paddle' AND a.last_event_at < w.created_at + interval '1 day')
                   AND NOT EXISTS (SELECT 1 FROM payment_waits x WHERE x.id <> w.id AND x.subscription_id = a.provider_subscription_id) END
   ORDER BY a.last_event_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.bw_payment_account(uuid) FROM PUBLIC, anon, authenticated;

-- True while that payment's subscription isn't here.
CREATE OR REPLACE FUNCTION public.bw_payment_open(p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM payment_waits w WHERE w.id = p_id AND w.settled_at IS NULL) AND public.bw_payment_account(p_id) IS NULL;
$$;
REVOKE ALL ON FUNCTION public.bw_payment_open(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_payment_sent(p_band_id uuid, p_plan text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR p_plan IS NULL OR p_plan NOT IN ('pro', 'bandleader') OR NOT public.bw_is_band_admin(p_band_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only band admins can do this' USING ERRCODE = '42501';
  END IF;
  -- The same payment, that Paddle confirmed a moment ago, its plan here already or not.
  IF EXISTS (SELECT 1 FROM payment_waits w WHERE w.user_id = auth.uid() AND w.band_id = p_band_id AND w.plan = p_plan
                AND w.proved_at > now() - interval '10 minutes') THEN
    RETURN;
  END IF;
  -- Said again for the same payment (the app asked twice): its own time stays.
  INSERT INTO payment_waits AS w (user_id, band_id, plan) VALUES (auth.uid(), p_band_id, p_plan)
  ON CONFLICT (user_id, band_id, plan) WHERE proved_at IS NULL DO UPDATE SET created_at = now(), alerted_at = NULL, settled_at = NULL, subscription_id = NULL
   WHERE w.created_at < now() - interval '1 day' OR NOT public.bw_payment_open(w.id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payment_sent(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_payment_sent(uuid, text) TO authenticated;

-- By paddle-checkout, once Paddle says that transaction is paid, for this band and by this person: what the app said a moment
-- ago is that payment, also when its plan came first and closed it; any other has its own row. Without the subscription's
-- name yet, that one is taken to be it; a different name later says which one is still missing.
CREATE OR REPLACE FUNCTION public.bw_payment_proved(p_user_id uuid, p_band_id uuid, p_plan text, p_transaction text DEFAULT NULL, p_subscription text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE payment_waits w SET subscription_id = COALESCE(p_subscription, w.subscription_id),
                             settled_at = CASE WHEN p_subscription <> w.subscription_id THEN NULL ELSE w.settled_at END
   WHERE w.transaction_id = p_transaction OR p_transaction IS NULL AND w.user_id = p_user_id AND w.band_id = p_band_id AND w.plan = p_plan
         AND w.proved_at > now() - interval '1 day' AND w.settled_at IS NULL;
  IF FOUND THEN RETURN; END IF;
  UPDATE payment_waits w SET proved_at = now(), transaction_id = p_transaction, subscription_id = COALESCE(p_subscription, w.subscription_id)
   WHERE w.user_id = p_user_id AND w.band_id = p_band_id AND w.plan = p_plan AND w.proved_at IS NULL AND w.settled_at IS NULL
     AND w.created_at > now() - interval '1 day';
  IF FOUND THEN RETURN; END IF;
  UPDATE payment_waits w SET proved_at = now(), transaction_id = p_transaction
   WHERE w.user_id = p_user_id AND w.band_id = p_band_id AND w.plan = p_plan AND w.proved_at IS NULL AND w.settled_at IS NOT NULL
     AND w.subscription_id = COALESCE(p_subscription, w.subscription_id) AND w.created_at > now() - interval '1 day';
  IF FOUND THEN RETURN; END IF;
  INSERT INTO payment_waits (user_id, band_id, plan, proved_at, transaction_id, subscription_id)
  VALUES (p_user_id, p_band_id, p_plan, now(), p_transaction, p_subscription)
  ON CONFLICT (transaction_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payment_proved(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_payment_proved(uuid, uuid, text, text, text) TO service_role;

-- Why the caller can't pay now, before every other reason; null = nothing is in the way.
CREATE OR REPLACE FUNCTION public.bw_checkout_hold(p_band_id uuid, p_uid uuid, p_plan text)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH own AS (
    SELECT s.state, s.plan, s.band_id FROM public.bw_billing_states(p_uid, NULL) s
     WHERE public.bw_billing_here(s.sandbox, p_band_id)
       AND (s.band_id = p_band_id OR s.plan = 'bandleader' OR p_plan = 'bandleader'
            -- A store has one subscription per account: a second purchase there would start this one again, for its own band.
            OR s.source = public.bw_app_store_request()))
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM payment_waits w
       WHERE (w.proved_at IS NOT NULL OR w.created_at > now() - interval '1 day') AND public.bw_payment_open(w.id)
         AND (w.user_id = p_uid AND (w.band_id = p_band_id OR w.plan = 'bandleader' OR p_plan = 'bandleader')
              -- Another admin's: only a payment Paddle confirmed, and in this band's founding months never their Bandleader (280).
              OR w.proved_at IS NOT NULL AND p_plan = 'pro'
                 AND (w.plan = 'pro' AND w.band_id = p_band_id
                      OR w.plan = 'bandleader' AND public.bw_is_band_admin(p_band_id, w.user_id)
                         AND NOT public.bw_founding_window_open(p_band_id, now())))) THEN 'payment_arriving'
    WHEN EXISTS (SELECT 1 FROM own WHERE state IN ('card_refused', 'unpaid')) THEN 'payment_failed'
    WHEN EXISTS (SELECT 1 FROM own WHERE state = 'paused') THEN 'paused'
    WHEN EXISTS (SELECT 1 FROM own WHERE state = 'refunded') THEN 'refund_running'
    -- Theirs is paid for this band, also while another admin's holds it.
    WHEN p_plan = 'pro' AND EXISTS (SELECT 1 FROM own WHERE state IN ('active', 'cancelled') AND plan = 'pro' AND band_id = p_band_id) THEN 'already_paid'
    -- Another admin's: theirs comes back by itself when the card works, so a second one would be paid twice. Not while the
    -- founding months are open: the founding price would be gone before that one is given up.
    WHEN p_plan = 'pro' AND NOT public.bw_founding_window_open(p_band_id, now())
         AND EXISTS (SELECT 1 FROM public.bw_billing_states(NULL, p_band_id) s
                  WHERE s.state IN ('card_refused', 'unpaid') AND s.payer_user_id <> p_uid
                    AND public.bw_billing_here(s.sandbox, p_band_id)
                    AND public.bw_is_band_admin(p_band_id, s.payer_user_id)) THEN 'payment_failed_other'
  END;
$$;
REVOKE ALL ON FUNCTION public.bw_checkout_hold(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- Another admin's Pro for this band is stopped and not over: it can charge them again after this purchase. Read before buying.
CREATE OR REPLACE FUNCTION public.bw_other_plan_running(p_band_id uuid, p_uid uuid, p_plan text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT (p_plan = 'pro' OR public.bw_band_effective_plan(p_band_id, now()) = 'free')
     AND EXISTS (SELECT 1 FROM public.bw_billing_states(NULL, p_band_id) s
                  WHERE s.state IN ('card_refused', 'unpaid', 'paused', 'refunded') AND s.payer_user_id <> p_uid
                    AND public.bw_billing_here(s.sandbox, p_band_id) AND public.bw_is_band_admin(p_band_id, s.payer_user_id));
$$;
REVOKE ALL ON FUNCTION public.bw_other_plan_running(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- Somebody paid for this band with real money, once: a test subscription waits for it no more.
CREATE OR REPLACE FUNCTION public.bw_band_paid_for_real(p_band_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM billing_accounts a WHERE NOT a.sandbox
                    AND (a.band_id = p_band_id OR a.id = (SELECT bp.billing_account_id FROM band_plans bp WHERE bp.band_id = p_band_id)));
$$;
REVOKE ALL ON FUNCTION public.bw_band_paid_for_real(uuid) FROM PUBLIC, anon, authenticated;

-- The plan the band has now doesn't stop this purchase: it is a test one and this is not (or the other way round), or in
-- the founding months another admin's payment is failing.
CREATE OR REPLACE FUNCTION public.bw_band_plan_gives_way(p_band_id uuid, p_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE((
    SELECT NOT public.bw_billing_here(o.sandbox, p_band_id)
           OR (o.status = 'past_due' AND o.plan = 'pro' AND o.payer_user_id IS DISTINCT FROM p_uid AND public.bw_founding_window_open(p_band_id, now()))
      FROM band_plans bp JOIN billing_accounts o ON o.id = bp.billing_account_id
     WHERE bp.band_id = p_band_id), false);
$$;
REVOKE ALL ON FUNCTION public.bw_band_plan_gives_way(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The same when the payment arrives: a real one takes the band from a test one, never the other way round; in the founding
-- months one that works takes it from another admin's that is failing.
CREATE OR REPLACE FUNCTION public.bw_billing_gives_way(p_other_id uuid, p_sandbox boolean, p_status text, p_band_id uuid, p_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE((
    SELECT p_status IN ('active', 'trialing')
           AND ((o.sandbox AND NOT COALESCE(p_sandbox, false))
                OR (o.sandbox = COALESCE(p_sandbox, false) AND o.status = 'past_due' AND o.plan = 'pro' AND public.bw_founding_window_open(p_band_id, p_at)))
      FROM billing_accounts o WHERE o.id = p_other_id), false);
$$;
REVOKE ALL ON FUNCTION public.bw_billing_gives_way(uuid, boolean, text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- A refunded subscription goes on at Paddle: what Paddle says of it (a cancellation put on the calendar, a card changed)
-- never brings the plan back; a later period that is paid does.
CREATE OR REPLACE FUNCTION public.bw_refunded_status(p_account_id uuid, p_status text, p_event jsonb)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN p_status IN ('active', 'trialing', 'past_due', 'paused') AND EXISTS (
           SELECT 1 FROM billing_accounts a
            WHERE a.id = p_account_id AND a.refunded_until IS NOT NULL
              AND NOT (p_status IN ('active', 'trialing')
                       AND COALESCE(NULLIF(p_event ->> 'period_end', '')::timestamptz > a.refunded_until + interval '1 day', false)))
         THEN 'ended' ELSE p_status END;
$$;
REVOKE ALL ON FUNCTION public.bw_refunded_status(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

-- What an account keeps between its events: since when its payment fails, the store's grace, the refund; and the payment
-- the app was waiting for is here.
CREATE OR REPLACE FUNCTION public.bw_billing_note_account(p_account_id uuid, p_status text, p_at timestamptz, p_keep boolean, p_event jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE billing_accounts a
     SET past_due_since = CASE WHEN p_status IN ('active', 'trialing') THEN NULL
                               WHEN p_status = 'past_due' THEN COALESCE(CASE WHEN a.past_due_since > p_at - interval '60 days' OR p_keep THEN a.past_due_since END, p_at)
                               ELSE a.past_due_since END,
         grace_until = CASE WHEN p_status <> 'past_due' THEN NULL
                            WHEN p_keep THEN a.grace_until
                            ELSE NULLIF(p_event ->> 'grace_until', '')::timestamptz END,
         refunded_until = CASE WHEN p_status IN ('active', 'trialing', 'canceled') THEN NULL ELSE a.refunded_until END
   WHERE a.id = p_account_id;
  -- One subscription closes one payment: its own, or the last one nobody named.
  UPDATE payment_waits w SET settled_at = now(), subscription_id = a.provider_subscription_id
    FROM billing_accounts a
   WHERE a.id = p_account_id AND w.settled_at IS NULL
     AND (w.subscription_id = a.provider_subscription_id
          OR NOT EXISTS (SELECT 1 FROM payment_waits x WHERE x.subscription_id = a.provider_subscription_id)
             AND w.id = (SELECT x.id FROM payment_waits x
                          WHERE x.user_id = a.payer_user_id AND x.settled_at IS NULL AND public.bw_payment_account(x.id) = a.provider_subscription_id
                          ORDER BY x.created_at DESC LIMIT 1));
$$;
REVOKE ALL ON FUNCTION public.bw_billing_note_account(uuid, text, timestamptz, boolean, jsonb) FROM PUBLIC, anon, authenticated;

-- Two admins who both pay for one band: each is told, whose is in use and that the other isn't needed.
ALTER TABLE public.billing_accounts ADD COLUMN IF NOT EXISTS two_told timestamptz;
COMMENT ON COLUMN public.billing_accounts.two_told IS '347: the end of the period for which this one was told to be one too many.';

CREATE OR REPLACE FUNCTION public.bw_two_payers_text(p_key text, p_lang text, p_band text, p_at timestamptz)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT replace(replace(COALESCE(v.t ->> p_lang, v.t ->> 'en'), '{band}', COALESCE(p_band, 'BandWith')), '{date}',
                 COALESCE(to_char(p_at AT TIME ZONE 'America/New_York', CASE WHEN p_lang = 'de' THEN 'DD.MM.YYYY' WHEN p_lang IN ('it', 'es', 'fr', 'pt') THEN 'DD/MM/YYYY' ELSE 'Mon FMDD, YYYY' END), ''))
    FROM (SELECT (CASE p_key
      WHEN 'title' THEN '{"en":"{band}: Pro is paid twice","it":"{band}: Pro è pagato due volte","es":"{band}: Pro se paga dos veces","fr":"{band} : Pro est payé deux fois","de":"{band}: Pro wird doppelt bezahlt","pt":"{band}: o Pro está sendo pago duas vezes"}'
      WHEN 'behind' THEN '{"en":"Another admin’s subscription is the one in use. Yours isn’t needed and renews on {date}: cancel it in Plan, and the band keeps Pro.","it":"È in uso l’abbonamento di un altro admin. Il tuo non serve e si rinnova il {date}: disdicilo in Piano, la band resta con Pro.","es":"Se usa la suscripción de otro admin. La tuya no hace falta y se renueva el {date}: cancélala en Plan y la banda sigue con Pro.","fr":"C’est l’abonnement d’un autre admin qui est utilisé. Le tien ne sert pas et se renouvelle le {date} : résilie-le dans Formule, le groupe garde Pro.","de":"Genutzt wird das Abo eines anderen Admins. Deins ist nicht nötig und verlängert sich am {date}: Kündige es unter Tarif, die Band behält Pro.","pt":"A assinatura em uso é a de outro admin. A sua não é necessária e renova em {date}: cancele em Plano e a banda continua com o Pro."}'
      WHEN 'in_use' THEN '{"en":"Yours is the one in use. Another admin also pays for Pro on this band, and theirs isn’t needed: ask them to cancel it in Plan.","it":"È in uso il tuo abbonamento. Anche un altro admin paga Pro per questa band e il suo non serve: chiedigli di disdirlo in Piano.","es":"Se usa tu suscripción. Otro admin también paga Pro para esta banda y la suya no hace falta: pídele que la cancele en Plan.","fr":"C’est ton abonnement qui est utilisé. Un autre admin paie aussi Pro pour ce groupe et le sien ne sert pas : demande-lui de le résilier dans Formule.","de":"Genutzt wird dein Abo. Ein anderer Admin zahlt ebenfalls Pro für diese Band, und seins ist nicht nötig: Bitte ihn, es unter Tarif zu kündigen.","pt":"A assinatura em uso é a sua. Outro admin também paga o Pro para esta banda, e a dele não é necessária: peça que ele cancele em Plano."}'
    END)::jsonb AS t) v;
$$;
REVOKE ALL ON FUNCTION public.bw_two_payers_text(text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;

-- Every day: once for each period that is paid for nothing. Returns for how many subscriptions.
CREATE OR REPLACE FUNCTION public.bw_two_payers_notices()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_n integer := 0;
  r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM platform_switches s WHERE s.key = 'plans_enforced' AND s.enabled IS TRUE) THEN RETURN 0; END IF;
  FOR r IN
    SELECT a.id, a.band_id, a.payer_user_id AS behind, a.current_period_end AS renews, b.name,
           CASE WHEN public.bw_other_waits(a.band_id, o.payer_user_id) THEN o.payer_user_id END AS in_use
      FROM billing_accounts a JOIN band_plans bp ON bp.band_id = a.band_id JOIN billing_accounts o ON o.id = bp.billing_account_id JOIN bands b ON b.id = a.band_id
      JOIN LATERAL public.bw_billing_states(a.payer_user_id, NULL) s ON s.account_id = a.id AND s.state = 'active'
     WHERE a.plan = 'pro' AND NOT a.sandbox AND NOT o.sandbox AND a.current_period_end IS NOT NULL
       AND a.two_told IS DISTINCT FROM a.current_period_end AND public.bw_other_pays(a.band_id, a.payer_user_id)
  LOOP
    INSERT INTO notifications (user_id, band_id, type, title, body, data)
    SELECT p.id, r.band_id, 'system', public.bw_two_payers_text('title', l.lang, r.name, r.renews), public.bw_two_payers_text(w.key, l.lang, r.name, r.renews),
           jsonb_build_object('kind', 'two_payers', 'yours', w.key)
      FROM (VALUES (r.behind, 'behind'), (r.in_use, 'in_use')) w(uid, key)
      JOIN profiles p ON p.id = w.uid
      CROSS JOIN LATERAL (SELECT COALESCE(NULLIF(lower(left(btrim(p.preferred_language), 2)), ''), 'en') AS lang) l;
    UPDATE billing_accounts SET two_told = r.renews WHERE id = r.id;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_two_payers_notices() FROM PUBLIC, anon, authenticated;

-- 3 · What went wrong, told ----------------------------------------------------
-- The default is there only while the column is made: the rows of today count as told.
ALTER TABLE public.billing_events ADD COLUMN IF NOT EXISTS alerted_at timestamptz DEFAULT now();
ALTER TABLE public.billing_events ALTER COLUMN alerted_at DROP DEFAULT;
ALTER TABLE public.billing_events ADD COLUMN IF NOT EXISTS settled_at timestamptz DEFAULT now();
ALTER TABLE public.billing_events ALTER COLUMN settled_at DROP DEFAULT;
ALTER TABLE public.billing_events ADD COLUMN IF NOT EXISTS settled_note text;
CREATE INDEX IF NOT EXISTS billing_events_open_idx ON public.billing_events (received_at) WHERE error IS NOT NULL AND settled_at IS NULL;

-- A payment function that answers with an error: how many times that day.
CREATE TABLE IF NOT EXISTS public.billing_troubles (
  what text NOT NULL CHECK (char_length(what) <= 80),
  day date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York')::date),
  n integer NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  alerted_at timestamptz,
  PRIMARY KEY (what, day)
);
ALTER TABLE public.billing_troubles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_troubles FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.billing_troubles TO service_role;

-- One row per email: what is in it, and whether it went out.
CREATE TABLE IF NOT EXISTS public.billing_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('new', 'nightly')),
  created_at timestamptz NOT NULL DEFAULT now(),
  items jsonb NOT NULL,
  email_tries integer NOT NULL DEFAULT 0,
  email_tried_at timestamptz,
  emailed_at timestamptz
);
ALTER TABLE public.billing_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.billing_alerts TO service_role;

CREATE OR REPLACE FUNCTION public.bw_billing_trouble(p_what text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  INSERT INTO billing_troubles AS t (what) VALUES (left(p_what, 80))
  ON CONFLICT (what, day) DO UPDATE SET n = t.n + 1, last_at = now() WHERE t.n < 100; -- a flood writes no more
$$;
REVOKE ALL ON FUNCTION public.bw_billing_trouble(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_billing_trouble(text) TO service_role;

-- One problem of one subscription, however many events carry it: what groups them. Notes that only leave a trace don't count
-- next to one that asks for something; an event with no subscription stands alone.
CREATE OR REPLACE FUNCTION public.bw_billing_problem(p_provider text, p_event_id text, p_payload jsonb, p_error text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT concat_ws(':', p_provider, COALESCE(NULLIF(p_payload ->> 'subscription_id', ''), p_event_id),
           COALESCE((SELECT string_agg(x, ',' ORDER BY x) FROM unnest(string_to_array(p_error, ',')) x
                      WHERE x <> ALL (ARRAY['transfer_matched', 'band_moved', 'sku_mismatch'])), p_error));
$$;
REVOKE ALL ON FUNCTION public.bw_billing_problem(text, text, jsonb, text) FROM PUBLIC, anon, authenticated;

-- Every five minutes: what is new goes in one email, each thing once; an email that didn't go out is tried again.
CREATE OR REPLACE FUNCTION public.bw_billing_alerts()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_items jsonb := '[]'::jsonb;
  v_part jsonb;
  r record;
BEGIN
  UPDATE payment_waits w SET settled_at = now(), subscription_id = y.sub
    FROM (SELECT DISTINCT ON (q.sub) q.id, q.sub
            FROM (SELECT x.id, x.created_at, public.bw_payment_account(x.id) AS sub FROM payment_waits x WHERE x.settled_at IS NULL) q
           WHERE q.sub IS NOT NULL ORDER BY q.sub, q.created_at DESC) y
   WHERE w.id = y.id;

  -- Dealt with already: the same problem again asks nothing more, unless a later period was paid with it.
  UPDATE billing_events e SET alerted_at = now(), settled_at = now(), settled_note = 'as before'
   WHERE e.alerted_at IS NULL AND e.settled_at IS NULL AND e.error IS NOT NULL AND e.error <> 'stale'
     AND EXISTS (
       SELECT 1 FROM billing_events o
        WHERE o.settled_at IS NOT NULL AND o.error IS NOT NULL
          AND public.bw_billing_problem(o.provider, o.event_id, o.payload, o.error) = public.bw_billing_problem(e.provider, e.event_id, e.payload, e.error)
          AND (o.payload ->> 'period_end' IS NOT DISTINCT FROM e.payload ->> 'period_end'
               OR string_to_array(e.error, ',') <@ ARRAY['founder_price_without_founder_status', 'founding_not_moved', 'customer_of_other_payer',
                                                         'multiple_items', 'transfer_matched', 'band_moved', 'sku_mismatch']));
  -- Told already and still open: the evening list has it.
  UPDATE billing_events e SET alerted_at = now()
   WHERE e.alerted_at IS NULL AND e.settled_at IS NULL AND e.error IS NOT NULL AND e.error <> 'stale'
     AND EXISTS (
       SELECT 1 FROM billing_events o
        WHERE o.alerted_at IS NOT NULL AND o.settled_at IS NULL AND o.error IS NOT NULL
          AND public.bw_billing_problem(o.provider, o.event_id, o.payload, o.error) = public.bw_billing_problem(e.provider, e.event_id, e.payload, e.error));

  WITH e AS (
    UPDATE billing_events SET alerted_at = now()
     WHERE alerted_at IS NULL AND settled_at IS NULL AND error IS NOT NULL AND error <> 'stale'
     RETURNING *),
  one AS (
    SELECT DISTINCT ON (public.bw_billing_problem(e.provider, e.event_id, e.payload, e.error)) e.* FROM e
     ORDER BY public.bw_billing_problem(e.provider, e.event_id, e.payload, e.error), e.received_at, e.occurred_at)
  SELECT jsonb_agg(jsonb_build_object('what', 'event', 'provider', e.provider, 'event_id', e.event_id, 'type', e.type, 'error', e.error,
                                      'at', e.received_at, 'band_id', e.payload ->> 'band_id', 'payer_id', e.payload ->> 'payer_user_id',
                                      'subscription_id', e.payload ->> 'subscription_id', 'sandbox', e.sandbox) ORDER BY e.received_at, e.occurred_at)
    INTO v_part FROM one e;
  v_items := v_items || COALESCE(v_part, '[]'::jsonb);

  WITH w AS (
    UPDATE payment_waits SET alerted_at = now()
     WHERE alerted_at IS NULL AND settled_at IS NULL AND created_at < now() - interval '15 minutes'
     RETURNING *)
  SELECT jsonb_agg(jsonb_build_object('what', 'not_arrived', 'at', w.created_at, 'plan', w.plan, 'band_id', w.band_id, 'payer_id', w.user_id, 'transaction_id', w.transaction_id, 'proved', w.proved_at IS NOT NULL) ORDER BY w.created_at)
    INTO v_part FROM w;
  v_items := v_items || COALESCE(v_part, '[]'::jsonb);

  WITH t AS (
    UPDATE billing_troubles SET alerted_at = now() WHERE alerted_at IS NULL AND (n >= 3 OR what LIKE 'PADDLE%') RETURNING *)
  SELECT jsonb_agg(jsonb_build_object('what', 'trouble', 'error', t.what, 'n', t.n, 'at', t.first_at) ORDER BY t.first_at)
    INTO v_part FROM t;
  v_items := v_items || COALESCE(v_part, '[]'::jsonb);

  IF jsonb_array_length(v_items) > 0 THEN
    INSERT INTO billing_alerts (kind, items) VALUES ('new', v_items);
  END IF;

  IF to_regprocedure('public.bw_dispatch_email(text, jsonb)') IS NOT NULL THEN
    FOR r IN SELECT a.id FROM billing_alerts a
              WHERE a.emailed_at IS NULL AND a.created_at > now() - interval '7 days'
                AND (a.email_tried_at IS NULL
                     OR a.email_tried_at < now() - CASE WHEN a.email_tries < 12 THEN interval '4 minutes' ELSE interval '6 hours' END)
              ORDER BY a.created_at LIMIT 20 FOR UPDATE SKIP LOCKED
    LOOP
      UPDATE billing_alerts SET email_tries = email_tries + 1, email_tried_at = now() WHERE id = r.id;
      PERFORM public.bw_dispatch_email('billing_alert', jsonb_build_object('alertId', r.id));
    END LOOP;
  END IF;

  DELETE FROM payment_waits WHERE created_at < now() - interval '90 days' AND (settled_at IS NOT NULL OR proved_at IS NULL);
  DELETE FROM billing_troubles WHERE day < current_date - 90;
  RETURN jsonb_array_length(v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_alerts() FROM PUBLIC, anon, authenticated;

-- Told already and still open, one line a problem. Not what only leaves a trace: a refund carried out, a purchase that
-- followed its payer, our own backstop, a test purchase. A refunded subscription that still runs is read from the
-- subscription itself, so it stays until it is over. A payment nobody confirmed leaves after a day.
CREATE OR REPLACE FUNCTION public.bw_billing_open_items()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(jsonb_agg(x.item ORDER BY x.at), '[]'::jsonb) FROM (
    SELECT e.received_at AS at, jsonb_build_object('what', 'event', 'provider', e.provider, 'event_id', e.event_id, 'type', e.type, 'error', e.error,
             'at', e.received_at, 'band_id', e.payload ->> 'band_id', 'payer_id', e.payload ->> 'payer_user_id',
             'subscription_id', e.payload ->> 'subscription_id', 'sandbox', e.sandbox) AS item
      FROM (SELECT DISTINCT ON (public.bw_billing_problem(o.provider, o.event_id, o.payload, o.error)) o.* FROM billing_events o
             WHERE o.error IS NOT NULL AND o.settled_at IS NULL AND NOT o.sandbox
               AND NOT string_to_array(o.error, ',') <@ ARRAY['stale', 'refunded', 'refunded_running', 'transfer_matched', 'band_moved', 'period_end_backstop', 'sandbox_not_listed']
             ORDER BY public.bw_billing_problem(o.provider, o.event_id, o.payload, o.error), o.received_at, o.occurred_at) e
    UNION ALL
    SELECT COALESCE(v.received_at, a.updated_at), jsonb_build_object('what', 'event', 'provider', a.provider, 'event_id', v.event_id, 'type', COALESCE(v.type, 'refund'),
             'error', 'refunded_running', 'at', COALESCE(v.received_at, a.updated_at), 'band_id', a.band_id, 'payer_id', a.payer_user_id,
             'subscription_id', a.provider_subscription_id, 'sandbox', false)
      FROM billing_accounts a
      LEFT JOIN LATERAL (SELECT r.event_id, r.type, r.received_at FROM billing_events r
                          WHERE r.provider = a.provider AND r.payload ->> 'kind' = 'refund' AND r.payload ->> 'subscription_id' = a.provider_subscription_id
                          ORDER BY r.received_at DESC LIMIT 1) v ON true
     WHERE a.status = 'ended' AND a.refunded_until IS NOT NULL AND a.cancel_at IS NULL AND NOT a.sandbox
    UNION ALL
    SELECT w.created_at, jsonb_build_object('what', 'not_arrived', 'at', w.created_at, 'plan', w.plan, 'band_id', w.band_id, 'payer_id', w.user_id, 'transaction_id', w.transaction_id, 'proved', w.proved_at IS NOT NULL)
      FROM payment_waits w
     WHERE w.created_at < now() - interval '15 minutes' AND public.bw_payment_open(w.id)
       AND (w.proved_at IS NOT NULL OR w.created_at > now() - interval '1 day')) x;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_open_items() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_billing_alerts_nightly()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_items jsonb := public.bw_billing_open_items();
BEGIN
  IF jsonb_array_length(v_items) > 0
     AND NOT EXISTS (SELECT 1 FROM billing_alerts a WHERE a.kind = 'nightly' AND a.created_at > now() - interval '20 hours') THEN
    INSERT INTO billing_alerts (kind, items) VALUES ('nightly', v_items);
  END IF;
  RETURN jsonb_array_length(v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_alerts_nightly() FROM PUBLIC, anon, authenticated;

-- By the owner, once dealt with: SELECT bw_billing_settle('paddle', 'evt_…', 'refunded by hand');
-- every event of the same problem closes with it;
-- for a payment that never came, its transaction with 'wait' (or the payer's id: all of theirs).
CREATE OR REPLACE FUNCTION public.bw_billing_settle(p_provider text, p_event_id text, p_note text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF p_provider = 'wait' THEN
    UPDATE payment_waits SET settled_at = now() WHERE p_event_id IN (user_id::text, transaction_id) AND settled_at IS NULL;
  ELSE
    UPDATE billing_events e SET settled_at = now(), alerted_at = COALESCE(e.alerted_at, now()), settled_note = p_note
      FROM billing_events o
     WHERE o.provider = p_provider AND o.event_id = p_event_id AND e.settled_at IS NULL AND e.error IS NOT NULL
       AND public.bw_billing_problem(e.provider, e.event_id, e.payload, e.error) = public.bw_billing_problem(o.provider, o.event_id, o.payload, o.error);
  END IF;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_settle(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_billing_settle(text, text, text) TO service_role;

DO $c$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING '347: pg_cron is missing, the payment alerts are not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule(j) FROM unnest(ARRAY['bw-billing-alerts', 'bw-billing-alerts-nightly', 'bw-two-payers']) j
   WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = j);
  PERFORM cron.schedule('bw-billing-alerts', '*/5 * * * *', 'SELECT public.bw_billing_alerts()');
  -- 8 PM in New York (9 PM in summer); the email leaves with the next five minutes.
  PERFORM cron.schedule('bw-billing-alerts-nightly', '2 1 * * *', 'SELECT public.bw_billing_alerts_nightly()');
  -- 10:20 AM in New York (11:20 in summer): news about money comes by day.
  PERFORM cron.schedule('bw-two-payers', '20 15 * * *', 'SELECT public.bw_two_payers_notices()');
END
$c$;

-- 5 · Would this send count? ----------------------------------------------------
-- Null for whoever isn't an admin of its band, and for a rider.
CREATE OR REPLACE FUNCTION public.bw_send_counts(p_quote_id uuid DEFAULT NULL, p_contract_id uuid DEFAULT NULL, p_event_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT NOT public.bw_client_engagement_sent(d.band_id, d.engagement)
    FROM (SELECT q.band_id, public.bw_client_engagement_of_quote(q.id) AS engagement FROM quotes q WHERE q.id = p_quote_id
          UNION ALL
          SELECT c.band_id, COALESCE(c.event_id::text, 'contract:' || c.id::text) FROM contracts c
           WHERE c.id = p_contract_id AND COALESCE(c.type, 'contract') <> 'rider'
          UNION ALL -- a quote not saved yet, for a gig that is there
          SELECT e.band_id, e.id::text FROM events e WHERE e.id = p_event_id) d
   WHERE public.bw_is_band_admin(d.band_id, auth.uid())
   LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.bw_send_counts(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_send_counts(uuid, uuid, uuid) TO authenticated;

-- 6 · The lines in the live functions ------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_347_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  ('public.bw_band_entitlements(uuid)',
   $w$    'source', CASE WHEN v_admin THEN v_row.source END,
    'status', CASE WHEN v_admin THEN v_row.status END,
$w$,
   $n$    'source', CASE WHEN v_admin OR v_payer = auth.uid() THEN v_row.source END, -- 347: who pays, too
    'status', CASE WHEN v_admin OR v_payer = auth.uid() THEN v_row.status END,
    'billing', public.bw_payer_billing(p_band_id, auth.uid()), -- 347: the payer's own; null for the others
    'refused_until', CASE WHEN v_admin THEN (SELECT CASE WHEN a.provider = 'paddle' OR a.grace_until IS NOT NULL THEN public.bw_refused_until(a.id) END
       FROM billing_accounts a WHERE a.id = v_row.billing_account_id AND v_row.status = 'past_due') END, -- 347: the last day of a plan whose payment failed
    'payment_settled_at', (SELECT max(w.settled_at) FROM payment_waits w WHERE w.user_id = auth.uid() AND w.band_id = p_band_id), -- 347: the caller's payment isn't waited for any more
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$  v_switch := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false);
$w$,
   $n$  -- 347: never two by accident. With the band's plan already on, a payment that never came is not on its way to it.
  v_reason := COALESCE(NULLIF(public.bw_checkout_hold(p_band_id, v_uid, p_plan), CASE WHEN v_reason = 'already_paid' THEN 'payment_arriving' END), v_reason);
  v_switch := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false);
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$    'plan', p_plan,
$w$,
   $n$    'plan', p_plan,
    'other_running', public.bw_other_plan_running(p_band_id, v_uid, p_plan), -- 347: another admin's can charge them again
    'payment_late', v_reason IS NOT DISTINCT FROM 'payment_arriving' AND EXISTS (
      SELECT 1 FROM payment_waits w WHERE (w.user_id = v_uid OR w.band_id = p_band_id AND w.proved_at IS NOT NULL)
         AND w.created_at < now() - interval '15 minutes' AND public.bw_payment_open(w.id)),
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$       WHERE a.payer_user_id = v_uid AND a.plan = 'pro' AND a.provider IN ('paddle', 'google')
$w$,
   $n$       WHERE a.payer_user_id = v_uid AND a.plan = 'pro' AND public.bw_billing_here(a.sandbox, p_band_id)
         AND (a.provider IN ('paddle', 'google') OR NOT public.bw_ios_app_request()) -- 347: only Apple upgrades Apple's
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$       WHERE a.payer_user_id = v_uid AND a.plan = 'bandleader' AND a.status IN ('active', 'trialing', 'past_due')
$w$,
   $n$       WHERE a.payer_user_id = v_uid AND a.plan = 'bandleader' AND public.bw_billing_here(a.sandbox, p_band_id) /* 347 */ AND a.status IN ('active', 'trialing', 'past_due')
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$       WHERE bp.band_id = p_band_id AND bp.source IN ('paddle', 'apple', 'google')
$w$,
   $n$       WHERE bp.band_id = p_band_id AND bp.source IN ('paddle', 'apple', 'google') AND NOT public.bw_band_plan_gives_way(p_band_id, v_uid) -- 347
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$              OR o.payer_user_id = v_uid
$w$,
   $n$              OR o.payer_user_id = v_uid OR NOT public.bw_billing_here(o.sandbox, p_band_id) -- 347
$n$),
  -- One failed payment has one first day, and the store's own last day where it has one.
  ('public.bw_band_effective_plan(uuid,timestamp with time zone)',
   $w$      -- 241 (R7): whatever the last webhook said, a subscription past its end is over.
$w$,
   $n$      -- 347: the store keeps a refused payment's plan to its own day.
      WHEN bp.status = 'past_due' AND a.grace_until IS NOT NULL AND a.cancel_at IS NULL THEN CASE WHEN a.grace_until > p_at THEN bp.plan ELSE 'free' END
      -- 241 (R7): whatever the last webhook said, a subscription past its end is over.
$n$),
  ('public.bw_billing_reconcile()',
   $w$       AND public.bw_billing_account_over(a.cancel_at, a.current_period_end, v_days, now())
$w$,
   $n$       AND public.bw_billing_account_over(a.cancel_at, GREATEST(a.current_period_end, a.grace_until), v_days, now()) -- 347
$n$),
  ('public.bw_billing_attach_waiting(uuid)',
   $w$     AND NOT public.bw_billing_account_over(a.cancel_at, a.current_period_end, v_days, now())
$w$,
   $n$     AND NOT public.bw_billing_account_over(a.cancel_at, GREATEST(a.current_period_end, a.grace_until), v_days, now())
     AND (a.status <> 'past_due' OR COALESCE(public.bw_refused_until(a.id), 'infinity') > now()) -- 347: its days of grace are over
$n$),
  ('public.bw_billing_attach_waiting(uuid)',
   $w$     AND public.bw_is_band_admin(p_band_id, a.payer_user_id)
$w$,
   $n$     AND public.bw_is_band_admin(p_band_id, a.payer_user_id)
     AND NOT (a.sandbox AND public.bw_band_paid_for_real(p_band_id)) -- 347: a test one is never what a real one leaves
$n$),
  ('public.bw_billing_attach_waiting(uuid)',
   $w$   ORDER BY a.created_at, a.id
$w$,
   $n$   ORDER BY a.sandbox, a.created_at, a.id -- 347: a real one first
$n$),
  ('public.bw_billing_attach_waiting(uuid)',
   $w$w.status, CASE WHEN w.status = 'past_due' THEN now() END, now())$w$,
   $n$w.status, CASE WHEN w.status = 'past_due' THEN COALESCE(w.past_due_since, now()) END, now())$n$),
  ('public.bw_bandleader_sync(uuid)',
   $w$THEN COALESCE(bp.past_due_since, now()) END$w$,
   $n$THEN COALESCE(bp.past_due_since, a.past_due_since, now()) END$n$),
  ('public.bw_bandleader_sync(uuid)',
   $w$            CASE WHEN a.status = 'past_due' THEN now() END, NULL, NULL, NULL, now())$w$,
   $n$            CASE WHEN a.status = 'past_due' THEN COALESCE(a.past_due_since, now()) END, NULL, NULL, NULL, now())$n$),
  ('public.bw_bandleader_sync(uuid)',
   $w$            AND (o.payer_user_id = a.payer_user_id OR public.bw_band_effective_plan(b.id, now()) = 'free')))$w$,
   $n$            -- 347: a test one never takes a real one's band
            AND ((o.payer_user_id = a.payer_user_id AND (o.sandbox OR NOT a.sandbox)) OR (o.sandbox AND NOT a.sandbox)
                 OR (public.bw_band_effective_plan(b.id, now()) = 'free' AND NOT (a.sandbox AND public.bw_band_paid_for_real(b.id))))))$n$),
  ('public.bw_billing_apply(text,jsonb,boolean)',
   $w$       SET status = 'ended', last_event_at = GREATEST(COALESCE(last_event_at, v_at), v_at), updated_at = now()
     WHERE id = a.id;
$w$,
   $n$       SET status = 'ended', last_event_at = GREATEST(COALESCE(last_event_at, v_at), v_at), updated_at = now(),
           -- 347: Paddle gives the money back and keeps the subscription, unless it is over: a cancellation can be taken back.
           refunded_until = CASE WHEN p_provider = 'paddle' AND a.status <> 'canceled' THEN COALESCE(a.refunded_until, a.current_period_end, now()) END
     WHERE id = a.id;
$n$),
  ('public.bw_billing_apply(text,jsonb,boolean)',
   $w$error = 'refunded' WHERE$w$,
   $n$error = CASE WHEN EXISTS (SELECT 1 FROM billing_accounts x WHERE x.id = a.id AND x.refunded_until IS NOT NULL AND x.cancel_at IS NULL) THEN 'refunded_running' ELSE 'refunded' END WHERE$n$),
  ('public.bw_billing_apply(text,jsonb,boolean)',
   $w$    v_status := a.status;
  END IF;
$w$,
   $n$    v_status := a.status;
  END IF;
  v_status := public.bw_refunded_status(a.id, v_status, p_event); -- 347
$n$),
  ('public.bw_billing_apply(text,jsonb,boolean)',
   $w$  IF prod.plan = 'pro' THEN
    -- 243 (F4, F13)$w$,
   $n$  PERFORM public.bw_billing_note_account(v_acct, v_status, v_at, v_keep, p_event); -- 347
  IF prod.plan = 'pro' THEN
    -- 243 (F4, F13)$n$),
  ('public.bw_billing_apply(text,jsonb,boolean)',
   $w$    IF other.id IS NOT NULL AND other.status IN ('active', 'trialing', 'past_due')
$w$,
   $n$    IF COALESCE(p_sandbox, false) AND bp.billing_account_id IS DISTINCT FROM v_acct AND public.bw_band_paid_for_real(v_band) /* 347 */
       OR other.id IS NOT NULL AND other.status IN ('active', 'trialing', 'past_due')
       AND NOT public.bw_billing_gives_way(other.id, p_sandbox, v_status, v_band, v_at) -- 347
$n$),
  ('public.bw_billing_apply(text,jsonb,boolean)',
   $w$v_status, CASE WHEN v_status = 'past_due' THEN v_at END, now())$w$,
   $n$v_status, CASE WHEN v_status = 'past_due' THEN COALESCE((SELECT x.past_due_since FROM billing_accounts x WHERE x.id = v_acct), v_at) END, now())$n$),
  ('public.bw_plan_ending_notices()',
   $w$      public.bw_plan_ending_text('body.' || r.kind, $w$,
   $n$      public.bw_plan_ending_text('body.' || CASE WHEN r.kind = 'grant' AND public.bw_founding_grant_open((SELECT g.grant_reason FROM public.band_plans g WHERE g.band_id = r.band_id), r.band_id, now()) THEN 'founding' ELSE r.kind END /* 347 */, $n$),
  ('public.bw_plan_ending_text(text,text,text,date)',
   $w$    WHEN 'body.trial' THEN $w$,
   $n$    WHEN 'body.founding' THEN '{"en":"Pro is free until {date}. Choose a plan by then and the founding price stays for as long as the plan is active.","it":"Pro è gratis fino al {date}. Scegli un piano entro quella data e il prezzo fondatori resta finché il piano è attivo.","es":"Pro es gratis hasta el {date}. Elige un plan a más tardar ese día y el precio fundador se mantiene mientras el plan esté activo.","fr":"Pro est gratuit jusqu’au {date}. Choisis une formule d’ici là et le prix fondateur reste tant que la formule est active.","de":"Pro ist bis {date} kostenlos. Wähle bis dahin einen Tarif, und der Gründerpreis bleibt, solange der Tarif aktiv ist.","pt":"O Pro é grátis até {date}. Escolha um plano até lá e o preço de fundador se mantém enquanto o plano estiver ativo."}'
    WHEN 'body.trial' THEN $n$),
  ('public.bw_plan_ending_text(text,text,text,date)',
   $w$to_char(p_date, 'FMDD Mon YYYY')$w$,
   $n$to_char(p_date, 'Mon FMDD, YYYY')$n$)
$l$;
REVOKE ALL ON FUNCTION public.bw_347_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_347_lines() LOOP
    IF to_regprocedure(r.fn) IS NULL THEN RAISE EXCEPTION '347 needs 164, 241, 280, 311, 313 and 315 first: no %', r.fn; END IF;
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '347: % is not as 164, 241, 280, 311, 313, 315 or 325 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
