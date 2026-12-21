-- Store and Paddle proofs for paid plans (feedback 12-20 #173): what the test
-- purchases on the owner's test band left in the database. Read only.
-- Run as the database owner after each step of docs/plans/store-proofs.md:
--   npx supabase db query --remote --yes -f supabase/checks/billing_proofs.sql
--
-- One row per provider and proof. A proof is "seen" once a sandbox event of
-- that kind was applied without an error the owner did not expect. Names no
-- band or person: the test band is the one in plan_settings.billing_sandbox.
WITH ev AS (
  SELECT e.provider, e.type, e.error, e.processed_at, e.received_at,
         e.payload ->> 'kind' AS kind, e.payload ->> 'status' AS status, NULLIF(e.payload ->> 'cancel_at', '') AS cancel_at
    FROM public.billing_events e
   WHERE e.sandbox
),
proof(provider, step, seen) AS (
  SELECT p.provider, s.step,
         -- The web has nothing to restore: the subscription lives on the Paddle customer.
         CASE WHEN p.provider = 'paddle' AND s.step = '5 restore' THEN NULL ELSE EXISTS (
           SELECT 1 FROM ev
            WHERE ev.provider = p.provider AND ev.processed_at IS NOT NULL
              AND COALESCE(ev.error, '') NOT LIKE 'sandbox_not_listed%'
              AND CASE s.step
                    WHEN '1 purchase' THEN ev.type IN ('subscription.created', 'INITIAL_PURCHASE')
                    WHEN '2 renewal' THEN ev.type IN ('subscription.updated', 'transaction.completed', 'RENEWAL') AND ev.kind = 'subscription' AND ev.status = 'active'
                    -- Cancel: auto-renew off (an end date set) or the subscription ended at its end.
                    WHEN '3 cancel' THEN ev.kind = 'subscription' AND (ev.cancel_at IS NOT NULL OR ev.status IN ('canceled', 'ended'))
                    -- Refund: Paddle's full refund; a store refund is RevenueCat's CANCELLATION by customer support.
                    WHEN '4 refund' THEN ev.kind = 'refund' OR (ev.type = 'CANCELLATION' AND ev.status = 'ended')
                    WHEN '5 restore' THEN ev.type = 'TRANSFER'
                  END) END
    FROM (VALUES ('paddle'), ('apple'), ('google')) AS p(provider)
   CROSS JOIN (VALUES ('1 purchase'), ('2 renewal'), ('3 cancel'), ('4 refund'), ('5 restore')) AS s(step)
)
SELECT proof.provider, proof.step, proof.seen,
       (SELECT count(*) FROM ev WHERE ev.provider = proof.provider) AS sandbox_events,
       (SELECT max(ev.received_at) FROM ev WHERE ev.provider = proof.provider) AS last_event,
       (SELECT string_agg(DISTINCT ev.error, ', ') FROM ev WHERE ev.provider = proof.provider AND ev.error IS NOT NULL) AS notes
  FROM proof
 ORDER BY proof.provider, proof.step;
