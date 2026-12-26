// Migration 282 (12-20 #118(b)): bw_save_event_fees saves the gig's fee and the
// musicians' fees only over the ones the sheet loaded, all or nothing, and a
// request sent again after a lost reply writes nothing. The fees are not readable
// by clients (071, 081), so the check has to live in a function.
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
const [BAND, ADMIN, MARTA, OUTSIDER, GIG, EMPTY, BOSS2, LEO] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, fee numeric(10,2), payment_status text DEFAULT 'pending', internal_notes text);
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events (id) ON DELETE CASCADE, user_id uuid, role text, fee numeric(10,2), status text, PRIMARY KEY (event_id, user_id));
-- 071: clients read who is on the lineup, never what they get.
GRANT SELECT (event_id, user_id, role, status) ON public.event_members TO authenticated;
-- As Supabase's defaults: a new table is open to clients until a migration closes it.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
-- 081: clients read the public columns only, never fee.
GRANT SELECT (id, band_id, created_by, title) ON public.events TO authenticated;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MARTA}'), ('${OUTSIDER}'), ('${BOSS2}'), ('${LEO}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${BOSS2}', 'admin', true), ('${BAND}', '${LEO}', 'member', true);
INSERT INTO public.events (id, band_id, created_by, title, fee) VALUES ('${GIG}', '${BAND}', '${ADMIN}', 'Summer Fest', 1000), ('${EMPTY}', '${BAND}', '${ADMIN}', 'Open mic', NULL);
`);
await db.exec(readFileSync(MIG, 'utf8'));

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
let reqs = 100;
const save = async (user, gig, what, request = id(++reqs)) => {
  try {
    const r = await as(user, 'SELECT public.bw_save_event_fees($1, $2, $3::jsonb) AS n', [gig, request, JSON.stringify(what)]);
    return { n: r.rows[0]?.n, request };
  } catch (e) { return { n: undefined, error: e.message, code: e.code, request }; }
};
const num = (v) => (v == null ? null : Number(v));
const gig = async (ev) => (await db.query('SELECT fee, payment_status, internal_notes FROM public.events WHERE id = $1', [ev])).rows[0];
const fee = async (ev) => num((await gig(ev))?.fee);
const pay = async (ev, who) => num((await db.query('SELECT fee FROM public.event_members WHERE event_id = $1 AND user_id = $2', [ev, who])).rows[0]?.fee);
/** The gig as it starts: $1,000, Marta $300, Leo $200. */
const reset = () => db.exec(`
  UPDATE public.events SET fee = 1000, payment_status = 'pending', internal_notes = NULL WHERE id = '${GIG}';
  DELETE FROM public.event_members WHERE event_id = '${GIG}';
  INSERT INTO public.event_members VALUES ('${GIG}', '${MARTA}', 'Vocals', 300, 'confirmed'), ('${GIG}', '${LEO}', 'Bass', 200, 'pending');`);
const both = (marta, leo) => [{ user_id: MARTA, expected: 300, fee: marta }, { user_id: LEO, expected: 200, fee: leo }];

// The gig's fee.
await reset();
const r1 = await save(ADMIN, GIG, { expected_fee: 1000, fee: 1200 });
ok(r1.n === 1 && (await fee(GIG)) === 1200, `admin, expected fee right: 1 and the fee changes${r1.error ? ` (${r1.error})` : ''}`);
const r2 = await save(ADMIN, GIG, { expected_fee: 1000, fee: 900, payment_status: 'tbd', internal_notes: 'n' });
ok(r2.n === 0 && (await fee(GIG)) === 1200 && (await gig(GIG)).payment_status === 'pending' && (await gig(GIG)).internal_notes == null, 'stale expected: 0 and nothing of it is written');
const r2b = await save(ADMIN, GIG, { expected_fee: 1000, fee: 1200 });
ok(r2b.n === 0, 'the same fee saved by someone else meanwhile: still changed elsewhere');
const r3 = await save(ADMIN, EMPTY, { expected_fee: null, fee: 400 });
ok(r3.n === 1 && (await fee(EMPTY)) === 400, 'an empty fee is saved over (expected null)');
const r4 = await save(ADMIN, EMPTY, { expected_fee: null, fee: 500 });
ok(r4.n === 0 && (await fee(EMPTY)) === 400, 'expected empty does not match a fee that is set');
await db.exec(`UPDATE public.events SET fee = NULL WHERE id = '${EMPTY}'`);
const r4b = await save(ADMIN, EMPTY, { expected_fee: 0, fee: 250 });
ok(r4b.n === 1 && (await fee(EMPTY)) === 250, 'an empty fee shown as $0 (expected 0) can be saved over');
const r5 = await save(ADMIN, EMPTY, { expected_fee: 250, fee: null });
ok(r5.n === 1 && (await fee(EMPTY)) === null, 'the fee can be cleared');
await reset();
const r5b = await save(ADMIN, GIG, { expected_fee: 1000, fee: 0, payment_status: 'tbd', internal_notes: 'To be agreed' });
const g5 = await gig(GIG);
ok(r5b.n === 1 && num(g5.fee) === 0 && g5.payment_status === 'tbd' && g5.internal_notes === 'To be agreed', 'fee, payment status and notes are one save');

// The musicians' fees (gap a: they were written over someone else's).
await reset();
const m1 = await save(ADMIN, GIG, { expected_fee: 1000, members: both(350, 200) });
ok(m1.n === 1 && (await pay(GIG, MARTA)) === 350 && (await pay(GIG, LEO)) === 200 && (await fee(GIG)) === 1000, 'only a musician\u2019s fee: saved, the gig\u2019s stays');
const m2 = await save(BOSS2, GIG, { expected_fee: 1000, members: both(300, 250) });
ok(m2.n === 0 && (await pay(GIG, MARTA)) === 350 && (await pay(GIG, LEO)) === 200, 'a musician\u2019s fee changed by someone else: 0, no fee written, not even the others');
await reset();
await db.exec(`UPDATE public.event_members SET fee = 260 WHERE event_id = '${GIG}' AND user_id = '${LEO}'`);
const m3 = await save(ADMIN, GIG, { expected_fee: 1000, fee: 1100, members: both(400, 200) });
ok(m3.n === 0 && (await fee(GIG)) === 1000 && (await pay(GIG, MARTA)) === 300 && (await pay(GIG, LEO)) === 260, 'the gig\u2019s fee is not saved either when a musician\u2019s changed: all or nothing');
await reset();
const m4 = await save(ADMIN, GIG, { members: [{ user_id: MARTA, expected: 300, fee: 320 }] });
ok(m4.n === 1 && (await pay(GIG, MARTA)) === 320, 'the lineup sheet: one musician\u2019s fee, nothing said of the gig\u2019s');
// Second audit E3: Leo taken off meanwhile. His new fee was left out, but the gig's went up with it.
await reset();
await db.exec(`DELETE FROM public.event_members WHERE event_id = '${GIG}' AND user_id = '${LEO}'`);
const m5 = await save(ADMIN, GIG, { expected_fee: 1000, fee: 1050, members: [{ user_id: LEO, expected: 200, fee: 250 }] });
ok(m5.n === 0 && (await fee(GIG)) === 1000 && (await pay(GIG, LEO)) === null, `a fee for someone taken off meanwhile: changed elsewhere, the gig's fee stays (got ${m5.n}, ${await fee(GIG)})`);
const m5b = await save(ADMIN, GIG, { members: [{ user_id: MARTA, expected: 300, fee: 330 }, { user_id: LEO, expected: 200, fee: 220 }] });
ok(m5b.n === 0 && (await pay(GIG, MARTA)) === 300, 'and nobody else\u2019s is written');
// The same when both add Leo, each with their own fee: the total would count this one, the lineup keeps the other.
const plusLeo = (leo) => ({ expected_fee: 1000, fee: 1000 + leo, added: [{ user_id: LEO, fee: leo }] });
await db.exec(`INSERT INTO public.event_members VALUES ('${GIG}', '${LEO}', 'Bass', 250, 'pending')`);
const a1 = await save(ADMIN, GIG, plusLeo(200));
ok(a1.n === 0 && (await fee(GIG)) === 1000 && (await pay(GIG, LEO)) === 250, `added by both with different fees: changed elsewhere (got ${a1.n}, ${await fee(GIG)})`);
const a2 = await save(ADMIN, GIG, plusLeo(250));
ok(a2.n === 1 && (await fee(GIG)) === 1250 && (await pay(GIG, LEO)) === 250, 'added by both with the same fee: saved');
await reset();
await db.exec(`DELETE FROM public.event_members WHERE event_id = '${GIG}' AND user_id = '${LEO}'`);
const a3 = await save(ADMIN, GIG, plusLeo(200));
ok(a3.n === 1 && (await fee(GIG)) === 1200 && (await pay(GIG, LEO)) === null, 'added only here: the gig\u2019s fee is saved, the lineup step adds them');
await save(ADMIN, GIG, { members: [{ user_id: MARTA, expected: 300, fee: 330 }] });
const kept = (await db.query('SELECT role, status FROM public.event_members WHERE event_id = $1 AND user_id = $2', [GIG, MARTA])).rows[0];
ok(kept?.role === 'Vocals' && kept?.status === 'confirmed', 'the musician keeps role and answer');
await db.exec(`UPDATE public.event_members SET fee = NULL WHERE event_id = '${GIG}' AND user_id = '${MARTA}'`);
const m6 = await save(ADMIN, GIG, { members: [{ user_id: MARTA, expected: 0, fee: 120.5 }] });
ok(m6.n === 1 && (await pay(GIG, MARTA)) === 120.5, 'a musician with no fee yet (shown as 0) can be given one, cents too');

// The same request again: its reply was lost, someone else changed the gig since.
await reset();
const first = await save(ADMIN, GIG, { expected_fee: 1000, fee: 900, payment_status: 'pending', internal_notes: 'A', members: both(280, 200) });
ok(first.n === 1 && (await fee(GIG)) === 900, 'the first send is saved');
await db.exec(`UPDATE public.events SET fee = 1500, payment_status = 'paid', internal_notes = 'B' WHERE id = '${GIG}'; UPDATE public.event_members SET fee = 500 WHERE event_id = '${GIG}' AND user_id = '${LEO}'`);
const again = await save(ADMIN, GIG, { expected_fee: 1000, fee: 900, payment_status: 'pending', internal_notes: 'A', members: both(280, 200) }, first.request);
const g7 = await gig(GIG);
ok(again.n === 2 && num(g7.fee) === 1500 && g7.payment_status === 'paid' && g7.internal_notes === 'B' && (await pay(GIG, LEO)) === 500, `sent again: 2, and nothing of what was changed since is undone (got ${again.n})`);
const refusedFirst = await save(ADMIN, GIG, { expected_fee: 1000, fee: 700 });
const refusedAgain = await save(ADMIN, GIG, { expected_fee: 1000, fee: 700 }, refusedFirst.request);
ok(refusedFirst.n === 0 && refusedAgain.n === 0, 'a refused request sent again is refused again, never "saved"');
const stolen = await save(BOSS2, GIG, { expected_fee: 1500, fee: 10 }, first.request);
ok(stolen.code === '23505' && (await fee(GIG)) === 1500, `another admin with the same id saves nothing (${stolen.code ?? stolen.n})`);
const elsewhere = await save(ADMIN, EMPTY, { expected_fee: null, fee: 10 }, first.request);
ok(elsewhere.code === '23505' && (await fee(EMPTY)) === null, `the same id on another gig saves nothing (${elsewhere.code ?? elsewhere.n})`);
await db.exec(`UPDATE public.event_fee_saves SET saved_at = now() - interval '91 days' WHERE request_id = '${first.request}'`).catch(() => {});
await save(ADMIN, EMPTY, { expected_fee: null, fee: 60 });
const old = await db.query(`SELECT count(*)::int AS n FROM public.event_fee_saves WHERE request_id = '${first.request}'`).then((r) => r.rows[0].n, () => undefined);
ok(old === 0, 'ids older than 90 days are cleared at the person\u2019s next save');

// A fee with more than two decimals (an amount split by three) is stored in cents: the next save of the same sheet is not stale.
await reset();
const d1 = await save(ADMIN, GIG, { expected_fee: 1000, fee: 1000.005, members: both(333.333, 200) });
ok(d1.n === 1 && (await pay(GIG, MARTA)) === 333.33 && (await fee(GIG)) === 1000.01, `stored in cents (${await pay(GIG, MARTA)}, ${await fee(GIG)})`);
const d2 = await save(ADMIN, GIG, { expected_fee: 1000.005, members: [{ user_id: MARTA, expected: 333.333, fee: 340 }] });
ok(d2.n === 1 && (await pay(GIG, MARTA)) === 340, `the same amounts expected again: saved, not "changed elsewhere" (got ${d2.n})`);

// Who may call it, and with what.
await reset();
const r6 = await save(MARTA, GIG, { expected_fee: 1000, members: both(9000, 200) });
ok(r6.code === '42501' && (await pay(GIG, MARTA)) === 300, `a member who is not an admin is refused (${r6.code ?? 'accepted'})`);
const r7 = await save(OUTSIDER, GIG, { expected_fee: 1000, fee: 5 });
ok(r7.code === '42501' && (await fee(GIG)) === 1000, `someone outside the band is refused (${r7.code ?? 'accepted'})`);
const bad = [{ fee: 5 }, { title: 'x' }, { members: { user_id: MARTA } }, { added: 'x' }, []];
const codes = [];
for (const b of bad) codes.push((await save(ADMIN, GIG, b)).code);
const noId = await save(ADMIN, GIG, { expected_fee: 1000, fee: 5 }, null);
ok(codes.every((c) => c === '22023') && noId.code === '22023' && (await fee(GIG)) === 1000, `a fee with no expected one, another column, a wrong shape, no id: refused (${[...codes, noId.code].join(' ')})`);

// "Mark as paid" twice, the app closed before the first answer: paid, and nothing else touched.
await reset();
const paid1 = await save(ADMIN, GIG, { members: [], payment_status: 'paid' });
const once = JSON.stringify(await gig(GIG));
const paid2 = await save(ADMIN, GIG, { members: [], payment_status: 'paid' });
ok(paid1.n === 1 && paid2.n === 1 && (await gig(GIG)).payment_status === 'paid' && JSON.stringify(await gig(GIG)) === once, `marked paid twice is once (${paid1.n}, ${paid2.n})`);

await db.exec(`SELECT set_config('request.jwt.claims', '', false);`);
const anon = await db.query(`SET ROLE anon; SELECT public.bw_save_event_fees('${GIG}', '${id(999)}', '{"expected_fee":1000,"fee":5}')`).then(() => null, (e) => e.message);
await db.exec('RESET ROLE;');
ok(!!anon && (await fee(GIG)) === 1000, 'anon cannot call it');
const g = await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_save_event_fees(uuid,uuid,jsonb)', 'EXECUTE') AS auth,
                                 has_function_privilege('anon', 'public.bw_save_event_fees(uuid,uuid,jsonb)', 'EXECUTE') AS anon,
                                 has_table_privilege('authenticated', 'public.event_fee_saves', 'SELECT, INSERT, UPDATE, DELETE') AS tab,
                                 has_table_privilege('anon', 'public.event_fee_saves', 'SELECT, INSERT, UPDATE, DELETE') AS tab_anon,
                                 has_column_privilege('authenticated', 'public.events', 'fee', 'SELECT') AS sel`).then((r) => r.rows[0], () => undefined);
ok(g?.auth === true && g?.anon === false && g?.tab === false && g?.tab_anon === false && g?.sel === false, 'EXECUTE for signed-in users only; the table closed to clients; events.fee still unreadable');
const rerun = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(rerun === null, `282 runs twice${rerun ? `: ${rerun}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
