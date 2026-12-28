-- ============================================================================
-- 347: who pays always knows where they stand, nobody pays twice, and a payment that goes wrong is told
-- ----------------------------------------------------------------------------
-- 1. The payer. `bw_band_entitlements` gives the plan's source and status to who pays also when they are not an admin
--    any more (they could neither see nor manage it), and one key more, `billing`, to the payer only: their own
--    subscription for this band {plan, source, state, until, renews_at, holds}. State:
--      active         renews on renews_at
--      cancelled      runs to `until`, then ends
--      card_refused   the last payment failed; the plan stays to `until` (plan_settings.grace_days, as 241 reads it)
--      unpaid         that day is over, and the web or the store may still charge the card (60 days at most)
--      paused         at the store
--    `bw_my_subscriptions` gives the caller's own ones across bands, also of a band they left (deleting an account,
--    the card on Home).
-- 2. Never two by accident. `bw_checkout_offer` answers four more reasons before any other (`bw_checkout_hold`):
--      payment_arriving       a payment was just made and its plan is not on yet (payment_waits, below)
--      payment_failed         the caller's own subscription for this band has a refused card: the card, not a new one
--      payment_failed_other   the same, of another admin of the band
--      paused                 the caller's own, paused at the store
--    and Bandleader waits also for a Pro bought in the App Store, unless who asks is the iPhone or iPad app (only
--    there the store upgrades it): bought on the web or on Play it would be a second subscription.
--    payment_waits: one row per payment just made, written by the app (`bw_payment_sent`) when the web or the store
--    says it is done, settled when the subscription arrives. It holds for a day.
-- 3. Told in time. Every row of billing_events with an error ('stale' apart), every payment that isn't here after 15
--    minutes, and a payment function that answers with the same error three times in a day go in an email to the owner
--    within 5 minutes (send-email's `billing_alert`), each once; every evening, what is still open. Ids only: no name,
--    no address, no amount. The address is the function's own setting. Closed by `bw_billing_settle`.
--    What was there before this migration counts as told.
-- 4. The notice before the free months end (164) says to a founding band what it can still keep, and writes an English
--    date the American way.
--
-- 5. Before a send (G11): `bw_send_counts` says whether this quote, contract or gig would be a new client event of the month,
--    by the rule that counts it (217), so the sheet can say it before and not after.
--
-- It turns nothing on: no switch, no plan, no price, no limit. An app from before reads neither the new key nor the new
-- reasons, and shows its general sentence.
--
-- Additive: three tables, two columns on billing_events, new functions, two jobs, and lines in four functions (as 344).
-- Needs 164, 217, 224, 241, 280, 311, 313 and 325. Run 164, 311, 313 or 325 again: run 347 again.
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
--     PERFORM cron.unschedule(j) FROM unnest(ARRAY['bw-billing-alerts', 'bw-billing-alerts-nightly']) j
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
-- DROP FUNCTION IF EXISTS public.bw_payer_billing(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_billing_states(uuid, uuid);
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1 · Where a subscription stands ----------------------------------------------
-- Those of one payer, or those bought for one band. Not a door for the app: what calls it says whose.
CREATE OR REPLACE FUNCTION public.bw_billing_states(p_uid uuid, p_band_id uuid)
RETURNS TABLE (account_id uuid, payer_user_id uuid, band_id uuid, plan text, source text, state text,
               until timestamptz, renews_at timestamptz, sandbox boolean, created_at timestamptz)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT a.id, a.payer_user_id, a.band_id, a.plan, a.provider, s.state,
         CASE s.state WHEN 'cancelled' THEN a.cancel_at
                      WHEN 'card_refused' THEN d.last
                      WHEN 'unpaid' THEN CASE WHEN a.status = 'ended' THEN e.at ELSE d.last END END,
         CASE WHEN s.state = 'active' THEN a.current_period_end END,
         a.sandbox, a.created_at
    FROM billing_accounts a
    LEFT JOIN LATERAL (
      SELECT (p.value #>> '{}')::double precision AS days FROM plan_settings p
       WHERE p.key = 'grace_days' AND jsonb_typeof(p.value) = 'number') g ON true
    -- The day the resolver (241) lets a refused card's plan go: the first of its three ends.
    CROSS JOIN LATERAL (
      SELECT x.since, LEAST(x.since + g.days * interval '1 day', a.cancel_at + interval '1 day',
                            a.current_period_end + GREATEST(COALESCE(g.days, 0), 1) * interval '1 day') AS last
        FROM (SELECT COALESCE((SELECT min(b.past_due_since) FROM band_plans b WHERE b.billing_account_id = a.id),
                              a.last_event_at, a.updated_at) AS since) x) d
    -- The last word on one that is over: ended for a payment that failed, by the store or by our own backstop (241).
    LEFT JOIN LATERAL (
      SELECT v.occurred_at AS at,
             COALESCE(v.payload ->> 'end_reason' = 'BILLING_ERROR' OR v.payload ->> 'status_was' = 'past_due', false) AS refused
        FROM billing_events v
       WHERE a.status = 'ended' AND v.provider = a.provider AND v.payload ->> 'subscription_id' = a.provider_subscription_id
         AND (v.payload ->> 'kind' IN ('subscription', 'refund') OR v.type = 'RECONCILE_ENDED')
         AND v.error IS DISTINCT FROM 'stale'
       ORDER BY v.occurred_at DESC, v.received_at DESC LIMIT 1) e ON true
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN a.status = 'paused' THEN 'paused'
        WHEN a.status = 'past_due' AND (d.last IS NULL OR d.last > now()) THEN 'card_refused'
        WHEN a.status = 'past_due' AND d.since > now() - interval '60 days' THEN 'unpaid'
        WHEN a.status = 'ended' AND e.refused AND e.at > now() - interval '60 days' THEN 'unpaid'
        WHEN a.status IN ('active', 'trialing') AND NOT public.bw_billing_account_over(a.cancel_at, a.current_period_end, g.days, now())
          THEN CASE WHEN a.cancel_at IS NOT NULL THEN 'cancelled' ELSE 'active' END
      END AS state) s
   WHERE (a.payer_user_id = p_uid OR a.band_id = p_band_id) AND s.state IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_states(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The caller's own subscription, as the band's Plan screen shows it; null for everybody else.
CREATE OR REPLACE FUNCTION public.bw_payer_billing(p_band_id uuid, p_uid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object('plan', s.plan, 'source', s.source, 'state', s.state, 'until', s.until, 'renews_at', s.renews_at,
                            -- false: this band has another plan now, theirs waits for it (244).
                            'holds', COALESCE(s.account_id = bp.billing_account_id, false))
    FROM public.bw_billing_states(p_uid, NULL) s
    LEFT JOIN band_plans bp ON bp.band_id = p_band_id AND (bp.covered_until IS NULL OR bp.covered_until > now())
   WHERE p_uid IS NOT NULL AND (s.account_id = bp.billing_account_id OR s.band_id = p_band_id)
   ORDER BY (s.account_id = bp.billing_account_id) DESC NULLS LAST, (s.state = 'active') DESC, s.created_at DESC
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
           'plan', s.plan, 'source', s.source, 'state', s.state, 'until', s.until, 'renews_at', s.renews_at,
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
  UNIQUE (user_id, band_id, plan)
);
CREATE INDEX IF NOT EXISTS payment_waits_band_idx ON public.payment_waits (band_id);
ALTER TABLE public.payment_waits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_waits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_waits TO service_role;
COMMENT ON TABLE public.payment_waits IS '347: a payment the web or a store said is done, until its subscription is here. Written by bw_payment_sent.';
DO $g$ BEGIN
  IF to_regprocedure('public.bw_guard_personal_bands()') IS NOT NULL THEN PERFORM public.bw_guard_personal_bands(); END IF;
END $g$;

-- True while that payment's subscription isn't here. Its first event can be here before the app says it is done.
CREATE OR REPLACE FUNCTION public.bw_payment_open(p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM payment_waits w
     WHERE w.id = p_id AND w.settled_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM billing_accounts a
          WHERE a.payer_user_id = w.user_id AND a.plan = w.plan AND (w.plan = 'bandleader' OR a.band_id = w.band_id)
            AND a.updated_at > w.created_at - interval '10 minutes'));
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
  -- Said again for the same payment (the app asked twice): its own time stays.
  INSERT INTO payment_waits AS w (user_id, band_id, plan) VALUES (auth.uid(), p_band_id, p_plan)
  ON CONFLICT (user_id, band_id, plan) DO UPDATE SET created_at = now(), alerted_at = NULL, settled_at = NULL
   WHERE w.created_at < now() - interval '1 day' OR NOT public.bw_payment_open(w.id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payment_sent(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_payment_sent(uuid, text) TO authenticated;

-- Why the caller can't pay now, before every other reason; null = nothing is in the way.
CREATE OR REPLACE FUNCTION public.bw_checkout_hold(p_band_id uuid, p_uid uuid, p_plan text)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM payment_waits w
       WHERE w.created_at > now() - interval '1 day' AND public.bw_payment_open(w.id)
         AND (w.user_id = p_uid AND (w.band_id = p_band_id OR w.plan = 'bandleader' OR p_plan = 'bandleader')
              OR w.band_id = p_band_id AND w.plan = 'pro' AND p_plan = 'pro')) THEN 'payment_arriving'
    WHEN EXISTS (SELECT 1 FROM public.bw_billing_states(p_uid, NULL) s
                  WHERE s.state IN ('card_refused', 'unpaid') AND (s.band_id = p_band_id OR s.plan = 'bandleader' OR p_plan = 'bandleader'))
      THEN 'payment_failed'
    WHEN EXISTS (SELECT 1 FROM public.bw_billing_states(p_uid, NULL) s
                  WHERE s.state = 'paused' AND (s.band_id = p_band_id OR s.plan = 'bandleader' OR p_plan = 'bandleader'))
      THEN 'paused'
    -- Another admin's: theirs comes back by itself when the card works, so a second one would be paid twice.
    WHEN p_plan = 'pro' AND EXISTS (SELECT 1 FROM public.bw_billing_states(NULL, p_band_id) s
                  WHERE s.state IN ('card_refused', 'unpaid') AND s.payer_user_id <> p_uid
                    AND public.bw_is_band_admin(p_band_id, s.payer_user_id)) THEN 'payment_failed_other'
  END;
$$;
REVOKE ALL ON FUNCTION public.bw_checkout_hold(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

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
  ON CONFLICT (what, day) DO UPDATE SET n = t.n + 1, last_at = now();
$$;
REVOKE ALL ON FUNCTION public.bw_billing_trouble(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_billing_trouble(text) TO service_role;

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
  UPDATE payment_waits w SET settled_at = now() WHERE w.settled_at IS NULL AND NOT public.bw_payment_open(w.id);

  WITH e AS (
    UPDATE billing_events SET alerted_at = now()
     WHERE alerted_at IS NULL AND settled_at IS NULL AND error IS NOT NULL AND error <> 'stale'
     RETURNING *)
  SELECT jsonb_agg(jsonb_build_object('what', 'event', 'provider', e.provider, 'event_id', e.event_id, 'type', e.type, 'error', e.error,
                                      'at', e.received_at, 'band_id', e.payload ->> 'band_id', 'payer_id', e.payload ->> 'payer_user_id',
                                      'subscription_id', e.payload ->> 'subscription_id', 'sandbox', e.sandbox) ORDER BY e.received_at)
    INTO v_part FROM e;
  v_items := v_items || COALESCE(v_part, '[]'::jsonb);

  WITH w AS (
    UPDATE payment_waits SET alerted_at = now()
     WHERE alerted_at IS NULL AND settled_at IS NULL AND created_at < now() - interval '15 minutes'
     RETURNING *)
  SELECT jsonb_agg(jsonb_build_object('what', 'not_arrived', 'at', w.created_at, 'plan', w.plan, 'band_id', w.band_id, 'payer_id', w.user_id) ORDER BY w.created_at)
    INTO v_part FROM w;
  v_items := v_items || COALESCE(v_part, '[]'::jsonb);

  WITH t AS (
    UPDATE billing_troubles SET alerted_at = now() WHERE alerted_at IS NULL AND n >= 3 RETURNING *)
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

  DELETE FROM payment_waits WHERE created_at < now() - interval '90 days';
  DELETE FROM billing_troubles WHERE day < current_date - 90;
  RETURN jsonb_array_length(v_items);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_billing_alerts() FROM PUBLIC, anon, authenticated;

-- Told already and still open. Not what only leaves a trace: a refund carried out, a purchase that followed its payer,
-- our own backstop, a test purchase.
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
      FROM billing_events e
     WHERE e.error IS NOT NULL AND e.settled_at IS NULL AND NOT e.sandbox
       AND NOT string_to_array(e.error, ',') <@ ARRAY['stale', 'refunded', 'transfer_matched', 'band_moved', 'period_end_backstop', 'sandbox_not_listed']
    UNION ALL
    SELECT w.created_at, jsonb_build_object('what', 'not_arrived', 'at', w.created_at, 'plan', w.plan, 'band_id', w.band_id, 'payer_id', w.user_id)
      FROM payment_waits w
     WHERE w.created_at < now() - interval '15 minutes' AND public.bw_payment_open(w.id)) x;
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
-- for a payment that never came, the payer's id with 'wait'.
CREATE OR REPLACE FUNCTION public.bw_billing_settle(p_provider text, p_event_id text, p_note text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF p_provider = 'wait' THEN
    UPDATE payment_waits SET settled_at = now() WHERE user_id::text = p_event_id AND settled_at IS NULL;
  ELSE
    UPDATE billing_events SET settled_at = now(), settled_note = p_note WHERE provider = p_provider AND event_id = p_event_id AND settled_at IS NULL;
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
  PERFORM cron.unschedule(j) FROM unnest(ARRAY['bw-billing-alerts', 'bw-billing-alerts-nightly']) j
   WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = j);
  PERFORM cron.schedule('bw-billing-alerts', '*/5 * * * *', 'SELECT public.bw_billing_alerts()');
  -- 8 PM in New York (9 PM in summer); the email leaves with the next five minutes.
  PERFORM cron.schedule('bw-billing-alerts-nightly', '2 1 * * *', 'SELECT public.bw_billing_alerts_nightly()');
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
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$  v_switch := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false);
$w$,
   $n$  v_reason := COALESCE(public.bw_checkout_hold(p_band_id, v_uid, p_plan), v_reason); -- 347: never two by accident
  v_switch := COALESCE((SELECT enabled FROM platform_switches WHERE key = 'plans_checkout'), false);
$n$),
  ('public.bw_checkout_offer(uuid,text)',
   $w$       WHERE a.payer_user_id = v_uid AND a.plan = 'pro' AND a.provider IN ('paddle', 'google')
$w$,
   $n$       WHERE a.payer_user_id = v_uid AND a.plan = 'pro'
         AND (a.provider IN ('paddle', 'google') OR NOT public.bw_ios_app_request()) -- 347: only Apple upgrades Apple's
$n$),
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
    IF to_regprocedure(r.fn) IS NULL THEN RAISE EXCEPTION '347 needs 164, 311 and 313 first: no %', r.fn; END IF;
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '347: % is not as 164, 311, 313 or 325 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
