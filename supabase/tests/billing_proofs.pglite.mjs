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

console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
