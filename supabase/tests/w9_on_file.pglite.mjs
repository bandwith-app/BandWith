// Local check of migration 213 ("W-9 on file" per musician, plan F7)
// without Docker: PGlite with bands, band_members and band_deputies as the
// app has them.
// Failing first: with /dev/null as the migration the table and the function
// are missing.
//
//   mkdir -p /tmp/pg213 && cd /tmp/pg213 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/w9_on_file.pglite.mjs . && node w9_on_file.pglite.mjs <repo>
//   node w9_on_file.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/213_w9_on_file.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, JONAH, OTHER_BAND, OUTSIDER, FORMER, DANA, OTHER_DEPUTY, STRANGER] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
-- 004: each user's own time zone (the app keeps it in step with the device).
CREATE TABLE public.profiles (id uuid PRIMARY KEY, timezone varchar(50) DEFAULT 'Europe/Rome');
INSERT INTO public.profiles VALUES ('${ADMIN}', 'Pacific/Kiritimati'), ('${OUTSIDER}', 'Pacific/Pago_Pago');
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL, name text);
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;

-- 211: "today" where the acting admin is.
CREATE FUNCTION public.bw_money_today() RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_tz text;
BEGIN
  v_tz := nullif(btrim(current_setting('bw.user_tz', true)), '');
  IF v_tz IS NULL AND auth.uid() IS NOT NULL THEN SELECT nullif(btrim(p.timezone), '') INTO v_tz FROM public.profiles p WHERE p.id = auth.uid(); END IF;
  BEGIN RETURN (now() AT TIME ZONE coalesce(v_tz, 'America/New_York'))::date;
  EXCEPTION WHEN others THEN RETURN (now() AT TIME ZONE 'America/New_York')::date; END;
END; $f$;
REVOKE ALL ON FUNCTION public.bw_money_today() FROM PUBLIC, anon, authenticated;

INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static'), ('${OTHER_BAND}', 'Other band');
INSERT INTO public.band_members VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${JONAH}', 'member', true),
  ('${BAND}', '${FORMER}', 'member', false), ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true), ('${OTHER_BAND}', '${MARTA}', 'member', true);
INSERT INTO public.band_deputies VALUES ('${DANA}', '${BAND}', 'Dana Ruiz'), ('${OTHER_DEPUTY}', '${OTHER_BAND}', 'Their deputy');
`);

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'runs (twice)');

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message }; } };
const SET = 'SELECT public.bw_set_w9_on_file($1, $2, $3, $4) AS on_file';
const READ = 'SELECT payee_kind, payee_id, w9_on_file, w9_on_file_since::text AS since, updated_by FROM public.band_payee_tax WHERE band_id = $1 ORDER BY payee_kind, payee_id';
// M1: the day it was ticked is the day where the acting admin is (Kiritimati here), never UTC's.
const today = (await db.query(`SELECT (now() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS d`)).rows[0].d;
const farWest = (await db.query(`SELECT (now() AT TIME ZONE 'Pacific/Pago_Pago')::date::text AS d`)).rows[0].d;

// ── An admin ticks and unticks the flag ──────────────────────────────────
const tick = await tryAs(ADMIN, SET, [BAND, 'member', MARTA, true]);
ok(!tick.error && tick.rows[0]?.on_file === true, `an admin ticks "W-9 on file" for a musician${tick.error ? `: ${tick.error}` : ''}`);
const deputy = await tryAs(ADMIN, SET, [BAND, 'deputy', DANA, true]);
ok(!deputy.error && deputy.rows[0]?.on_file === true, 'and for a deputy of the band');
const former = await tryAs(ADMIN, SET, [BAND, 'member', FORMER, true]);
ok(!former.error, 'and for a former member (paid earlier in the year)');
const seen = await tryAs(ADMIN, READ, [BAND]);
ok(!seen.error && seen.rows.length === 3 && seen.rows.every((r) => r.w9_on_file === true && r.since === today && r.updated_by === ADMIN)
  && seen.rows.map((r) => r.payee_kind).join() === 'deputy,member,member', 'the admin reads the band flags: yes, since today, who ticked it');
await db.exec(`UPDATE public.band_payee_tax SET w9_on_file_since = '2026-02-01' WHERE band_id = '${BAND}' AND payee_id = '${MARTA}'`).catch(() => {});
await tryAs(ADMIN, SET, [BAND, 'member', MARTA, true]);
ok((await tryAs(ADMIN, READ, [BAND])).rows.find((r) => r.payee_id === MARTA)?.since === '2026-02-01', 'ticking again keeps the first day');
const off = await tryAs(ADMIN, SET, [BAND, 'member', MARTA, false]);
const afterOff = (await tryAs(ADMIN, READ, [BAND])).rows.find((r) => r.payee_id === MARTA);
ok(!off.error && off.rows[0]?.on_file === false && afterOff?.w9_on_file === false && afterOff?.since === null, 'unticking clears the flag and its day');
const nullOff = await tryAs(ADMIN, SET, [BAND, 'member', JONAH, null]);
ok(!nullOff.error && nullOff.rows[0]?.on_file === false, 'no value given: not on file');

// Another band's admin, a day behind on the calendar, gets their own day.
await db.exec(`INSERT INTO public.band_members VALUES ('${OTHER_BAND}', '${STRANGER}', 'member', true)`);
await tryAs(OUTSIDER, SET, [OTHER_BAND, 'member', STRANGER, true]);
const theirs = (await tryAs(OUTSIDER, READ, [OTHER_BAND])).rows[0];
ok(theirs?.since === farWest && farWest !== today, 'the day is the acting admin’s own (two admins a day apart get two dates)');

// ── Refusals ─────────────────────────────────────────────────────────────
ok(/Only band admins/.test((await tryAs(MARTA, SET, [BAND, 'member', MARTA, true])).error ?? ''), 'a member cannot tick their own flag');
ok(/Only band admins/.test((await tryAs(OUTSIDER, SET, [BAND, 'member', MARTA, true])).error ?? ''), "another band's admin is refused, even for a musician they share");
ok(/Only band admins/.test((await tryAs(FORMER, SET, [BAND, 'member', FORMER, true])).error ?? ''), 'a former member is refused');
ok(/No such musician/.test((await tryAs(ADMIN, SET, [BAND, 'member', STRANGER, true])).error ?? ''), 'someone who was never in the band cannot be flagged');
ok(/No such deputy/.test((await tryAs(ADMIN, SET, [BAND, 'deputy', OTHER_DEPUTY, true])).error ?? ''), "nor another band's deputy");
ok(/Unknown payee/.test((await tryAs(ADMIN, SET, [BAND, 'client', MARTA, true])).error ?? ''), 'an unknown kind of payee is refused');
ok(/Unknown payee/.test((await tryAs(ADMIN, SET, [BAND, 'member', null, true])).error ?? ''), 'a missing payee is refused');
ok((await db.query('SELECT count(*)::int AS n FROM public.band_payee_tax').catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n === 5, 'and the refused calls wrote nothing');

// ── Privacy: who reads the flags ─────────────────────────────────────────
const member = await tryAs(MARTA, READ, [BAND]);
ok(!member.error && member.rows.length === 0, 'a member reads no flag, not even their own (RLS)');
const other = await tryAs(OUTSIDER, READ, [BAND]);
ok(!other.error && other.rows.length === 0, "another band's admin reads none of this band");
const exMember = await tryAs(FORMER, READ, [BAND]);
ok(!exMember.error && exMember.rows.length === 0, 'a former member reads none');
ok(!!(await tryAs(ADMIN, `INSERT INTO public.band_payee_tax (band_id, payee_kind, payee_id, w9_on_file) VALUES ('${BAND}', 'member', '${JONAH}', true)`)).error
  && !!(await tryAs(ADMIN, `UPDATE public.band_payee_tax SET w9_on_file = true WHERE band_id = '${BAND}'`)).error
  && !!(await tryAs(ADMIN, `DELETE FROM public.band_payee_tax WHERE band_id = '${BAND}'`)).error, 'nobody writes the table directly, not even an admin');
await db.exec(`SELECT set_config('request.jwt.claims', '', false); SET ROLE anon;`);
const anonRead = await db.query(READ, [BAND]).catch((e) => ({ error: e.message }));
const anonCall = await db.query(SET, [BAND, 'member', MARTA, true]).catch((e) => ({ error: e.message }));
await db.exec('RESET ROLE;');
ok(!!anonRead.error && !!anonCall.error, 'anon cannot read the table nor call the function');
const g = await db.query(`SELECT has_function_privilege('anon', 'public.bw_set_w9_on_file(uuid, text, uuid, boolean)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_set_w9_on_file(uuid, text, uuid, boolean)', 'EXECUTE') AS u,
  has_table_privilege('anon', 'public.band_payee_tax', 'SELECT') AS ta,
  has_table_privilege('authenticated', 'public.band_payee_tax', 'SELECT') AS tu,
  has_table_privilege('authenticated', 'public.band_payee_tax', 'INSERT') AS ti,
  has_table_privilege('authenticated', 'public.band_payee_tax', 'UPDATE') AS tw,
  has_table_privilege('authenticated', 'public.band_payee_tax', 'DELETE') AS td`).catch(() => ({ rows: [{ a: true }] }));
ok(g.rows[0].a === false && g.rows[0].u === true && g.rows[0].ta === false && g.rows[0].tu === true && g.rows[0].ti === false && g.rows[0].tw === false && g.rows[0].td === false,
  'grants: the function to authenticated only; the table SELECT to authenticated (admins by RLS), no write, nothing to anon');
const rls = await db.query(`SELECT relrowsecurity AS on FROM pg_class WHERE oid = 'public.band_payee_tax'::regclass`).catch(() => ({ rows: [{ on: false }] }));
ok(rls.rows[0].on === true, 'row level security is on');

// Without 211's day helper the function could not run: the migration stops instead.
await db.exec('DROP FUNCTION public.bw_money_today();');
const no211 = await db.exec(sql).then(() => null, (e) => e.message);
ok(!!no211 && /apply 211 first/.test(no211), `refuses a database without 211 (bw_money_today)${no211 ? '' : ': it ran'}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
