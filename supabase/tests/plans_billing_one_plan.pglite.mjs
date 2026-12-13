// Local check of migration 244 (external review 12-13, F5 + F6 + F14 + F15 +
// F12): one payment, one plan. Bandleader is not offered over a running web/Play
// Pro (pro_running) nor when it would cover nothing (nothing_to_cover), Pro is
// not offered over BandWith's offer (granted), a subscription that could not
// take its band waits and takes it when the holder ends, and a full refund
// ends the plan.
// Tables: supabase/tests/fixtures/billing_base.sql; 222, 220, 224, 225, 240,
// 241 and 243 are loaded from the repository first.
// Failing first: with /dev/null as the migration the F5/F6/F14/F15/F12 checks fail.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_billing_one_plan.pglite.mjs
//   node plans_billing_one_plan.pglite.mjs <repo> <244>
//   node plans_billing_one_plan.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/244_billing_one_payment_one_plan.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();
let n = 0;
async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events']) {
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
const offer = async (h, u, b, p) => {
  await h.db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${u}"}', false)`);
  const o = (await h.q1(`SELECT public.bw_checkout_offer('${b}', '${p}') AS o`)).o ?? null;
  await h.db.exec(`SELECT set_config('request.jwt.claims', '', false)`);
  return o;
};
const grant = (h, b, days) => h.db.exec(`INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until)
  VALUES ('${b}', 'pro', 'grant', 'active', 'founding', now() + interval '${days} days')
  ON CONFLICT (band_id) DO UPDATE SET plan = 'pro', source = 'grant', status = 'active', grant_until = EXCLUDED.grant_until, billing_account_id = NULL`);

// ------------------------------------------------------------ F5 --
{
  const h = await fresh();
  ok(h.applied, 'the migration applies');
  await h.people(ALICE); await h.band(A, 9, ALICE); await h.band(B, 8, ALICE);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_p', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_m' }));
  ok((await h.plan(A)) === 'pro', 'F5: Alice pays Pro for A on the web');
  const o = await offer(h, ALICE, B, 'bandleader');
  ok(o?.ok === false && o?.reason === 'pro_running', `F5: no Bandleader while that Pro runs (got ${JSON.stringify(o)})`);
  await h.db.exec(`UPDATE public.billing_accounts SET cancel_at = now() + interval '10 days' WHERE provider_subscription_id = 'sub_p'`);
  ok((await offer(h, ALICE, B, 'bandleader'))?.ok === true, 'F5: once it is set to end, Bandleader is offered');
  // Bandleader starts, then ends while the Pro still runs: A goes back to the Pro.
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_bl', payer_user_id: ALICE, price_id: 'pri_bl_m' }));
  ok((await h.plan(A)) === 'bandleader', 'F5: Bandleader covers A');
  await h.apply('paddle', ev({ type: 'subscription.canceled', subscription_id: 'sub_bl', payer_user_id: ALICE, price_id: 'pri_bl_m', status: 'ended' }));
  ok((await h.plan(A)) === 'pro', `F5: when Bandleader ends, the Pro still paid takes A back (got ${await h.plan(A)})`);
  // An App Store Pro does not block Bandleader (it is upgraded in its group).
  await h.people(BOB); await h.band(C, 7, BOB); await h.band(D, 6, BOB);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_b', payer_user_id: BOB, band_id: C, sku: 'pro_month' }));
  ok((await offer(h, BOB, D, 'bandleader'))?.ok === true, 'F5: an App Store Pro is upgraded, not blocked');
}

// ------------------------------------------------------- F6 + F15 --
{
  const h = await fresh();
  await h.people(ALICE, BOB); await h.band(A, 9, ALICE, BOB); await h.band(B, 8, ALICE);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_1', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_m' }));
  const r = await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_2', payer_user_id: BOB, band_id: A, price_id: 'pri_pro_m' }));
  ok(String(r.note ?? '').includes('band_paid_by_other'), 'F6: the second payment is flagged for a refund');
  await h.apply('paddle', ev({ type: 'subscription.canceled', subscription_id: 'sub_1', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_m', status: 'ended' }));
  const row = await h.q1(`SELECT a.provider_subscription_id AS s FROM public.band_plans bp JOIN public.billing_accounts a ON a.id = bp.billing_account_id WHERE bp.band_id = '${A}'`);
  ok((await h.plan(A)) === 'pro' && row.s === 'sub_2', `F6: when the first ends, the waiting one takes A (got ${await h.plan(A)}, ${row.s})`);

  // F15: BandWith's offer on B.
  await grant(h, B, 30);
  const o = await offer(h, ALICE, B, 'pro');
  ok(o?.ok === false && o?.reason === 'granted', `F15: no Pro over BandWith's offer (got ${JSON.stringify(o)})`);
  const g = await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_3', payer_user_id: ALICE, band_id: B, price_id: 'pri_pro_m' }));
  const gb = await h.q1(`SELECT source, grant_until FROM public.band_plans WHERE band_id = '${B}'`);
  ok(String(g.note ?? '').includes('band_granted') && gb.source === 'grant' && gb.grant_until !== null, `F15: a payment that comes anyway keeps the offer (got ${g.note}, ${gb.source})`);
  await h.db.exec(`UPDATE public.band_plans SET grant_until = now() - interval '1 hour' WHERE band_id = '${B}'`);
  const n = await h.q1(`SELECT public.bw_billing_reconcile() AS n`);
  ok(!n.error && (await h.plan(B)) === 'pro', `F15: when the offer ends, the daily job gives B to the subscription (got ${await h.plan(B)})`);
}

// ----------------------------------------------------------- F14 --
{
  const h = await fresh();
  await h.people(ALICE, CAROL); await h.band(A, 9, ALICE); await h.band(B, 8, ALICE, CAROL);
  await grant(h, A, 30);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_c', payer_user_id: CAROL, band_id: B, price_id: 'pri_pro_m' }));
  const o = await offer(h, ALICE, A, 'bandleader');
  ok(o?.ok === false && o?.reason === 'nothing_to_cover', `F14: no Bandleader when every band is held already (got ${JSON.stringify(o)})`);
  await h.db.exec(`UPDATE public.band_plans SET grant_until = now() - interval '1 hour' WHERE band_id = '${A}'`);
  ok((await offer(h, ALICE, A, 'bandleader'))?.ok === true, 'F14: once a band needs it, Bandleader is offered');
}

// ----------------------------------------------------------- F12 --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 9, ALICE);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_r', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_m' }));
  const r = await h.apply('paddle', { event_id: `e_${++n}`, type: 'adjustment.updated', kind: 'refund', occurred_at: iso(-1), subscription_id: 'sub_r' });
  ok(r.result === 'applied' && (await h.plan(A)) === 'free', `F12: a full refund ends the plan now (got ${JSON.stringify(r)})`);
  ok((await h.evError(`e_${n}`)) === 'refunded', 'F12: recorded as refunded');
  const r2 = await h.apply('paddle', { event_id: `e_${++n}`, type: 'adjustment.updated', kind: 'refund', occurred_at: iso(-1), subscription_id: 'sub_none' });
  ok(r2.result === 'recorded' && (await h.evError(`e_${n}`)) === 'refund_no_account', 'F12: a refund for no account is only recorded');
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
