// Local check of migration 311: the App Store review window. A reviewer who signs up
// with a new account and makes a band of their own found nothing to buy in Settings ›
// Plan: only the listed bands (billing_sandbox, 224) could.
// With plan_settings.ios_review_window = {"since": "<date and time with its zone>"} a band created
// from then on is offered the App Store sandbox purchases, in the iPhone and iPad app
// only, and Apple's sandbox events for it are accepted. Everything else answers as before.
// Tables: supabase/tests/fixtures/billing_base.sql; the billing migrations 220 to 280 are
// loaded from the repository first.
// Failing first: with /dev/null as the migration the open-window checks fail and the
// closed-window ones pass.
//
//   node supabase/tests/pglite-runner/run.mjs . ios_review_window.pglite.mjs
//   node ios_review_window.pglite.mjs <repo> <311>
//   node ios_review_window.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/311_ios_review_window.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const iso = (days) => new Date(Date.now() + days * 86400e3).toISOString();

const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const app = (ua) => ({ 'user-agent': ua, origin: 'capacitor://localhost' });
const OUTSIDE = {
  'Safari on iPhone': { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1', origin: 'https://app.bandwith.fun' },
  'Safari on iPad': { 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1' },
  'the web app on the iPhone Home Screen': { 'user-agent': IPHONE, origin: 'https://app.bandwith.fun' },
  'the web app on the Home Screen, referer only': { 'user-agent': IPHONE, referer: 'https://app.bandwith.fun/settings' },
  'another app opening the site': { 'user-agent': `${IPHONE} Instagram 361.0.0.35.82` },
  'Chrome on iPhone': { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1' },
  'the Android app': { 'user-agent': 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36', origin: 'https://localhost' },
  'Chrome on a computer': { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' },
  'the web checkout function': { 'user-agent': 'Deno/2.1.4' },
  'no user agent': {},
  'no headers': null,
  'headers that are not JSON': 'garbage',
};

let n = 0;
async function fresh(window) {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  await db.exec(`CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND COALESCE(is_active, true)) $$;`);
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '227_plans_sandbox_enforced',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan', '280_founding_price_in_free_months']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
    ('billing_sandbox', '{"band_ids": ["${L1}", "${L2}"], "user_ids": ["${DEMO}"]}'),
    ('billing_products', '{"bw_pro_monthly": {"plan": "pro", "period": "month", "paddle_price_id": "pri_pm"}, "bw_pro_annual": {"plan": "pro", "period": "year"},
                           "bw_bandleader_monthly": {"plan": "bandleader", "period": "month", "paddle_price_id": "pri_bm"}, "bw_bandleader_annual": {"plan": "bandleader", "period": "year"}}')`);
  await db.exec([REVIEW, OLD, DEMO, MIXED].map((u) => `INSERT INTO public.profiles VALUES ('${u}');`).join(''));
  const band = (b, days, ...admins) => db.exec(`INSERT INTO public.bands (id, name, created_at) VALUES ('${b}', 'b', now() + interval '${days} days');` +
    admins.map((x) => `INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${b}', '${x}', 'admin');`).join(''));
  await band(L1, -90, DEMO); await band(L2, -90, DEMO); await band(O1, -90, OLD); await band(O2, -80, OLD);
  await band(N1, -0.1, REVIEW); await band(N2, -0.05, REVIEW);
  await band(MO, -60, MIXED); await band(MN, -0.1, MIXED);
  let applied = true;
  try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
  const h = { db, applied, band };
  h.q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
  h.window = (v) => db.exec(`DELETE FROM public.plan_settings WHERE key = 'ios_review_window';` +
    (v === undefined ? '' : `INSERT INTO public.plan_settings (key, value) VALUES ('ios_review_window', '${JSON.stringify(v).replace(/'/g, "''")}')`));
  h.as = async (u, headers, sql) => {
    const raw = headers === null ? '' : typeof headers === 'string' ? headers : JSON.stringify(headers);
    await db.query(`SELECT set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)`, [JSON.stringify({ sub: u }), raw]);
    await db.exec('SET ROLE authenticated');
    const r = await h.q1(sql);
    await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '', false), set_config('request.headers', '', false)`);
    return r.r ?? r;
  };
  h.offer = (u, b, plan, headers = app(IPAD)) => h.as(u, headers, `SELECT public.bw_checkout_offer('${b}', '${plan}') AS r`);
  h.ent = (u, b, headers = app(IPAD)) => h.as(u, headers, `SELECT public.bw_band_entitlements('${b}') AS r`);
  h.leader = (u) => h.as(u, app(IPAD), 'SELECT public.bw_bandleader_offer() AS r');
  h.apply = async (provider, e, sandbox) => {
    const ev = { event_id: `e_${++n}`, type: 'INITIAL_PURCHASE', kind: 'subscription', occurred_at: iso(-0.01 + n / 1e5), status: 'active', period_end: iso(1), ...e };
    const r = await h.q1(`SELECT public.bw_billing_apply('${provider}', '${JSON.stringify(ev)}'::jsonb, ${sandbox}) AS r`);
    return r.r ?? r;
  };
  h.plan = async (b) => (await h.q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p;
  h.rows = async () => JSON.stringify((await db.query('SELECT * FROM public.band_plans ORDER BY band_id')).rows);
  if (window !== undefined) await h.window(window);
  return h;
}
// L1, L2: the demo account's listed bands. O1, O2: bands from before. N1, N2: the reviewer's own. MO + MN: one from before, one new.
const [L1, L2, O1, O2, N1, N2, MO, MN, X1] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const [REVIEW, OLD, DEMO, MIXED] = [20, 21, 22, 23].map(id);
const OPEN = { since: iso(-1) };
const SHOWN = (o) => o?.ok === false && o?.reason === 'off' && o?.sandbox === true && o?.offering === 'standard';
const HIDDEN = (o) => o?.ok === false && o?.reason === 'off' && o?.sandbox === false;

// ---------------------------------------------------- the reviewer --
{
  const h = await fresh(OPEN);
  ok(h.applied, 'the migration applies');
  for (const [name, ua] of [['iPad', IPAD], ['iPhone', IPHONE]]) {
    for (const plan of ['pro', 'bandleader']) {
      const o = await h.offer(REVIEW, N1, plan, app(ua));
      ok(SHOWN(o), `${name} app: ${plan} is offered on the reviewer's band, exactly as on a listed band (got ${JSON.stringify(o)})`);
    }
    const e = await h.ent(REVIEW, N1, app(ua));
    ok(e?.enforced === true && e?.checkout === false && JSON.stringify(e?.limits) === '{}', `${name} app: the plans show, with no limit (got ${JSON.stringify(e)})`);
  }
  ok(SHOWN(await h.offer(REVIEW, N1, 'pro', { 'user-agent': IPAD })), 'the app without an origin header is offered too');
  for (const [who, headers] of Object.entries(OUTSIDE)) {
    const pro = await h.offer(REVIEW, N1, 'pro', headers);
    const bl = await h.offer(REVIEW, N1, 'bandleader', headers);
    const e = await h.ent(REVIEW, N1, headers);
    ok(HIDDEN(pro) && HIDDEN(bl) && e?.enforced === false, `${who}: nothing changes (got ${JSON.stringify([pro, bl, e?.enforced])})`);
  }
  // A member who is not an admin of the new band.
  await h.db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${N1}', '${OLD}', 'member')`);
  ok((await h.offer(OLD, N1, 'pro'))?.reason === 'not_admin' && (await h.ent(OLD, N1))?.enforced === false, 'a member of the new band sees no plans');
  ok((await h.leader(REVIEW))?.eligible === true, 'with two bands Bandleader is offered');
}
const NEEDS2 = (o) => o?.ok === false && o?.reason === 'needs_two_bands' && o?.sandbox === false;
{
  // One band only: Bandleader needs two everywhere else; a reviewer with one new band must find all four products.
  const h = await fresh(OPEN);
  await h.db.exec(`DELETE FROM public.band_members WHERE band_id IN ('${N2}', '${O2}', '${L2}')`);
  for (const ua of [IPAD, IPHONE]) {
    ok(SHOWN(await h.offer(REVIEW, N1, 'pro', app(ua))) && SHOWN(await h.offer(REVIEW, N1, 'bandleader', app(ua))), 'one new band: Pro and Bandleader are both offered in the app');
  }
  ok((await h.leader(REVIEW))?.eligible === true, 'one new band: the app asks for Bandleader');
  for (const [who, headers] of Object.entries(OUTSIDE)) {
    ok((await h.offer(REVIEW, N1, 'bandleader', headers))?.reason === 'needs_two_bands'
      && (await h.as(REVIEW, headers, 'SELECT public.bw_bandleader_offer() AS r'))?.eligible === false, `${who}, one new band: still two bands for Bandleader`);
  }
  ok(NEEDS2(await h.offer(OLD, O1, 'bandleader')) && (await h.leader(OLD))?.eligible === false, 'one band from before, in the app: still two bands');

  // The purchases, in either order.
  const buy = (type, sku) => h.apply('apple', { subscription_id: 'o1', type, payer_user_id: REVIEW, band_id: N1, sku }, true);
  let r = await buy('INITIAL_PURCHASE', 'bw_bandleader_monthly');
  ok(r.result === 'applied' && (await h.plan(N1)) === 'bandleader' && (await h.ent(REVIEW, N1))?.plan === 'bandleader', `one new band: a sandbox Bandleader applies and the band reads it (got ${JSON.stringify(r)})`);
  const l = await h.leader(REVIEW);
  ok(l?.account?.status === 'active' && l.bands.length === 1 && l.bands[0].covered === true && (await h.offer(REVIEW, N1, 'bandleader'))?.reason === 'already_paid', 'and the app says the band is covered');
  await h.db.exec('SELECT public.bw_bandleader_sync_all(); SELECT public.bw_billing_reconcile();');
  ok((await h.plan(N1)) === 'bandleader', 'the daily jobs keep it');
  r = await buy('PRODUCT_CHANGE', 'bw_pro_annual');
  ok(r.result === 'applied' && (await h.plan(N1)) === 'pro', `then Pro (got ${JSON.stringify(r)})`);
  ok(SHOWN(await h.offer(REVIEW, N1, 'bandleader')) && (await h.leader(REVIEW))?.eligible === true, 'on Pro, Bandleader is still offered');
  r = await buy('PRODUCT_CHANGE', 'bw_bandleader_annual');
  ok(r.result === 'applied' && (await h.plan(N1)) === 'bandleader', `then Bandleader again (got ${JSON.stringify(r)})`);

  // Restore on another new account with one new band (RevenueCat's TRANSFER): the plan moves there.
  await h.db.exec(`INSERT INTO public.profiles VALUES ('${id(24)}')`);
  await h.band(X1, -0.02, id(24));
  r = await h.apply('apple', { event_id: 'tr_1:o1', subscription_id: 'o1', type: 'TRANSFER', payer_user_id: id(24), customer_id: id(24), band_id: X1, sku: 'bw_bandleader_annual', transfer_from: [REVIEW] }, true);
  await h.db.exec('SELECT public.bw_bandleader_sync_all()');
  const [there, here] = [await h.plan(X1), await h.plan(N1)];
  ok(r.result === 'applied' && there === 'bandleader', `Restore on another new account with one band: it has the plan (got ${JSON.stringify([r, there, here])})`);

  await h.window(undefined);
  ok(NEEDS2(await h.offer(REVIEW, N1, 'bandleader')) && (await h.leader(REVIEW))?.eligible === false, 'window closed: still two bands');
}

// ------------------------------------------------------- purchases --
{
  const h = await fresh(OPEN);
  const pro = await h.apply('apple', { subscription_id: 'a1', payer_user_id: REVIEW, band_id: N1, sku: 'bw_pro_monthly' }, true);
  ok(pro.result === 'applied' && (await h.plan(N1)) === 'pro' && (await h.plan(N2)) === 'free', `Apple sandbox: Pro on the new band only (got ${JSON.stringify(pro)})`);
  const up = await h.apply('apple', { subscription_id: 'a1', type: 'PRODUCT_CHANGE', payer_user_id: REVIEW, band_id: N1, sku: 'bw_bandleader_annual' }, true);
  ok(up.result === 'applied' && (await h.plan(N1)) === 'bandleader' && (await h.plan(N2)) === 'bandleader', `Apple sandbox: Bandleader on both new bands (got ${JSON.stringify(up)})`);
  const l = await h.leader(REVIEW);
  ok(l?.account?.status === 'active' && l.bands.every((b) => b.covered === true), `the app says both are covered (got ${JSON.stringify(l)})`);

  // An older band the reviewer is made an admin of stays as it is, now and after the daily job.
  const before = await h.q1(`SELECT count(*)::int AS c FROM public.band_plans WHERE band_id = '${O1}'`);
  await h.db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${O1}', '${REVIEW}', 'admin'); SELECT public.bw_bandleader_sync_all(); SELECT public.bw_billing_reconcile();`);
  const after = await h.q1(`SELECT count(*)::int AS c FROM public.band_plans WHERE band_id = '${O1}'`);
  ok(before.c === 0 && after.c === 0 && (await h.plan(O1)) === 'free', 'a band from before is never covered by the sandbox Bandleader');
  ok((await h.leader(REVIEW))?.bands.find((b) => b.band_id === O1)?.covered === false, 'and the app says so');
  ok(HIDDEN(await h.offer(REVIEW, O1, 'pro')), 'and it is offered nothing');
  await h.db.exec(`DELETE FROM public.band_members WHERE band_id = '${O1}' AND user_id = '${REVIEW}'`);

  // The window closes: a renewal is refused, the end still applies.
  await h.window(undefined);
  const renew = await h.apply('apple', { subscription_id: 'a1', type: 'RENEWAL', payer_user_id: REVIEW, sku: 'bw_bandleader_annual', period_end: iso(2) }, true);
  ok(renew.result === 'refused' && renew.reason === 'sandbox_not_listed', `closed again: a renewal is only recorded (got ${JSON.stringify(renew)})`);
  const end = await h.apply('apple', { subscription_id: 'a1', type: 'EXPIRATION', status: 'ended', payer_user_id: REVIEW, sku: 'bw_bandleader_annual' }, true);
  ok(end.result === 'applied' && (await h.plan(N1)) === 'free' && (await h.plan(N2)) === 'free', `closed again: the end of the subscription applies (got ${JSON.stringify(end)})`);
}
{
  const h = await fresh(OPEN);
  const refused = async (what, provider, e) => {
    const rows = await h.rows();
    const r = await h.apply(provider, e, true);
    ok(r.result === 'refused' && r.reason === 'sandbox_not_listed' && (await h.rows()) === rows, `${what}: only recorded (got ${JSON.stringify(r)})`);
  };
  await refused('Google sandbox, Pro', 'google', { subscription_id: 'g1', payer_user_id: REVIEW, band_id: N1, sku: 'bw_pro_monthly' });
  await refused('Google sandbox, Bandleader', 'google', { subscription_id: 'g2', payer_user_id: REVIEW, sku: 'bw_bandleader_monthly' });
  await refused('Paddle sandbox, Pro', 'paddle', { subscription_id: 'p1', payer_user_id: REVIEW, band_id: N1, price_id: 'pri_pm' });
  await refused('Paddle sandbox, Bandleader', 'paddle', { subscription_id: 'p2', payer_user_id: REVIEW, price_id: 'pri_bm' });
  await refused('Apple sandbox, Pro on a band from before', 'apple', { subscription_id: 'a2', payer_user_id: OLD, band_id: O1, sku: 'bw_pro_monthly' });
  await refused('Apple sandbox, Bandleader of someone with bands from before', 'apple', { subscription_id: 'a3', payer_user_id: OLD, sku: 'bw_bandleader_monthly' });
  await refused('Apple sandbox, Bandleader of someone with one new band and one from before', 'apple', { subscription_id: 'a4', payer_user_id: MIXED, sku: 'bw_bandleader_monthly' });
  ok(HIDDEN(await h.offer(MIXED, MN, 'bandleader')), 'and Bandleader is not offered to them');
  await h.db.exec(`DELETE FROM public.band_members WHERE user_id = '${MIXED}'`);
  await refused('Apple sandbox, Bandleader of someone who runs no band', 'apple', { subscription_id: 'a5', payer_user_id: MIXED, sku: 'bw_bandleader_monthly' });
}

// ----------------------------------- a real plan is never replaced --
{
  const h = await fresh(OPEN);
  await h.apply('paddle', { subscription_id: 'r1', type: 'subscription.created', payer_user_id: REVIEW, band_id: N1, price_id: 'pri_pm', period_end: iso(20) }, false);
  const paid = await h.q1(`SELECT billing_account_id AS a FROM public.band_plans WHERE band_id = '${N1}'`);
  await h.apply('apple', { subscription_id: 'a6', payer_user_id: REVIEW, sku: 'bw_bandleader_monthly' }, true);
  await h.db.exec('SELECT public.bw_bandleader_sync_all()');
  const now = await h.q1(`SELECT billing_account_id AS a FROM public.band_plans WHERE band_id = '${N1}'`);
  ok(!!paid.a && now.a === paid.a && (await h.plan(N1)) === 'pro', 'a new band with a real Pro keeps it when its payer buys a sandbox Bandleader');
}
{
  const h = await fresh(OPEN);
  await h.apply('paddle', { subscription_id: 'r2', type: 'subscription.created', payer_user_id: REVIEW, price_id: 'pri_bm', period_end: iso(20) }, false);
  const paid = await h.rows();
  await h.apply('apple', { subscription_id: 'a7', payer_user_id: REVIEW, sku: 'bw_bandleader_monthly' }, true);
  await h.db.exec('SELECT public.bw_bandleader_sync_all()');
  const accounts = (r) => JSON.stringify(JSON.parse(r).map((x) => [x.band_id, x.billing_account_id, x.plan]));
  ok(paid.includes('bandleader') && accounts(await h.rows()) === accounts(paid), 'and so do the bands of a real Bandleader');
}
{
  // The window closes with a sandbox Bandleader running: the daily job stops covering, and a real plan can start.
  const h = await fresh(OPEN);
  await h.apply('apple', { subscription_id: 'a8', payer_user_id: REVIEW, sku: 'bw_bandleader_monthly' }, true);
  const open = [await h.plan(N1), await h.plan(N2)];
  await h.window(undefined);
  await h.db.exec('SELECT public.bw_bandleader_sync_all(); SELECT public.bw_billing_reconcile();');
  ok(open.join() === 'bandleader,bandleader' && (await h.plan(N1)) === 'free' && (await h.plan(N2)) === 'free', `closed, then the daily job: the sandbox Bandleader covers no new band (was ${open})`);
}

// ------------------------------------ the demo account, window open --
{
  const h = await fresh(OPEN);
  ok(SHOWN(await h.offer(DEMO, L1, 'pro', OUTSIDE['Chrome on a computer'])) && SHOWN(await h.offer(DEMO, L1, 'bandleader', OUTSIDE['the Android app'])), 'the listed bands: everywhere, as before');
  await h.band(X1, -0.01, DEMO);
  ok(SHOWN(await h.offer(DEMO, L1, 'bandleader')), 'a new band made on the demo account does not take Bandleader away in the app');
  const r = await h.apply('apple', { subscription_id: 'a6', payer_user_id: DEMO, sku: 'bw_bandleader_monthly' }, true);
  ok(r.result === 'applied' && (await h.plan(L1)) === 'bandleader' && (await h.plan(X1)) === 'bandleader', `and it can be bought (got ${JSON.stringify(r)})`);
}

// --------------------------------------------- closed, every way --
const CLOSED = {
  'no setting': undefined, 'null': null, 'an empty object': {}, 'a string': iso(-1), 'a number': 1, 'an array': [iso(-1)], 'true': true,
  'since is not a date': { since: 'soon' }, 'since is a number': { since: 20261223 }, 'since is null': { since: null }, 'since has no time zone': { since: '2020-01-01 00:00:00' },
  'since is -infinity': { since: '-infinity' }, 'since is a day that does not exist': { since: '2026-02-31T00:00:00Z' }, 'since is later': { since: iso(1) },
  'until has passed': { since: iso(-1), until: iso(-0.01) }, 'until is not a date': { since: iso(-1), until: 'later' }, 'until is null': { since: iso(-1), until: null },
};
{
  const h = await fresh();
  for (const [why, v] of Object.entries(CLOSED)) {
    await h.window(v);
    const got = [await h.offer(REVIEW, N1, 'pro'), await h.offer(REVIEW, N1, 'bandleader')];
    const e = await h.ent(REVIEW, N1);
    const r = await h.apply('apple', { subscription_id: `c${n}`, payer_user_id: REVIEW, band_id: N1, sku: 'bw_pro_monthly' }, true);
    ok(got.every(HIDDEN) && e?.enforced === false && r.reason === 'sandbox_not_listed', `closed (${why}): as before, no error (got ${JSON.stringify([...got, e?.enforced ?? e, r])})`);
  }
  await h.window({ since: iso(-1), until: iso(1) });
  ok(SHOWN(await h.offer(REVIEW, N1, 'pro')), 'open with an end that has not passed');
  await h.window({ since: '2020-01-01T00:00:00-05:00' });
  ok(SHOWN(await h.offer(REVIEW, N1, 'pro')), 'a time with a New York offset is read');
}

// ------------------------------- bands from before: the same, always --
{
  const see = async (h) => {
    const out = [];
    for (const [u, b] of [[OLD, O1], [OLD, O2], [DEMO, L1], [DEMO, L2], [MIXED, MO]]) {
      for (const headers of [app(IPAD), app(IPHONE), ...Object.values(OUTSIDE)]) {
        out.push(await h.offer(u, b, 'pro', headers), await h.offer(u, b, 'bandleader', headers), await h.ent(u, b, headers));
      }
      out.push(await h.leader(u));
    }
    return JSON.stringify(out);
  };
  const h = await fresh();
  const closed = await see(h);
  await h.window(OPEN);
  ok((await see(h)) === closed, 'bands from before and listed bands read the same with the window open and closed');
}

// ---------------------------------- a real payment (production) --
for (const w of [undefined, OPEN]) {
  // What the server does today with a real App Store payment while plans_checkout is off: it applies it.
  // The window changes nothing here (it opens the sandbox only).
  const h = await fresh(w);
  const r = await h.apply('apple', { subscription_id: 'live1', payer_user_id: OLD, band_id: O1, sku: 'bw_pro_monthly' }, false);
  const a = await h.q1(`SELECT sandbox FROM public.billing_accounts WHERE provider_subscription_id = 'live1'`);
  ok(r.result === 'applied' && a.sandbox === false && (await h.plan(O1)) === 'pro', `window ${w ? 'open' : 'closed'}: a real Apple payment is handled as before (got ${JSON.stringify(r)})`);
  const r2 = await h.apply('apple', { subscription_id: 'live2', payer_user_id: REVIEW, band_id: N1, sku: 'bw_pro_monthly' }, false);
  ok(r2.result === 'applied' && (await h.plan(N1)) === 'pro', `window ${w ? 'open' : 'closed'}: on a new band too (got ${JSON.stringify(r2)})`);
}

// ------------------------------------------------------ who may call --
{
  const h = await fresh(OPEN);
  for (const f of ['bw_ios_review_window()', 'bw_ios_app_request()', 'bw_ios_review_band(uuid)', 'bw_ios_review_payer(uuid)', 'bw_billing_sandbox_bands(uuid)']) {
    const r = await h.q1(`SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') AS a, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') AS b`);
    ok(r.a === false && r.b === false, `${f}: no one signed in or anonymous can call it (got ${JSON.stringify(r)})`);
  }
  const g = await h.q1(`SELECT has_function_privilege('authenticated', 'public.bw_checkout_offer(uuid,text)', 'EXECUTE') AND has_function_privilege('authenticated', 'public.bw_band_entitlements(uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.bw_bandleader_offer()', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.bw_checkout_offer(uuid,text)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'public.bw_billing_apply(text,jsonb,boolean)', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.bw_bandleader_sync(uuid)', 'EXECUTE') AS r`);
  ok(g.r === true, `the grants of the changed functions are the same (got ${JSON.stringify(g)})`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
