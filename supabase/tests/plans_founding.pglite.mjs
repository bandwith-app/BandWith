// Local check of migration 220 (paid plans L6, plan §0.4): founding bands.
// A band that created at least one gig or rehearsal before the launch is a
// founding band (no minimum of members, test bands excluded by id); the
// partner band keeps Pro forever. The report, the grant run by hand on launch
// day, and the founder status the app (and checkout, L7) reads.
// Failing first: with /dev/null as the migration the old 164 rule is in force.
//
//   mkdir -p /tmp/pg220 && cd /tmp/pg220 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/plans_founding.pglite.mjs . && node plans_founding.pglite.mjs <repo>
//   node plans_founding.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/220_plans_founding_bands.sql`;
const M164 = `${REPO}/supabase/migrations/164_plan_grants.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
// SOLO: one member, one rehearsal before the launch. DUO: gigs. LATE: its first gig after the launch.
// EMPTY: no event. TEST: excluded test band. PARTNER: the partner band. PAID: already paying.
// TRIAL: a trial row. NEWBAND: created after the launch.
const [SOLO, DUO, LATE, EMPTY, TEST, PARTNER, PAID, TRIAL, NEWBAND] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const [ADA, BEN, OUT] = [10, 11, 12].map(id);
const [PAID_ACCT, FOUND_ACCT] = [20, 21].map(id);

const SCHEMA = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'authenticated' $$;
CREATE SCHEMA cron;
CREATE TABLE cron.job (jobname text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job VALUES (n); SELECT 1::bigint $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, created_at timestamptz DEFAULT now(), time_zone text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, event_type text, event_date timestamptz, status text, created_at timestamptz DEFAULT now());
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text, body text, data jsonb);
CREATE TABLE public.plan_settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE public.plan_trials (user_id uuid PRIMARY KEY, band_id uuid, started_at timestamptz DEFAULT now());
CREATE TABLE public.billing_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payer_user_id uuid,
  plan text NOT NULL CHECK (plan IN ('pro', 'bandleader')), status text NOT NULL, provider text NOT NULL,
  current_period_end timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.band_plans (band_id uuid PRIMARY KEY, billing_account_id uuid, plan text NOT NULL CHECK (plan IN ('free', 'pro', 'bandleader')),
  source text NOT NULL, status text NOT NULL, trial_ends_at timestamptz, past_due_since timestamptz, grant_reason text, grant_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p AND m.user_id = auth.uid() AND COALESCE(m.is_active, true)) $$;
CREATE FUNCTION public.bw_is_band_admin(p uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p AND m.user_id = u AND m.role = 'admin' AND COALESCE(m.is_active, true)) $$;
CREATE FUNCTION public.bw_band_effective_plan(p_band_id uuid, p_at timestamptz DEFAULT now()) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT CASE WHEN bp.plan NOT IN ('pro', 'bandleader') THEN 'free'
    WHEN bp.source = 'trial' THEN CASE WHEN bp.status = 'trialing' AND bp.trial_ends_at > p_at THEN bp.plan ELSE 'free' END
    WHEN bp.source = 'grant' THEN CASE WHEN bp.status = 'active' AND (bp.grant_until IS NULL OR bp.grant_until > p_at) THEN bp.plan ELSE 'free' END
    WHEN bp.status IN ('active', 'trialing', 'past_due') THEN bp.plan ELSE 'free' END FROM public.band_plans bp WHERE bp.band_id = p_band_id), 'free') $$;
CREATE FUNCTION public.bw_band_entitlements(p uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
`;

// The launch is in the future for the report and the grant (beta still on), so
// "before the launch" means rows dated before it.
const LAUNCH = '2027-01-01';
const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(readFileSync(M164, 'utf8'));
await db.exec(`
INSERT INTO public.profiles (id) VALUES ('${ADA}'), ('${BEN}'), ('${OUT}');
INSERT INTO public.bands (id, name, created_at) VALUES
  ('${SOLO}', 'Solo Sessions', '2026-10-01'), ('${DUO}', 'Hudson Duo', '2026-09-01'), ('${LATE}', 'Late Bloomers', '2026-11-01'),
  ('${EMPTY}', 'Empty Room', '2026-10-15'), ('${TEST}', 'Test Band', '2026-08-01'), ('${PARTNER}', 'Partner Band', '2026-07-01'),
  ('${PAID}', 'Paying Band', '2026-08-15'), ('${TRIAL}', 'Trial Band', '2026-08-20'), ('${NEWBAND}', 'New Band', '2027-01-05');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${SOLO}', '${ADA}', 'admin'), ('${DUO}', '${ADA}', 'admin'), ('${DUO}', '${BEN}', 'member'), ('${LATE}', '${BEN}', 'admin'),
  ('${PARTNER}', '${BEN}', 'admin'), ('${PAID}', '${BEN}', 'admin'), ('${TRIAL}', '${OUT}', 'admin');
INSERT INTO public.events (band_id, event_type, event_date, created_at) VALUES
  ('${SOLO}', 'rehearsal', '2026-10-10', '2026-10-05'),
  ('${DUO}', 'wedding', '2026-09-20', '2026-09-02'), ('${DUO}', 'gig', '2027-02-01', '2026-12-01'),
  ('${LATE}', 'gig', '2026-12-20', '2027-01-03'),
  ('${TEST}', 'gig', '2026-08-10', '2026-08-02'),
  ('${PAID}', 'gig', '2026-08-30', '2026-08-16'), ('${TRIAL}', 'rehearsal', '2026-09-01', '2026-08-21'),
  ('${NEWBAND}', 'gig', '2027-01-20', '2027-01-06');
INSERT INTO public.plan_settings VALUES ('founding_rules', '{"launch_date": "${LAUNCH}", "window_months": 3, "exclude_band_ids": ["${TEST}"], "partner_band_ids": ["${PARTNER}"]}');
INSERT INTO public.billing_accounts (id, payer_user_id, plan, status, provider) VALUES ('${PAID_ACCT}', '${BEN}', 'pro', 'active', 'paddle');
INSERT INTO public.band_plans (band_id, billing_account_id, plan, source, status) VALUES ('${PAID}', '${PAID_ACCT}', 'pro', 'paddle', 'active');
INSERT INTO public.band_plans (band_id, plan, source, status, trial_ends_at) VALUES ('${TRIAL}', 'pro', 'trial', 'trialing', '2027-01-10');
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const q = async (sql) => { try { return (await db.query(sql)).rows; } catch (e) { return [{ error: e.message }]; } };
const q1 = async (sql) => (await q(sql))[0] ?? {};
const ex = (sql) => db.exec(sql).catch((e) => console.log('exec error:', e.message.split('\n')[0]));
const row = async (b) => q1(`SELECT * FROM public.band_plans WHERE band_id = '${b}'`);

// 1. The report.
const report = await q(`SELECT * FROM public.bw_founding_candidates()`);
const ids = (rs) => rs.map((r) => r.band_id).sort();
ok(JSON.stringify(ids(report)) === JSON.stringify([SOLO, DUO, PARTNER, PAID, TRIAL].sort()), `the report lists the founding and partner bands (got ${report.map((r) => r.band_name ?? r.error).join(', ')})`);
const solo = report.find((r) => r.band_id === SOLO) ?? {};
ok(Number(solo.members) === 1 && Number(solo.events_before_launch) === 1, 'one member is enough; one rehearsal before the launch is enough');
ok(report.find((r) => r.band_id === PARTNER)?.partner === true, 'the partner band is marked as the partner');
ok(report.find((r) => r.band_id === PAID)?.current_plan === 'pro', 'the report shows a band’s current plan');
ok(!report.some((r) => [LATE, EMPTY, TEST, NEWBAND].includes(r.band_id)), 'no event before the launch, a test band, a band made after the launch: left out');

// 2. The grant, run by hand on launch day (service role only).
const g = await q1(`SELECT public.bw_founding_grant() AS r`);
ok(g.r && g.r.founding === 4 && g.r.partner === 1 && g.r.granted === 3, `grant: 4 founding, 1 partner, 3 new Pro grants (got ${JSON.stringify(g.r ?? g.error)})`);
const s = await row(SOLO);
ok(s.plan === 'pro' && s.source === 'grant' && s.grant_reason === 'founding' && s.grant_until && new Date(s.grant_until).toISOString().startsWith('2027-04-01'),
  `Solo Sessions: Pro offered until the window’s end, 3 months after the launch (got ${s.grant_until})`);
const p = await row(PARTNER);
ok(p.grant_reason === 'partner' && p.grant_until === null, 'the partner band: Pro forever');
ok((await row(PAID)).source === 'paddle', 'a band already paying keeps its subscription (no grant on top)');
const t = await row(TRIAL);
ok(t.source === 'grant' && t.grant_reason === 'founding', 'a band on a trial gets the founding grant in its place');
const founders = await q(`SELECT band_id, reason FROM public.plan_founders ORDER BY band_id`);
ok(founders.length === 5 && founders.some((f) => f.band_id === PAID && f.reason === 'founding'), 'every founding band is recorded, the paying one too (founding price)');
const again = await q1(`SELECT public.bw_founding_grant() AS r`);
ok(again.r?.granted === 0 && +new Date((await row(SOLO)).grant_until) === +new Date(s.grant_until), 'a second run changes nothing');
ok(/BW_FOUNDING_RULES_MISSING/.test((await (async () => {
  await ex(`UPDATE public.plan_settings SET value = '{"window_months": 3}' WHERE key = 'founding_rules'`);
  const r = await q1(`SELECT public.bw_founding_grant() AS r`);
  await ex(`UPDATE public.plan_settings SET value = '{"launch_date": "${LAUNCH}", "window_months": 3, "exclude_band_ids": ["${TEST}"], "partner_band_ids": ["${PARTNER}"]}' WHERE key = 'founding_rules'`);
  return r;
})()).error ?? ''), 'no launch date: the grant stops loudly');

// 3. Who may call what.
const priv = await q1(`SELECT has_function_privilege('authenticated', 'public.bw_founding_grant()', 'EXECUTE') AS g,
  has_function_privilege('authenticated', 'public.bw_founding_candidates()', 'EXECUTE') AS c,
  has_function_privilege('authenticated', 'public.bw_founder_status(uuid)', 'EXECUTE') AS s,
  has_function_privilege('anon', 'public.bw_founder_status(uuid)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_founder_status_at(uuid, uuid, timestamptz)', 'EXECUTE') AS i`);
ok(priv.g === false && priv.c === false && priv.s === true && priv.a === false && priv.i === false, 'grant and report for the service role; the status for signed-in people');

// 4. The founder status (the founding price at checkout, L7). The public RPC
// answers for now(); the internal one takes a moment, to walk the window.
const as = async (u, b) => {
  await ex(`SELECT set_config('request.jwt.claims', '{"sub":"${u}"}', false)`);
  return (await q1(`SELECT public.bw_founder_status('${b}') AS s`)).s ?? null;
};
const st = async (u, b, when) => (await q1(`SELECT public.bw_founder_status_at('${b}', '${u}', '${when}') AS s`)).s ?? null;
const now = await as(ADA, SOLO);
ok(now?.founder === true && now?.window_until?.startsWith('2027-04-01'), 'the app’s answer: founding price offered, with the window’s end');
ok((await as(BEN, DUO)) === null, 'a member sees nothing');
ok((await as(BEN, PARTNER))?.partner === true && (await as(BEN, PARTNER))?.founder === false, 'the partner band: partner, no price to offer');
ok((await st(ADA, SOLO, '2027-02-01T12:00:00Z'))?.bandleader_founder === true, 'its admin gets the founding Bandleader price too');
await ex(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${LATE}', '${id(13)}', 'admin')`);
ok((await st(id(13), LATE, '2027-02-01T12:00:00Z'))?.bandleader_founder === false, 'an admin of no founding band: standard Bandleader price');
ok((await st(ADA, SOLO, '2027-04-15T12:00:00Z'))?.founder === false, 'after the window, without a founding subscription: standard price');
await ex(`INSERT INTO public.billing_accounts (id, payer_user_id, plan, status, provider, founding) VALUES ('${FOUND_ACCT}', '${ADA}', 'pro', 'active', 'apple', true);
  UPDATE public.band_plans SET billing_account_id = '${FOUND_ACCT}', source = 'apple', status = 'active', grant_reason = NULL, grant_until = NULL WHERE band_id = '${SOLO}'`);
ok((await st(ADA, SOLO, '2027-04-15T12:00:00Z'))?.founder === true, 'activated inside the window and still active: the founding price is kept');
await ex(`UPDATE public.billing_accounts SET status = 'past_due' WHERE id = '${FOUND_ACCT}'`);
ok((await st(ADA, SOLO, '2027-04-15T12:00:00Z'))?.founder === true, 'a payment being recovered keeps it');
await ex(`UPDATE public.billing_accounts SET status = 'ended' WHERE id = '${FOUND_ACCT}'`);
ok((await st(ADA, SOLO, '2027-04-15T12:00:00Z'))?.founder === false, 'back to Free after the window: it ends');
await ex(`UPDATE public.plan_founders SET ended_at = now() WHERE band_id = '${DUO}'`);
ok((await st(ADA, DUO, '2027-02-01T12:00:00Z'))?.founder === false, 'a founding status ended by hand is ended');

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
