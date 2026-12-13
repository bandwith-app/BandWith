// Local check of migration 241 (external review 12-13, R7 + F7 + F10, R6,
// F9's equal timestamps): an end always ends. A paid band past its
// account's end reads Free whatever the last webhook said, a daily job ends
// those accounts, an account whose payer was deleted still takes its ending
// event, a sandbox Bandleader never reaches a band off the list, and an older
// first event never overwrites a newer one.
// Tables: supabase/tests/fixtures/billing_base.sql; 222, 220, 224, 225 and
// 240 are loaded from the repository first.
// Failing first: with /dev/null as the migration the R7/F7/F10/R6/F9 checks fail.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_billing_backstop.pglite.mjs
//   node plans_billing_backstop.pglite.mjs <repo> <241>
//   node plans_billing_backstop.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/241_billing_period_end_backstop.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();
let n = 0;
async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '240_billing_paddle_price_payer']) {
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

// ---------------------------------------------------------------- R7 --
{
  const h = await fresh();
  ok(h.applied, 'the migration applies');
  await h.people(ALICE); await h.band(A, 9, ALICE); await h.band(B, 8, ALICE);
  // Pro on A, then the subscription's dates pass with no webhook.
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_a', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  ok((await h.plan(A)) === 'pro', 'R7: Pro while the period runs');
  await h.db.exec(`UPDATE public.billing_accounts SET current_period_end = now() - interval '3 days' WHERE provider_subscription_id = 'otx_a'`);
  ok((await h.plan(A)) === 'pro', 'R7: a renewal a few days late is inside the grace days');
  await h.db.exec(`UPDATE public.billing_accounts SET current_period_end = now() - interval '8 days' WHERE provider_subscription_id = 'otx_a'`);
  ok((await h.plan(A)) === 'free', `R7: past the period's end by the grace days, an 'active' row reads Free (got ${await h.plan(A)})`);
  await h.db.exec(`UPDATE public.billing_accounts SET current_period_end = now() + interval '20 days', cancel_at = now() - interval '2 hours' WHERE provider_subscription_id = 'otx_a'`);
  ok((await h.plan(A)) === 'pro', 'R7: a cancel a few hours ago still waits for its EXPIRATION (one day)');
  await h.db.exec(`UPDATE public.billing_accounts SET cancel_at = now() - interval '2 days' WHERE provider_subscription_id = 'otx_a'`);
  ok((await h.plan(A)) === 'free', 'R7: past cancel_at by a day, Free');
  ok((await h.plan(A, "now() - interval '3 days'")) === 'pro', 'R7: and Pro before that moment');

  // Bandleader rows follow their account's dates too.
  await h.people(BOB); await h.band(C, 7, BOB); await h.db.exec(`INSERT INTO public.bands (id, name) VALUES ('${id(4)}', 'b'); INSERT INTO public.band_members VALUES ('${id(4)}', '${BOB}', 'admin', true);`);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_bl', payer_user_id: BOB, sku: 'bandleader_month' }));
  ok((await h.plan(C)) === 'bandleader', 'R7: Bandleader covers C');
  await h.db.exec(`UPDATE public.billing_accounts SET current_period_end = now() - interval '9 days' WHERE provider_subscription_id = 'otx_bl'`);
  ok((await h.plan(C)) === 'free', 'R7: a Bandleader account past its end: Free too');

  // The daily job: both accounts ended, their bands follow, recorded for the owner.
  await h.db.exec(`UPDATE public.billing_accounts SET current_period_end = now() + interval '10 days', cancel_at = NULL WHERE provider_subscription_id = 'otx_a';
                   INSERT INTO public.billing_accounts (payer_user_id, plan, status, provider, provider_subscription_id, current_period_end, last_event_at)
                   VALUES ('${ALICE}', 'pro', 'active', 'paddle', 'sub_live', now() + interval '5 days', now() - interval '1 day')`);
  const job = await h.q1(`SELECT public.bw_billing_reconcile() AS n`);
  ok(job.n === 1, `R7: the job ends only the account past its end (got ${JSON.stringify(job)})`);
  ok((await h.acct('otx_bl')).status === 'ended' && (await h.acct('otx_a')).status === 'active' && (await h.acct('sub_live')).status === 'active',
    'R7: the Bandleader account is ended, the live ones stay');
  const rec = await h.q1(`SELECT type, error FROM public.billing_events WHERE type = 'RECONCILE_ENDED'`);
  ok(rec.error === 'period_end_backstop', `R7: a RECONCILE_ENDED row tells the owner (got ${JSON.stringify(rec)})`);
  const cron = await h.q1(`SELECT schedule, command FROM cron.job WHERE jobname = 'bw-billing-reconcile'`);
  ok(/bw_billing_reconcile/.test(cron.command ?? ''), 'R7: scheduled daily');
  // A late real renewal still applies after the job.
  const late = await h.apply('apple', ev({ occurred_at: iso(-1), subscription_id: 'otx_bl', payer_user_id: BOB, sku: 'bandleader_month', period_end: iso(29) }));
  ok(late.result === 'applied' && (await h.plan(C)) === 'bandleader', `R7: a late renewal brings it back (got ${JSON.stringify(late)})`);
}

// ---------------------------------------------------------------- F7 --
{
  const h = await fresh();
  await h.people(ALICE, BOB); await h.band(A, 9, ALICE, BOB);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_1', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  await h.db.exec(`DELETE FROM public.band_members WHERE user_id = '${ALICE}'; DELETE FROM public.profiles WHERE id = '${ALICE}';`);
  ok((await h.acct('otx_1')).payer_user_id === null, 'F7: the payer\'s deletion nulls the account\'s payer');
  const renew = await h.apply('apple', ev({ subscription_id: 'otx_1', payer_user_id: ALICE, band_id: A, sku: 'pro_month', period_end: iso(40) }));
  ok(renew.result === 'applied' && (await h.acct('otx_1')).payer_user_id === null, `F7: a renewal still applies, payer stays empty (got ${JSON.stringify(renew)})`);
  const x = ev({ type: 'EXPIRATION', status: 'ended', subscription_id: 'otx_1', payer_user_id: ALICE, band_id: A, sku: 'pro_month' });
  const r = await h.apply('apple', x);
  ok(r.result === 'applied', `F7: the EXPIRATION of a deleted payer's subscription applies (got ${JSON.stringify(r)})`);
  ok((await h.plan(A)) === 'free' && (await h.acct('otx_1')).status === 'ended', 'F7: the band is back on Free');
  ok(/payer_deleted/.test((await h.evError(x.event_id)) ?? ''), 'F7: flagged payer_deleted');
  const fresh7 = await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_new', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  ok(fresh7.result === 'refused' && fresh7.reason === 'no_payer', 'F7: a NEW subscription still needs a payer');
}

// --------------------------------------------------------------- F10 --
{
  const h = await fresh();
  await h.people(ALICE, BOB); await h.band(A, 9, ALICE); await h.band(B, 8, ALICE); await h.band(C, 7, BOB);
  await h.db.exec(`INSERT INTO plan_settings VALUES ('billing_sandbox', '{"band_ids": ["${A}", "${B}"], "user_ids": ["${ALICE}"]}')`);
  const buy = await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_sb', payer_user_id: ALICE, sku: 'bandleader_month' }), true);
  ok(buy.result === 'applied' && (await h.plan(A)) === 'bandleader' && (await h.plan(B)) === 'bandleader', `F10: the listed tester's Bandleader covers A and B (got ${JSON.stringify(buy)})`);
  await h.db.exec(`INSERT INTO band_members (band_id, user_id, role) VALUES ('${C}', '${ALICE}', 'admin')`);
  await h.q1(`SELECT public.bw_bandleader_sync(id) FROM public.billing_accounts WHERE provider_subscription_id = 'otx_sb'`);
  ok((await h.plan(C)) === 'free', `F10: a band off the sandbox list is never covered (got ${await h.plan(C)})`);
  const x = await h.apply('apple', ev({ type: 'EXPIRATION', status: 'ended', subscription_id: 'otx_sb', payer_user_id: ALICE, sku: 'bandleader_month' }), true);
  ok(x.result === 'applied' && (await h.plan(A)) === 'free' && (await h.plan(B)) === 'free', `F10: its EXPIRATION applies though the listing no longer matches (got ${JSON.stringify(x)})`);

  // A band taken off the list stops at once.
  const h2 = await fresh();
  await h2.people(ALICE); await h2.band(A, 9, ALICE); await h2.band(B, 8, ALICE);
  await h2.db.exec(`INSERT INTO plan_settings VALUES ('billing_sandbox', '{"band_ids": ["${A}", "${B}"], "user_ids": ["${ALICE}"]}')`);
  await h2.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_sb', payer_user_id: ALICE, sku: 'bandleader_month' }), true);
  await h2.db.exec(`UPDATE plan_settings SET value = '{"band_ids": ["${A}"], "user_ids": ["${ALICE}"]}' WHERE key = 'billing_sandbox'`);
  await h2.q1(`SELECT public.bw_bandleader_sync(id) FROM public.billing_accounts WHERE provider_subscription_id = 'otx_sb'`);
  ok((await h2.plan(A)) === 'bandleader' && (await h2.plan(B)) === 'free', 'F10: B, taken off the list, stops at once; A stays');
}

// ---------------------------------------------------------------- F9 --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 9, ALICE);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_1', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  const at = iso(-1);
  await h.apply('apple', ev({ type: 'EXPIRATION', occurred_at: at, status: 'ended', subscription_id: 'otx_1', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  const c = await h.apply('apple', ev({ type: 'CANCELLATION', occurred_at: at, status: 'active', cancel_at: at, subscription_id: 'otx_1', payer_user_id: ALICE, band_id: A, sku: 'pro_month' }));
  ok(c.result === 'stale' && (await h.plan(A)) === 'free', `F9: a live event at the EXPIRATION's moment does not reopen it (got ${JSON.stringify(c)})`);
}

// ---------------------------------------------------------------- R6 --
{
  // Two first events of one subscription at once: simulated by writing the
  // newer one's row while the older one is between its read and its write
  // (bw_is_band_admin runs there for a new Pro subscription).
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 9, ALICE);
  await h.db.exec(`
    CREATE OR REPLACE FUNCTION public.bw_is_band_admin(p uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE plpgsql AS $$
    BEGIN
      IF current_setting('test.race', true) = 'on' THEN
        PERFORM set_config('test.race', 'off', false);
        INSERT INTO public.billing_accounts (payer_user_id, plan, status, provider, provider_subscription_id, current_period_end, last_event_at, sku, band_id)
        VALUES (u, 'pro', 'canceled', 'paddle', 'sub_race', now() + interval '10 days', now(), 'pro_month', p);
      END IF;
      RETURN EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = u AND role = 'admin' AND COALESCE(is_active, true));
    END $$;
    SELECT set_config('test.race', 'on', false);`);
  const older = await h.apply('paddle', ev({ type: 'subscription.created', occurred_at: iso(-1), subscription_id: 'sub_race', customer_id: 'ctm_a',
    payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_m', sku: null }));
  ok(older.result === 'stale', `R6: the older first event does not overwrite the newer row (got ${JSON.stringify(older)})`);
  ok((await h.acct('sub_race')).status === 'canceled', 'R6: the newer status stays');
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
