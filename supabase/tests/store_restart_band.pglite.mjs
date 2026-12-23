// Local check of migration 315: an App Store subscription that is over and is bought again
// keeps its id (one per Apple ID and group), so it comes back as a RENEWAL. It pays for the
// band it is bought for now; before, the first band got Pro back and the new one stayed on Free.
// The first case is what happened on Dec 23 on a real iPad, with made-up ids.
// Tables: supabase/tests/fixtures/billing_base.sql; the billing migrations 220 to 311 are
// loaded from the repository first.
// Failing first: with /dev/null as the migration the restart checks fail and the ones for
// what must stay on its band pass.
//
//   node supabase/tests/pglite-runner/run.mjs . store_restart_band.pglite.mjs
//   node store_restart_band.pglite.mjs <repo> <315>
//   node store_restart_band.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/315_store_restart_band.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [A, B, C] = [1, 2, 3].map(id);
const [ALICE, BOB] = [10, 11].map(id);
const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();

let n = 0;
async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  await db.exec(`CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND COALESCE(is_active, true)) $$;`);
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '227_plans_sandbox_enforced',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan',
    '280_founding_price_in_free_months', '311_ios_review_window']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
    ('billing_products', '{"pro": {"plan": "pro", "offering": "standard", "period": "month"},
                           "leader": {"plan": "bandleader", "offering": "standard", "period": "month"}}')`);
  // Alice runs A and B; Bob runs C.
  await db.exec([ALICE, BOB].map((u) => `INSERT INTO public.profiles VALUES ('${u}');`).join(''));
  const band = (b, days, ...admins) => db.exec(`INSERT INTO public.bands (id, name, created_at) VALUES ('${b}', 'b', now() + interval '${days} days');` +
    admins.map((x) => `INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${b}', '${x}', 'admin');`).join(''));
  await band(A, -90, ALICE); await band(B, -80, ALICE); await band(C, -0.1, BOB);
  let applied = true;
  try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
  const q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
  return {
    db, applied, q1,
    plan: async (b) => (await q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p ?? null,
    acct: (s) => q1(`SELECT * FROM public.billing_accounts WHERE provider_subscription_id = '${s}'`),
    apply: async (e, provider = 'apple', sandbox = false) => {
      const res = await q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(e).replace(/'/g, "''")}'::jsonb, ${sandbox}) AS r`);
      return res.r ?? res;
    },
  };
}
const ev = (days, o) => ({ event_id: `e_${++n}`, type: 'RENEWAL', kind: 'subscription', occurred_at: iso(days), status: 'active',
  period_end: iso(10), sku: 'pro', payer_user_id: ALICE, customer_id: o.payer_user_id ?? ALICE, subscription_id: 'otx', ...o });
const bought = (h, o = {}) => h.apply(ev(-40, { type: 'INITIAL_PURCHASE', band_id: A, ...o }));
const over = (h, reason, o = {}) => h.apply(ev(-10, { type: 'EXPIRATION', status: 'ended', band_id: A, period_end: iso(-10), ...(reason ? { end_reason: reason } : {}), ...o }));

// ------------------------------------------------ Dec 23, on the iPad --
{
  const h = await fresh();
  ok(h.applied, 'the migration applies');
  await h.db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('billing_sandbox', '{"band_ids": ["${A}"], "user_ids": []}'),
    ('ios_review_window', '{"since": "${iso(-1)}"}')`);
  await h.apply(ev(-16, { type: 'INITIAL_PURCHASE', band_id: A }), 'apple', true);
  await h.apply(ev(-4, { type: 'EXPIRATION', status: 'ended', band_id: A, period_end: iso(-4) }), 'apple', true);
  // Restore purchases on the new account: RevenueCat moves the old one, no band yet.
  await h.apply(ev(-0.02, { type: 'TRANSFER', status: 'ended', subscription_id: 'tx_latest', payer_user_id: BOB, band_id: null, period_end: iso(-4), transfer_from: [ALICE] }), 'apple', true);
  ok((await h.plan(C)) === 'free' && (await h.plan(A)) === 'free', 'iPad: a restore of a subscription that is over gives nobody Pro');
  const r = await h.apply(ev(-0.01, { payer_user_id: BOB, band_id: C }), 'apple', true);
  ok((await h.plan(C)) === 'pro', `iPad: the band just bought for is on Pro (got ${await h.plan(C)}, ${JSON.stringify(r)})`);
  ok((await h.plan(A)) === 'free', `iPad: the old band stays on Free (got ${await h.plan(A)})`);
  ok((await h.acct('otx')).band_id === C, 'iPad: the account names the new band');
  await h.apply(ev(-0.005, { type: 'EXPIRATION', status: 'ended', payer_user_id: BOB, band_id: C }), 'apple', true);
  ok((await h.plan(C)) === 'free', 'iPad: its end puts the new band back on Free');
}

// --------------------------------------------- one person, two bands --
for (const reason of ['UNSUBSCRIBE', 'CUSTOMER_SUPPORT', 'PRICE_INCREASE', 'UNKNOWN', null]) {
  const h = await fresh();
  await bought(h); await over(h, reason);
  await h.apply(ev(-1, { band_id: B }));
  ok((await h.plan(B)) === 'pro' && (await h.plan(A)) === 'free', `ended (${reason ?? 'no reason'}), bought again for B: B has Pro, A is free (got ${await h.plan(B)}, ${await h.plan(A)})`);
}
{
  const h = await fresh();
  await bought(h); await over(h, 'UNSUBSCRIBE');
  await h.apply(ev(-1, { band_id: A }));
  ok((await h.plan(A)) === 'pro' && (await h.plan(B)) === 'free', 'bought again for the same band: it has Pro');
}
{
  // Bandleader that ended, then Pro for one band.
  const h = await fresh();
  await bought(h); await h.apply(ev(-30, { type: 'PRODUCT_CHANGE', sku: 'leader' })); await over(h, 'UNSUBSCRIBE', { sku: 'leader' });
  await h.apply(ev(-1, { band_id: B }));
  ok((await h.plan(B)) === 'pro' && (await h.plan(A)) === 'free', `after Bandleader, Pro for B: B has it (got ${await h.plan(B)}, ${await h.plan(A)})`);
}

// ------------------------------------------------ what keeps its band --
const stays = async (msg, setup, last, provider = 'apple') => {
  const h = await fresh();
  await setup(h);
  await h.apply(last, provider);
  ok((await h.plan(A)) === 'pro' && (await h.plan(B)) === 'free', `stays on A: ${msg} (got A ${await h.plan(A)}, B ${await h.plan(B)})`);
};
await stays('a renewal of a live subscription', (h) => bought(h), ev(-1, { band_id: B }));
await stays('auto-renew off but the period still runs', async (h) => {
  await bought(h); await h.apply(ev(-20, { type: 'CANCELLATION', keep_status: true, cancel_at: iso(5), band_id: A }));
}, ev(-1, { band_id: B }));
// RevenueCat sends a CANCELLATION with a date for a failed payment too; the two may arrive in either order.
const issue = (days) => ev(days, { type: 'BILLING_ISSUE', status: 'past_due', band_id: A });
const cancelled = (days) => ev(days, { type: 'CANCELLATION', keep_status: true, cancel_at: iso(-3), band_id: A });
await stays('a payment recovered while the store retries', async (h) => { await bought(h); await h.apply(issue(-3)); await h.apply(cancelled(-2.9)); }, ev(-1, { band_id: B }));
await stays('the same, its messages the other way round', async (h) => { await bought(h); await h.apply(cancelled(-2.9)); await h.apply(issue(-3)); }, ev(-1, { band_id: B }));
await stays('auto-renew back on, that message lost', async (h) => { await bought(h); await h.apply(cancelled(-20)); }, ev(-1, { band_id: B }));
await stays('a failed payment our daily job ended, then recovered', async (h) => {
  await bought(h, { period_end: iso(-20) }); await over(h, 'UNSUBSCRIBE', { occurred_at: iso(-35), period_end: iso(-35) });
  await h.apply(ev(-30, { band_id: A, period_end: iso(-20) })); await h.apply(ev(-19, { type: 'BILLING_ISSUE', status: 'past_due', band_id: A, period_end: iso(-20) }));
  await h.q1('SELECT public.bw_billing_reconcile() AS n');
  ok((await h.acct('otx')).status === 'ended', 'the daily job ended it');
}, ev(-1, { band_id: B }));
await stays('a payment recovered within 60 days', async (h) => { await bought(h); await over(h, 'BILLING_ERROR'); }, ev(-1, { band_id: B }));
await stays('a refund reversed', async (h) => { await bought(h); await over(h, 'CUSTOMER_SUPPORT'); }, ev(-1, { type: 'REFUND_REVERSED', band_id: B }));
await stays('an event with no band', async (h) => { await bought(h); await over(h, 'UNSUBSCRIBE'); }, ev(-1, { band_id: null }));
await stays('a band the payer does not run', async (h) => { await bought(h); await over(h, 'UNSUBSCRIBE'); }, ev(-1, { band_id: C }));
{
  const h = await fresh();
  await h.apply(ev(-40, { type: 'INITIAL_PURCHASE', band_id: A }), 'google');
  await h.apply(ev(-10, { type: 'EXPIRATION', status: 'ended', band_id: A, end_reason: 'UNKNOWN' }), 'google');
  await h.apply(ev(-1, { band_id: B }), 'google');
  ok((await h.plan(A)) === 'pro' && (await h.plan(B)) === 'free', 'stays on A: Google Play, where a new purchase has a new id');
}
{
  // A failed payment older than 60 days is over: a new purchase.
  const h = await fresh();
  await h.apply(ev(-120, { type: 'INITIAL_PURCHASE', band_id: A }));
  await h.apply(ev(-70, { type: 'EXPIRATION', status: 'ended', band_id: A, end_reason: 'BILLING_ERROR' }));
  await h.apply(ev(-1, { band_id: B }));
  ok((await h.plan(B)) === 'pro' && (await h.plan(A)) === 'free', 'a failed payment from more than 60 days ago: bought again for B, B has Pro');
}
{
  // B already has a live plan of its own: never two payments fighting for a band.
  const h = await fresh();
  await bought(h); await over(h, 'UNSUBSCRIBE');
  await h.apply(ev(-5, { type: 'INITIAL_PURCHASE', subscription_id: 'gpa', band_id: B }), 'google');
  const r = await h.apply(ev(-1, { band_id: B }));
  ok((await h.plan(B)) === 'pro' && String(r.note).includes('band_paid_by_other'), `B paid by another subscription keeps it, flagged (got ${r.note})`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
