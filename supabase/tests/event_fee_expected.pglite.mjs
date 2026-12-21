// Migration 282 (12-20 #118(b)): bw_set_event_fee saves a fee only over the fee
// the sheet loaded. events.fee is not readable by clients (081), so the check
// has to live in a function.
//
// PGlite with the events / band_members / helper setup of
// payout_received_undo.pglite.mjs, then the migration under test (282 or /dev/null).
// Failing first: with /dev/null as the migration the function does not exist.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node event_fee_expected.pglite.mjs <repo> <282-file>
//   node event_fee_expected.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/282_event_fee_expected.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, OUTSIDER, GIG, EMPTY] = [1, 2, 3, 4, 5, 6].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, fee numeric);
-- 081: clients read the public columns only, never fee.
GRANT SELECT (id, band_id, created_by, title) ON public.events TO authenticated;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MARTA}'), ('${OUTSIDER}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true);
INSERT INTO public.events VALUES ('${GIG}', '${BAND}', '${ADMIN}', 'Summer Fest', 1000), ('${EMPTY}', '${BAND}', '${ADMIN}', 'Open mic', NULL);
`);
await db.exec(readFileSync(MIG, 'utf8'));

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message, code: e.code }; } };
const fee = async (ev) => (await db.query('SELECT fee FROM public.events WHERE id = $1', [ev])).rows[0]?.fee;
const SET = 'SELECT public.bw_set_event_fee($1, $2, $3) AS n';

const r1 = await tryAs(ADMIN, SET, [GIG, 1000, 1200]);
ok(!r1.error && r1.rows[0]?.n === 1 && Number(await fee(GIG)) === 1200, `admin, expected fee right: 1 and the fee changes${r1.error ? ` (${r1.error})` : ''}`);
const r2 = await tryAs(ADMIN, SET, [GIG, 1000, 900]);
ok(!r2.error && r2.rows[0]?.n === 0 && Number(await fee(GIG)) === 1200, 'stale expected: 0 and the fee is unchanged');
const r3 = await tryAs(ADMIN, SET, [EMPTY, null, 400]);
ok(r3.rows[0]?.n === 1 && Number(await fee(EMPTY)) === 400, 'NULL expected matches an empty fee');
const r4 = await tryAs(ADMIN, SET, [EMPTY, null, 500]);
ok(r4.rows[0]?.n === 0 && Number(await fee(EMPTY)) === 400, 'NULL expected does not match a fee that is set');
await db.exec(`INSERT INTO public.events VALUES ('${id(7)}', '${BAND}', '${ADMIN}', 'No fee yet', NULL)`);
const r4b = await tryAs(ADMIN, SET, [id(7), 0, 250]);
ok(r4b.rows[0]?.n === 1 && Number(await fee(id(7))) === 250, 'an empty fee shown as $0 (expected 0) can be saved over');
const r5 = await tryAs(ADMIN, SET, [GIG, 1200, null]);
ok(r5.rows[0]?.n === 1 && (await fee(GIG)) == null, 'the fee can be cleared');
await db.exec(`UPDATE public.events SET fee = 1200 WHERE id = '${GIG}'`);
const r6 = await tryAs(MARTA, SET, [GIG, 1200, 5]);
ok(r6.code === '42501' && Number(await fee(GIG)) === 1200, `a member who is not an admin is refused (${r6.code ?? 'accepted'})`);
const r7 = await tryAs(OUTSIDER, SET, [GIG, 1200, 5]);
ok(r7.code === '42501' && Number(await fee(GIG)) === 1200, `someone outside the band is refused (${r7.code ?? 'accepted'})`);

// 12-21 M3: a call that committed but whose reply was lost is replayed with the old expected fee.
await db.exec(`UPDATE public.events SET fee = 1200 WHERE id = '${GIG}'`);
const r8 = await tryAs(ADMIN, SET, [GIG, 1000, 1200]);
ok(!r8.error && r8.rows[0]?.n === 2 && Number(await fee(GIG)) === 1200, `the fee already is this one over a stale expected: 2, fee unchanged (got ${r8.rows[0]?.n})`);
const r8b = await tryAs(ADMIN, SET, [GIG, 1200, 1200]);
ok(r8b.rows[0]?.n === 1, 'the same fee over the right expected one is a normal save: 1');
await db.exec(`INSERT INTO public.events VALUES ('${id(8)}', '${BAND}', '${ADMIN}', 'Cleared', NULL)`);
const r8c = await tryAs(ADMIN, SET, [id(8), 500, null]);
ok(r8c.rows[0]?.n === 2 && (await fee(id(8))) == null, `clearing a fee already cleared over a stale expected: 2 (got ${r8c.rows[0]?.n})`);
const r9 = await tryAs(ADMIN, SET, [GIG, 1000, 700]);
ok(r9.rows[0]?.n === 0 && Number(await fee(GIG)) === 1200, 'a different fee over a stale expected one is still refused');

await db.exec(`SELECT set_config('request.jwt.claims', '', false);`);
const anon = await db.query(`SET ROLE anon; SELECT public.bw_set_event_fee('${GIG}', 1200, 5)`).then(() => null, (e) => e.message);
await db.exec('RESET ROLE;');
ok(!!anon, 'anon cannot call it');
const g = await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_set_event_fee(uuid,numeric,numeric)', 'EXECUTE') AS auth,
                                 has_function_privilege('anon', 'public.bw_set_event_fee(uuid,numeric,numeric)', 'EXECUTE') AS anon,
                                 has_column_privilege('authenticated', 'public.events', 'fee', 'SELECT') AS sel`).then((r) => r.rows[0], () => undefined);
ok(g?.auth === true && g?.anon === false && g?.sel === false, 'EXECUTE for signed-in users only; events.fee still unreadable');
const rerun = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(rerun === null, `282 runs twice${rerun ? `: ${rerun}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
