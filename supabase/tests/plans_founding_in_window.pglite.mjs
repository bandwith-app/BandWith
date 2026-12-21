// Local check of migration 280 (feedback 12-20 #174, Terms §6): a founding
// band can subscribe at the founding price during its free months. 244 (F15)
// answered 'granted' to Pro over the founding months and 'nothing_to_cover'
// to Bandleader, so the founding price was never reachable.
// Now: Pro and Bandleader are offered at the founder offering inside the
// window; the payment takes the band at once and keeps the founding price
// after the window; a plan that ends early (refund, cancel, daily job) gives
// the band back its founding months until they end; once they are over the
// band goes to Free. Every other offer from BandWith still answers 'granted'.
// Tables: supabase/tests/fixtures/billing_base.sql; 222, 220, 224, 225, 240,
// 241, 243 and 244 are loaded from the repository first.
// Review 12-21: a Bandleader takes founding months only at the founding price
// and only from its payer's own bands (a co-admin's founding band keeps them),
// covers them after Free bands, says so before paying; a band it stops
// covering gets them back; a restore moves the founding price only to a
// founding band.
// Failing first: with /dev/null as the migration the offer, payment, Bandleader
// and early-end checks fail; with 280 before the review the review checks fail.
//
//   node supabase/tests/pglite-runner/run.mjs . plans_founding_in_window.pglite.mjs
//   node plans_founding_in_window.pglite.mjs <repo> <280>
//   node plans_founding_in_window.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/280_founding_price_in_free_months.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();
let n = 0;
async function fresh() {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
    ('billing_products', '{"pro_month": {"plan": "pro", "offering": "standard", "period": "month", "paddle_price_id": "pri_pro_m"},
                           "founding_pro_month": {"plan": "pro", "offering": "founder", "period": "month", "paddle_price_id": "pri_pro_f"},
                           "bandleader_month": {"plan": "bandleader", "offering": "standard", "period": "month", "paddle_price_id": "pri_bl_m"},
                           "founding_bandleader_month": {"plan": "bandleader", "offering": "founder", "period": "month", "paddle_price_id": "pri_bl_f"},
                           "founding_pro_year": {"plan": "pro", "offering": "founder", "period": "year", "paddle_price_id": "pri_pro_fy"}}');
    INSERT INTO public.platform_switches VALUES ('plans_checkout', true);`);
  let applied = true;
  try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
  const q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
  return {
    db, q1, applied,
    plan: async (b, at = 'now()') => (await q1(`SELECT public.bw_band_effective_plan('${b}', ${at}) AS p`)).p ?? null,
    row: (b) => q1(`SELECT bp.*, a.provider_subscription_id AS sub, a.founding FROM public.band_plans bp
                     LEFT JOIN public.billing_accounts a ON a.id = bp.billing_account_id WHERE bp.band_id = '${b}'`),
    people: (...u) => db.exec(u.map((x) => `INSERT INTO public.profiles VALUES ('${x}');`).join('')),
    band: (b, days, ...admins) => db.exec(`INSERT INTO public.bands (id, name, created_at) VALUES ('${b}', 'b', now() - interval '${days} days');` +
      admins.map((x) => `INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${b}', '${x}', 'admin');`).join('')),
    acct: (s) => q1(`SELECT * FROM public.billing_accounts WHERE provider_subscription_id = '${s}'`),
    apply: async (provider, e, sandbox = false) => {
      const res = await q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(e).replace(/'/g, "''")}'::jsonb, ${sandbox}) AS r`);
      return res.r ?? res;
    },
  };
}
const ev = (o) => ({ event_id: `e_${++n}`, type: 'RENEWAL', kind: 'subscription', occurred_at: iso(-1 + n / 1000),
  status: 'active', period_end: iso(30), ...o });
const [A, B, C] = [1, 2, 3].map(id);
const [ALICE, BOB, CAROL] = [10, 11, 12].map(id);
const [X, Y] = [4, 5].map(id);

const offer = async (h, u, b, p) => {
  await h.db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${u}"}', false)`);
  const o = (await h.q1(`SELECT public.bw_checkout_offer('${b}', '${p}') AS o`)).o ?? null;
  await h.db.exec(`SELECT set_config('request.jwt.claims', '', false)`);
  return o;
};
// What bw_founding_grant (220) writes on launch day: the founder row and the grant.
const founding = (h, b, days) => h.db.exec(`
  INSERT INTO public.plan_founders (band_id, reason, window_until) VALUES ('${b}', 'founding', now() + interval '${days} days')
  ON CONFLICT (band_id) DO UPDATE SET window_until = EXCLUDED.window_until, ended_at = NULL;
  INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until)
  VALUES ('${b}', 'pro', 'grant', 'active', 'founding', now() + interval '${days} days')
  ON CONFLICT (band_id) DO UPDATE SET plan = 'pro', source = 'grant', status = 'active', grant_reason = 'founding',
    grant_until = EXCLUDED.grant_until, billing_account_id = NULL`);
// The window passes (both the founder row and the grant).
const windowOver = (h, b) => h.db.exec(`
  UPDATE public.plan_founders SET window_until = now() - interval '1 hour' WHERE band_id = '${b}';
  UPDATE public.band_plans SET grant_until = now() - interval '1 hour' WHERE band_id = '${b}' AND source = 'grant'`);

// ------------------------------------------- Pro inside the window --
{
  const h = await fresh();
  ok(h.applied, 'the migration applies');
  await h.people(ALICE); await h.band(A, 90, ALICE);
  await founding(h, A, 60);
  const o = await offer(h, ALICE, A, 'pro');
  ok(o?.ok === true && o?.offering === 'founder', `Pro is offered at the founding price during the free months (got ${JSON.stringify(o)})`);

  const r = await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_f', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  const row = await h.row(A);
  ok(r.result === 'applied' && !String(r.note ?? '').includes('band_granted'), `the payment is not flagged for a refund (got ${JSON.stringify(r)})`);
  ok(row.source === 'paddle' && row.sub === 'sub_f' && row.founding === true, `the payment takes the band at once, founding price (got ${row.source}, ${row.sub}, ${row.founding})`);
  ok((await h.plan(A)) === 'pro', 'the band reads Pro');

  // The window ends: the founding price stays with the live subscription.
  await h.db.exec(`UPDATE public.plan_founders SET window_until = now() - interval '1 hour' WHERE band_id = '${A}'`);
  const st = (await h.q1(`SELECT public.bw_founder_status_at('${A}', '${ALICE}', now()) AS s`)).s;
  ok(st?.founder === true, `after the window, the live subscription keeps the founding status (got ${JSON.stringify(st)})`);
  const renew = await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_f', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f', period_end: iso(60) }));
  ok(renew.founding === true && !String(renew.note ?? '').includes('founder_price_without_founder_status'), `a renewal after the window keeps the founding price (got ${JSON.stringify(renew)})`);
  ok((await offer(h, ALICE, A, 'pro'))?.reason === 'already_paid', 'a second Pro is still refused (already_paid)');
}

// ---------------------------------- refund inside the window: back --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 90, ALICE);
  await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_r', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  await h.apply('paddle', { event_id: `e_${++n}`, type: 'adjustment.updated', kind: 'refund', occurred_at: iso(0), subscription_id: 'sub_r' });
  const row = await h.row(A);
  ok((await h.plan(A)) === 'pro' && row.source === 'grant' && row.grant_reason === 'founding',
    `a refund inside the window gives back the founding months (got ${await h.plan(A)}, ${row.source}, ${row.grant_reason})`);
  const until = await h.q1(`SELECT abs(extract(epoch FROM (bp.grant_until - pf.window_until))) < 1 AS same FROM public.band_plans bp
                             JOIN public.plan_founders pf ON pf.band_id = bp.band_id WHERE bp.band_id = '${A}'`);
  ok(until.same === true, 'the founding months end on the same day as before');
  ok((await offer(h, ALICE, A, 'pro'))?.ok === true, 'the band can subscribe again inside the window');

  // A cancellation that ends the subscription (ended event) inside the window: same.
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_c', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  ok((await h.row(A)).sub === 'sub_c', 'subscribed again');
  await h.apply('paddle', ev({ type: 'subscription.canceled', subscription_id: 'sub_c', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f', status: 'ended' }));
  const row2 = await h.row(A);
  ok(row2.source === 'grant' && (await h.plan(A)) === 'pro', `an ended subscription inside the window gives back the founding months (got ${row2.source})`);
}

// ------------------------------- the daily job, inside and after --
{
  const h = await fresh();
  await h.people(ALICE, BOB); await h.band(A, 90, ALICE); await h.band(B, 90, BOB);
  await founding(h, A, 60); await founding(h, B, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_a', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_b', payer_user_id: BOB, band_id: B, price_id: 'pri_pro_f' }));
  // Both subscriptions are past their end (no webhook came); B's window is over too.
  await h.db.exec(`UPDATE public.billing_accounts SET current_period_end = now() - interval '30 days', cancel_at = now() - interval '30 days'`);
  await h.db.exec(`UPDATE public.plan_founders SET window_until = now() - interval '1 hour' WHERE band_id = '${B}'`);
  const r = await h.q1(`SELECT public.bw_billing_reconcile() AS n`);
  ok(!r.error && r.n === 2, `the daily job ends both (got ${JSON.stringify(r)})`);
  ok((await h.row(A)).source === 'grant' && (await h.plan(A)) === 'pro', 'A, inside its window, goes back to its founding months');
  ok((await h.plan(B)) === 'free' && (await h.row(B)).source === 'paddle', 'B, past its window, goes to Free');
}

// ------------------------------------------ Bandleader in the window --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 90, ALICE); await h.band(B, 90, ALICE);
  await founding(h, A, 60); await founding(h, B, 60);
  const o = await offer(h, ALICE, A, 'bandleader');
  ok(o?.ok === true && o?.offering === 'founder', `Bandleader is offered at the founding price over founding months (got ${JSON.stringify(o)})`);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_bl', payer_user_id: ALICE, price_id: 'pri_bl_f' }));
  const [ra, rb] = [await h.row(A), await h.row(B)];
  ok(ra.plan === 'bandleader' && rb.plan === 'bandleader' && ra.sub === 'sub_bl' && ra.founding === true,
    `Bandleader covers both founding bands at once (got ${ra.plan}/${rb.plan}, ${ra.sub}, ${ra.founding})`);
  await h.apply('paddle', ev({ type: 'subscription.canceled', subscription_id: 'sub_bl', payer_user_id: ALICE, price_id: 'pri_bl_f', status: 'ended' }));
  ok((await h.row(A)).source === 'grant' && (await h.row(B)).source === 'grant' && (await h.plan(B)) === 'pro',
    'Bandleader ended inside the window: both bands go back to their founding months');
}

// ------------------- review M1: a co-admin's founding band is not taken --
{
  const h = await fresh();
  await h.people(ALICE, CAROL);
  // Alice runs two ordinary bands and is co-admin of Carol's founding band C.
  await h.band(X, 120, ALICE); await h.band(Y, 110, ALICE); await h.band(C, 90, CAROL, ALICE);
  await founding(h, C, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_std', payer_user_id: ALICE, price_id: 'pri_bl_m' }));
  const rc = await h.row(C);
  ok(rc.source === 'grant' && rc.grant_reason === 'founding', `a standard Bandleader leaves a co-admin's founding band on its founding months (got ${rc.source}, ${rc.plan})`);
  ok((await h.row(X)).plan === 'bandleader', 'it covers the payer\u2019s ordinary bands');
  const o = await offer(h, CAROL, C, 'pro');
  ok(o?.ok === true && o?.offering === 'founder', `Carol can still subscribe C at the founding price (got ${JSON.stringify(o)})`);
}
{
  const h = await fresh();
  await h.people(ALICE, CAROL);
  // Alice runs her own founding band A and is co-admin of Carol's founding band C.
  await h.band(A, 120, ALICE); await h.band(C, 90, CAROL, ALICE);
  await founding(h, A, 60); await founding(h, C, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_fbl', payer_user_id: ALICE, price_id: 'pri_bl_f' }));
  const [ra, rc] = [await h.row(A), await h.row(C)];
  ok(ra.plan === 'bandleader' && ra.founding === true, `a founding Bandleader takes its payer's own founding band (got ${ra.plan}, ${ra.founding})`);
  ok(rc.source === 'grant', `but not a co-admin's founding band (got ${rc.source}, ${rc.plan})`);
}
{
  const h = await fresh();
  await h.people(ALICE, CAROL);
  // Only founding bands, every one shared with another admin: nothing to cover yet.
  await h.band(A, 120, ALICE, CAROL); await h.band(B, 90, ALICE, CAROL);
  await founding(h, A, 60); await founding(h, B, 60);
  const o = await offer(h, ALICE, A, 'bandleader');
  ok(o?.reason === 'nothing_to_cover', `Bandleader over co-admins' founding months: nothing to cover (got ${JSON.stringify(o)})`);
}

// ------------------------ review M2: Free bands before founding months --
{
  const h = await fresh();
  await h.db.exec(`UPDATE public.plan_settings SET value = '2' WHERE key = 'bandleader_band_cap'`);
  await h.people(ALICE);
  await h.band(A, 200, ALICE); await h.band(B, 100, ALICE); await h.band(C, 50, ALICE);
  await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_cap', payer_user_id: ALICE, price_id: 'pri_bl_f' }));
  const [ra, rb, rc] = [await h.row(A), await h.row(B), await h.row(C)];
  ok(rb.plan === 'bandleader' && rc.plan === 'bandleader' && ra.source === 'grant',
    `cap 2: the two Free bands are covered, the founding band keeps its free months (got ${ra.source}/${rb.plan}/${rc.plan})`);
  // What the app shows before paying: which bands' founding months it would take.
  await h.db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${ALICE}"}', false)`);
  const off = (await h.q1(`SELECT public.bw_bandleader_offer() AS o`)).o;
  await h.db.exec(`SELECT set_config('request.jwt.claims', '', false)`);
  const fa = off?.bands?.find((b) => b.band_id === A);
  ok(!fa?.founding_until, `review 2: over the cap the offer does not promise A's founding months (got ${JSON.stringify(fa)})`);
}

// ------- review 2 M1: the founding line only where the Bandleader takes the band --
const blOffer = async (h, u) => {
  await h.db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${u}"}', false)`);
  const o = (await h.q1(`SELECT public.bw_bandleader_offer() AS o`)).o;
  await h.db.exec(`SELECT set_config('request.jwt.claims', '', false)`);
  return o;
};
{
  const h = await fresh();
  await h.people(ALICE);
  await h.band(A, 200, ALICE); await h.band(B, 100, ALICE); await h.band(C, 50, ALICE);
  await founding(h, A, 60);
  await h.db.exec(`UPDATE public.plan_settings SET value = '3' WHERE key = 'bandleader_band_cap'`);
  let fa = (await blOffer(h, ALICE))?.bands?.find((b) => b.band_id === A);
  ok(!!fa?.founding_until, `before paying, within the cap: the offer marks A's founding months (got ${JSON.stringify(fa)})`);
  await h.db.exec(`UPDATE public.plan_settings SET value = '2' WHERE key = 'bandleader_band_cap'`);
  fa = (await blOffer(h, ALICE))?.bands?.find((b) => b.band_id === A);
  ok(!fa?.founding_until, `before paying, over the cap after the Free bands: A is not marked (got ${JSON.stringify(fa)})`);
}
{
  const h = await fresh();
  await h.people(ALICE);
  // Alice pays a standard Bandleader for X and Y, then gets a founding band A.
  await h.band(X, 200, ALICE); await h.band(Y, 100, ALICE);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_std2', payer_user_id: ALICE, price_id: 'pri_bl_m' }));
  await h.band(A, 10, ALICE); await founding(h, A, 60);
  await h.q1(`SELECT public.bw_bandleader_sync(id) FROM public.billing_accounts WHERE provider_subscription_id = 'sub_std2'`);
  ok((await h.row(A)).source === 'grant', 'a standard-price Bandleader leaves A on its founding months');
  const fa = (await blOffer(h, ALICE))?.bands?.find((b) => b.band_id === A);
  ok(!fa?.founding_until, `and the offer does not say it covers them (got ${JSON.stringify(fa)})`);
}

// ------------- review M3: a band no longer covered gets its months back --
{
  const h = await fresh();
  await h.people(ALICE);
  await h.band(A, 120, ALICE); await h.band(B, 90, ALICE);
  await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_m3', payer_user_id: ALICE, price_id: 'pri_bl_f' }));
  ok((await h.row(A)).plan === 'bandleader', 'the Bandleader covers A');
  // Coverage ran out (the payer left A, or the cap went down) inside A's window.
  await h.db.exec(`UPDATE public.band_plans SET covered_until = now() - interval '1 hour' WHERE band_id = '${A}'`);
  await h.q1(`SELECT public.bw_billing_reconcile() AS n`);
  const ra = await h.row(A);
  ok(ra.source === 'grant' && (await h.plan(A)) === 'pro', `the daily job gives A back its founding months (got ${ra.source}, ${await h.plan(A)})`);
}

// --------- review L1: a restore moves the founding price to founding bands only --
{
  const h = await fresh();
  await h.people(ALICE, BOB);
  await h.band(A, 120, ALICE); await h.band(X, 90, BOB);
  await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_mv', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  const r = await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_mv', payer_user_id: BOB, band_id: X, price_id: 'pri_pro_f' }));
  const rx = await h.row(X);
  ok(rx.sub === 'sub_mv' && rx.founding === false, `moved to Bob's ordinary band: no founding price there (got ${rx.sub}, ${rx.founding}, ${r.note})`);
  ok((await h.row(A)).source === 'grant', 'A gets its founding months back');
}
{
  const h = await fresh();
  await h.people(ALICE, BOB);
  // Review 2 M2: X had founding months, over now, and never subscribed: not a founder.
  await h.band(A, 120, ALICE); await h.band(X, 400, BOB);
  await founding(h, A, 60); await founding(h, X, 60);
  // Over before the events below (they are dated about a day ago).
  await h.db.exec(`UPDATE public.plan_founders SET window_until = now() - interval '3 days' WHERE band_id = '${X}';
    UPDATE public.band_plans SET grant_until = now() - interval '3 days' WHERE band_id = '${X}'`);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_mv2', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  const r = await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_mv2', payer_user_id: BOB, band_id: X, price_id: 'pri_pro_f' }));
  const rx = await h.row(X);
  ok(rx.sub === 'sub_mv2' && rx.founding === false, `moved to a band whose founding months are over: no founding price (got ${rx.sub}, ${rx.founding}, ${r.note})`);
}

{
  const h = await fresh();
  await h.people(ALICE, BOB, CAROL);
  // Review 12-21 (3): X's founding months are over, but Carol's own founding plan on X
  // is live (X still reads as a founder). A restore of Alice's founding Pro to X
  // waits behind Carol's plan and must not carry the founding price there.
  await h.band(A, 120, ALICE); await h.band(X, 400, BOB, CAROL);
  await founding(h, A, 60); await founding(h, X, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_cx', payer_user_id: CAROL, band_id: X, price_id: 'pri_pro_f' }));
  await h.db.exec(`UPDATE public.plan_founders SET window_until = now() - interval '3 days' WHERE band_id = '${X}'`);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_mv3', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  const r = await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_mv3', payer_user_id: BOB, band_id: X, price_id: 'pri_pro_f' }));
  const a = await h.acct('sub_mv3');
  ok(a.founding === false, `a founder status lent by another payer's plan does not carry the founding price (got ${a.founding}, ${r.note})`);
  // Review 12-21 (4): the next renewal doesn't give it back.
  await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_mv3', payer_user_id: BOB, band_id: X, price_id: 'pri_pro_f' }));
  ok((await h.acct('sub_mv3')).founding === false, 'and the next renewal does not give the founding price back');
  // Review 12-21 (5): and X is offered the standard price, as billing will decide.
  ok((await offer(h, BOB, X, 'pro'))?.offering !== 'founder', `after X's months, Pro is not offered at the founding price (got ${JSON.stringify(await offer(h, BOB, X, 'pro'))})`);
  // A first founder-price Pro for X, bought now, gets no founding price either: X's months are over.
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_new_x', payer_user_id: BOB, band_id: X, price_id: 'pri_pro_f' }));
  ok((await h.acct('sub_new_x')).founding === false, 'a new founder-price Pro on X after its months ended has no founding price');
}
{
  const h = await fresh();
  await h.people(ALICE);
  // Review 12-21 (3): a sandbox Bandleader covers listed bands only, and the offer says the same.
  await h.band(Y, 300, ALICE); await founding(h, Y, 60);   // Alice is a founder: the founding price is hers
  await h.db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('billing_sandbox', '{"band_ids": ["${A}", "${Y}"], "user_ids": ["${ALICE}"]}')`);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_sb', payer_user_id: ALICE, price_id: 'pri_bl_f' }), true);
  ok((await h.row(Y)).plan === 'bandleader', 'the sandbox Bandleader covers the listed band Y');
  // Later: a listed founding band A and an unlisted Free band C join, cap 2. The offer is read
  // before any sync (the member trigger, 222, would sync at once: held off here).
  await h.db.exec('ALTER TABLE public.band_members DISABLE TRIGGER USER');
  await h.band(A, 120, ALICE); await founding(h, A, 60); await h.band(C, 400, ALICE);
  await h.db.exec('ALTER TABLE public.band_members ENABLE TRIGGER USER');
  await h.db.exec(`UPDATE public.plan_settings SET value = '2' WHERE key = 'bandleader_band_cap'`);
  const fa = (await blOffer(h, ALICE))?.bands?.find((b) => b.band_id === A);
  ok(!!fa?.founding_until, `the unlisted Free band C does not push A out of the offer (got ${JSON.stringify(fa)})`);
  await h.q1(`SELECT public.bw_bandleader_sync(id) FROM public.billing_accounts WHERE provider_subscription_id = 'sub_sb'`);
  ok((await h.row(A)).plan === 'bandleader' && (await h.row(C)).plan !== 'bandleader', 'and the sync takes A, not C');
}

{
  const h = await fresh();
  await h.people(ALICE);
  // Review 12-21 (5): an upgrade on the same subscription (App Store / Paddle plan change)
  // from a standard Pro to the founder Bandleader, while Alice's founding band A is in its months.
  await h.band(B, 400, ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_up', payer_user_id: ALICE, band_id: B, price_id: 'pri_pro_m' }));
  ok((await h.acct('sub_up')).founding === false, 'the standard Pro has no founding price');
  const r = await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_up', payer_user_id: ALICE, price_id: 'pri_bl_f' }));
  ok((await h.acct('sub_up')).founding === true, `the upgrade to the founder Bandleader is decided again: founding price (got ${JSON.stringify(r)})`);
}

{
  const h = await fresh();
  await h.people(ALICE);
  // Review 12-21 (6): a founder Bandleader bought in A's months, changed down to Pro on the
  // same subscription after A's months: decided again, no founding price.
  await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_dn', payer_user_id: ALICE, band_id: A, price_id: 'pri_bl_f' }));
  ok((await h.acct('sub_dn')).founding === true, 'the founder Bandleader bought in the months has the founding price');
  await windowOver(h, A);
  await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_dn', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f', occurred_at: new Date().toISOString() }));
  const d = await h.acct('sub_dn');
  ok(d.founding === false, `a change down to Pro after the months is decided again: no founding price (got ${JSON.stringify({ plan: d.plan, founding: d.founding })})`);
  // Inside the months the same change keeps it.
  const h2 = await fresh();
  await h2.people(ALICE); await h2.band(A, 120, ALICE); await founding(h2, A, 60);
  await h2.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_dn2', payer_user_id: ALICE, band_id: A, price_id: 'pri_bl_f' }));
  await h2.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_dn2', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  ok((await h2.acct('sub_dn2')).founding === true, 'the same change inside the months keeps the founding price');
}

{
  // Owner decision 174 (hub 12-21, option B): an App Store downgrade from the founder Bandleader to
  // the founder Pro, asked for inside A's months, is applied by the store at the renewal after
  // them: the founding price stays (decided when it was asked for).
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_d', payer_user_id: ALICE, band_id: A, sku: 'founding_bandleader_month' }));
  ok((await h.acct('otx_d'))?.founding === true, 'the founder Bandleader (App Store) bought in the months has the founding price');
  await h.apply('apple', { event_id: `e_${++n}`, type: 'PRODUCT_CHANGE', kind: 'record', occurred_at: iso(-0.5), subscription_id: 'otx_d', requested_sku: 'founding_pro_month' });
  await windowOver(h, A);
  await h.apply('apple', ev({ subscription_id: 'otx_d', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString() }));
  const d = await h.acct('otx_d');
  ok(d.plan === 'pro' && d.founding === true, `a downgrade asked for in the months keeps the founding price at the later renewal (got ${JSON.stringify({ plan: d.plan, founding: d.founding })})`);
  // Asked for after the months: decided then, no founding price.
  const h2 = await fresh();
  await h2.people(ALICE); await h2.band(A, 120, ALICE); await founding(h2, A, 60);
  await h2.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_e', payer_user_id: ALICE, band_id: A, sku: 'founding_bandleader_month' }));
  await windowOver(h2, A);
  await h2.apply('apple', { event_id: `e_${++n}`, type: 'PRODUCT_CHANGE', kind: 'record', occurred_at: iso(-0.01), subscription_id: 'otx_e', requested_sku: 'founding_pro_month' });
  await h2.apply('apple', ev({ subscription_id: 'otx_e', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString() }));
  ok((await h2.acct('otx_e')).founding === false, 'a downgrade asked for after the months gets no founding price');
}

{
  // Review 12-21 (8) H1: a downgrade asked for in the months, then the subscription ends; months
  // later it starts again on the same App Store id: a new purchase, no founding price.
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_f', payer_user_id: ALICE, band_id: A, sku: 'founding_bandleader_month' }));
  await h.apply('apple', { event_id: `e_${++n}`, type: 'PRODUCT_CHANGE', kind: 'record', occurred_at: iso(-0.9), subscription_id: 'otx_f', requested_sku: 'founding_pro_month' });
  await h.apply('apple', ev({ type: 'EXPIRATION', end_reason: 'UNSUBSCRIBE', subscription_id: 'otx_f', payer_user_id: ALICE, band_id: A, sku: 'founding_bandleader_month', status: 'ended', occurred_at: iso(-0.8) }));
  await windowOver(h, A);
  await h.apply('apple', ev({ subscription_id: 'otx_f', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString() }));
  ok((await h.acct('otx_f')).founding === false, 'a subscription that ended and starts again after the months: no founding price from the old request');
  // Medium: the same plan starting again after it ended is a new purchase too.
  const h2 = await fresh();
  await h2.people(ALICE); await h2.band(A, 120, ALICE); await founding(h2, A, 60);
  await h2.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_g', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month' }));
  ok((await h2.acct('otx_g')).founding === true, 'the founder Pro bought in the months has the founding price');
  await h2.apply('apple', ev({ type: 'EXPIRATION', end_reason: 'UNSUBSCRIBE', subscription_id: 'otx_g', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: iso(-0.8) }));
  await windowOver(h2, A);
  await h2.apply('apple', ev({ subscription_id: 'otx_g', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString() }));
  ok((await h2.acct('otx_g')).founding === false, 'the same plan starting again after it ended, after the months: no founding price');
}

{
  // Review 12-21 (9): ends that are the same subscription going on keep the founding price.
  const run = async (sub, endEvent, backEvent, label) => {
    const h = await fresh();
    await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
    await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: iso(-120) }));
    ok((await h.acct(sub)).founding === true, `${sub}: the founder Pro bought in the months has the founding price`);
    await h.apply('apple', ev({ subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: iso(-0.8), ...endEvent }));
    await windowOver(h, A);
    await h.apply('apple', ev({ subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString(), ...backEvent }));
    const a = await h.acct(sub);
    ok(a.status === 'active' && a.founding === true, `${label} (got ${JSON.stringify({ status: a.status, founding: a.founding })})`);
  };
  await run('otx_r', { type: 'CANCELLATION', end_reason: 'CUSTOMER_SUPPORT' }, { type: 'REFUND_REVERSED' }, 'a refund Apple reverses after the months keeps the founding price');
  await run('otx_b', { type: 'EXPIRATION', end_reason: 'BILLING_ERROR' }, { type: 'RENEWAL' }, 'a billing error Apple recovers after the months keeps the founding price');
  await run('otx_p', { type: 'EXPIRATION', end_reason: 'SUBSCRIPTION_PAUSED' }, { type: 'RENEWAL' }, 'a pause that resumes after the months keeps the founding price');
  // Review 12-21 (10): ends that are the band leaving: a new purchase after the months.
  const gone = async (sub, endEvent, backEvent, label, endAt = -0.8) => {
    const h = await fresh();
    await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
    await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: iso(endAt - 1) }));
    ok((await h.acct(sub)).founding === true, `${sub}: the founder Pro bought in the months has the founding price`);
    await h.apply('apple', ev({ subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: iso(endAt), ...endEvent }));
    await windowOver(h, A);
    await h.apply('apple', ev({ subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString(), ...backEvent }));
    const a = await h.acct(sub);
    ok(a.status === 'active' && a.founding === false, `${label} (got ${JSON.stringify({ status: a.status, founding: a.founding })})`);
  };
  await gone('otx_rr', { type: 'CANCELLATION', end_reason: 'CUSTOMER_SUPPORT' }, { type: 'RENEWAL' }, 'a refund, then the band subscribes again after the months: no founding price');
  await gone('otx_bl', { type: 'EXPIRATION', end_reason: 'BILLING_ERROR' }, { type: 'RENEWAL' }, 'a billing error left for over 60 days, then back after the months: no founding price', -70);
  await gone('otx_pl', { type: 'EXPIRATION', end_reason: 'SUBSCRIPTION_PAUSED' }, { type: 'RENEWAL' }, 'a pause of over 95 days, then back after the months: no founding price', -100);
  await gone('otx_pi', { type: 'EXPIRATION', end_reason: 'PRICE_INCREASE' }, { type: 'RENEWAL' }, 'a new price declined, then back after the months: no founding price');
  // Review 12-21 (11): the limits are the edges (59 days kept, 61 not; 94 kept, 96 not), and
  // the webhook's UNKNOWN keeps it.
  await run('otx_b59', { type: 'EXPIRATION', end_reason: 'BILLING_ERROR', occurred_at: iso(-59) }, { type: 'RENEWAL' }, 'a billing error recovered at 59 days keeps the founding price');
  await gone('otx_b61', { type: 'EXPIRATION', end_reason: 'BILLING_ERROR' }, { type: 'RENEWAL' }, 'a billing error at 61 days: no founding price', -61);
  await run('otx_p94', { type: 'EXPIRATION', end_reason: 'SUBSCRIPTION_PAUSED', occurred_at: iso(-94) }, { type: 'RENEWAL' }, 'a pause of 94 days keeps the founding price');
  await gone('otx_p96', { type: 'EXPIRATION', end_reason: 'SUBSCRIPTION_PAUSED' }, { type: 'RENEWAL' }, 'a pause of 96 days: no founding price', -96);
  await run('otx_unk', { type: 'EXPIRATION', end_reason: 'UNKNOWN' }, { type: 'RENEWAL' }, 'an end the store gives no reason for keeps the founding price');
  await gone('otx_dev', { type: 'EXPIRATION', end_reason: 'DEVELOPER_INITIATED' }, { type: 'RENEWAL' }, 'a subscription BandWith revoked, back after the months: no founding price');
  // Review 12-21 (12): an event that leaves the ended account ended (a CANCELLATION, a TRANSFER
  // of the expired subscription) doesn't hide why it ended.
  for (const [sub, trail] of [['rx_cancel', { type: 'CANCELLATION', keep_status: true }], ['rx_transfer', { type: 'TRANSFER' }]]) {
    const h = await fresh();
    await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
    await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: iso(-120) }));
    await h.apply('apple', ev({ type: 'EXPIRATION', end_reason: 'UNSUBSCRIBE', subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: iso(-0.8) }));
    await h.apply('apple', ev({ subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: iso(-0.5), ...trail }));
    await windowOver(h, A);
    await h.apply('apple', ev({ type: 'RENEWAL', subscription_id: sub, payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', occurred_at: new Date().toISOString() }));
    ok((await h.acct(sub)).founding === false, `${sub}: a later event on the ended account doesn't hide that the band left`);
  }
  // No reason recorded (events from before this release): kept.
  await run('otx_nr', { type: 'EXPIRATION' }, { type: 'RENEWAL' }, 'an end with no reason recorded keeps the founding price');
  // A later event that leaves it ended decides nothing.
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_t', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month' }));
  await h.apply('apple', ev({ type: 'EXPIRATION', end_reason: 'UNSUBSCRIBE', subscription_id: 'otx_t', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: iso(-0.8) }));
  await windowOver(h, A);
  await h.apply('apple', ev({ type: 'EXPIRATION', end_reason: 'UNSUBSCRIBE', subscription_id: 'otx_t', payer_user_id: ALICE, band_id: A, sku: 'founding_pro_month', status: 'ended', occurred_at: new Date().toISOString() }));
  ok((await h.acct('otx_t')).founding === true, 'a second end after the months leaves the ended account as it was');
}

{
  // Review 12-21 (8) H2: an older request for a product never counts once the band asked for
  // another; an upgrade applied at once is decided now.
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('apple', ev({ type: 'INITIAL_PURCHASE', subscription_id: 'otx_h', payer_user_id: ALICE, band_id: A, sku: 'founding_bandleader_month' }));
  await h.apply('apple', { event_id: `e_${++n}`, type: 'PRODUCT_CHANGE', kind: 'record', occurred_at: iso(-0.9), subscription_id: 'otx_h', requested_sku: 'founding_bandleader_month' });
  await windowOver(h, A);
  await h.apply('apple', { event_id: `e_${++n}`, type: 'PRODUCT_CHANGE', kind: 'record', occurred_at: iso(-0.02), subscription_id: 'otx_h', requested_sku: 'pro_month' });
  await h.apply('apple', ev({ subscription_id: 'otx_h', payer_user_id: ALICE, band_id: A, sku: 'pro_month', occurred_at: iso(-0.01) }));
  ok((await h.acct('otx_h')).founding === false, 'the standard Pro after the months has no founding price');
  await h.apply('apple', ev({ type: 'PRODUCT_CHANGE', subscription_id: 'otx_h', payer_user_id: ALICE, band_id: A, sku: 'founding_bandleader_month', occurred_at: new Date().toISOString() }));
  ok((await h.acct('otx_h')).founding === false, 'an upgrade back to the founder Bandleader after the months is decided now: no founding price from the old request');
}

{
  const h = await fresh();
  // Review 12-21 (7): a change of billing period on the same plan (month to year) after the
  // months keeps the founding price: it is not a plan change.
  await h.people(ALICE); await h.band(A, 120, ALICE); await founding(h, A, 60);
  await h.apply('paddle', ev({ type: 'subscription.created', subscription_id: 'sub_yr', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_f' }));
  await windowOver(h, A);
  await h.apply('paddle', ev({ type: 'subscription.updated', subscription_id: 'sub_yr', payer_user_id: ALICE, band_id: A, price_id: 'pri_pro_fy', occurred_at: new Date().toISOString() }));
  const y = await h.acct('sub_yr');
  ok(y.founding === true, `month to year after the months keeps the founding price (got ${JSON.stringify({ sku: y.sku, founding: y.founding })})`);
}

// ------------------------------------------- what stays refused --
{
  const h = await fresh();
  await h.people(ALICE); await h.band(A, 90, ALICE); await h.band(B, 90, ALICE); await h.band(C, 90, ALICE);
  // A partner band (Pro forever, offered by BandWith).
  await h.db.exec(`INSERT INTO public.plan_founders (band_id, reason, window_until) VALUES ('${A}', 'partner', NULL);
    INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason) VALUES ('${A}', 'pro', 'grant', 'active', 'partner')`);
  ok((await offer(h, ALICE, A, 'pro'))?.reason === 'granted', 'the partner band still answers granted');
  // A founding band whose founding months were ended by hand (support).
  await founding(h, B, 60);
  await h.db.exec(`UPDATE public.plan_founders SET ended_at = now() WHERE band_id = '${B}'`);
  ok((await offer(h, ALICE, B, 'pro'))?.reason === 'granted', 'founding months ended by hand: granted, as before');
  // A grant by hand with the founding reason but no founder row (244's own test case).
  await h.db.exec(`INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until)
    VALUES ('${C}', 'pro', 'grant', 'active', 'founding', now() + interval '30 days')`);
  ok((await offer(h, ALICE, C, 'pro'))?.reason === 'granted', 'a founding grant without a founder row: granted, as before');
  // With checkout off, the founding band reads 'off' (nothing is sold).
  await founding(h, C, 60);
  await h.db.exec(`UPDATE public.platform_switches SET enabled = false WHERE key = 'plans_checkout'`);
  const off = await offer(h, ALICE, C, 'pro');
  ok(off?.ok === false && off?.reason === 'off' && off?.offering === 'founder', `checkout off: 'off', founder offering shown (got ${JSON.stringify(off)})`);
  // After the window, no subscription: Free, and the price is standard.
  await h.db.exec(`UPDATE public.platform_switches SET enabled = true WHERE key = 'plans_checkout'`);
  await windowOver(h, C);
  ok((await h.q1(`SELECT public.bw_billing_reconcile() AS n`)).n === 0 && (await h.plan(C)) === 'free', 'window over with no subscription: Free, nothing given back');
  ok((await offer(h, ALICE, C, 'pro'))?.offering === 'standard', 'window over: the standard price');
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
