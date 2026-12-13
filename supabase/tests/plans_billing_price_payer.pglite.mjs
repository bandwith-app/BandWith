// Local check of migration 240 (external review 12-13, F1 + F2): a Paddle
// event's plan is the price paid, never the checkout's custom_data sku, and a
// Paddle customer belongs to one payer.
// Tables: supabase/tests/fixtures/billing_base.sql; 222, 220, 224 and 225
// are loaded from the repository first.
// Failing first: with /dev/null as the migration the F1/F2 checks fail.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_billing_price_payer.pglite.mjs
//   node plans_billing_price_payer.pglite.mjs <repo> <240>
//   node plans_billing_price_payer.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/240_billing_paddle_price_payer.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// Quinn runs Q1 and Q2; Mallory runs M1; Ruth runs R1.
const [Q1, Q2, M1, R1] = [1, 2, 3, 4].map(id);
const [QUINN, MALLORY, RUTH] = [10, 11, 12].map(id);

const db = new PGlite();
await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change']) {
  await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
}
await db.exec(`
INSERT INTO public.profiles VALUES ('${QUINN}'), ('${MALLORY}'), ('${RUTH}');
INSERT INTO public.bands (id, name, created_at) VALUES
  ('${Q1}', 'Q one', now() - interval '9 days'), ('${Q2}', 'Q two', now() - interval '8 days'),
  ('${M1}', 'M one', now() - interval '7 days'), ('${R1}', 'R one', now() - interval '6 days');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${Q1}', '${QUINN}', 'admin'), ('${Q2}', '${QUINN}', 'admin'), ('${M1}', '${MALLORY}', 'admin'), ('${R1}', '${RUTH}', 'admin');
INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
  ('billing_products', '{"pro_month": {"plan": "pro", "offering": "standard", "period": "month", "paddle_price_id": "pri_pro_m"},
                         "pro_year": {"plan": "pro", "offering": "standard", "period": "year", "paddle_price_id": "pri_pro_y"},
                         "bandleader_month": {"plan": "bandleader", "offering": "standard", "period": "month", "paddle_price_id": "pri_bl_m"},
                         "twin_a": {"plan": "pro", "offering": "standard", "period": "month", "paddle_price_id": "pri_twin"},
                         "twin_b": {"plan": "bandleader", "offering": "standard", "period": "month", "paddle_price_id": "pri_twin"}}');
INSERT INTO public.platform_switches VALUES ('plans_checkout', true);
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
const plan = async (b) => (await q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p ?? null;
const acct = async (p, s) => q1(`SELECT * FROM public.billing_accounts WHERE provider = '${p}' AND provider_subscription_id = '${s}'`);
const evError = async (p, e) => (await q1(`SELECT error FROM public.billing_events WHERE provider = '${p}' AND event_id = '${e}'`)).error ?? null;
let n = 0;
// What paddle-webhook sends after 240: no sku, the price id, the item count and the metadata sku.
const pdl = (o) => ({ event_id: `pdl_${++n}`, type: 'subscription.created', kind: 'subscription',
  occurred_at: new Date(Date.UTC(2026, 11, 6, 12, n)).toISOString(), status: 'active', period_end: '2027-01-06T12:00:00Z',
  sku: null, item_count: 1, ...o });
const apply = async (provider, e) => {
  const res = await q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(e).replace(/'/g, "''")}'::jsonb, false) AS r`);
  return res.r ?? res;
};

// F1. A Pro price with a Bandleader sku in custom_data: Pro, on the band it was bought for, flagged.
let e = pdl({ subscription_id: 'sub_q', customer_id: 'ctm_q', payer_user_id: QUINN, band_id: Q1, price_id: 'pri_pro_m', metadata_sku: 'bandleader_month' });
let r = await apply('paddle', e);
ok(r.result === 'applied' && r.plan === 'pro', `F1: the Pro price gives Pro, not the metadata's Bandleader (got ${JSON.stringify(r)})`);
ok((await plan(Q1)) === 'pro' && (await plan(Q2)) === 'free', 'F1: only Q1 is paid for; Q2 stays Free');
ok((await acct('paddle', 'sub_q')).sku === 'pro_month', 'F1: the account stores the price\'s sku');
ok(/sku_mismatch/.test((await evError('paddle', e.event_id)) ?? ''), 'F1: the mismatch is flagged for the owner');

// F1. The old webhook's shape (a metadata sku in `sku`, no price id) grants nothing.
e = pdl({ subscription_id: 'sub_old', customer_id: 'ctm_r', payer_user_id: RUTH, band_id: R1, sku: 'pro_month' });
r = await apply('paddle', e);
ok(r.result === 'refused' && r.reason === 'unknown_price', `F1: a Paddle sku without a price is never trusted (got ${JSON.stringify(r)})`);
ok((await plan(R1)) === 'free', 'F1: R1 stays Free');

// F1. A price that is not ours, and a price two skus claim: refused.
r = await apply('paddle', pdl({ subscription_id: 'sub_x', customer_id: 'ctm_r', payer_user_id: RUTH, band_id: R1, price_id: 'pri_someone_else' }));
ok(r.result === 'refused' && r.reason === 'unknown_price', `F1: an unknown price is refused (got ${JSON.stringify(r)})`);
r = await apply('paddle', pdl({ subscription_id: 'sub_tw', customer_id: 'ctm_r', payer_user_id: RUTH, band_id: R1, price_id: 'pri_twin' }));
ok(r.result === 'refused' && r.reason === 'unknown_price', `F1: a price two skus claim is refused (got ${JSON.stringify(r)})`);

// F1. A matching metadata sku is no flag; several items are flagged.
e = pdl({ subscription_id: 'sub_r', customer_id: 'ctm_r', payer_user_id: RUTH, band_id: R1, price_id: 'pri_pro_y', metadata_sku: 'pro_year', item_count: 2 });
r = await apply('paddle', e);
ok(r.result === 'applied' && (await plan(R1)) === 'pro', `F1: Ruth's yearly Pro applies (got ${JSON.stringify(r)})`);
ok((await evError('paddle', e.event_id)) === 'multiple_items', `F1: several items flagged, no mismatch (got ${await evError('paddle', e.event_id)})`);

// F1. A later event moves to the Bandleader price: the plan follows the price.
r = await apply('paddle', pdl({ type: 'subscription.updated', subscription_id: 'sub_q', customer_id: 'ctm_q', payer_user_id: QUINN, band_id: Q1, price_id: 'pri_bl_m', metadata_sku: 'pro_month' }));
ok(r.result === 'applied' && r.plan === 'bandleader' && (await plan(Q2)) === 'bandleader', `F1: a Bandleader price covers both bands (got ${JSON.stringify(r)})`);

// F2. Mallory checks out typing Quinn's email: Paddle reuses Quinn's customer.
e = pdl({ subscription_id: 'sub_m', customer_id: 'ctm_q', payer_user_id: MALLORY, band_id: M1, price_id: 'pri_pro_m', metadata_sku: 'pro_month' });
r = await apply('paddle', e);
ok(r.result === 'applied' && (await plan(M1)) === 'pro', `F2: Mallory paid, so M1 is on Pro (got ${JSON.stringify(r)})`);
ok((await acct('paddle', 'sub_m')).provider_customer_id === null, 'F2: Quinn\'s customer id is not stored on Mallory\'s account (no portal into it)');
ok(/customer_of_other_payer/.test((await evError('paddle', e.event_id)) ?? ''), 'F2: flagged for the owner');
ok((await acct('paddle', 'sub_q')).provider_customer_id === 'ctm_q', 'F2: Quinn keeps his customer');

// F2. A later event of Mallory's subscription still does not bind it.
await apply('paddle', pdl({ type: 'subscription.updated', subscription_id: 'sub_m', customer_id: 'ctm_q', payer_user_id: MALLORY, band_id: M1, price_id: 'pri_pro_m' }));
ok((await acct('paddle', 'sub_m')).provider_customer_id === null, 'F2: still not bound on the next event');

// F2. The same payer's second subscription with his own customer is bound.
await db.exec(`INSERT INTO public.bands (id, name) VALUES ('${id(5)}', 'Q three'); INSERT INTO public.band_members VALUES ('${id(5)}', '${QUINN}', 'admin', true);`);
r = await apply('paddle', pdl({ subscription_id: 'sub_q2', customer_id: 'ctm_q', payer_user_id: QUINN, band_id: id(5), price_id: 'pri_pro_m' }));
ok(r.result === 'applied' && (await acct('paddle', 'sub_q2')).provider_customer_id === 'ctm_q', `F2: the payer's own customer is kept (got ${JSON.stringify(r)})`);

// F2. An account keeps the first customer it stored.
await apply('paddle', pdl({ type: 'subscription.updated', subscription_id: 'sub_r', customer_id: 'ctm_other', payer_user_id: RUTH, band_id: R1, price_id: 'pri_pro_y' }));
ok((await acct('paddle', 'sub_r')).provider_customer_id === 'ctm_r', 'F2: the first customer stays');

// The stores are unchanged: their sku is the product id RevenueCat signs.
await db.exec(`INSERT INTO public.bands (id, name) VALUES ('${id(6)}', 'R two'); INSERT INTO public.band_members VALUES ('${id(6)}', '${RUTH}', 'admin', true);`);
r = await apply('apple', { event_id: 'rc_1', type: 'INITIAL_PURCHASE', kind: 'subscription', occurred_at: '2026-12-06T13:00:00Z', status: 'active',
  subscription_id: 'otx_r', customer_id: RUTH, payer_user_id: RUTH, band_id: id(6), sku: 'pro_month', period_end: '2027-01-06T12:00:00Z' });
ok(r.result === 'applied' && (await plan(id(6))) === 'pro', `Apple: the product id still names the plan (got ${JSON.stringify(r)})`);

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
