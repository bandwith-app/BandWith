// Local check of migration 225 (paid plans L7b): a store subscription that
// changes product keeps one account and moves the band's plan with it.
// Apple keeps the subscription (same original transaction) when the payer
// switches product in the App Store: Pro -> Bandleader (upgrade, now),
// Bandleader -> Pro and monthly <-> yearly (at the next renewal). The
// RENEWAL that follows carries the new product.
// Tables as in plans_billing.pglite.mjs; 222, 220 and 224 are loaded from
// the repository first.
// Failing first: with /dev/null as the migration the downgrades fail.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_billing_change.pglite.mjs
//   node plans_billing_change.pglite.mjs <repo>
//   node plans_billing_change.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/225_plans_billing_plan_change.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// Quinn runs Q1 (oldest) and Q2; Ruth runs R1 (oldest) and R2; Tom runs T1 (oldest) and T2, and plays in R1.
const [Q1, Q2, R1, R2, T1, T2] = [1, 2, 3, 4, 5, 6].map(id);
const [QUINN, RUTH, TOM] = [10, 11, 12].map(id);

const SCHEMA = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job VALUES (n, s, c); SELECT 1::bigint $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = n; SELECT true $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, created_at timestamptz DEFAULT now());
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE FUNCTION public.bw_is_band_admin(p uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = u AND role = 'admin' AND COALESCE(is_active, true)) $$;
CREATE FUNCTION public.bw_band_plan_usage(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;

-- 160 + 216.
CREATE TABLE public.plan_limits (plan text NOT NULL, key text NOT NULL, value integer, PRIMARY KEY (plan, key));
CREATE TABLE public.plan_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.billing_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payer_user_id uuid,
  plan text NOT NULL CHECK (plan IN ('pro', 'bandleader')),
  status text NOT NULL CHECK (status IN ('active', 'trialing', 'past_due', 'paused', 'canceled', 'ended')),
  provider text NOT NULL CHECK (provider IN ('paddle', 'apple', 'google')),
  provider_customer_id text, provider_subscription_id text, current_period_end timestamptz, cancel_at timestamptz, last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (provider, provider_subscription_id));
CREATE TABLE public.band_plans (band_id uuid PRIMARY KEY, billing_account_id uuid, plan text NOT NULL CHECK (plan IN ('free', 'pro', 'bandleader')),
  source text NOT NULL CHECK (source IN ('paddle', 'apple', 'google', 'grant', 'trial')),
  status text NOT NULL, trial_ends_at timestamptz, past_due_since timestamptz, grant_reason text, grant_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.billing_events (provider text NOT NULL, event_id text NOT NULL, type text NOT NULL, occurred_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(), payload jsonb NOT NULL, processed_at timestamptz, error text, PRIMARY KEY (provider, event_id));
`;

const db = new PGlite();
await db.exec(SCHEMA);
for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing']) {
  await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
}
await db.exec(`
INSERT INTO public.profiles VALUES ('${QUINN}'), ('${RUTH}'), ('${TOM}');
INSERT INTO public.bands (id, name, created_at) VALUES
  ('${Q1}', 'Q one', now() - interval '9 days'), ('${Q2}', 'Q two', now() - interval '8 days'),
  ('${R1}', 'R one', now() - interval '7 days'), ('${R2}', 'R two', now() - interval '6 days'),
  ('${T1}', 'T one', now() - interval '5 days'), ('${T2}', 'T two', now() - interval '4 days');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${Q1}', '${QUINN}', 'admin'), ('${Q2}', '${QUINN}', 'admin'), ('${R1}', '${RUTH}', 'admin'), ('${R2}', '${RUTH}', 'admin'),
  ('${T1}', '${TOM}', 'admin'), ('${T2}', '${TOM}', 'admin'), ('${R1}', '${TOM}', 'member');
INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
  ('billing_products', '{"pro_month": {"plan": "pro", "offering": "standard", "period": "month"},
                         "pro_year": {"plan": "pro", "offering": "standard", "period": "year"},
                         "bandleader_month": {"plan": "bandleader", "offering": "standard", "period": "month"}}');
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
const plan = async (b) => (await q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p ?? null;
const acct = async (s) => q1(`SELECT * FROM public.billing_accounts WHERE provider = 'apple' AND provider_subscription_id = '${s}'`);
let n = 0;
const rc = (o) => ({ event_id: `rc_${++n}`, type: 'RENEWAL', kind: 'subscription', occurred_at: new Date(Date.UTC(2026, 11, 6, 12, n)).toISOString(),
  status: 'active', period_end: '2027-01-06T12:00:00Z', ...o });
const apply = async (e) => {
  const res = await q1(`SELECT public.bw_billing_apply('apple', '${JSON.stringify(e).replace(/'/g, "''")}'::jsonb, false) AS r`);
  return res.r ?? res;
};

// 1. Quinn buys Pro for Q2 in the App Store.
let r = await apply(rc({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_q', customer_id: QUINN, payer_user_id: QUINN, band_id: Q2, sku: 'pro_month' }));
ok(r.result === 'applied' && (await plan(Q2)) === 'pro' && (await plan(Q1)) === 'free', `Pro on Q2 (got ${JSON.stringify(r)})`);

// 2. Upgrade to Bandleader in the App Store: same subscription, both bands.
r = await apply(rc({ subscription_id: 'otx_q', customer_id: QUINN, payer_user_id: QUINN, band_id: Q2, sku: 'bandleader_month' }));
const qa = await acct('otx_q');
ok(r.result === 'applied' && qa.plan === 'bandleader' && (await plan(Q1)) === 'bandleader' && (await plan(Q2)) === 'bandleader',
  `upgrade: one account, Bandleader on Q1 and Q2 (got ${JSON.stringify(r)})`);

// 3. Back to Pro at the renewal: the band it was bought for keeps Pro, the other is released.
//    RevenueCat's band attribute is the last one set (Q1 here): the subscription's own band wins.
r = await apply(rc({ subscription_id: 'otx_q', customer_id: QUINN, payer_user_id: QUINN, band_id: Q1, sku: 'pro_month' }));
ok(r.result === 'applied' && (await acct('otx_q')).plan === 'pro', `downgrade applied (got ${JSON.stringify(r)})`);
ok((await plan(Q2)) === 'pro', 'downgrade: Q2, the band it was bought for, is on Pro');
ok((await plan(Q1)) === 'free', `downgrade: Q1 is released (got ${await plan(Q1)})`);

// 4. Monthly to yearly: same plan, the product follows.
r = await apply(rc({ subscription_id: 'otx_q', customer_id: QUINN, payer_user_id: QUINN, band_id: Q1, sku: 'pro_year' }));
ok(r.result === 'applied' && (await acct('otx_q')).sku === 'pro_year' && (await plan(Q2)) === 'pro' && (await plan(Q1)) === 'free', 'monthly to yearly: same plan, new product');

// 5. Ruth buys Bandleader first (no band), then moves to Pro with no band attribute:
//    the subscription keeps the first band it covers.
r = await apply(rc({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_r', customer_id: RUTH, payer_user_id: RUTH, sku: 'bandleader_month' }));
ok(r.result === 'applied' && (await plan(R1)) === 'bandleader' && (await plan(R2)) === 'bandleader', `Bandleader for Ruth (got ${JSON.stringify(r)})`);
r = await apply(rc({ subscription_id: 'otx_r', customer_id: RUTH, payer_user_id: RUTH, sku: 'pro_month' }));
ok(r.result === 'applied', `Bandleader to Pro without a band is applied, not refused (got ${JSON.stringify(r)})`);
ok((await acct('otx_r')).band_id === R1 && (await plan(R1)) === 'pro' && (await plan(R2)) === 'free', 'it keeps R1, the first band it covered; R2 is released');

// 6. Tom: Bandleader, then Pro with the band attribute on T2 (he runs it): T2 keeps Pro.
await apply(rc({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_t', customer_id: TOM, payer_user_id: TOM, sku: 'bandleader_month' }));
r = await apply(rc({ subscription_id: 'otx_t', customer_id: TOM, payer_user_id: TOM, band_id: T2, sku: 'pro_month' }));
ok(r.result === 'applied' && (await plan(T2)) === 'pro' && (await plan(T1)) === 'free', `the band attribute picks T2 (got ${JSON.stringify(r)})`);

// 7. A band attribute the payer does not run is ignored (Tom plays in R1, Ruth's).
await apply(rc({ subscription_id: 'otx_t', customer_id: TOM, payer_user_id: TOM, band_id: T2, sku: 'bandleader_month' }));
ok((await plan(T1)) === 'bandleader' && (await plan(T2)) === 'bandleader', 'Tom back on Bandleader');
const before = await plan(R1);
r = await apply(rc({ subscription_id: 'otx_t', customer_id: TOM, payer_user_id: TOM, band_id: R1, sku: 'pro_month' }));
ok(r.result === 'applied' && (await plan(T2)) === 'pro' && (await plan(T1)) === 'free' && (await plan(R1)) === before,
  `a band Tom does not run is never his Pro band; T2 (its band) keeps Pro (got ${JSON.stringify(r)})`);

// 8. A new subscription still needs its band and an admin payer (224 unchanged).
r = await apply(rc({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_new', customer_id: TOM, payer_user_id: TOM, sku: 'pro_month' }));
ok(r.result === 'refused' && r.reason === 'no_band', 'a new Pro subscription without a band is still refused');

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
