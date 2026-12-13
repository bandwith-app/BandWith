// Local check of migration 242 (external review 12-13, F11 + F16 + R8): the
// monthly client-event limit holds.
// F11: bw_contract_send_check refuses a contract's first send over the
//      allowance BEFORE its PDF goes out, and records nothing.
// F16: a contract keeps its first send date, so a resend never moves an old
//      engagement into this month (riders apart).
// R8:  the guard runs under the band's lock (bw_client_send_lock) in the
//      quote send, the contract trigger and the contract check.
// 161's guard and 217 are loaded from their files, tables as 217's suite.
// Failing first: with /dev/null for 242 every 242 check fails.
//
//   mkdir -p /tmp/pg242 && cd /tmp/pg242 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/plans_client_events_hold.pglite.mjs . && node plans_client_events_hold.pglite.mjs <repo>
//   node plans_client_events_hold.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const M242 = process.argv[3] ?? `${REPO}/supabase/migrations/242_plans_client_events_hold.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const BAND = id(1), ADMIN = id(2), MEMBER = id(3);
const GIG_A = id(10), GIG_B = id(11);
const Q_A = id(20), Q_B = id(21);
const C_B = id(30), C_OLD = id(31), C_RIDER = id(32), C_A = id(33);

const m161 = readFileSync(`${REPO}/supabase/migrations/161_plan_guards.sql`, 'utf8');
const m217 = readFileSync(`${REPO}/supabase/migrations/217_plans_client_events_month.sql`, 'utf8');
const storageFn = m161.match(/CREATE OR REPLACE FUNCTION public\.bw_plan_storage_bytes[\s\S]*?\$function\$;\n/)[0];

const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' $$;
CREATE TABLE storage.objects (bucket_id text, name text, metadata jsonb, archived_at timestamptz, is_delete_marker boolean);

CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.plan_limits (plan text, key text, value integer, PRIMARY KEY (plan, key));
CREATE FUNCTION public.bw_band_effective_plan(p uuid, at timestamptz DEFAULT now()) RETURNS text LANGUAGE sql AS $$ SELECT 'free' $$;
CREATE FUNCTION public.bw_plan_month_start(p uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT date_trunc('month', now()) $$;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_is_band_admin(p_band uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band AND user_id = p_user AND role = 'admin') $$;
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid);
CREATE TABLE public.task_templates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, is_default boolean);
CREATE TABLE public.inventory (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, owner_id uuid);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, quote_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, event_id uuid, status text DEFAULT 'draft', sent_at timestamptz,
  updated_at timestamptz, client_email text, client_name text);
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid, band_id uuid, token text,
  snapshot jsonb DEFAULT '{}', version int DEFAULT 1, version_at timestamptz, status text DEFAULT 'draft', sent_at timestamptz,
  updated_at timestamptz, revoked_at timestamptz, recipient_changed_at timestamptz, recipient_email text, recipient_name text);
CREATE TABLE public.quote_link_retired (link_id uuid, quote_id uuid, band_id uuid, token text, status text, sent_at timestamptz,
  reason text, retired_at timestamptz DEFAULT now());
CREATE TABLE public.quote_activity (quote_id uuid, band_id uuid, kind text, channel text, version int, actor_id uuid, link_id uuid);
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, event_id uuid, type text, sent_at timestamptz);
CREATE FUNCTION public.bw_quote_admin_band(p uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT band_id FROM public.quotes WHERE id = p $$;
CREATE FUNCTION public.bw_quote_link_current(p public.quote_links) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.bw_quote_update_app_message() RETURNS text LANGUAGE sql AS $$ SELECT 'update' $$;
${storageFn}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_plan_guard\([\s\S]*?\$function\$;\n/)[0]}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_plan_contracts[\s\S]*?\$function\$;\n/)[0]}
CREATE TRIGGER bw_plan_contracts BEFORE INSERT OR UPDATE OF sent_at ON public.contracts FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_contracts();
CREATE FUNCTION public.bw_plan_count(p_band_id uuid, p_key text) RETURNS bigint LANGUAGE sql AS $$ SELECT 0::bigint $$;
CREATE TABLE public.lock_log (band_id uuid, at timestamptz DEFAULT clock_timestamp());
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
`);
await db.exec(m217);
await db.exec(`
INSERT INTO public.bands VALUES ('${BAND}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MEMBER}', 'member');
INSERT INTO public.events (id, band_id) VALUES ('${GIG_A}', '${BAND}'), ('${GIG_B}', '${BAND}');
INSERT INTO public.quotes (id, band_id, event_id) VALUES ('${Q_A}', '${BAND}', '${GIG_A}'), ('${Q_B}', '${BAND}', '${GIG_B}');
INSERT INTO public.quote_links (quote_id, band_id, token) SELECT id, band_id, 'tok-' || id FROM public.quotes;
INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
INSERT INTO public.plan_limits VALUES ('free', 'client_events_month', 1);
-- A standalone contract (no gig) first sent last month; drafts for gigs A and B; a rider.
INSERT INTO public.contracts (id, band_id, event_id, type, sent_at) VALUES
  ('${C_OLD}', '${BAND}', NULL, 'contract', date_trunc('month', now()) - interval '3 days'),
  ('${C_B}', '${BAND}', '${GIG_B}', 'contract', NULL),
  ('${C_A}', '${BAND}', '${GIG_A}', 'contract', NULL),
  ('${C_RIDER}', '${BAND}', '${GIG_B}', 'rider', NULL);
`);

let applied = true;
try { await db.exec(readFileSync(M242, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, '242 applies');

const as = (u) => `SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${u}","role":"authenticated"}', true);`;
const run = async (sql, u = ADMIN) => {
  try { await db.exec(`BEGIN; ${as(u)} ${sql}; COMMIT;`); return null; } catch (e) { await db.exec('ROLLBACK').catch(() => {}); return e.message; }
};
const check = (c, u) => run(`SELECT public.bw_contract_send_check('${c}')`, u);
const count = async () => Number((await db.query(`SELECT public.bw_plan_count('${BAND}', 'client_events_month') AS n`)).rows[0].n);
const LIMIT = /BW_PLAN_LIMIT:client_events_month/;

// F11: the check before the PDF goes out
ok(!(await check(C_B)), 'F11: a new engagement under the allowance may go out');
ok((await count()) === 0, 'F11: the check records nothing');
ok(/Not allowed/.test((await check(C_B, MEMBER)) ?? ''), 'F11: only admins of the band may ask');
const anonCan = await db.query(`SELECT has_function_privilege('anon', 'public.bw_contract_send_check(uuid)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_client_send_lock(uuid)', 'EXECUTE') AS l`).then((r) => r.rows[0], () => ({ a: true, l: true }));
ok(anonCan.a === false && anonCan.l === false, 'F11: anon can’t check, nobody signed in can take the lock directly');
ok(!(await run(`SELECT public.bw_quote_link_mark_sent('${Q_A}')`)), 'gig A’s quote is sent (1 of 1)');
ok(LIMIT.test((await check(C_B)) ?? ''), 'F11: gig B’s contract is refused BEFORE it goes out');
ok(!(await check(C_A)), 'F11: gig A’s contract passes (the engagement already reached the client)');
ok(!(await check(C_RIDER)), 'F11: a rider never counts');
ok(!(await check(C_OLD)), 'F11: a contract already sent passes');

// F16: a resend keeps the first send date
const before = await count();
ok(!(await run(`UPDATE public.contracts SET sent_at = now() WHERE id = '${C_OLD}'`)), 'F16: last month’s contract is sent again');
const old = await db.query(`SELECT sent_at < date_trunc('month', now()) AS kept FROM public.contracts WHERE id = '${C_OLD}'`);
ok(old.rows[0].kept === true, 'F16: it keeps last month’s first send date');
ok((await count()) === before, `F16: it doesn’t spend this month’s allowance (${before} → ${await count()})`);
ok(!(await run(`UPDATE public.contracts SET sent_at = now() WHERE id = '${C_RIDER}'`)) &&
   !(await run(`UPDATE public.contracts SET sent_at = NULL WHERE id = '${C_RIDER}'`)), 'F16: a rider’s new version still clears its send');
const rider = await db.query(`SELECT sent_at FROM public.contracts WHERE id = '${C_RIDER}'`);
ok(rider.rows[0].sent_at === null, 'F16: the rider is back to draft');

// R8: the guard runs under the band's lock (the lock is replaced by one that logs).
await db.exec(`CREATE OR REPLACE FUNCTION public.bw_client_send_lock(p_band_id uuid) RETURNS void LANGUAGE sql SECURITY DEFINER
  SET search_path TO 'public' AS $$ INSERT INTO public.lock_log (band_id) VALUES (p_band_id) $$;`).catch(() => {});
const locks = async () => Number((await db.query(`SELECT count(*) AS n FROM public.lock_log`)).rows[0].n);
await db.exec(`UPDATE public.plan_limits SET value = 10`);
await run(`SELECT public.bw_contract_send_check('${C_B}')`);
ok((await locks()) === 1, 'R8: the contract check takes the band’s lock');
await run(`UPDATE public.contracts SET sent_at = now() WHERE id = '${C_B}'`);
ok((await locks()) === 2, 'R8: the contract’s first send takes the lock');
await run(`SELECT public.bw_quote_link_mark_sent('${Q_B}')`);
ok((await locks()) === 2, 'R8: gig B already reached the client: no guard, no lock');
await db.exec(`UPDATE public.quote_links SET status = 'draft', sent_at = NULL WHERE quote_id = '${Q_B}';
  DELETE FROM public.contracts WHERE id = '${C_B}';`);
await run(`SELECT public.bw_quote_link_mark_sent('${Q_B}')`);
ok((await locks()) === 3, 'R8: a new engagement’s quote send takes the lock');
await db.exec(`UPDATE public.plan_limits SET value = 1`);
await db.exec(`UPDATE public.quote_links SET status = 'draft', sent_at = NULL WHERE quote_id = '${Q_B}'`);
ok(LIMIT.test((await run(`SELECT public.bw_quote_link_mark_sent('${Q_B}')`)) ?? ''), 'the quote send still refuses over the allowance');

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
