// Migration 356: one past night of a repeating rehearsal, changed on its own. On the whole real schema. Failing first: with
// /dev/null as 356 the studio cost of last week's rehearsal can't be written on that night alone ("The new date is in the
// past").
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node past_night_alone.pglite.mjs <repo> [356 | /dev/null] [355]
//
// The third argument is feat/one-night's 355 (git show feat/one-night:supabase/migrations/355_one_night.sql), when it isn't in
// the repository yet: both orders, on and off, are tried with it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const real = Date.now.bind(Date);
let shift = 0;
Date.now = () => real() + shift;
const clock = (iso) => { shift = Date.parse(iso) - real(); };
clock('2026-11-20T17:00:00Z');

const { PGlite } = await import('@electric-sql/pglite');
const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
const { uuid_ossp } = await import('@electric-sql/pglite/contrib/uuid_ossp');
const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/356_past_night_alone.sql`;
const dir = `${REPO}/supabase/migrations`;
const ONE = process.argv[4] ?? readdirSync(dir).filter((f) => f.startsWith('355_')).map((f) => `${dir}/${f}`)[0];
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; ok(a === b, a === b ? msg : `${msg}: ${a}, not ${b}`); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, MIA, JO, KIM, NEW, BAND, LUCA, ROSA, LATE, OUT] = [1, 2, 3, 4, 5, 6, 90, 70, 71, 72, 7].map(id);

const [T22, T29] = ['a', 'b'].map((c) => c.repeat(64)); // two calendar links

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '354' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events, event_members TO authenticated`);
const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
const applied = await schemaOf(db);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message, hint: e.hint }];
  }
};
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
for (const [u, name] of [[ANA, 'Ana'], [LEO, 'Leo'], [MIA, 'Mia'], [JO, 'Jo'], [KIM, 'Kim'], [NEW, 'New'], [OUT, 'Out']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, name, `${name}@example.com`]);
  await q(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1, $2, 'ios')`, [u, `t-${name}`]).catch(() => {});
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
const join = (u, role = 'member') => q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, role]);
await join(ANA, 'admin');
for (const u of [LEO, MIA, JO, KIM]) await join(u);
await q(`INSERT INTO band_deputies (id, band_id, name, instrument, user_id, email) VALUES ($1, $4, 'Luca', 'Drums', NULL, 'luca@example.com'), ($2, $4, 'Rosa', 'Bass', NULL, 'rosa@example.com'), ($3, $4, 'Late', 'Keys', NULL, 'late@example.com')`, [LUCA, ROSA, LATE, BAND]);

const clear = () => db.exec('DELETE FROM notifications; DELETE FROM net.calls; DELETE FROM sub_email_outbox');
const heard = async () => [
  ...(await q(`SELECT 'notice ' || type || ' ' || user_id AS x FROM notifications`)),
  ...(await q(`SELECT 'push ' || (body)::text AS x FROM net.calls`)),
  ...(await q(`SELECT 'email ' || kind AS x FROM sub_email_outbox`)),
].map((r) => r.x).sort();
const status = async (e) => Object.fromEntries((await q(`SELECT user_id, status FROM event_members WHERE event_id = $1 ORDER BY user_id`, [e])).map((r) => [r.user_id, r.status]));
const subs = async (e) => (await q(`SELECT deputy_id, status FROM deputy_requests WHERE event_id = $1 ORDER BY deputy_id`, [e])).map((r) => `${r.deputy_id} ${r.status}`);
const stats = async () => (await as(ANA, `SELECT * FROM bw_member_stats($1, '2026-11-01', '2026-12-31') ORDER BY user_id`, [BAND])).map((r) => `${r.user_id.slice(-1)}: ${r.rehearsals} played, ${r.pending} waiting`);
const move = async (series, from, to, fields = {}, client = null) => {
  const r = (await as(ANA, `SELECT bw_move_rehearsal_date($1, $2, $3, $4, $5, 'America/New_York') AS r`, [series, from, to, fields, client]))[0];
  return r.error ? { error: r.error, hint: r.hint } : r.r;
};
const skips = async (e) => (await q(`SELECT recurrence_rule -> 'skip_dates' AS s FROM events WHERE id = $1`, [e]))[0].s ?? [];
let n = 200;
/** A weekly rehearsal, Tuesdays from Dec 1. */
const weekly = async (over = {}) => {
  const e = id(n++);
  const f = { title: 'Rehearsal', venue_name: 'Studio 9', start_time: '19:00', end_time: '22:00', notes: null, ...over };
  await q(`INSERT INTO events (id, band_id, title, event_type, status, created_by, venue_name, event_date, date, start_time, end_time, is_recurring, recurrence_rule)
           VALUES ($1, $2, $3, 'rehearsal', 'confirmed', $4, $5, '2026-12-01', '2026-12-01', $6, $7, true, $8)`,
  [e, BAND, f.title, ANA, f.venue_name, f.start_time, f.end_time, JSON.stringify({ freq: 'weekly', interval: 1, until: '2027-06-01' })]);
  return e;
};
const say = (e, u, s) => q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, $3) ON CONFLICT (event_id, user_id) DO UPDATE SET status = excluded.status`, [e, u, s]);
const ask = (e, d, s = 'available') => q(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, role, status, answer_snapshot) VALUES ($1, $2, $3, 'Sub', 'Drums', $4, bw_deputy_event_snapshot($2))`, [BAND, e, d, s]);

// ── The rehearsal of last week, lived ───────────────────────────────────────
const S = await weekly();
for (const [u, s] of [[ANA, 'confirmed'], [LEO, 'confirmed'], [MIA, 'confirmed'], [JO, 'declined'], [KIM, 'pending']]) await say(S, u, s);
await ask(S, LUCA);
clock('2026-12-23T17:00:00Z'); // Wednesday, the day after Dec 22's
await q(`INSERT INTO rehearsal_sessions (id, band_id, event_id, occurrence_date, started_at, ended_at, started_by) VALUES ($1, $2, $3, '2026-12-22', '2026-12-23T00:00:00Z', '2026-12-23T03:00:00Z', $4), ($5, $2, $3, '2026-12-15', '2026-12-16T00:00:00Z', '2026-12-16T03:00:00Z', $4)`, [id(300), BAND, S, ANA, id(301)]);
await q(`INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, session_id, body, scope, created_by) VALUES ($1, $2, $3, '2026-12-22', $4, 'Slower ending', 'band', $5), ($6, $2, $3, '2026-12-15', $7, 'Louder keys', 'band', $5)`, [id(310), BAND, S, id(300), ANA, id(311), id(301)]);
await q(`INSERT INTO transactions (id, band_id, title, amount, type, category, event_id, date, created_by) VALUES ($1, $2, 'Studio', 60, 'expense', 'other', $3, '2026-12-22', $4), ($5, $2, 'Studio', 55, 'expense', 'other', $3, '2026-12-15', $4)`, [id(320), BAND, S, ANA, id(321)]);
await q(`INSERT INTO calendar_feeds (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [LEO]);
await q(`INSERT INTO calendar_event_links (token, user_id, event_id, occurrence) VALUES ($3, $1, $2, '2026-12-22'), ($4, $1, $2, '2026-12-29')`, [LEO, S, T22, T29]);
await q(`INSERT INTO rehearsal_tasks (id, event_id, title, due_date, is_completed, created_by) VALUES
  ($1, $6, 'Book the room', '2026-12-21', true, $7), ($2, $6, 'Bring the snare', '2026-12-22', false, $7), ($3, $6, 'Print the charts', '2026-12-15', true, $7),
  ($4, $6, 'Learn the bridge', '2026-12-29', false, $7), ($5, $6, 'No date', NULL, true, $7)`, [330, 331, 332, 333, 334].map(id).concat([S, ANA]));
// After it: Mia can't any more, Kim says yes, somebody joins, another sub is asked.
await say(S, MIA, 'declined');
await say(S, KIM, 'confirmed');
await join(NEW);
await say(S, NEW, 'confirmed');
await ask(S, LATE);
clock('2026-12-28T17:00:00Z'); // Monday noon in New York
await clear();
await q(`INSERT INTO notifications (id, user_id, band_id, type, title, body, data, reference_id) VALUES ($1, $2, $3, 'rehearsal_started', 'Started', '', $4, $5)`, [id(340), LEO, BAND, { event_id: S, occurrence_date: '2026-12-22' }, S]);
await db.exec('DELETE FROM net.calls');

const numbers = await stats();
const quiet = await heard();
const night = await move(S, '2026-12-22', '2026-12-22', { fee: 80, notes: 'Amp 2 is broken' });
ok(!night.error, `the studio cost and a note on last week's night alone${night.error ? `: ${night.error}` : ''}`);
if (night.error) { console.log(`\n${fails} FAILED (nothing else can be tried)`); process.exit(1); }
const N = night.event_id;
{
  const [e] = await q(`SELECT to_char(event_date, 'YYYY-MM-DD') AS d, fee::float AS c, notes, parent_event_id AS p, is_recurring AS r FROM events WHERE id = $1`, [N]);
  same(e, { d: '2026-12-22', c: 80, notes: 'Amp 2 is broken', p: S, r: false }, 'the night on its own, on its day, with them');
  const [s] = await q(`SELECT fee::float AS c, notes, to_char(event_date, 'YYYY-MM-DD') AS d FROM events WHERE id = $1`, [S]);
  same(s, { c: 0, notes: null, d: '2026-12-01' }, 'the other dates as they were');
  same(await skips(S), ['2026-12-22'], 'one date less in the series');
}
same(await heard(), quiet, 'nobody is told, asked, pushed or emailed');
same(await status(N), { [ANA]: 'confirmed', [LEO]: 'confirmed', [MIA]: 'confirmed', [JO]: 'declined', [KIM]: 'confirmed', [NEW]: 'confirmed' }, 'the answers: Mia, who said no after it, had played');
same(await status(S), { [ANA]: 'confirmed', [LEO]: 'confirmed', [MIA]: 'declined', [JO]: 'declined', [KIM]: 'confirmed', [NEW]: 'confirmed' }, 'the series\' own answers stay');
same(await subs(N), [`${LUCA} available`], 'the sub who was there, not the one asked after it');
same(await subs(S), [`${LUCA} available`, `${LATE} available`], 'both still on the series');
same(await stats(), numbers, 'the member numbers: nobody gains or loses a night played');
const where = async (t, k = 'id') => Object.fromEntries((await q(`SELECT ${k} AS k, event_id = $1 AS there FROM ${t} ORDER BY 1`, [N])).map((r) => [r.k, r.there]));
same(await where('rehearsal_sessions'), { [id(300)]: true, [id(301)]: false }, 'its session');
same(await where('rehearsal_notes'), { [id(310)]: true, [id(311)]: false }, 'its notes on the songs');
same(await where('transactions'), { [id(320)]: true, [id(321)]: false }, 'its cost in the band\'s money');
same(await where('calendar_event_links', 'token'), { [T22]: true, [T29]: false }, 'its "Add to calendar" link');
same(await where('rehearsal_tasks'), { [id(330)]: true, [id(331)]: false, [id(332)]: false, [id(333)]: false, [id(334)]: false }, 'the to-do done for it; the open one stays in the lists, on the series');
same((await q(`SELECT data ->> 'event_id' AS e, reference_id AS r FROM notifications WHERE id = $1`, [id(340)]))[0], { e: N, r: N }, 'a notice about that night opens it');

// ── What stays refused ──────────────────────────────────────────────────────
same((await move(S, '2026-12-15', '2026-12-16')).hint, 'bw:date_past', 'a past night to another past day: no');
same((await move(S, '2026-12-29', '2026-12-27')).hint, 'bw:date_past', 'a coming one to a past day: no');
same((await move(S, '2026-12-22', '2026-12-22')).hint, 'bw:date_deleted', 'the same night twice: no');
same((await move(S, '2026-12-16', '2026-12-16')).hint, 'bw:not_a_date', 'a day that isn\'t one of its dates: no');
ok(!!(await as(LEO, `SELECT bw_move_rehearsal_date($1, '2026-12-15', '2026-12-15') AS r`, [S]))[0].error, 'not by a member who doesn\'t run the band');
await q(`UPDATE rehearsal_sessions SET event_id = $1 WHERE id = $2`, [N, id(301)]);
await q(`UPDATE rehearsal_notes SET event_id = $1 WHERE id = $2`, [N, id(311)]);
same([(await where('rehearsal_sessions'))[id(301)], (await where('rehearsal_notes'))[id(311)]], [false, false], 'a session and a note still can\'t be moved by hand');

// ── Time and place too, and a retry ─────────────────────────────────────────
await clear();
{
  const c = id(400);
  const a = await move(S, '2026-12-08', '2026-12-08', { venue_name: 'Studio 4', start_time: '18:00', end_time: '21:00' }, c);
  same([a.event_id, a.error], [c, undefined], 'another past night: its place and its time');
  same(await heard(), [], 'still nobody is told: it is over');
  same((await move(S, '2026-12-08', '2026-12-08', {}, c)).replayed, true, 'a retry of the same request makes nothing more');
  same(await stats(), numbers, 'the numbers stay');
  const first = await move(S, '2026-12-01', '2026-12-01', { fee: 40 });
  ok(!first.error, 'the very first night too');
  same(await stats(), numbers, 'and the numbers stay');
  same(await heard(), [], 'and nobody hears');
}
// A past night moved ahead is a new date: that is told and asked as always.
{
  const r = await move(S, '2026-12-15', '2027-01-02');
  ok(!r.error, 'a past night to a coming day, as before');
  ok((await heard()).some((x) => x.startsWith('notice ')), 'and that is told');
  same([(await where('rehearsal_sessions'))[id(301)], (await q(`SELECT event_id = $1 AS s FROM rehearsal_sessions WHERE id = $2`, [S, id(301)]))[0].s], [false, true], 'what was of the old night stays where it was');
}

// ── A coming night, and today's ─────────────────────────────────────────────
await clear();
{
  const r = await move(S, '2027-01-05', '2027-01-05', { venue_name: 'Studio 2' });
  ok(!r.error && (await heard()).some((x) => x.startsWith('notice ')), 'a coming night with a new place is told, as before');
  same(await status(r.event_id), await status(S), 'its lineup is the series\' own');
  same(await subs(r.event_id), await subs(S), 'with every sub of the series');
}
// A band in Rome, its admin in New York: at 7 PM there the night in Rome is over. The band's day decides.
{
  await q(`UPDATE bands SET time_zone = 'Europe/Rome' WHERE id = $1`, [BAND]);
  clock('2026-12-30T00:30:00Z'); // Tuesday 7:30 PM in New York, Wednesday 1:30 AM in Rome
  const R = await weekly();
  await say(R, LEO, 'confirmed');
  await clear();
  const r = await move(R, '2026-12-29', '2026-12-29', { venue_name: 'Studio 7', start_time: '18:30', end_time: '21:30' });
  ok(!r.error, 'the night just over in Rome, changed from New York');
  same(await heard(), [], 'nobody is told: for the band it is gone by');
  await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
  clock('2026-12-28T17:00:00Z');
}
// The same mistake on a coming night: a cost isn't news for a sub.
{
  await clear();
  await q(`UPDATE band_deputies SET user_id = $1 WHERE id = $2`, [OUT, LATE]);
  await move(S, '2027-01-12', '2027-01-12', { fee: 90, notes: 'Pay at the desk' });
  same(await heard(), [], 'a cost and a note on a coming night: no sub is told it moved');
  same(await as(ANA, `SELECT * FROM bw_rehearsal_date_to_tell($1, '2027-01-12')`, [S]), [{ bw_rehearsal_date_to_tell: [] }], 'and the admin has nobody to write to');
  await move(S, '2027-01-19', '2027-01-19', { start_time: '20:30' });
  ok((await heard()).some((x) => x.startsWith('email ')) && (await heard()).some((x) => x.endsWith(OUT)), 'a new time on it: the subs are told, by email and in the app');
}
{
  clock('2026-12-30T04:00:00Z'); // Tuesday Dec 29, 11 PM in New York
  await q(`INSERT INTO rehearsal_sessions (id, band_id, event_id, occurrence_date, started_at, ended_at, started_by) VALUES ($1, $2, $3, '2026-12-29', '2026-12-30T00:00:00Z', '2026-12-30T03:00:00Z', $4)`, [id(302), BAND, S, ANA]);
  const r = await move(S, '2026-12-29', '2026-12-29', { fee: 70 });
  same((await q(`SELECT event_id AS e FROM rehearsal_sessions WHERE id = $1`, [id(302)]))[0].e, r.event_id, 'the same evening, after it: the session goes too');
  const T = await weekly({ title: 'Rehearsal B' });
  await say(T, ANA, 'confirmed');
  await q(`INSERT INTO rehearsal_sessions (id, band_id, event_id, occurrence_date, started_at, started_by) VALUES ($1, $2, $3, '2026-12-29', '2026-12-30T03:30:00Z', $4)`, [id(303), BAND, T, ANA]);
  await move(T, '2026-12-29', '2026-12-29', { fee: 70 });
  same((await q(`SELECT event_id AS e FROM rehearsal_sessions WHERE id = $1`, [id(303)]))[0].e, T, 'one still going on stays where the phones write it');
}

// ── Twice, off, and with 355 ────────────────────────────────────────────────
if (MIG !== '/dev/null') {
  await db.exec(readFileSync(MIG, 'utf8'));
  same(schemaDiff(applied, await schemaOf(db)), [], 'run twice, nothing changes');
  const check = (await db.exec(readFileSync(`${REPO}/supabase/checks/356_past_night_alone.sql`, 'utf8'))).at(-1).rows;
  same(check.filter((r) => r.ok !== true), [], `its check: ${check.length} rows true`);
  await db.exec(undoOf(MIG));
  same(schemaDiff(before, await schemaOf(db)), [], 'the undo takes everything off');
  await db.exec(undoOf(MIG));
  if (ONE && existsSync(ONE)) {
    const run = (f) => db.exec(readFileSync(f, 'utf8'));
    await run(ONE);
    const one = await schemaOf(db);
    await run(MIG);
    const both = await schemaOf(db);
    await db.exec(undoOf(MIG));
    same(schemaDiff(one, await schemaOf(db)), [], '355 then 356, and 356 off: 355 is whole');
    await db.exec(undoOf(ONE));
    await run(MIG);
    await run(ONE);
    same(schemaDiff(both, await schemaOf(db)), [], '356 then 355: the same database');
    await db.exec(undoOf(ONE));
    const alone = await schemaOf(db);
    same(schemaDiff(applied, alone).filter((x) => !schemaDiff(before, one).includes(x)), [], '355 off: 356 is whole');
    await run(ONE);
    // Mia can't that night alone: 355 keeps it, and it goes with the night.
    const U = await weekly({ title: 'Rehearsal C' });
    for (const u of [ANA, LEO, MIA]) await say(U, u, 'confirmed');
    clock('2027-01-07T17:00:00Z');
    if ((await q(`SELECT to_regclass('public.event_night_answers') AS t`))[0].t) await q(`INSERT INTO event_night_answers (event_id, user_id, night, answer, start_time) VALUES ($1, $2, '2027-01-05', 'declined', '19:00') ON CONFLICT DO NOTHING`, [U, MIA]).catch((e) => ok(false, e.message));
    else console.log('      355 keeps the answers elsewhere: read it');
    await clear();
    const r = await move(U, '2027-01-05', '2027-01-05', { fee: 70 });
    same(await status(r.event_id), { [ANA]: 'confirmed', [LEO]: 'confirmed', [MIA]: 'declined' }, 'who said "I can\'t" for that night is out of it');
    same(await heard(), [], 'and nobody hears');
  } else console.log('      no 355 here: its orders are not tried');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
