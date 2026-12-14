// Local check of migration 243 (external review 12-13, F3 + F4 + F13 and the
// keep_status events of F8/F9): store events as the stores mean them. A
// TRANSFER keyed by RevenueCat's latest transaction takes the account it moved
// from, a Pro subscription moves with its new payer to their band, a move down
// from Bandleader keeps only a band the payer runs, and a cancellation or a
// scheduled pause never changes the status.
// Tables: supabase/tests/fixtures/billing_base.sql; 222, 220, 224, 225, 240 and
// 241 are loaded from the repository first.
// Failing first: with /dev/null as the migration the F3/F4/F13/keep checks fail.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_billing_store_events.pglite.mjs
//   node plans_billing_store_events.pglite.mjs <repo> <243>
//   node plans_billing_store_events.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/243_billing_store_events.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();
let n = 0;
async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '240_billing_paddle_price_payer', '241_billing_period_end_backstop']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
    ('billing_products', '{"pro_month": {"plan": "pro", "offering": "standard", "period": "month", "paddle_price_id": "pri_pro_m"},
                           "bandleader_month": {"plan": "bandleader", "offering": "standard", "period": "month", "paddle_price_id": "pri_bl_m"}}');
    INSERT INTO public.platform_switches VALUES ('plans_checkout', true);`);
  let applied = true;
  try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
  const q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
  return {
    db, q1, applied,
    plan: async (b, at = 'now()') => (await q1(`SELECT public.bw_band_effective_plan('${b}', ${at}) AS p`)).p ?? null,
    people: (...u) => db.exec(u.map((x) => `INSERT INTO public.profiles VALUES ('${x}');`).join('')),
    band: (b, days, ...admins) => db.exec(`INSERT INTO public.bands (id, name, created_at) VALUES ('${b}', 'b', now() - interval '${days} days');` +
      admins.map((x) => `INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${b}', '${x}', 'admin');`).join('')),
    acct: (s) => q1(`SELECT * FROM public.billing_accounts WHERE provider_subscription_id = '${s}'`),
    evError: async (e) => (await q1(`SELECT error FROM public.billing_events WHERE event_id = '${e}'`)).error ?? null,
    apply: async (provider, e, sandbox = false) => {
      const res = await q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(e).replace(/'/g, "''")}'::jsonb, ${sandbox}) AS r`);
      return res.r ?? res;
    },
  };
}
const ev = (o) => ({ event_id: `e_${++n}`, type: 'RENEWAL', kind: 'subscription', occurred_at: iso(-30 + n / 1000),
  status: 'active', period_end: iso(10), ...o });
const [A, B, C] = [1, 2, 3].map(id);
const [ALICE, BOB] = [10, 11].map(id);

const D = id(4);
const CAROL = id(12);
const count = async (h, provider) => Number((await h.q1(`SELECT count(*) AS n FROM public.billing_accounts WHERE provider = '${provider}'`)).n);

// ---------------------------------------------------------------- F3 --
{
  const h = await fresh();
  ok(h.applied, 'the migration applies');
  await h.people(ALICE, BOB); await h.band(A, 9, ALICE); await h.band(B, 8, BOB);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_1', payer_user_id: ALICE, customer_id: ALICE, band_id: A, sku: 'pro_month' }));
  // Bob restores the purchase on his account: RevenueCat's v2 id is the latest transaction.
  const t = await h.apply('apple', ev({ type: 'TRANSFER', subscription_id: 'tx_latest_9', payer_user_id: BOB, customer_id: BOB,
    band_id: B, sku: 'pro_month', transfer_from: [ALICE] }));
  ok((await count(h, 'apple')) === 1, `F3: one account for one purchase (got ${await count(h, 'apple')})`);
  const acct = await h.acct('otx_1');
  ok(acct.payer_user_id === BOB, 'F3: the account is Bob\'s now, keyed by the original id');
  ok(String(t.note ?? '').includes('transfer_matched'), `F3: flagged transfer_matched (got ${t.note})`);
  ok((await h.plan(B)) === 'pro' && (await h.plan(A)) === 'free', 'F4: Pro moves to Bob\'s band, Alice\'s goes back to Free');
  ok(String(t.note ?? '').includes('band_moved'), 'F4: flagged band_moved');
  // The webhooks still key by the original id: the EXPIRATION ends it.
  await h.apply('apple', ev({ type: 'EXPIRATION', subscription_id: 'otx_1', payer_user_id: BOB, band_id: B, sku: 'pro_month', status: 'ended' }));
  ok((await h.plan(B)) === 'free', 'F3: the EXPIRATION ends the only account: B back to Free');
  // A TRANSFER from someone with no account here is a new account, as before.
  await h.people(CAROL); await h.band(C, 7, CAROL);
  const t2 = await h.apply('apple', ev({ type: 'TRANSFER', subscription_id: 'tx_other', payer_user_id: CAROL, band_id: C, sku: 'pro_month',
    transfer_from: ['$RCAnonymousID:abc'] }));
  ok(t2.result === 'applied' && (await h.plan(C)) === 'pro', 'F3: a transfer from no known account starts its own');
}

// ---------------------------------------------------------------- F4 --
{
  const h = await fresh();
  await h.people(ALICE, BOB); await h.band(A, 9, ALICE, BOB); await h.band(B, 8, BOB);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_2', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  // Bob runs A too: a restore by a co-admin keeps A.
  await h.apply('apple', ev({ subscription_id: 'otx_2', payer_user_id: BOB, band_id: B, sku: 'pro_month' }));
  ok((await h.plan(A)) === 'pro' && (await h.plan(B)) === 'free', 'F4: a new payer who runs the first band keeps it');
  // Bob leaves A: the next event with his band moves it.
  await h.db.exec(`DELETE FROM public.band_members WHERE band_id = '${A}' AND user_id = '${BOB}'`);
  await h.apply('apple', ev({ subscription_id: 'otx_2', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  ok((await h.plan(A)) === 'pro', 'F4: the same payer keeps the band it was bought for');
}

// --------------------------------------------------------------- F13 --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 9, ALICE); await h.band(B, 8, ALICE);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_3', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  await h.apply('apple', ev({ type: 'PRODUCT_CHANGE', subscription_id: 'otx_3', payer_user_id: ALICE, sku: 'bandleader_month' }));
  ok((await h.plan(A)) === 'bandleader' && (await h.plan(B)) === 'bandleader', 'F13: Bandleader covers A and B');
  await h.db.exec(`DELETE FROM public.band_members WHERE band_id = '${A}' AND user_id = '${ALICE}'`);
  const r = await h.apply('apple', ev({ subscription_id: 'otx_3', payer_user_id: ALICE, band_id: B, sku: 'pro_month' }));
  ok((await h.plan(B)) === 'pro', `F13: back to Pro on the band Alice still runs (got ${await h.plan(B)}, ${JSON.stringify(r)})`);
  ok((await h.plan(A)) === 'free', `F13: the band she left goes back to Free (got ${await h.plan(A)})`);
  ok((await h.acct('otx_3')).band_id === B, 'F13: the account names B');
}

// ----------------------------------------------------- keep_status (F8, F9) --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 9, ALICE); await h.band(B, 8, ALICE); await h.band(D, 7, ALICE);
  // F9: a billing issue, then the CANCELLATION RevenueCat sends for it.
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_4', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  await h.apply('apple', ev({ type: 'BILLING_ISSUE', subscription_id: 'otx_4', payer_user_id: ALICE, band_id: A, sku: 'pro_month', status: 'past_due' }));
  const since = (await h.q1(`SELECT past_due_since FROM public.band_plans WHERE band_id = '${A}'`)).past_due_since;
  await h.apply('apple', ev({ type: 'CANCELLATION', subscription_id: 'otx_4', payer_user_id: ALICE, band_id: A, sku: 'pro_month',
    status: 'active', cancel_at: iso(10), keep_status: true }));
  const a4 = await h.acct('otx_4');
  ok(a4.status === 'past_due', `F9: a cancellation for a billing error leaves it past due (got ${a4.status})`);
  const since2 = (await h.q1(`SELECT past_due_since FROM public.band_plans WHERE band_id = '${A}'`)).past_due_since;
  ok(since && String(since2) === String(since), 'F9: the grace clock keeps its first day');
  ok(a4.cancel_at !== null, 'F9: its end date is kept');
  // F9: an EXPIRATION, then a later CANCELLATION: it stays ended.
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_5', payer_user_id: ALICE, band_id: B, sku: 'pro_month' }));
  await h.apply('apple', ev({ type: 'EXPIRATION', subscription_id: 'otx_5', payer_user_id: ALICE, band_id: B, sku: 'pro_month', status: 'ended' }));
  await h.apply('apple', ev({ type: 'CANCELLATION', subscription_id: 'otx_5', payer_user_id: ALICE, band_id: B, sku: 'pro_month',
    status: 'active', cancel_at: iso(10), keep_status: true }));
  ok((await h.acct('otx_5')).status === 'ended' && (await h.plan(B)) === 'free', 'F9: a later cancellation never reopens an ended subscription');
  // F8: a scheduled pause keeps access until its date.
  await h.apply('google', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'gpa_6', payer_user_id: ALICE, band_id: D, sku: 'pro_month' }));
  await h.apply('google', ev({ type: 'SUBSCRIPTION_PAUSED', subscription_id: 'gpa_6', payer_user_id: ALICE, band_id: D, sku: 'pro_month',
    status: 'active', cancel_at: iso(5), keep_status: true }));
  const a6 = await h.acct('gpa_6');
  ok(a6.status === 'active' && (await h.plan(D)) === 'pro', `F8: a scheduled pause keeps Pro (got ${a6.status})`);
  ok(a6.cancel_at !== null, 'F8: until the pause date');
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
