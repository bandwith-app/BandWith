// Local check of migration 222 (paid plans L5, plan §0.2): which bands a
// Bandleader account covers, the payer leaving a band, the cap, another
// person's Pro, grants, the account's status, and the app's offer. Tables as
// 160–218 left them, reduced to the columns 222 reads.
// Failing first: with /dev/null as the migration there is no coverage.
//
//   mkdir -p /tmp/pg222 && cd /tmp/pg222 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/plans_bandleader_coverage.pglite.mjs . && node plans_bandleader_coverage.pglite.mjs <repo>
//   node plans_bandleader_coverage.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/222_plans_bandleader_coverage.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// Bands: A, B (Free), C (Pro paid by Olga), D (founding grant), E (Pro paid by Paul himself),
// F (Paul only a member), G (Free, newest). Paul pays Bandleader; Solo runs one band.
const [A, B, C, D, E, F, G, S] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [PAUL, OLGA, SOLO] = [10, 11, 12].map(id);
const [BL, OLGA_PRO, PAUL_PRO] = [20, 21, 22].map(id);

const SCHEMA = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job VALUES (n, s, c); SELECT 1::bigint $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = n; SELECT true $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, created_at timestamptz DEFAULT now());
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.test_usage (band_id uuid PRIMARY KEY, usage jsonb);
CREATE FUNCTION public.bw_band_plan_usage(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT usage FROM public.test_usage WHERE band_id = p), '{}'::jsonb) $$;

-- 160 + 216.
CREATE TABLE public.plan_limits (plan text NOT NULL CHECK (plan IN ('free', 'pro', 'bandleader')), key text NOT NULL, value integer, PRIMARY KEY (plan, key));
CREATE TABLE public.plan_settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE public.billing_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payer_user_id uuid,
  plan text NOT NULL CHECK (plan IN ('pro', 'bandleader')), status text NOT NULL, provider text NOT NULL,
  current_period_end timestamptz, cancel_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.band_plans (band_id uuid PRIMARY KEY, billing_account_id uuid, plan text NOT NULL CHECK (plan IN ('free', 'pro', 'bandleader')),
  source text NOT NULL, status text NOT NULL, trial_ends_at timestamptz, past_due_since timestamptz, grant_reason text, grant_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.bw_band_effective_plan(p_band_id uuid, p_at timestamptz DEFAULT now()) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT CASE WHEN bp.plan NOT IN ('pro', 'bandleader') THEN 'free'
    WHEN bp.source = 'grant' THEN CASE WHEN bp.status = 'active' AND (bp.grant_until IS NULL OR bp.grant_until > p_at) THEN bp.plan ELSE 'free' END
    WHEN bp.status IN ('active', 'trialing') THEN bp.plan ELSE 'free' END FROM public.band_plans bp WHERE bp.band_id = p_band_id), 'free') $$;
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(`
INSERT INTO public.profiles VALUES ('${PAUL}'), ('${OLGA}'), ('${SOLO}');
INSERT INTO public.bands (id, name, created_at) VALUES
  ('${A}', 'Alpha', now() - interval '6 days'), ('${B}', 'Bravo', now() - interval '5 days'),
  ('${C}', 'Charlie', now() - interval '4 days'), ('${D}', 'Delta', now() - interval '3 days'),
  ('${E}', 'Echo', now() - interval '2 days'), ('${F}', 'Foxtrot', now() - interval '1 day'),
  ('${G}', 'Golf', now()), ('${S}', 'Solo band', now());
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${A}', '${PAUL}', 'admin'), ('${B}', '${PAUL}', 'admin'), ('${C}', '${PAUL}', 'admin'), ('${C}', '${OLGA}', 'admin'),
  ('${D}', '${PAUL}', 'admin'), ('${E}', '${PAUL}', 'admin'), ('${F}', '${PAUL}', 'member'), ('${G}', '${PAUL}', 'admin'),
  ('${S}', '${SOLO}', 'admin');
INSERT INTO public.plan_settings VALUES ('bandleader_band_cap', '3');
INSERT INTO public.plan_limits VALUES ('free', 'client_events_month', 1), ('free', 'admins', 1);
INSERT INTO public.test_usage VALUES ('${B}', '{"client_events_month": 1}'), ('${G}', '{"client_events_month": 0}');
INSERT INTO public.billing_accounts (id, payer_user_id, plan, status, provider, current_period_end) VALUES
  ('${BL}', '${PAUL}', 'bandleader', 'active', 'paddle', now() + interval '30 days'),
  ('${OLGA_PRO}', '${OLGA}', 'pro', 'active', 'apple', now() + interval '10 days'),
  ('${PAUL_PRO}', '${PAUL}', 'pro', 'active', 'paddle', now() + interval '20 days');
INSERT INTO public.band_plans (band_id, billing_account_id, plan, source, status, grant_reason, grant_until) VALUES
  ('${C}', '${OLGA_PRO}', 'pro', 'apple', 'active', NULL, NULL),
  ('${D}', NULL, 'pro', 'grant', 'active', 'founding', now() + interval '60 days'),
  ('${E}', '${PAUL_PRO}', 'pro', 'paddle', 'active', NULL, NULL);
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const q = async (sql) => { try { return (await db.query(sql)).rows; } catch (e) { return [{ error: e.message }]; } };
const q1 = async (sql) => (await q(sql))[0] ?? {};
const plan = async (b, at = 'now()') => (await q1(`SELECT public.bw_band_effective_plan('${b}', ${at}) AS p`)).p ?? null;
const row = async (b) => (await q1(`SELECT * FROM public.band_plans WHERE band_id = '${b}'`));
const sync = async (acct = BL) => (await q1(`SELECT public.bw_bandleader_sync('${acct}') AS n`));

// 1. Coverage: E (Pro paid by Paul) first, then the oldest Free bands, up to the cap.
const first = await sync();
ok(Number(first.n) === 3, `three bands covered, the cap (got ${first.n ?? first.error})`);
for (const [b, name] of [[E, 'Echo (his own Pro joins)'], [A, 'Alpha'], [B, 'Bravo']]) {
  const r = await row(b);
  ok(r.plan === 'bandleader' && r.billing_account_id === BL && r.source === 'paddle' && r.status === 'active', `${name} is covered`);
}
ok((await plan(G)) === 'free' && !(await row(G)).band_id, 'Golf, past the cap, stays Free');
ok((await row(C)).billing_account_id === OLGA_PRO, 'Charlie, Pro paid by another admin, is left alone');
ok((await row(D)).source === 'grant', 'Delta keeps its founding grant');
ok(!(await row(F)).band_id, 'Foxtrot, where Paul is only a member, is not covered');
ok((await plan(E)) === 'bandleader', 'a covered band reads bandleader');
ok(Number((await sync()).n) === 3 && (await row(G)).band_id === undefined, 'a second run changes nothing (stable)');

// 2. Paul stops being Alpha's admin: covered to the end of the period, then Free; Golf takes the slot.
await db.exec(`UPDATE public.band_members SET role = 'member' WHERE band_id = '${A}' AND user_id = '${PAUL}'`);
const a = await row(A);
ok(a.covered_until && Math.abs(+new Date(a.covered_until) - (Date.now() + 30 * 86400e3)) < 120e3, 'the trigger set Alpha’s end to the period’s end');
ok((await plan(A)) === 'bandleader', 'Alpha stays covered for now');
ok((await plan(A, "now() + interval '31 days'")) === 'free', 'Alpha reads Free after the period');
ok((await row(G)).billing_account_id === BL, 'Golf joins in the freed slot');

// 3. Back as admin: Alpha is covered again only if a slot is free (none: E, B, G).
await db.exec(`UPDATE public.band_members SET role = 'admin' WHERE band_id = '${A}' AND user_id = '${PAUL}'`);
ok((await row(A)).covered_until !== null, 'back as admin with the cap full: Alpha keeps its end date');

// 4. Olga’s Pro ends: Charlie joins when a slot is free.
await db.exec(`UPDATE public.plan_settings SET value = '5' WHERE key = 'bandleader_band_cap'`);
await db.exec(`UPDATE public.billing_accounts SET status = 'ended' WHERE id = '${OLGA_PRO}';
               UPDATE public.band_plans SET status = 'ended' WHERE band_id = '${C}'`);
const all = await q1(`SELECT public.bw_bandleader_sync_all() AS n`);
ok(Number(all.n) === 5, `the daily run covers five with a cap of 5 (got ${all.n ?? all.error})`);
ok((await row(C)).billing_account_id === BL && (await row(A)).covered_until === null, 'Charlie joins after Olga’s Pro ended; Alpha is covered again');

// 5. Past due, then cancelled: every band follows the account.
await db.exec(`UPDATE public.billing_accounts SET status = 'past_due' WHERE id = '${BL}'`);
await sync();
ok((await row(B)).status === 'past_due' && (await row(B)).past_due_since !== null, 'past due: the bands follow, with the first day');
await db.exec(`UPDATE public.billing_accounts SET status = 'canceled' WHERE id = '${BL}'`);
ok(Number((await sync()).n) === 0 && (await plan(B)) === 'free' && (await plan(E)) === 'free', 'cancelled: every covered band reads Free');
await db.exec(`UPDATE public.billing_accounts SET status = 'active' WHERE id = '${BL}'`);
await sync();

// 6. A Pro account and a missing cap.
ok(Number((await sync(OLGA_PRO)).n) === 0, 'a Pro account covers nothing here');
await db.exec(`DELETE FROM public.plan_settings WHERE key = 'bandleader_band_cap'`);
ok(/BW_BANDLEADER_CAP_MISSING/.test((await sync()).error ?? ''), 'no cap written: the sync stops loudly');
await db.exec(`INSERT INTO public.plan_settings VALUES ('bandleader_band_cap', '5')`);
ok(!(await q1(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${S}', '${PAUL}', 'admin') RETURNING 1 AS x`)).error,
  'a membership change never fails because of billing');

// 7. Who may call what.
const grants = await q1(`SELECT has_function_privilege('authenticated', 'public.bw_bandleader_sync(uuid)', 'EXECUTE') AS s,
  has_function_privilege('authenticated', 'public.bw_bandleader_offer()', 'EXECUTE') AS o,
  has_function_privilege('anon', 'public.bw_bandleader_offer()', 'EXECUTE') AS a`);
ok(grants.s === false && grants.o === true && grants.a === false, 'sync for the service role only, the offer for signed-in people only');

// 8. The offer, as Paul and as Solo.
const offerAs = async (u) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${u}"}', false)`);
  return (await q1(`SELECT public.bw_bandleader_offer() AS o`)).o ?? null;
};
await db.exec(`DELETE FROM public.band_members WHERE band_id = '${S}' AND user_id = '${PAUL}'`);
await db.exec(`UPDATE public.billing_accounts SET status = 'canceled' WHERE id = '${BL}'`);
await sync();
await db.exec(`INSERT INTO public.billing_accounts (id, payer_user_id, plan, status, provider, current_period_end) VALUES
  ('${OLGA_PRO}'::uuid, '${OLGA}', 'pro', 'active', 'apple', now() + interval '10 days') ON CONFLICT (id) DO UPDATE SET status = 'active';
  UPDATE public.band_plans SET billing_account_id = '${OLGA_PRO}', plan = 'pro', source = 'apple', status = 'active' WHERE band_id = '${C}'`);
const paul = await offerAs(PAUL);
const by = (o, b) => o?.bands?.find((x) => x.band_id === b) ?? {};
ok(paul?.eligible === true && paul?.cap === 5 && paul?.account === null, 'Paul (6 admin bands, no live Bandleader): eligible, cap 5');
ok(by(paul, C).paid_by === 'other' && by(paul, C).other_ends_at, 'Charlie: paid by another admin, with the date it ends');
ok(by(paul, D).paid_by === 'bandwith' && by(paul, D).needs_pro === false, 'Delta: offered by BandWith, does not count as a need');
ok(by(paul, B).needs_pro === true && by(paul, G).needs_pro === false, 'Bravo reached a Free limit; Golf did not');
ok(!paul?.bands?.some((x) => x.band_id === F), 'only bands Paul runs as an admin');
const solo = await offerAs(SOLO);
ok(solo?.eligible === false && solo?.bands?.length === 1, 'Solo, one band: not offered');

// 9. The daily job.
ok((await q1(`SELECT count(*)::int AS n FROM cron.job WHERE jobname = 'bw-bandleader-sync'`)).n === 1, 'the daily job is scheduled');

// 10. The resolver and src/lib/plans.ts agree on every shared case (planCases.json).
const cases = JSON.parse(readFileSync(`${REPO}/src/lib/__fixtures__/planCases.json`, 'utf8'));
let differ = [];
for (const [i, c] of cases.cases.entries()) {
  const b = id(1000 + i);
  await db.exec(`DELETE FROM public.plan_settings WHERE key = 'grace_days'`);
  if (c.graceDays !== null) await db.exec(`INSERT INTO public.plan_settings VALUES ('grace_days', '${c.graceDays}')`);
  if (c.row) {
    const r = c.row;
    const v = (x) => (x == null ? 'NULL' : `'${x}'`);
    await db.query(`INSERT INTO public.band_plans (band_id, plan, source, status, trial_ends_at, past_due_since, grant_until, covered_until)
      VALUES ('${b}', ${v(r.plan)}, ${v(r.source)}, ${v(r.status)}, ${v(r.trial_ends_at)}, ${v(r.past_due_since)}, ${v(r.grant_until)}, ${v(r.covered_until)})`).catch(() => {});
  }
  const got = await plan(b, `'${cases.now}'::timestamptz`);
  if (got !== c.expect) differ.push(`${c.name}: ${got}`);
}
ok(differ.length === 0, `the SQL resolver matches every shared case${differ.length ? ` (${differ.join('; ')})` : ''}`);

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
