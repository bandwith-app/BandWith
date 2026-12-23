-- Store and Paddle proofs for paid plans (feedback 12-20 #173): what the test
-- purchases on the owner's test band left in the database. Read only.
-- Run as the database owner after each step of docs/plans/store-proofs.md:
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/billing_proofs.sql
--
-- One row per provider and proof. A proof is "seen" once a sandbox event of
-- that kind was applied (a refused or waiting purchase, a stale event or a
-- band paid by another plan or still on an offer never counts). Names no
-- band or person: the test band is the one in plan_settings.billing_sandbox.
-- A purchase made in the App Store review window (311), by an account and for a
-- band that are not listed there, is not one of these proofs and is left out.
WITH listed AS (
  SELECT COALESCE((SELECT s.value -> 'band_ids' FROM public.plan_settings s WHERE s.key = 'billing_sandbox'), '[]'::jsonb) AS bands,
         COALESCE((SELECT s.value -> 'user_ids' FROM public.plan_settings s WHERE s.key = 'billing_sandbox'), '[]'::jsonb) AS users
),
ev AS (
  SELECT e.provider, e.event_id, e.type, e.error, e.processed_at, e.received_at,
         e.payload ->> 'kind' AS kind, e.payload ->> 'status' AS status, NULLIF(e.payload ->> 'cancel_at', '') AS cancel_at,
         e.payload ->> 'subscription_id' AS sub, NULLIF(e.payload ->> 'period_end', '')::timestamptz AS period_end
    FROM public.billing_events e
   CROSS JOIN listed l
   WHERE e.sandbox
     AND NOT EXISTS (
       SELECT 1 FROM public.billing_events x
        WHERE x.provider = e.provider AND x.sandbox AND x.payload ->> 'subscription_id' = e.payload ->> 'subscription_id'
          AND (x.payload ->> 'band_id' IS NOT NULL OR x.payload ->> 'payer_user_id' IS NOT NULL)
          AND NOT COALESCE(l.bands ? (x.payload ->> 'band_id'), false)
          AND NOT COALESCE(l.users ? (x.payload ->> 'payer_user_id'), false))
),
-- Applied: processed with no note, or only notes bw_billing_apply leaves on an
-- event it applied ('refunded' on a refund, 'transfer_matched' or 'band_moved'
-- on a restore, 'founding_not_moved'). Any other note is a refusal, a wait or a
-- defect to look at (sku_mismatch, customer_of_other_payer …: see notes) and
-- never counts.
ok AS (
  SELECT * FROM ev WHERE ev.processed_at IS NOT NULL
     AND string_to_array(COALESCE(ev.error, ''), ',') <@ ARRAY['', 'refunded', 'transfer_matched', 'band_moved', 'founding_not_moved']
),
proof(provider, step, seen) AS (
  SELECT p.provider, s.step,
         -- The web has nothing to restore: the subscription lives on the Paddle customer.
         CASE WHEN p.provider = 'paddle' AND s.step = '5 restore' THEN NULL ELSE CASE s.step
           WHEN '1 purchase' THEN EXISTS (
             SELECT 1 FROM ok WHERE ok.provider = p.provider AND ok.kind = 'subscription'
                AND ok.type IN ('subscription.created', 'INITIAL_PURCHASE'))
           -- Renewal: the same subscription seen again, active, with a later period end.
           WHEN '2 renewal' THEN EXISTS (
             SELECT 1 FROM ok a JOIN ok b ON b.provider = a.provider AND b.sub = a.sub
              WHERE a.provider = p.provider AND a.kind = 'subscription' AND b.kind = 'subscription'
                AND b.status = 'active' AND b.period_end > a.period_end)
           -- Cancel: auto-renew off (an end date set) or the subscription ended at its end.
           WHEN '3 cancel' THEN EXISTS (
             SELECT 1 FROM ok WHERE ok.provider = p.provider AND ok.kind = 'subscription'
                AND (ok.cancel_at IS NOT NULL OR ok.status IN ('canceled', 'ended')))
           -- Refund: Paddle's full refund; a store refund is RevenueCat's CANCELLATION by customer support.
           WHEN '4 refund' THEN EXISTS (
             SELECT 1 FROM ok WHERE ok.provider = p.provider
                AND (ok.kind = 'refund' OR (ok.type = 'CANCELLATION' AND ok.status = 'ended')))
           -- Restore: a subscription the TRANSFER moved, applied (its id is the transfer's plus the subscription's).
           WHEN '5 restore' THEN EXISTS (
             SELECT 1 FROM ok WHERE ok.provider = p.provider AND ok.type = 'TRANSFER'
                AND ok.kind = 'subscription' AND ok.event_id LIKE '%:%')
         END END
    FROM (VALUES ('paddle'), ('apple'), ('google')) AS p(provider)
   CROSS JOIN (VALUES ('1 purchase'), ('2 renewal'), ('3 cancel'), ('4 refund'), ('5 restore')) AS s(step)
)
SELECT proof.provider, proof.step, proof.seen,
       (SELECT count(*) FROM ev WHERE ev.provider = proof.provider) AS sandbox_events,
       (SELECT max(ev.received_at) FROM ev WHERE ev.provider = proof.provider) AS last_event,
       (SELECT string_agg(DISTINCT ev.error, ', ') FROM ev WHERE ev.provider = proof.provider AND ev.error IS NOT NULL) AS notes
  FROM proof
 ORDER BY proof.provider, proof.step;
