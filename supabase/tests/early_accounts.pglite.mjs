// Local check of migration 313: Pro free for everyone who had an account before the launch day
// ("free_months": "all"), apart from the founding price, whose rule stays 220's (a rehearsal or
// gig before it); what an admin's band will get before the launch; the day the plans start.
// Tables: supabase/tests/fixtures/billing_base.sql; 220 to 311 are loaded from the repository first.
// Failing first: with /dev/null as the migration the new checks fail and 220's rule passes.
//
//   node supabase/tests/pglite-runner/run.mjs . early_accounts.pglite.mjs
//   node early_accounts.pglite.mjs <repo> <313>
//   node early_accounts.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/313_early_accounts_free_months.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const day = (d) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);
const IPAD = { 'user-agent': 'Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' };
// ACTIVE: a rehearsal before the launch. QUIET: none. LATE1-3: made in a test. OUT: excluded.
// OLD signed up before the launch, NEW after it.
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
  // As on production (160): the reasons a plan may be given for.
  await db.exec(`ALTER TABLE public.band_plans ADD CONSTRAINT band_plans_grant_reason_check CHECK (grant_reason IS NULL OR grant_reason IN ('founding', 'partner', 'support', 'other'))`);
  await db.exec(`INSERT INTO public.plan_settings (key, value) VALUES ('bandleader_band_cap', '5'), ('grace_days', '7'),
      ('launch_notice', '{"date": "2027-01-01"}'),
      ('billing_products', '{"bw_pro_monthly": {"plan": "pro", "offering": "standard", "period": "month"}, "bw_pro_founder_monthly": {"plan": "pro", "offering": "founder", "period": "month"}}');
    INSERT INTO public.platform_switches VALUES ('plans_checkout', true);
    INSERT INTO public.profiles VALUES ('${OLD}'), ('${NEW}');
    INSERT INTO auth.users VALUES ('${OLD}', now() - interval '60 days'), ('${NEW}', now() - interval '1 hour');
    INSERT INTO public.bands (id, name, created_at, created_by) VALUES ('${ACTIVE}', 'a', now() - interval '50 days', '${OLD}'), ('${QUIET}', 'q', now() - interval '40 days', '${OLD}'), ('${OUT}', 'o', now() - interval '40 days', '${OLD}');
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
  h.admins = async () => ({ ...(await h.q1('SELECT public.bw_plan_ending_notices() AS n')), ...(await h.q1('SELECT json_agg(data) AS sent FROM public.notifications')) });
  h.pay = async (sub, b, sku, status = 'active') => {
    const e = { event_id: `e_${++n}`, type: 'X', kind: 'subscription', occurred_at: new Date(Date.now() - 6e4 + n * 1000).toISOString(), status, subscription_id: sub, payer_user_id: OLD, band_id: b, sku, period_end: `${day(30)}T00:00:00Z` };
    const r = await h.q1(`SELECT public.bw_billing_apply('apple', '${JSON.stringify(e)}'::jsonb, false) AS r`);
    return r.r ?? r;
  };
  if (rules) await h.set('founding_rules', { window_months: 3, exclude_band_ids: [OUT], ...rules });
  return h;
}

const reason = (h, b) => h.q1(`SELECT grant_reason AS r, grant_until AS u FROM public.band_plans WHERE band_id = '${b}'`);
const lastDay = (h, launch) => h.q1(`SELECT to_char('${launch}'::date + interval '3 months' - interval '1 day', 'YYYY-MM-DD') AS d`).then((r) => r.d);
const ALL = { free_months: 'all' };

// -------------------------------------- 220's rule: nothing changes --
{
  const h = await fresh({ launch_date: day(-2) });
  ok(h.applied, 'the migration applies');
  const g = await h.grant();
  ok(g.founding === 1 && g.granted === 1 && (await h.plan(ACTIVE)) === 'pro' && (await h.plan(QUIET)) === 'free' && (g.early_accounts ?? 0) === 0, `no new key: only the band with a rehearsal (got ${JSON.stringify(g)})`);
  await h.make(OLD, LATE1);
  ok((await h.plan(LATE1)) === 'free', 'no new key: a band made after the launch is on Free');
}
{
  const h = await fresh(null);
  await h.make(OLD, LATE1);
  ok((await h.plan(LATE1)) === 'free' && ((await h.status(OLD, ACTIVE))?.upcoming ?? null) === null, 'no rules: nothing is given, nothing is promised');
}

// ------------------------------------------------ free months for all --
{
  const h = await fresh({ launch_date: day(-2), ...ALL });
  await h.db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${QUIET}', '${NEW}', 'member');
    INSERT INTO public.plan_limits (plan, key, value) VALUES ('free', 'admins', 1)`);
  ok((await h.make(OLD, LATE3)) === LATE3 && (await h.plan(LATE3)) === 'free', 'a band made on the launch day before the grant is run waits for it');
  // Someone who signed up after the launch dates their band before it.
  await h.make(NEW, LATE2);
  await h.db.exec(`UPDATE public.bands SET created_at = now() - interval '90 days' WHERE id = '${LATE2}'`);
  const g = await h.grant();
  ok(g.founding === 1 && g.early_accounts === 2, `one founding band, two with the free months alone (got ${JSON.stringify(g)})`);
  ok((await h.plan(ACTIVE)) === 'pro' && (await h.plan(QUIET)) === 'pro' && (await h.plan(LATE3)) === 'pro' && (await h.plan(OUT)) === 'free', 'Pro free for every band from before, not the excluded one');
  ok((await h.plan(LATE2)) === 'free', 'a band dated before the launch by someone who signed up after it: nothing');
  const [a, q] = [await reason(h, ACTIVE), await reason(h, QUIET)];
  const last = await h.q1(`SELECT to_char(grant_until AT TIME ZONE 'America/New_York', 'YYYY-MM-DD HH24:MI:SS') AS d FROM public.band_plans WHERE band_id = '${QUIET}'`);
  ok(a.r === 'founding' && q.r === 'early_account' && String(a.u) === String(q.u) && last.d === `${await lastDay(h, day(-2))} 23:59:59`, `the same last day for both, to its end in New York (got ${JSON.stringify([a, q, last.d])})`);
  ok(!(await h.founder(QUIET)).band_id && !(await h.founder(LATE3)).band_id && (await h.founder(ACTIVE)).reason === 'founding', 'only the band with a rehearsal is on the founding list');
  const [oa, oq] = [await h.offer(OLD, ACTIVE), await h.offer(OLD, QUIET)];
  ok(oa?.ok === true && oa?.offering === 'founder', `the founding band can choose Pro at the founding price now (got ${JSON.stringify(oa)})`);
  ok(oq?.ok === false && oq?.reason === 'granted' && oq?.offering === 'standard', `the other is never offered it, and nothing on top of its free months (got ${JSON.stringify(oq)})`);

  // Later bands: the account decides.
  await h.make(OLD, LATE1);
  const l = await reason(h, LATE1);
  ok(l.r === 'early_account' && String(l.u) === String(q.u) && !(await h.founder(LATE1)).band_id, `a band made later by someone who signed up before: free to the same day, no founding price (got ${JSON.stringify(l)})`);
  await h.db.exec(`DELETE FROM public.bands WHERE id = '${LATE2}'`);
  await h.make(NEW, LATE2);
  ok((await h.plan(LATE2)) === 'free', 'a band made by someone who signed up after: on Free');

  // Run again: the same.
  const again = await h.grant();
  ok(again.founding === 1 && again.granted === 0 && again.early_accounts === 0, `run again: nothing changes (got ${JSON.stringify(again)})`);

  // When the months end: Free, and Pro at the standard price.
  await h.db.exec(`UPDATE public.band_plans SET grant_until = now() - interval '1 minute' WHERE band_id = '${QUIET}'`);
  const later = await h.offer(OLD, QUIET);
  ok((await h.plan(QUIET)) === 'free' && later?.ok === true && later?.offering === 'standard', `when they end: Free, and Pro at the standard price (got ${JSON.stringify(later)})`);
  const p = await h.pay('s1', QUIET, 'bw_pro_founder_monthly');
  ok(p.founding === false, `a founding product bought for it is not the founding price (got ${JSON.stringify(p)})`);
}
{
  // Someone already paying, and a band on a trial.
  const h = await fresh({ launch_date: day(-2), ...ALL });
  await h.pay('s2', QUIET, 'bw_pro_monthly');
  await h.make(OLD, LATE3);
  await h.db.exec(`INSERT INTO public.band_plans (band_id, plan, source, status, trial_ends_at) VALUES ('${LATE3}', 'pro', 'trial', 'trialing', now() + interval '3 days')`);
  await h.grant();
  const q = await h.q1(`SELECT source FROM public.band_plans WHERE band_id = '${QUIET}'`);
  ok(q.source === 'apple' && (await reason(h, LATE3)).r === 'early_account', `a paid plan stays, a trial becomes the free months (got ${JSON.stringify(q)})`);
}
{
  // An offer from BandWith already running: one that ends sooner becomes the free months, a longer one stays.
  const h = await fresh({ launch_date: day(-2), ...ALL });
  await h.make(OLD, LATE3);
  await h.db.exec(`INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until) VALUES
    ('${ACTIVE}', 'pro', 'grant', 'active', 'support', now() + interval '10 days'), ('${QUIET}', 'pro', 'grant', 'active', 'support', now() + interval '10 days'),
    ('${LATE3}', 'pro', 'grant', 'active', 'support', now() + interval '300 days')`);
  await h.grant();
  const r = [await reason(h, ACTIVE), await reason(h, QUIET), await reason(h, LATE3)].map((x) => x.r);
  ok(r.join() === 'founding,early_account,support', `an offer that ends sooner becomes the free months, a longer one stays (got ${JSON.stringify(r)})`);
}
{
  const h = await fresh({ launch_date: day(-120), ...ALL });
  const g = await h.grant();
  await h.make(OLD, LATE1);
  ok(g.early_accounts === 0 && (await h.plan(LATE1)) === 'free', `after the last day nothing more is given (got ${JSON.stringify(g)})`);
}

// --------------------------------------------------- before the launch --
{
  const h = await fresh({ launch_date: day(9), ...ALL });
  const [a, q] = [(await h.status(OLD, ACTIVE))?.upcoming, (await h.status(OLD, QUIET))?.upcoming];
  const last = await lastDay(h, day(9));
  ok(a?.founding === true && q?.founding === false && [a, q].every((x) => x?.starts_on === day(9) && x?.free_until === last), `an admin reads what the band will get as it is now (got ${JSON.stringify([a, q])})`);
  await h.db.exec(`INSERT INTO public.events (band_id) VALUES ('${QUIET}')`);
  ok((await h.status(OLD, QUIET))?.upcoming?.founding === true, 'a rehearsal later it has the founding price');
  await h.db.exec(`DELETE FROM public.events WHERE band_id IN ('${QUIET}', '${ACTIVE}')`);
  ok((await h.status(OLD, QUIET))?.upcoming?.founding === false && (await h.status(OLD, ACTIVE))?.upcoming?.founding === false, 'its only rehearsal deleted before the start: no founding price, what to do again');
  await h.db.exec(`INSERT INTO public.events (band_id) VALUES ('${ACTIVE}')`);
  ok((await h.status(OLD, ACTIVE))?.founder === false && (await h.offer(OLD, ACTIVE))?.offering === 'standard', 'until the launch the price offered is the standard one');
  ok(((await h.status(OLD, OUT))?.upcoming ?? null) === null && (await h.status(NEW, ACTIVE)) === null, 'nothing for an excluded band, nor for someone who is not an admin');
  const ent = (u, b, hd) => h.as(u, `SELECT public.bw_band_entitlements('${b}') AS r`, hd);
  await h.db.exec(`UPDATE public.platform_switches SET enabled = false; INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${ACTIVE}', '${NEW}', 'member')`);
  ok((await ent(OLD, ACTIVE))?.starts_on === day(9) && ((await ent(NEW, ACTIVE))?.starts_on ?? null) === null, 'the day the plans start: for admins only');
  await h.db.exec(`DELETE FROM public.plan_settings WHERE key = 'launch_notice'`);
  const quiet = await ent(OLD, ACTIVE);
  ok(quiet?.starts_on === day(9) && quiet?.notice === null, 'and it needs no launch notice, so the card on Home stays off');

  // The App Store review window: the new band buys at the standard price now.
  await h.set('ios_review_window', { since: new Date(Date.now() - 3600e3).toISOString() });
  await h.make(NEW, LATE1); await h.db.exec(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${LATE1}', '${NEW}', 'admin')`);
  await h.db.exec(`INSERT INTO public.events (band_id) VALUES ('${LATE1}')`);
  ok(((await h.status(NEW, LATE1, IPAD))?.upcoming ?? null) === null && (await h.status(NEW, LATE1))?.upcoming?.founding === true, 'the review window in the app: no promise next to the standard price; elsewhere as everyone');
  const e = await ent(NEW, LATE1, IPAD);
  const o = await Promise.all(['pro', 'bandleader'].map(async (p) => h.as(NEW, `SELECT public.bw_checkout_offer('${LATE1}', '${p}') AS r`, IPAD)));
  ok(e?.enforced === true && e?.starts_on === day(9) && o.every((x) => x?.sandbox === true && x?.offering === 'standard'), `and the band has the date with the four standard products (got ${JSON.stringify([e?.starts_on, o])})`);
  await h.db.exec(`INSERT INTO public.platform_switches VALUES ('plans_enforced', true)`);
  ok(((await ent(OLD, ACTIVE))?.starts_on ?? null) === null, 'once the plans are on there is no start date');
}
{
  const h = await fresh({ launch_date: day(9) });
  ok((await h.status(OLD, ACTIVE))?.upcoming?.founding === true && ((await h.status(OLD, QUIET))?.upcoming ?? null) === null, 'without the new key: only the founding band is promised something');
}

// ------------------------------------------------- the note before it ends --
{
  // A band in Rome, where the last second of March 31 in New York is already April 1.
  const h = await fresh({ launch_date: day(-2), ...ALL });
  await h.db.exec(`CREATE TABLE public.notifications (user_id uuid, band_id uuid, type text, title text, body text, data jsonb);
    ALTER TABLE public.profiles ADD COLUMN preferred_language text;
    CREATE FUNCTION public.bw_band_time_zone(p uuid) RETURNS text LANGUAGE sql AS $$ SELECT 'Europe/Rome' $$;
    CREATE FUNCTION public.bw_plan_ending_text(k text, l text, b text, d date) RETURNS text LANGUAGE sql AS $$ SELECT k $$;
    INSERT INTO public.platform_switches VALUES ('plans_enforced', true)`);
  if (!h.applied || MIG === '/dev/null') await h.db.exec(readFileSync(`${REPO}/supabase/migrations/216_plans_bandleader_band_tz.sql`, 'utf8').match(/CREATE OR REPLACE FUNCTION public\.bw_plan_ending_notices\(\)[\s\S]*?\n\$\$;/)[0]);
  await h.db.exec(`INSERT INTO public.band_plans (band_id, plan, source, status, grant_reason, grant_until)
    SELECT '${QUIET}', 'pro', 'grant', 'active', 'support', (d + time '23:59:59') AT TIME ZONE 'America/New_York' FROM (SELECT (now() AT TIME ZONE 'Europe/Rome')::date + 7 AS d) x`);
  const s = await h.admins();
  const seven = await h.q1(`SELECT to_char((now() AT TIME ZONE 'Europe/Rome')::date + 7, 'YYYY-MM-DD') AS d`);
  ok(s.n === 1 && s.sent?.[0]?.ends === seven.d && String(s.sent?.[0]?.days) === '7', `7 days before, with the last day everyone reads (got ${JSON.stringify(s)})`);
}

// ------------------------------------------------------ who may call --
{
  const h = await fresh(null);
  for (const f of ['bw_founding_months_end()', 'bw_early_months_until()', 'bw_plans_start_on()', 'bw_founding_upcoming(uuid)', 'bw_early_months_grant()', 'bw_trg_early_months_new_band()', 'bw_founding_grant()', 'bw_plan_ending_notices()']) {
    const r = await h.q1(`SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') OR has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') AS any`);
    ok(r.any === false, `${f}: closed to the app (got ${JSON.stringify(r)})`);
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
