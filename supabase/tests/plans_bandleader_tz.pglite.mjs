// Local check of migration 216 (paid plans revision of 2026-12-05, phase L1):
// Maestro renamed Bandleader, the band's time zone, the monthly counts and
// the plan-ending notices in that zone. Tables as 160–183 left them, reduced
// to the columns 216 reads.
// Failing first: with /dev/null as the migration the plan is still maestro,
// there is no time zone and the month is not the band's.
//
//   mkdir -p /tmp/pg216 && cd /tmp/pg216 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/plans_bandleader_tz.pglite.mjs . && node plans_bandleader_tz.pglite.mjs <repo>
//   node plans_bandleader_tz.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/216_plans_bandleader_band_tz.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [ROME_BAND, CHI_BAND, NONE_BAND, LA_BAND, ROMA, CHICAGO_ADMIN, NOBODY, LA_ADMIN, BROKEN] = [1, 2, 3, 4, 10, 11, 12, 13, 14].map(id);

const SCHEMA = `
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, timezone varchar(50) DEFAULT 'Europe/Rome', preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, created_by uuid);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text, body text, data jsonb);
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, sent_at timestamptz);
CREATE TABLE public.quote_link_retired (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, sent_at timestamptz);
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, type text, sent_at timestamptz);
CREATE TABLE public.band_deputies (band_id uuid);
CREATE TABLE public.task_templates (band_id uuid, is_default boolean);
CREATE TABLE public.inventory (band_id uuid, owner_id uuid);
CREATE FUNCTION public.bw_plan_storage_bytes(p uuid) RETURNS bigint LANGUAGE sql AS $$ SELECT 0::bigint $$;
CREATE FUNCTION public.bw_plan_ending_text(k text, l text, b text, d date) RETURNS text LANGUAGE sql AS $$ SELECT k $$;

-- 160, the three plan tables with their unnamed checks.
CREATE TABLE public.plan_limits (plan text NOT NULL CHECK (plan IN ('free', 'pro', 'maestro')), key text NOT NULL, value integer, PRIMARY KEY (plan, key));
CREATE TABLE public.plan_settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE public.billing_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan text NOT NULL CHECK (plan IN ('pro', 'maestro')), status text NOT NULL, provider text NOT NULL);
CREATE TABLE public.band_plans (band_id uuid PRIMARY KEY, billing_account_id uuid, plan text NOT NULL CHECK (plan IN ('free', 'pro', 'maestro')),
  source text NOT NULL, status text NOT NULL, trial_ends_at timestamptz, past_due_since timestamptz, grant_reason text, grant_until timestamptz);
`;

const db = new PGlite();
await db.exec(SCHEMA);
await db.exec(`
INSERT INTO public.profiles (id, timezone) VALUES ('${ROMA}', 'Europe/Rome'), ('${CHICAGO_ADMIN}', 'America/Chicago'),
  ('${NOBODY}', ''), ('${LA_ADMIN}', 'America/Los_Angeles'), ('${BROKEN}', 'Mars/Olympus');
INSERT INTO public.bands (id, name, created_by) VALUES
  ('${ROME_BAND}', 'Mirage', '${ROMA}'),
  ('${CHI_BAND}', 'Windy', '${BROKEN}'),
  ('${NONE_BAND}', 'Nowhere', '${NOBODY}'),
  ('${LA_BAND}', 'Coast', '${LA_ADMIN}');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${ROME_BAND}', '${ROMA}', 'admin'), ('${CHI_BAND}', '${BROKEN}', 'admin'), ('${CHI_BAND}', '${CHICAGO_ADMIN}', 'admin'),
  ('${NONE_BAND}', '${NOBODY}', 'admin'), ('${LA_BAND}', '${LA_ADMIN}', 'admin');
`);

let applied = true;
try { await db.exec(readFileSync(MIG, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, 'the migration applies');

const q = async (sql) => (await db.query(sql)).rows;
const q1 = async (sql) => { try { return (await db.query(sql)).rows[0] ?? {}; } catch { return {}; } };
const has = async (fn) => (await q(`SELECT count(*)::int AS n FROM pg_proc WHERE proname = '${fn}'`))[0].n > 0;
const ready = applied && (await has('bw_band_time_zone')) && (await has('bw_band_effective_plan'));
const fails1 = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return e.message; } };

// 1. bandleader in place of maestro
for (const [t, cols] of [['plan_limits', `(plan, key) VALUES ('%', 'admins')`], ['billing_accounts', `(plan, status, provider) VALUES ('%', 'active', 'paddle')`]]) {
  ok(await fails1(`INSERT INTO public.${t} ${cols.replace('%', 'maestro')}`), `${t}: maestro is refused`);
  ok(!(await fails1(`INSERT INTO public.${t} ${cols.replace('%', 'bandleader')}`)), `${t}: bandleader is accepted`);
}
ok(await fails1(`INSERT INTO public.band_plans (band_id, plan, source, status) VALUES ('${NONE_BAND}', 'maestro', 'paddle', 'active')`), 'band_plans: maestro is refused');
ok(!(await fails1(`INSERT INTO public.band_plans (band_id, plan, source, status) VALUES ('${LA_BAND}', 'bandleader', 'paddle', 'active')`)), 'band_plans: bandleader is accepted');
const eff = (await q1(`SELECT public.bw_band_effective_plan('${LA_BAND}') AS p`)).p ?? null;
ok(eff === 'bandleader', `a paid bandleader band resolves to bandleader (got ${eff})`);

// 2. time zones: backfill, fallback, validation
const tz = async (b) => (await q(`SELECT time_zone FROM public.bands WHERE id = '${b}'`).catch(() => [{}]))[0]?.time_zone ?? null;
ok((await tz(ROME_BAND)) === 'Europe/Rome', 'backfill: the creator’s zone');
ok((await tz(CHI_BAND)) === 'America/Chicago', 'backfill: an admin’s zone when the creator’s is not a real zone');
ok((await tz(NONE_BAND)) === null, 'backfill: no zone known stays empty');
const fallback = (await q1(`SELECT public.bw_band_time_zone('${NONE_BAND}') AS z`)).z ?? null;
ok(fallback === 'America/New_York', 'no zone: America/New_York');
const bad = await fails1(`UPDATE public.bands SET time_zone = 'Mars/Olympus' WHERE id = '${NONE_BAND}'`);
ok(bad && bad.includes('BW_TIME_ZONE_INVALID'), 'an unknown zone is refused');
ok(!(await fails1(`UPDATE public.bands SET time_zone = ' America/Denver ' WHERE id = '${NONE_BAND}'`)) && (await tz(NONE_BAND)) === 'America/Denver', 'a real zone is saved, trimmed');

// 3. the month is the band's
if (ready) {
  const [{ la, rome }] = await q(`SELECT public.bw_plan_month_start('${LA_BAND}') AS la, public.bw_plan_month_start('${ROME_BAND}') AS rome`);
  const [{ la_exp }] = await q(`SELECT date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles') AT TIME ZONE 'America/Los_Angeles' AS la_exp`);
  ok(+new Date(la) === +new Date(la_exp), 'month start in the band’s zone (Los Angeles)');
  ok(+new Date(la) !== +new Date(rome), 'two zones, two month starts');
  await db.exec(`INSERT INTO public.quote_links (band_id, sent_at) VALUES
    ('${LA_BAND}', public.bw_plan_month_start('${LA_BAND}') + interval '1 minute'),
    ('${LA_BAND}', public.bw_plan_month_start('${LA_BAND}') - interval '1 minute')`);
  const [{ n }] = await q(`SELECT public.bw_plan_count('${LA_BAND}', 'quotes_sent_month') AS n`);
  ok(Number(n) === 1, `only sends inside the band’s month count (got ${n})`);
} else {
  ok(false, 'month start in the band’s zone'); ok(false, 'two zones, two month starts'); ok(false, 'only sends inside the band’s month count');
}

// 4. plan-ending notices on the band's own date
if (ready) {
  await db.exec(`INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
    INSERT INTO public.band_plans (band_id, plan, source, status, trial_ends_at) VALUES
      ('${ROME_BAND}', 'pro', 'trial', 'trialing', ((now() AT TIME ZONE 'Europe/Rome')::date + 7 + time '12:00') AT TIME ZONE 'Europe/Rome')`);
  const [{ n }] = await q(`SELECT public.bw_plan_ending_notices() AS n`);
  const notes = await q(`SELECT data FROM public.notifications WHERE band_id = '${ROME_BAND}'`);
  ok(Number(n) >= 1 && notes.some((r) => r.data.days === 7), 'a trial ending in 7 days (band’s calendar) leaves the 7-day note');
  const [{ again }] = await q(`SELECT public.bw_plan_ending_notices() AS again`);
  ok(Number(again) === 0, 'once only');
} else {
  ok(false, 'a trial ending in 7 days leaves the 7-day note'); ok(false, 'once only');
}

// 5. a leftover maestro row stops the migration
const db2 = new PGlite();
await db2.exec(SCHEMA);
await db2.exec(`INSERT INTO public.plan_limits (plan, key, value) VALUES ('maestro', 'admins', 3)`);
let stopped = false;
try { await db2.exec(readFileSync(MIG, 'utf8')); } catch (e) { stopped = /maestro row exists/.test(e.message); }
ok(stopped, 'a maestro row stops the migration');

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
