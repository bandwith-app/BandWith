// Local check of supabase/checks/billing_proofs.sql (feedback 12-20 #173):
// the owner's store and Paddle proofs read from billing_events. An applied
// event counts even when bw_billing_apply left a note on it ('refunded' on a
// refund, 'transfer_matched' or 'band_moved' on a restore); a refused,
// stale or waiting event never counts, nor one outside the sandbox.
// Review 12-21: the first version counted only events with no note at all,
// so the refund and restore proofs could never turn true.
// Tables: supabase/tests/fixtures/billing_base.sql (+ 224's sandbox column).
// Failing first: with the query before the review the refund and restore
// checks fail.
//
//   node supabase/tests/pglite-runner/run.mjs . billing_proofs.pglite.mjs
//   node billing_proofs.pglite.mjs <repo> [<billing_proofs.sql>]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const QUERY = process.argv[3] ?? `${REPO}/supabase/checks/billing_proofs.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const db = new PGlite();
await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
await db.exec('ALTER TABLE public.billing_events ADD COLUMN IF NOT EXISTS sandbox boolean NOT NULL DEFAULT false;');
const sql = readFileSync(QUERY, 'utf8');
const proofs = async () => {
  const rows = (await db.query(sql)).rows;
  return Object.fromEntries(rows.map((r) => [`${r.provider} ${r.step}`, r.seen]));
};
let at = 0;
const ev = (provider, id, type, payload, error = null, sandbox = true) =>
  db.query(`INSERT INTO public.billing_events (provider, event_id, type, payload, processed_at, error, sandbox, received_at)
            VALUES ($1, $2, $3, $4, now(), $5, $6, now() + ($7 || ' seconds')::interval)`,
  [provider, id, type, JSON.stringify(payload), error, sandbox, String(at++)]);
const sub = (s, status, periodEnd, extra = {}) => ({ kind: 'subscription', subscription_id: s, status, period_end: periodEnd, ...extra });

// Nothing yet: every proof is false (restore on the web has nothing to prove).
let p = await proofs();
ok(Object.entries(p).every(([k, v]) => (k === 'paddle 5 restore' ? v === null : v === false)), 'no events: nothing seen');

// Refused, stale or not sandbox: never counts.
await ev('paddle', 'r1', 'subscription.created', sub('sub_x', 'active', '2027-01-20T00:00:00Z'), 'sandbox_not_listed');
await ev('paddle', 'r2', 'subscription.created', sub('sub_y', 'active', '2027-01-20T00:00:00Z'), 'band_paid_by_other');
await ev('paddle', 'r3', 'subscription.created', sub('sub_z', 'active', '2027-01-20T00:00:00Z'), null, false);
await ev('apple', 'r4', 'TRANSFER', sub('a_1', 'active', '2027-01-20T00:00:00Z'), 'stale');
p = await proofs();
ok(p['paddle 1 purchase'] === false, 'a refused, a waiting and a live (not sandbox) purchase are not seen');
ok(p['apple 5 restore'] === false, 'a stale restore is not seen');

// A purchase applied with a defect noted (wrong item, another payer's customer) is not a proof.
await ev('google', 'd1', 'INITIAL_PURCHASE', sub('g_0', 'active', '2027-01-20T00:00:00Z'), 'sku_mismatch');
p = await proofs();
ok(p['google 1 purchase'] === false, 'a purchase noted sku_mismatch is not seen');

// Paddle: purchase, renewal, cancel, refund (bw_billing_apply notes the refund 'refunded').
await ev('paddle', 'p1', 'subscription.created', sub('sub_1', 'active', '2027-01-20T00:00:00Z'));
await ev('paddle', 'p2', 'subscription.updated', sub('sub_1', 'active', '2027-02-20T00:00:00Z'));
await ev('paddle', 'p3', 'subscription.updated', sub('sub_1', 'active', '2027-02-20T00:00:00Z', { cancel_at: '2027-02-20T00:00:00Z' }));
await ev('paddle', 'p4', 'adjustment.updated', { kind: 'refund', subscription_id: 'sub_1' }, 'refunded');
p = await proofs();
ok(p['paddle 1 purchase'] && p['paddle 2 renewal'] && p['paddle 3 cancel'], 'Paddle: purchase, renewal and cancel seen');
ok(p['paddle 4 refund'] === true, 'Paddle: the refund, noted "refunded", is seen');

// Apple: a restore found by its latest transaction and moving the band (notes, still applied).
await ev('apple', 'a1', 'INITIAL_PURCHASE', sub('a_2', 'active', '2027-01-20T00:00:00Z'));
await ev('apple', 'tr_9:a_2', 'TRANSFER', sub('a_2', 'active', '2027-01-20T00:00:00Z'), 'transfer_matched,band_moved');
p = await proofs();
ok(p['apple 1 purchase'] === true, 'Apple: purchase seen');
ok(p['apple 5 restore'] === true, 'Apple: the restore, noted "transfer_matched,band_moved", is seen');

// Google: a store refund is RevenueCat's CANCELLATION that ends the subscription.
await ev('google', 'g1', 'CANCELLATION', sub('g_1', 'ended', '2027-01-20T00:00:00Z'));
p = await proofs();
ok(p['google 4 refund'] === true, 'Google: the refund (CANCELLATION, ended) is seen');
ok(p['google 5 restore'] === false, 'Google: no restore yet');

// Review 12-21 (2): events written by bw_billing_apply itself, so a note it
// adds later can't make a proof false unnoticed. Sandbox test band and payer.
{
  const MIGS = ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan',
    '280_founding_price_in_free_months'];
  const d2 = new PGlite();
  await d2.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  for (const m of MIGS) await d2.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  const id = (k) => `00000000-0000-0000-0000-${String(k).padStart(12, '0')}`;
  const [A, B, ALICE, BOB] = [id(1), id(2), id(10), id(11)];
  await d2.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
      ('billing_products', '{"pro_month": {"plan": "pro", "offering": "standard", "period": "month", "paddle_price_id": "pri_pro_m"}}'),
      ('billing_sandbox', '{"band_ids": ["${A}", "${B}"], "user_ids": ["${ALICE}", "${BOB}"]}');
    INSERT INTO public.platform_switches VALUES ('plans_checkout', true);
    INSERT INTO public.profiles VALUES ('${ALICE}'), ('${BOB}');
    INSERT INTO public.bands (id, name) VALUES ('${A}', 'a'), ('${B}', 'b');
    INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${A}', '${ALICE}', 'admin'), ('${B}', '${BOB}', 'admin');`);
  let k = 0;
  const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();
  const apply = (provider, e) => d2.query(`SELECT public.bw_billing_apply($1, $2::jsonb, true) AS r`,
    [provider, JSON.stringify({ event_id: `x_${++k}`, kind: 'subscription', status: 'active', occurred_at: iso(-3 + k / 1000), period_end: iso(27), ...e })]);
  await apply('paddle', { type: 'subscription.created', subscription_id: 'sub_p', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_m' });
  await apply('paddle', { type: 'adjustment.updated', kind: 'refund', subscription_id: 'sub_p' });
  await apply('apple', { type: 'INITIAL_PURCHASE', subscription_id: 'otx_1', payer_user_id: ALICE, customer_id: ALICE, band_id: A, sku: 'pro_month' });
  // revenuecat-webhook keys a TRANSFER's subscription event as <transfer id>:<subscription id>.
  await apply('apple', { event_id: 'tr_9:tx_latest_9', type: 'TRANSFER', subscription_id: 'tx_latest_9', payer_user_id: BOB, customer_id: BOB, band_id: B, sku: 'pro_month', transfer_from: [ALICE] });
  const notes = (await d2.query(`SELECT event_id, error FROM public.billing_events ORDER BY received_at`)).rows;
  const rows = Object.fromEntries((await d2.query(sql)).rows.map((r) => [`${r.provider} ${r.step}`, r.seen]));
  ok(rows['paddle 4 refund'] === true, `applied by bw_billing_apply: the Paddle refund is seen (notes ${JSON.stringify(notes)})`);
  ok(rows['apple 5 restore'] === true, `applied by bw_billing_apply: the Apple restore is seen (notes ${JSON.stringify(notes)})`);
}

// Dec 23 (311): purchases of the App Store review window, by an account and for a band that
// are not listed, are applied too. They are not the test band's proofs.
{
  const [TEST, OWNER, NEW, REVIEWER] = [1, 10, 2, 20].map((k) => `00000000-0000-0000-0000-${String(k).padStart(12, '0')}`);
  await db.exec(`DELETE FROM public.billing_events; INSERT INTO public.plan_settings (key, value) VALUES ('billing_sandbox', '{"band_ids": ["${TEST}"], "user_ids": ["${OWNER}"]}')`);
  await ev('apple', 'w1', 'INITIAL_PURCHASE', sub('w_1', 'active', '2027-01-20T00:00:00Z', { band_id: NEW, payer_user_id: REVIEWER }));
  await ev('apple', 'w2', 'RENEWAL', sub('w_1', 'active', '2027-02-20T00:00:00Z'));
  await ev('apple', 'w3', 'INITIAL_PURCHASE', sub('w_2', 'active', '2027-01-20T00:00:00Z', { payer_user_id: REVIEWER }));
  p = await proofs();
  ok(p['apple 1 purchase'] === false && p['apple 2 renewal'] === false, 'a purchase of the review window is not a proof');
  await ev('apple', 'w4', 'INITIAL_PURCHASE', sub('w_4', 'active', '2027-01-20T00:00:00Z', { payer_user_id: OWNER }));
  p = await proofs();
  ok(p['apple 1 purchase'] === true && p['apple 2 renewal'] === false, 'the listed account’s own is, next to them');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
