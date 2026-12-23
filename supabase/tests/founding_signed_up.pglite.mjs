// Local check of migration 312: the founding price for whoever signed up before the launch
// day ("who": "signed_up"), the free months as a separate choice ("free_pro"), what an
// admin's band will get before the launch, and the launch notice on a test band.
// Tables: supabase/tests/fixtures/billing_base.sql; 220 to 311 are loaded from the repository first.
// Failing first: with /dev/null as the migration the new-rule checks fail, and the
// checks of 220's rule (no new keys) pass.
//
//   node supabase/tests/pglite-runner/run.mjs . founding_signed_up.pglite.mjs
//   node founding_signed_up.pglite.mjs <repo> <312>
//   node founding_signed_up.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/312_founding_signed_up.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const day = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);
const IPAD = { 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' };
// ACTIVE: a rehearsal before the launch. QUIET: none. LATE1-3: made in a test. OUT: excluded.
const [ACTIVE, QUIET, OUT, LATE1, LATE2, LATE3] = [1, 2, 3, 4, 5, 6].map(id);
const [OLD, NEW] = [10, 11].map(id);
let n = 0;

async function fresh(rules) {
  const db = new PGlite();
  await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/billing_base.sql`, 'utf8'));
  await db.exec(`CREATE TABLE auth.users (id uuid PRIMARY KEY, created_at timestamptz);
    ALTER TABLE public.bands ADD COLUMN created_by uuid;
    CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND COALESCE(is_active, true)) $$;`);
  for (const m of ['222_plans_bandleader_coverage', '220_plans_founding_bands', '224_plans_billing', '225_plans_billing_plan_change', '227_plans_sandbox_enforced',
    '240_billing_paddle_price_payer', '241_billing_period_end_backstop', '243_billing_store_events', '244_billing_one_payment_one_plan', '280_founding_price_in_free_months', '311_ios_review_window']) {
    await db.exec(readFileSync(`${REPO}/supabase/migrations/${m}.sql`, 'utf8'));
  }
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
      ('launch_notice', '{"date": "2027-01-01"}'),
      ('billing_products', '{"bw_pro_monthly": {"plan": "pro", "offering": "standard", "period": "month"}, "bw_pro_founder_monthly": {"plan": "pro", "offering": "founder", "period": "month"}}');
    INSERT INTO public.platform_switches VALUES ('plans_checkout', true);
    INSERT INTO public.profiles VALUES ('${OLD}'), ('${NEW}');
    INSERT INTO auth.users VALUES ('${OLD}', now() - interval '60 days'), ('${NEW}', now() - interval '1 hour');
    INSERT INTO public.bands (id, name, created_at) VALUES ('${ACTIVE}', 'a', now() - interval '50 days'), ('${QUIET}', 'q', now() - interval '40 days'), ('${OUT}', 'o', now() - interval '40 days');
    INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${ACTIVE}', '${OLD}', 'admin'), ('${QUIET}', '${OLD}', 'admin'), ('${OUT}', '${OLD}', 'admin');
    INSERT INTO public.events (band_id, created_at) VALUES ('${ACTIVE}', now() - interval '45 days')`);
  let applied = true;
  try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
  const h = { db, applied };
  h.q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch (e) { return { error: e.message }; } };
  h.set = (key, v) => db.exec(`DELETE FROM public.plan_settings WHERE key = '${key}';` + (v === undefined ? '' : `INSERT INTO public.plan_settings (key, value) VALUES ('${key}', '${JSON.stringify(v)}')`));
  h.as = async (u, sql, headers = {}) => {
    await db.query(`SELECT set_config('request.jwt.claims', $1, false), set_config('request.headers', $2, false)`, [JSON.stringify({ sub: u }), JSON.stringify(headers)]);
    const r = await h.q1(sql);
    await db.exec(`SELECT set_config('request.jwt.claims', '', false), set_config('request.headers', '', false)`);
    return r.r === undefined ? r : r.r;
  };
  h.status = (u, b, headers) => h.as(u, `SELECT public.bw_founder_status('${b}') AS r`, headers);
  h.offer = (u, b) => h.as(u, `SELECT public.bw_checkout_offer('${b}', 'pro') AS r`);
  h.grant = async () => { const r = await h.q1('SELECT public.bw_founding_grant() AS r'); return r.r ?? r; };
  h.plan = async (b) => (await h.q1(`SELECT public.bw_band_effective_plan('${b}', now()) AS p`)).p;
  h.founder = (b) => h.q1(`SELECT * FROM public.plan_founders WHERE band_id = '${b}'`);
  h.make = (u, b) => h.as(u, `INSERT INTO public.bands (id, name, created_by) VALUES ('${b}', 'new', '${u}') RETURNING id AS r`);
  h.pay = async (sub, b, sku, status = 'active') => {
    const e = { event_id: `e_${++n}`, type: 'X', kind: 'subscription', occurred_at: new Date(Date.now() - 6e4 + n * 1000).toISOString(), status, subscription_id: sub, payer_user_id: OLD, band_id: b, sku, period_end: `${day(30)}T00:00:00Z` };
    const r = await h.q1(`SELECT public.bw_billing_apply('apple', '${JSON.stringify(e)}'::jsonb, false) AS r`);
    return r.r ?? r;
  };
  if (rules) await h.set('founding_rules', { window_months: 3, exclude_band_ids: [OUT], ...rules });
  return h;
}

// -------------------------------------- 220's rule: nothing changes --
{
  const h = await fresh({ launch_date: day(-2) });
  ok(h.applied, 'the migration applies');
  const g = await h.grant();
  ok(g.founding === 1 && g.granted === 1 && (await h.plan(ACTIVE)) === 'pro' && (await h.plan(QUIET)) === 'free', `no new keys: only the band with a rehearsal, with Pro free (got ${JSON.stringify(g)})`);
  await h.make(OLD, LATE1);
  ok(!(await h.founder(LATE1)).band_id, 'no new keys: a band made after the launch is not a founding band');
}
{
  const h = await fresh(null);
  await h.make(OLD, LATE1);
  ok(!(await h.founder(LATE1)).band_id && ((await h.status(OLD, ACTIVE))?.upcoming ?? null) === null, 'no rules: nobody is a founding band, nothing is promised');
}

// ------------------------------- signed up, free months for everyone --
{
  const h = await fresh({ launch_date: day(-2), who: 'signed_up' });
  const early = await h.make(OLD, LATE3);
  ok(early === LATE3 && !(await h.founder(LATE3)).band_id, 'before the grant is run a new band is not recorded');
  const g = await h.grant();
  ok((await h.founder(LATE3)).reason === 'founding' && (await h.plan(LATE3)) === 'pro', 'and the grant takes it, with its free months');
  await h.db.exec(`DELETE FROM public.bands WHERE id = '${LATE3}'`);
  ok(g.founding === 3 && g.granted === 3 && (await h.plan(QUIET)) === 'pro' && (await h.plan(OUT)) === 'free', `both bands from before, not the excluded one (got ${JSON.stringify(g)})`);
  await h.make(OLD, LATE1); await h.make(NEW, LATE2);
  const l1 = await h.founder(LATE1);
  const same = await h.q1(`SELECT (SELECT window_until FROM public.plan_founders WHERE band_id = '${LATE1}') = (SELECT window_until FROM public.plan_founders WHERE band_id = '${QUIET}') AS s`);
  ok(l1.reason === 'founding' && same.s === true && (await h.plan(LATE1)) === 'pro', 'a band made later by someone who signed up before: founding, to the same day');
  ok(!(await h.founder(LATE2)).band_id && (await h.plan(LATE2)) === 'free', 'a band made by someone who signed up after: not');
  // The window is over: no new founding bands.
  await h.set('founding_rules', { launch_date: day(-120), window_months: 3, who: 'signed_up' });
  await h.db.exec(`UPDATE auth.users SET created_at = now() - interval '200 days' WHERE id = '${OLD}'`);
  await h.make(OLD, LATE3);
  ok(!(await h.founder(LATE3)).band_id, 'after the window a new band is not a founding band');
}

// --------------------------------- signed up, the price without months --
{
  const h = await fresh({ launch_date: day(-2), who: 'signed_up', free_pro: 'none' });
  const g = await h.grant();
  ok(g.founding === 2 && g.granted === 0 && (await h.plan(ACTIVE)) === 'free' && (await h.plan(QUIET)) === 'free', `no free months: recorded, still Free (got ${JSON.stringify(g)})`);
  await h.db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${QUIET}', '${NEW}', 'member')`);
  const o = await h.offer(OLD, QUIET);
  ok(o?.ok === true && o?.offering === 'founder', `Pro is offered at the founding price (got ${JSON.stringify(o)})`);
  const p = await h.pay('s1', QUIET, 'bw_pro_founder_monthly');
  ok(p.result === 'applied' && p.founding === true && (await h.plan(QUIET)) === 'pro', `and bought at it (got ${JSON.stringify(p)})`);
  await h.pay('s1', QUIET, 'bw_pro_founder_monthly', 'ended');
  ok((await h.plan(QUIET)) === 'free', 'when it ends the band is on Free: there are no free months to go back to');
  await h.make(OLD, LATE1);
  ok((await h.founder(LATE1)).free_pro === false && (await h.plan(LATE1)) === 'free', 'a band made later has the price alone too');
}
{
  const h = await fresh({ launch_date: day(-2), who: 'signed_up', free_pro: 'active' });
  const g = await h.grant();
  ok(g.founding === 2 && g.granted === 1 && (await h.plan(ACTIVE)) === 'pro' && (await h.plan(QUIET)) === 'free', `free months only for the band with a rehearsal, the price for both (got ${JSON.stringify(g)})`);
  const again = await h.grant();
  ok(again.founding === 2 && again.granted === 0 && (await h.plan(QUIET)) === 'free', `run again: the same (got ${JSON.stringify(again)})`);
  await h.pay('s2', ACTIVE, 'bw_pro_founder_monthly'); await h.pay('s2', ACTIVE, 'bw_pro_founder_monthly', 'ended');
  ok((await h.plan(ACTIVE)) === 'pro' && (await h.offer(OLD, ACTIVE))?.offering === 'founder', 'a band with free months goes back to them (280)');
}

// --------------------------------------------- before the launch --
{
  const h = await fresh({ launch_date: day(9), who: 'signed_up', free_pro: 'active' });
  const a = (await h.status(OLD, ACTIVE))?.upcoming; const q = (await h.status(OLD, QUIET))?.upcoming;
  const until = await h.q1(`SELECT to_char(('${day(9)}'::date + interval '3 months'), 'YYYY-MM-DD') AS d`);
  ok(a?.free_pro === true && a?.before === until.d && q?.free_pro === false && q?.before === until.d, `an admin reads what the band will get, and by when (got ${JSON.stringify([a, q])})`);
  ok((await h.status(OLD, ACTIVE))?.founder === false && (await h.offer(OLD, ACTIVE))?.offering === 'standard', 'until the launch the price offered is the standard one');
  ok(((await h.status(OLD, OUT))?.upcoming ?? null) === null, 'nothing for an excluded band');
  ok((await h.status(NEW, ACTIVE)) === null, 'nothing for someone who is not an admin');
  // The App Store review window: a new band in the iPhone and iPad app buys at the standard price now.
  await h.set('ios_review_window', { since: new Date(Date.now() - 3600e3).toISOString() });
  await h.make(NEW, LATE1); await h.db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${LATE1}', '${NEW}', 'admin'); UPDATE public.platform_switches SET enabled = false`);
  ok(((await h.status(NEW, LATE1, IPAD))?.upcoming ?? null) === null && (await h.status(NEW, LATE1))?.upcoming?.before === until.d, 'the review window in the app: no founding promise next to the standard price; elsewhere as everyone');
  const e = await h.as(NEW, `SELECT public.bw_band_entitlements('${LATE1}') AS r`, IPAD);
  ok(e?.enforced === true && e?.notice?.date === '2027-01-01', `and the band reads the start date too (got ${JSON.stringify(e?.notice)})`);
  await h.db.exec(`INSERT INTO public.platform_switches VALUES ('plans_enforced', true)`);
  ok((await h.as(OLD, `SELECT public.bw_band_entitlements('${ACTIVE}') AS r`))?.notice === null, 'once the plans are on there is no start date');
}

// ------------------------------------------------------ who may call --
{
  const h = await fresh(null);
  for (const f of ['bw_founding_options()', 'bw_founding_upcoming(uuid)', 'bw_trg_founding_new_band()', 'bw_founding_candidates()', 'bw_founding_grant()', 'bw_billing_attach_waiting(uuid)']) {
    const r = await h.q1(`SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') OR has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') AS any`);
    ok(r.any === false, `${f}: closed to the app (got ${JSON.stringify(r)})`);
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
