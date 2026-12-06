// Local check of migration 224 (paid plans L7, plan §0.5, §9): one path for
// every provider's subscription events (Paddle, Apple and Google through
// RevenueCat), retries and late events, a band paid twice, the founding
// price, the sandbox list, Bandleader coverage, and the checkout offer.
// Tables as 160–222 left them, reduced to the columns 224 reads; 222 and 220
// are loaded from the repository first.
// Failing first: with /dev/null as the migration nothing is applied.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_billing.pglite.mjs
//   node plans_billing.pglite.mjs <repo>
//   node plans_billing.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/224_plans_billing.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// Bands: A, B (Paul admin), C (Olga admin, Paul member), D (granted Pro, Paul admin),
// E (founding band, Paul admin), S (Solo's only band).
const [A, B, C, D, E, S] = [1, 2, 3, 4, 5, 6].map(id);
const [PAUL, OLGA, SOLO] = [10, 11, 12].map(id);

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
await db.exec(readFileSync(`${REPO}/supabase/migrations/222_plans_bandleader_coverage.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/220_plans_founding_bands.sql`, 'utf8'));
await db.exec(`
INSERT INTO public.profiles VALUES ('${PAUL}'), ('${OLGA}'), ('${SOLO}');
INSERT INTO public.bands (id, name, created_at) VALUES
  ('${A}', 'Alpha', now() - interval '9 days'), ('${B}', 'Bravo', now() - interval '8 days'), ('${C}', 'Charlie', now() - interval '7 days'),
  ('${D}', 'Delta', now() - interval '6 days'), ('${E}', 'Echo', now() - interval '5 days'), ('${S}', 'Solo band', now());
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${A}', '${PAUL}', 'admin'), ('${B}', '${PAUL}', 'admin'), ('${C}', '${OLGA}', 'admin'), ('${C}', '${PAUL}', 'member'),
  ('${D}', '${PAUL}', 'admin'), ('${E}', '${PAUL}', 'admin'), ('${S}', '${SOLO}', 'admin');
INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
  ('billing_products', '{"pro_month": {"plan": "pro", "offering": "standard", "period": "month", "paddle_price_id": "pri_test_1"},
                         "pro_month_founder": {"plan": "pro", "offering": "founder", "period": "month", "paddle_price_id": "pri_test_2"},
                         "bandleader_year": {"plan": "bandleader", "offering": "standard", "period": "year", "paddle_price_id": "pri_test_3"}}');
INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until) VALUES
  ('${D}', 'pro', 'grant', 'active', 'support', now() + interval '60 days');
INSERT INTO public.plan_founders (band_id, reason, window_until) VALUES ('${E}', 'founding', now() + interval '80 days');
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const q = async (sql) => { try { return (await db.query(sql)).rows; } catch (e) { return [{ error: e.message }]; } };
const q1 = async (sql) => (await q(sql))[0] ?? {};
const plan = async (b) => (await q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p ?? null;
const row = async (b) => q1(`SELECT * FROM public.band_plans WHERE band_id = '${b}'`);
const acct = async (sub, provider = 'paddle') => q1(`SELECT * FROM public.billing_accounts WHERE provider = '${provider}' AND provider_subscription_id = '${sub}'`);
const evt = async (eid, provider = 'paddle') => q1(`SELECT * FROM public.billing_events WHERE provider = '${provider}' AND event_id = '${eid}'`);
let n = 0;
const sub = (o) => ({ event_id: `ev_${++n}`, type: 'subscription.updated', kind: 'subscription', occurred_at: new Date(Date.UTC(2026, 11, 6, 12, n)).toISOString(), status: 'active', ...o });
const apply = async (e, provider = 'paddle', sandbox = false) => {
  const res = await q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(e).replace(/'/g, "''")}'::jsonb, ${sandbox}) AS r`);
  return res.r ?? res;
};

// 1. A Pro subscription on Alpha, paid by Paul (Paddle).
const e1 = sub({ type: 'subscription.created', subscription_id: 'sub_A', customer_id: 'ctm_paul', payer_user_id: PAUL, band_id: A, sku: 'pro_month', period_end: '2027-01-06T12:00:00Z' });
const r1 = await apply(e1);
ok(r1.result === 'applied' && r1.plan === 'pro', `a Pro event is applied (got ${JSON.stringify(r1)})`);
const a1 = await acct('sub_A');
ok(a1.payer_user_id === PAUL && a1.band_id === A && a1.sku === 'pro_month' && a1.status === 'active' && a1.provider_customer_id === 'ctm_paul', 'the account is written');
const b1 = await row(A);
ok(b1.plan === 'pro' && b1.source === 'paddle' && b1.billing_account_id === a1.id && (await plan(A)) === 'pro', 'Alpha is on Pro');
ok((await evt(e1.event_id)).processed_at && !(await evt(e1.event_id)).error, 'the event is stored and processed');

// 2. The same event again (a retry): nothing happens.
ok((await apply(e1)).result === 'duplicate', 'a retry is a no-op');

// 3. Past due: the date is kept from the first one.
const e3 = sub({ subscription_id: 'sub_A', payer_user_id: PAUL, band_id: A, sku: 'pro_month', status: 'past_due' });
await apply(e3);
const since = (await row(A)).past_due_since;
await apply(sub({ subscription_id: 'sub_A', payer_user_id: PAUL, band_id: A, sku: 'pro_month', status: 'past_due' }));
ok(since && +new Date((await row(A)).past_due_since) === +new Date(since), 'past due since the first past-due event');

// 4. A late event (older than the account's last one) is stored and skipped.
const late = { ...sub({ subscription_id: 'sub_A', payer_user_id: PAUL, band_id: A, sku: 'pro_month', status: 'canceled' }), occurred_at: '2026-12-01T00:00:00Z' };
const r4 = await apply(late);
ok(r4.result === 'stale' && (await row(A)).status === 'past_due' && (await evt(late.event_id)).error === 'stale', 'a late event changes nothing');

// 5. Back to active, then canceled: Alpha falls to Free.
await apply(sub({ subscription_id: 'sub_A', payer_user_id: PAUL, band_id: A, sku: 'pro_month', status: 'active' }));
ok((await row(A)).past_due_since === null && (await plan(A)) === 'pro', 'paid again: no longer past due');
await apply(sub({ type: 'subscription.canceled', subscription_id: 'sub_A', payer_user_id: PAUL, band_id: A, sku: 'pro_month', status: 'canceled' }));
ok((await row(A)).status === 'canceled' && (await plan(A)) === 'free', 'canceled: Alpha is on Free');

// 6. Refusals, each recorded with its reason.
const refused = async (e, reason, msg, provider = 'paddle', sandbox = false) => {
  const r = await apply(e, provider, sandbox);
  ok(r.result === 'refused' && r.reason === reason && (await evt(e.event_id, provider)).error === reason, `${msg} (got ${JSON.stringify(r)})`);
};
await refused(sub({ subscription_id: 'sub_x1', payer_user_id: PAUL, band_id: B, sku: 'nope' }), 'unknown_sku', 'an unknown product is refused');
await refused(sub({ subscription_id: 'sub_x2', payer_user_id: PAUL, band_id: C, sku: 'pro_month' }), 'payer_not_admin', 'Pro bought by a member, not an admin, is refused');
await refused(sub({ subscription_id: 'sub_x3', payer_user_id: PAUL, sku: 'pro_month' }), 'no_band', 'Pro without a band is refused');
await refused(sub({ subscription_id: 'sub_x4', payer_user_id: id(99), band_id: B, sku: 'pro_month' }), 'no_payer', 'an unknown payer is refused');
await refused(sub({ subscription_id: 'sub_x5', payer_user_id: PAUL, band_id: B, sku: 'pro_month', status: 'weird' }), 'status', 'an unknown status is refused');
ok(!(await row(B)).band_id, 'Bravo was never touched');

// 7. Payments and refunds are only recorded.
const rec = { event_id: 'txn_1', type: 'transaction.completed', kind: 'record', occurred_at: '2026-12-06T13:00:00Z' };
ok((await apply(rec)).result === 'recorded' && (await evt('txn_1')).processed_at, 'a payment is recorded');

// 8. Never two live paid plans on one band: Olga's Apple Pro holds Charlie; Paul cannot take it.
await apply(sub({ subscription_id: 'apple_C', payer_user_id: OLGA, band_id: C, sku: 'pro_month' }), 'apple');
await db.exec(`UPDATE public.band_members SET role = 'admin' WHERE band_id = '${C}' AND user_id = '${PAUL}'`);
const r8 = await apply(sub({ subscription_id: 'sub_C', payer_user_id: PAUL, band_id: C, sku: 'pro_month' }));
const olga = await acct('apple_C', 'apple');
ok(r8.result === 'applied' && /band_paid_by_other/.test(r8.note ?? '') && (await row(C)).billing_account_id === olga.id && (await row(C)).source === 'apple',
  'a second payer on a band already paid is flagged for a refund, the band stays with the first');

// 9. A subscription that is over never takes a band from a grant.
await apply(sub({ subscription_id: 'sub_D', payer_user_id: PAUL, band_id: D, sku: 'pro_month', status: 'ended' }));
ok((await row(D)).source === 'grant' && (await plan(D)) === 'pro', 'an ended subscription leaves the grant alone');
await apply(sub({ subscription_id: 'sub_D2', payer_user_id: PAUL, band_id: D, sku: 'pro_month', status: 'active' }));
ok((await row(D)).source === 'paddle' && (await row(D)).grant_reason === null && (await row(D)).grant_until === null, 'a live subscription replaces the grant');

// 10. The founding price: only with the founding status.
const r10 = await apply(sub({ subscription_id: 'sub_B', payer_user_id: PAUL, band_id: B, sku: 'pro_month_founder' }));
ok(r10.result === 'applied' && r10.founding === false && r10.note === 'founder_price_without_founder_status' && (await acct('sub_B')).founding === false,
  'a founder price without the founding status: applied, not founding, flagged');
const r10b = await apply(sub({ subscription_id: 'sub_E', payer_user_id: PAUL, band_id: E, sku: 'pro_month_founder' }));
ok(r10b.founding === true && (await acct('sub_E')).founding === true && !r10b.note, 'a founding band at the founder price keeps it');
await db.exec(`UPDATE public.plan_founders SET window_until = now() - interval '1 day' WHERE band_id = '${E}'`);
await apply(sub({ subscription_id: 'sub_E', payer_user_id: PAUL, band_id: E, sku: 'pro_month_founder' }));
ok((await acct('sub_E')).founding === true, 'kept after the window while the subscription lives');

// 11. The sandbox list.
await refused(sub({ subscription_id: 'sb_1', payer_user_id: SOLO, band_id: S, sku: 'pro_month' }), 'sandbox_not_listed', 'a sandbox event for a band not on the list is refused', 'paddle', true);
await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('billing_sandbox', '{"band_ids": ["${S}"], "user_ids": []}')`);
const r11 = await apply(sub({ subscription_id: 'sb_2', payer_user_id: SOLO, band_id: S, sku: 'pro_month' }), 'paddle', true);
ok(r11.result === 'applied' && (await acct('sb_2')).sandbox === true && (await evt(`ev_${n}`)).sandbox === true, 'a listed test band takes sandbox events, marked sandbox');

// 11b. A sandbox Bandleader only for a listed payer whose bands are all listed.
await db.exec(`UPDATE public.plan_settings SET value = '{"band_ids": ["${S}", "${A}"], "user_ids": ["${PAUL}"]}' WHERE key = 'billing_sandbox'`);
await refused(sub({ subscription_id: 'sb_BL', payer_user_id: PAUL, sku: 'bandleader_year' }), 'sandbox_not_listed', 'a sandbox Bandleader whose payer runs bands not on the list is refused', 'paddle', true);
await db.exec(`UPDATE public.plan_settings SET value = '{"band_ids": ["${S}"], "user_ids": []}' WHERE key = 'billing_sandbox'`);

// 12. Bandleader: the coverage of 222 runs.
await db.exec(`UPDATE public.band_members SET role = 'member' WHERE band_id = '${C}' AND user_id = '${PAUL}'`);
const r12 = await apply(sub({ subscription_id: 'sub_BL', payer_user_id: PAUL, sku: 'bandleader_year' }));
const bl = await acct('sub_BL');
ok(r12.result === 'applied' && bl.plan === 'bandleader' && bl.band_id === null, 'a Bandleader account is written, with no band of its own');
ok((await row(A)).plan === 'bandleader' && (await row(A)).billing_account_id === bl.id, 'Alpha (Free again) is covered by Bandleader');

// 13. The checkout offer.
const as = async (u, b, p) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${u}"}', false)`);
  return (await q1(`SELECT public.bw_checkout_offer('${b}', '${p}') AS o`)).o ?? null;
};
const off = await as(SOLO, S, 'pro');
ok(off?.ok === false && off?.reason === 'already_paid', `Solo's band is paid (sandbox): already paid (got ${JSON.stringify(off)})`);
await db.exec(`DELETE FROM public.band_plans WHERE band_id = '${S}'`);
const o2 = await as(SOLO, S, 'pro');
ok(o2?.ok === false && o2?.reason === 'off' && o2?.sandbox === true && o2?.offering === 'standard', 'plans_checkout off: not ok, but the listed test band may use the sandbox');
ok((await as(OLGA, A, 'pro'))?.reason === 'not_admin', 'not an admin: refused');
ok((await as(SOLO, S, 'bandleader'))?.reason === 'needs_two_bands', 'Bandleader with one band: refused');
ok((await as(PAUL, B, 'bandleader'))?.reason === 'already_paid', 'a second Bandleader: refused');
await db.exec(`INSERT INTO public.platform_switches VALUES ('plans_checkout', true)`);
const o3 = await as(SOLO, S, 'pro');
ok(o3?.ok === true && o3?.reason === null && o3?.sandbox === true, 'plans_checkout on: ok');
await db.exec(`UPDATE public.plan_founders SET window_until = now() + interval '30 days' WHERE band_id = '${E}'`);
await db.exec(`DELETE FROM public.band_plans WHERE band_id = '${E}'`);
const o4 = await as(PAUL, E, 'pro');
ok(o4?.ok === true && o4?.offering === 'founder' && o4?.sandbox === false, 'a founding band is offered the founder price');
await db.exec(`SELECT set_config('request.jwt.claims', '', false)`);
ok((await q1(`SELECT public.bw_checkout_offer('${A}', 'pro') AS o`)).o === null, 'signed out: nothing');

// 14. Privileges.
const priv = await q1(`SELECT
  has_function_privilege('authenticated', 'public.bw_billing_apply(text, jsonb, boolean)', 'EXECUTE') AS apply,
  has_function_privilege('anon', 'public.bw_checkout_offer(uuid, text)', 'EXECUTE') AS anon_offer,
  has_function_privilege('authenticated', 'public.bw_checkout_offer(uuid, text)', 'EXECUTE') AS offer,
  has_function_privilege('authenticated', 'public.bw_billing_product(text)', 'EXECUTE') AS product`);
ok(priv.apply === false && priv.anon_offer === false && priv.offer === true && priv.product === false, 'apply for the service role only; the offer for signed-in people');

console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
