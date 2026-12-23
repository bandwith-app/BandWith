// Migration 308 (Dec 22): the to-dos someone is given are one notice and one
// push, not one each.
//
// Before: 291 wrote one inbox row per to-do, none pushed. Now a to-do waits in
// task_notice_queue until its person and band have had two quiet minutes (ten
// at most), then one row says how many; the dispatch sends it.
//
// PGlite with 291's real trigger, 298's bw_notify and 301's dispatch, then the
// migration under test. Two runs at the same moment need two connections:
// task_notice_two_runs.pg.mjs (a real Postgres).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node task_notice_grouped.pglite.mjs <repo> <308-file>
//   node task_notice_grouped.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = resolve(process.argv[2]);
// By the checkout's path: the runner copies this file elsewhere.
const { schema, seed, ids } = await import(pathToFileURL(`${REPO}/supabase/tests/fixtures/task_notice.mjs`).href);
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/308_task_notice_grouped.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const tryQ = async (sql, args = []) => { try { return { rows: await q(sql, args) }; } catch (e) { return { error: e.message, code: e.code, rows: [] }; } };
const { BAND, BAND2, JONAH, MARTA, LEO, NINA, GIG, GIG2, REH, PAST, WEEKLY, QUOTE, OTHER_GIG, n: id } = ids;

await db.exec(schema(REPO));
await db.exec(seed);
const warnings = [];
db.onNotice?.((m) => warnings.push(m.message));
const mig = readFileSync(MIG, 'utf8');
const run = (sql) => db.exec(sql, { onNotice: (m) => warnings.push(m.message) });
await run(mig);
await run(mig); // twice: idempotent
const has = !!(await q(`SELECT to_regclass('public.task_notice_queue') AS t`))[0].t;

const as = (uid) => db.exec(`SELECT set_config('request.jwt.claims', '${uid ? `{"sub":"${uid}"}` : ''}', false)`);
let next = 1000;
/** A to-do as the app writes it (the first of its people also in assigned_to). */
const give = async (event, title, people, { by = JONAH, more = {} } = {}) => {
  const task = id(next++);
  await as(by);
  await db.query(`INSERT INTO rehearsal_tasks (id, event_id, title, assignee_ids, assigned_to, is_completed, created_at)
    VALUES ($1, $2, $3, $4::uuid[], $5, $6, now() + ($7 || ' ms')::interval)`,
  [task, event, title, `{${people.join(',')}}`, 'assigned' in more ? more.assigned : people[0] ?? null, more.done ?? false, next]);
  await as(null);
  return task;
};
/** That many minutes go by for what waits. */
const wait = (minutes) => tryQ(`UPDATE task_notice_queue SET first_at = first_at - $1::interval, queued_at = queued_at - $1::interval`, [`${minutes} minutes`]);
const flush = async () => { const r = await tryQ(`SELECT public.bw_task_notice_flush() AS n`); return r.error ? r.error : r.rows[0].n; };
const told = (u) => q(`SELECT type, title, body, data, band_id, reference_id FROM notifications WHERE user_id = $1 AND type = 'task_assigned' ORDER BY created_at, id`, [u]);
const pushes = (u) => q(`SELECT body FROM test_pushes WHERE body ->> 'user_id' = $1`, [u]);
const queued = async () => Number((await tryQ(`SELECT count(*)::int AS n FROM task_notice_queue`)).rows[0]?.n ?? -1);
const fresh = async () => { await db.exec(`DELETE FROM notifications; DELETE FROM test_pushes;`); await tryQ(`DELETE FROM task_notice_queue`); warnings.length = 0; };

// ── One gig, three to-dos: one notice, one push ─────────────────────────────
const t1 = await give(GIG, 'Bring the PA', [MARTA]);
const t2 = await give(GIG, 'Print the setlists', [MARTA, LEO]);
const t3 = await give(GIG, 'Book the van', [MARTA]);
ok((await told(MARTA)).length === 0, 'nothing is written while to-dos are still being added (291 stopped writing one each)');
await wait(1);
await flush();
ok((await told(MARTA)).length === 0, 'nor after one quiet minute');
await wait(1.1);
await flush();
let m = await told(MARTA);
ok(m.length === 1, `after two, Marta has one notice for her three (${m.length})`);
ok(m[0]?.title === '3 to-dos for you', `it says how many (${m[0]?.title})`);
ok(m[0]?.body === 'Rooftop Session: Bring the PA, Print the setlists, Book the van', `and which, on what (${m[0]?.body})`);
ok(m[0]?.data?.event_id === GIG && m[0]?.data?.task_id === t1 && JSON.stringify(m[0]?.data?.task_ids) === JSON.stringify([t1, t2, t3]), `it carries the event and every to-do, in order (${JSON.stringify(m[0]?.data)})`);
const leo = await told(LEO);
ok(leo.length === 1 && leo[0].title === 'Una cosa da fare per te' && leo[0].body === 'Print the setlists · Rooftop Session' && leo[0].data.task_id === t2, `Leo has his one, in Italian (${JSON.stringify(leo[0])})`);
let p = await pushes(MARTA);
ok(p.length === 1 && p[0].body.title === '3 to-dos for you' && p[0].body.create_in_app === false, `and one push (${p.length})`);
ok(p[0]?.body.data.type === 'event_task_assigned' && p[0]?.body.data.event_id === GIG, `sent as event_task_assigned: an older app opens the event (${p[0]?.body.data.type})`);
ok(p[0]?.body.data.notice_type === 'task_assigned' && p[0]?.body.data.task_id === t1, 'and the new one still knows what it is');
ok(JSON.stringify(p[0]?.body.data.task_ids) === JSON.stringify([t1, t2, t3]), 'and that there are several: it lights the list');
await flush();
ok((await told(MARTA)).length === 1 && (await pushes(MARTA)).length === 1, 'running again sends nothing twice');
ok((await queued()) === 0, 'nothing is left waiting');

// ── Ten minutes at most ─────────────────────────────────────────────────────
await fresh();
for (let i = 0; i < 6; i++) { await give(GIG, `Task ${i}`, [MARTA]); await wait(1.7); await flush(); }
ok((await told(MARTA)).length === 1, `someone adding one every 1.7 minutes is told at ten, not never (${(await told(MARTA)).length})`);

// ── A long list: all in the inbox, a push within its size ───────────────────
await fresh();
for (let i = 0; i < 120; i++) await give(GIG, `Task ${i} of the load-out list`, [MARTA]);
await wait(3); await flush();
m = await told(MARTA); p = await pushes(MARTA);
ok(m.length === 1 && m[0].data.task_ids.length === 120 && p[0]?.body.data.task_ids.length === 20 && JSON.stringify(p[0].body).length < 3000, `120 to-dos: one push that fits (${JSON.stringify(p[0]?.body ?? '').length} bytes)`);

// ── Several events: Home ────────────────────────────────────────────────────
await fresh();
await give(GIG2, 'Learn two songs', [MARTA]);
await give(GIG, 'Bring the PA', [MARTA]);
await wait(3); await flush();
m = await told(MARTA);
ok(m.length === 1 && m[0].title === '2 to-dos for you' && m[0].body === 'Rooftop Session, Sunday Brunch', `two gigs: one notice that names both (${JSON.stringify(m.map((x) => x.body))})`);
ok(m[0] && !('event_id' in m[0].data) && m[0].data.task_ids.length === 2, 'and no event of its own');
p = await pushes(MARTA);
ok(p.length === 1 && p[0].body.data.type === 'task_assigned' && !('event_id' in p[0].body.data), `an older app just opens on it (${p[0]?.body.data.type})`);
// Two bands stay two.
await fresh();
await give(GIG, 'Bring the PA', [MARTA]);
await give(OTHER_GIG, 'Tune the kit', [MARTA], { by: NINA });
await wait(3); await flush();
m = await told(MARTA);
ok(m.length === 2 && new Set(m.map((x) => x.band_id)).size === 2, 'two bands are two notices, each its band\'s');

// ── Who is not told ─────────────────────────────────────────────────────────
await fresh();
await give(GIG, 'Call the venue', [JONAH]);
await give(GIG, 'Together', [JONAH, MARTA]);
await wait(3); await flush();
ok((await told(JONAH)).length === 0 && (await pushes(JONAH)).length === 0, 'whoever gives themselves a to-do is not told');
ok((await told(MARTA)).length === 1, 'the others on it are');

const quiet = async (msg, setup) => {
  await fresh();
  const task = await give(GIG, 'Bring the PA', [MARTA]);
  await setup(task);
  await wait(3);
  const n = await flush();
  ok(n === 0 && (await told(MARTA)).length === 0 && (await pushes(MARTA)).length === 0 && (await queued()) === 0, `${msg} (${n})`);
};
await quiet('taken back before it went: nothing', (task) => q(`UPDATE rehearsal_tasks SET assignee_ids = '{}', assigned_to = NULL WHERE id = $1`, [task]));
await quiet('done before it went: nothing', (task) => q(`UPDATE rehearsal_tasks SET is_completed = true WHERE id = $1`, [task]));
await quiet('deleted: nothing', (task) => q(`DELETE FROM rehearsal_tasks WHERE id = $1`, [task]));
await quiet('the gig was cancelled: nothing', () => q(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [GIG]));
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${GIG}'`);
await quiet('left the band: nothing', () => q(`UPDATE band_members SET is_active = false WHERE user_id = $1 AND band_id = $2`, [MARTA, BAND]));
await quiet('removed from the band: nothing', () => q(`DELETE FROM band_members WHERE user_id = $1 AND band_id = $2`, [MARTA, BAND]));
await db.exec(`INSERT INTO band_members (band_id, user_id, role) VALUES ('${BAND}', '${MARTA}', 'member')`);
await quiet('given to someone else and taken on by themselves: nothing', async (task) => {
  await q(`UPDATE rehearsal_tasks SET assignee_ids = '{}', assigned_to = NULL WHERE id = $1`, [task]);
  await db.exec(`UPDATE band_members SET role = 'admin' WHERE user_id = '${MARTA}' AND band_id = '${BAND}'`);
  await as(MARTA);
  await q(`UPDATE rehearsal_tasks SET assignee_ids = $2::uuid[], assigned_to = $3 WHERE id = $1`, [task, `{${MARTA}}`, MARTA]);
  await as(null);
  await db.exec(`UPDATE band_members SET role = 'member' WHERE user_id = '${MARTA}' AND band_id = '${BAND}'`);
});
const none = async (msg, event, people = [MARTA]) => {
  await fresh();
  await give(event, 'x', people);
  await wait(3); await flush();
  ok((await q(`SELECT 1 FROM notifications`)).length === 0, msg);
};
await quiet('said no to the gig: nothing', () => q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'declined')`, [GIG, MARTA]));
await db.exec(`DELETE FROM event_members`);
await none('a gig that is over: nothing', PAST);
await none('a quote members don\'t see yet: nothing', QUOTE);
await none('someone outside the band: nothing', GIG, [NINA]);
await fresh();
await give(WEEKLY, 'Bring the mixer', [MARTA]);
await wait(3); await flush();
ok((await told(MARTA)).length === 1, 'a weekly rehearsal that began last month still tells');

// A gig that is over, a to-do for after it.
await fresh();
const after = await give(PAST, 'Send the final invoice', [MARTA]);
await q(`UPDATE rehearsal_tasks SET due_date = current_date + 1 WHERE id = $1`, [after]);
const before = await give(PAST, 'Thank the venue', [MARTA]);
await q(`UPDATE rehearsal_tasks SET due_date = current_date - 8 WHERE id = $1`, [before]);
await give(PAST, 'Print the setlists', [MARTA]);
await wait(3); await flush();
m = await told(MARTA);
ok(m.length === 1 && m[0].data.task_ids.length === 1 && m[0].data.task_id === after, `a gig that is over still tells about a to-do whose own day is ahead (${JSON.stringify(m.map((x) => x.body))})`);

// Late already, and the gig closed as completed: still theirs to do.
for (const status of ['confirmed', 'completed']) {
  await fresh();
  await db.exec(`UPDATE events SET status = '${status}' WHERE id = '${PAST}'`);
  const late = await give(PAST, 'Send the final invoice', [MARTA]);
  await q(`UPDATE rehearsal_tasks SET due_date = current_date - 3 WHERE id = $1`, [late]);
  await give(PAST, 'Print the setlists', [MARTA]);
  await wait(3); await flush();
  m = await told(MARTA);
  ok(m.length === 1 && m[0].data.task_id === late && m[0].data.task_ids.length === 1, `due after a gig that is ${status} and over, late already: told, and only that (${JSON.stringify(m.map((x) => x.body))})`);
}
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${PAST}'`);

// Removed and put back by Undo, with its id: they know about it.
await fresh();
const undone = await give(GIG, 'Bring the PA', [MARTA]);
await wait(3); await flush();
await q(`DELETE FROM rehearsal_tasks WHERE id = $1`, [undone]);
await as(JONAH);
await q(`INSERT INTO rehearsal_tasks (id, event_id, title, assignee_ids, assigned_to) VALUES ($1, $2, 'Bring the PA', $3::uuid[], $4)`, [undone, GIG, `{${MARTA}}`, MARTA]);
await as(null);
await give(GIG, 'Print the setlists', [MARTA]);
await wait(3); await flush();
m = await told(MARTA);
ok(m.length === 2 && m[1].title === 'A to-do for you' && m[1].body === 'Print the setlists · Rooftop Session', `a to-do put back by Undo is not told again, a new one is (${JSON.stringify(m.map((x) => x.title))})`);

// Told long ago, or before 308: the same. Someone new on it is told; one who still waited is told once.
await fresh();
const back = async (task, people) => {
  await q(`DELETE FROM rehearsal_tasks WHERE id = $1`, [task]);
  await as(JONAH);
  await q(`INSERT INTO rehearsal_tasks (id, event_id, title, assignee_ids, assigned_to) VALUES ($1, $2, 'Bring the PA', $3::uuid[], $4)`, [task, GIG, `{${people.join(',')}}`, people[0]]);
  await as(null);
};
const long = await give(GIG, 'Bring the PA', [MARTA]);
await wait(3); await flush();
await db.exec(`UPDATE notifications SET created_at = created_at - interval '5 days'`);
await back(long, [MARTA, LEO]);
await wait(3); await flush();
ok((await told(MARTA)).length === 1 && (await told(LEO)).length === 1, `told five days ago, removed and put back: not again; someone new on it is (${(await told(MARTA)).length}, ${(await told(LEO)).length})`);
await fresh();
await back(await give(GIG, 'Bring the PA', [MARTA]), [MARTA]);
await wait(3); await flush();
ok((await told(MARTA)).length === 1, 'removed and put back before anyone was told: told once');
await fresh();
const olderApp = await give(GIG, 'Bring the PA', [], { more: { assigned: MARTA } });
await wait(3); await flush();
await db.exec(`UPDATE notifications SET created_at = created_at - interval '5 days'`);
await back(olderApp, [MARTA]);
await wait(3); await flush();
ok((await told(MARTA)).length === 1, 'the same for one that only assigned_to says whose it is');

// A quote is the admins' until it is confirmed: a member's to-do on it waits, however long, and is told then.
await fresh();
const onQuote = await give(QUOTE, 'Bring the PA', [MARTA]);
await give(GIG, 'Print the setlists', [MARTA]);
for (let day = 0; day < 6; day++) { await wait(720); await flush(); }
m = await told(MARTA);
ok(m.length === 1 && m[0].body.startsWith('Print the setlists'), `on a quote for three days: not told, the one on a gig is (${JSON.stringify(m.map((x) => x.body))})`);
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${QUOTE}'`);
await flush();
m = await told(MARTA);
ok(m.length === 2 && m.some((x) => x.data.task_id === onQuote), `confirmed: told, once (${m.length})`);
await flush();
ok((await told(MARTA)).length === 2 && (await queued()) === 0, 'and nothing is left waiting');
await fresh();
await db.exec(`UPDATE events SET status = 'pending' WHERE id = '${QUOTE}'`);
await give(QUOTE, 'Bring the PA', [MARTA]);
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${QUOTE}'`);
await wait(3); await flush();
ok((await told(MARTA)).length === 0 && (await queued()) === 0, 'a quote that falls through: nothing told, nothing left');
await db.exec(`UPDATE events SET status = 'pending' WHERE id = '${QUOTE}'`);

// While it waits: they leave the band, or now run it, or someone else gets it.
const waiting = async () => { await fresh(); const task = await give(QUOTE, 'Bring the PA', [MARTA]); await wait(720); await flush(); return { task, still: await queued(), told: (await told(MARTA)).length }; };
let w = await waiting();
await q(`UPDATE band_members SET is_active = false WHERE user_id = $1 AND band_id = $2`, [MARTA, BAND]);
await flush();
ok(w.still === 1 && w.told === 0 && (await told(MARTA)).length === 0 && (await queued()) === 0, `they leave the band while it waits: nothing told, nothing left (${w.still} → ${await queued()})`);
await q(`UPDATE band_members SET is_active = true WHERE user_id = $1 AND band_id = $2`, [MARTA, BAND]);
w = await waiting();
await q(`UPDATE band_members SET role = 'admin' WHERE user_id = $1 AND band_id = $2`, [MARTA, BAND]);
await flush(); await flush();
ok(w.told === 0 && (await told(MARTA)).length === 1 && (await queued()) === 0, `they are made an admin while it waits: told, once (${w.told} → ${(await told(MARTA)).length})`);
await q(`UPDATE band_members SET role = 'member' WHERE user_id = $1 AND band_id = $2`, [MARTA, BAND]);
w = await waiting();
await as(JONAH);
await q(`UPDATE rehearsal_tasks SET assignee_ids = $2::uuid[], assigned_to = $3 WHERE id = $1`, [w.task, `{${LEO}}`, LEO]);
await as(null);
await wait(3); await flush();
const early = (await told(LEO)).length;
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${QUOTE}'`);
await flush(); await flush();
ok(early === 0 && (await told(LEO)).length === 1 && (await told(MARTA)).length === 0 && (await queued()) === 0, `given to someone else while it waits: only they are told, once it is confirmed (${early}, ${(await told(LEO)).length}, ${(await told(MARTA)).length})`);
await db.exec(`UPDATE events SET status = 'pending' WHERE id = '${QUOTE}'`);

// The job was off for most of a day, and the quote was confirmed meanwhile: still told.
await fresh();
await give(QUOTE, 'Bring the PA', [MARTA]);
for (let hour = 0; hour < 11; hour++) { await wait(60); await flush(); }
await wait(20 * 60);
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${QUOTE}'`);
await flush();
ok((await told(MARTA)).length === 1, `confirmed while the job was off for twenty hours: told (${(await told(MARTA)).length})`);
// Its day comes and it was never confirmed; and a date on hold with no quote behind it yet.
await fresh();
await db.exec(`UPDATE events SET status = 'tentative', quote_id = NULL WHERE id = '${QUOTE}'`);
await give(QUOTE, 'Bring the PA', [MARTA]);
await wait(720); await flush();
const held = await queued();
await db.exec(`UPDATE events SET event_date = current_date - 3 WHERE id = '${QUOTE}'`);
await flush();
ok(held === 1 && (await told(MARTA)).length === 0 && (await queued()) === 0, `its day passes unconfirmed: nothing told, nothing left (${held} → ${await queued()})`);
await db.exec(`UPDATE events SET status = 'pending', quote_id = gen_random_uuid(), event_date = current_date + 20 WHERE id = '${QUOTE}'`);

// Push off: the inbox has it, the phone stays quiet.
await fresh();
await db.exec(`UPDATE profiles SET notification_preferences = '{"push": false}' WHERE id = '${MARTA}'`);
await give(GIG, 'Bring the PA', [MARTA]);
await wait(3); await flush();
ok((await told(MARTA)).length === 1 && (await pushes(MARTA)).length === 0, 'with push off the inbox has it and no push goes');
await db.exec(`UPDATE profiles SET notification_preferences = '{}' WHERE id = '${MARTA}'`);

// ── What changes and what doesn't ───────────────────────────────────────────
await fresh();
const kept = await give(GIG, 'Bring the PA', [MARTA]);
await wait(3); await flush();
await as(JONAH);
await q(`UPDATE rehearsal_tasks SET title = 'Bring both PAs' WHERE id = $1`, [kept]);
await q(`UPDATE rehearsal_tasks SET assignee_ids = $2::uuid[], assigned_to = $3 WHERE id = $1`, [kept, `{${MARTA},${LEO}}`, MARTA]);
await as(null);
await wait(3); await flush();
ok((await told(MARTA)).length === 1 && (await told(LEO)).length === 1, 'one more person on it: only they are told');

// ── An app from before 291: assigned_to only ────────────────────────────────
await fresh();
const old = await give(GIG, 'Bring the PA', [], { more: { assigned: MARTA } });
await give(GIG, 'Print the setlists', [], { more: { assigned: MARTA } });
await wait(3); await flush();
m = await told(MARTA);
ok(m.length === 1 && m[0].title === '2 to-dos for you', `a gig made with to-dos on an older app: one notice too (${JSON.stringify(m.map((x) => x.title))})`);
await as(JONAH);
await q(`UPDATE rehearsal_tasks SET assignee_ids = $2::uuid[], assigned_to = $3 WHERE id = $1`, [old, `{${MARTA}}`, MARTA]);
await as(null);
await wait(3); await flush();
ok((await told(MARTA)).length === 1, 'the new app saving that to-do again tells nobody new');
// The Dec 19 apps give it to someone else by assigned_to alone.
await fresh();
const passed = await give(GIG, 'Bring the PA', [], { more: { assigned: MARTA } });
await wait(3); await flush();
await as(JONAH);
await q(`UPDATE rehearsal_tasks SET assigned_to = $2 WHERE id = $1`, [passed, LEO]);
await as(null);
await wait(3); await flush();
ok((await told(LEO)).length === 1 && (await told(MARTA)).length === 1, 'an older app giving it to someone else: that person is told');

// ── One bad row doesn't stop the others ─────────────────────────────────────
await fresh();
await db.exec(`CREATE OR REPLACE FUNCTION test_refuse() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
  IF NEW.user_id = '${LEO}' THEN RAISE EXCEPTION 'refused for the test'; END IF; RETURN NEW; END $f$;
CREATE TRIGGER a_test_refuse BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION test_refuse();`);
await give(GIG, 'For Leo', [LEO]);
await give(GIG, 'For Marta', [MARTA]);
await wait(3);
await run(`SELECT public.bw_task_notice_flush()`).catch((e) => warnings.push(`threw ${e.message}`));
ok((await told(MARTA)).length === 1, 'one that fails doesn\'t stop the others');
ok(warnings.some((w) => /bw_task_notice_flush .*refused for the test/.test(w)), `and is logged as the other jobs log theirs (${warnings.join(' | ')})`);
ok((await queued()) === 1, 'it stays to be tried again');
for (let i = 0; i < 5; i++) await flush();
ok((await queued()) === 0, 'and is given up after five, not tried for ever');
await db.exec(`DROP TRIGGER a_test_refuse ON notifications`);
await fresh();
await give(GIG, 'Old news', [MARTA]);
await wait(60 * 25); await flush();
ok((await told(MARTA)).length === 0 && (await queued()) === 0, 'a job that was off for a day doesn\'t send old news');

// ── The table: nobody's to read, and it empties with what it is about ───────
if (has) {
  const rls = (await q(`SELECT relrowsecurity AS on FROM pg_class WHERE oid = 'public.task_notice_queue'::regclass`))[0].on;
  const grants = await q(`SELECT r, p FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p WHERE has_table_privilege(r, 'public.task_notice_queue', p)`);
  ok(rls && grants.length === 0, `RLS on, nothing granted to anon or signed-in people (${JSON.stringify(grants)})`);
  const calls = await q(`SELECT r, f FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['public.bw_task_notice_flush()', 'public.bw_trg_task_assignees_notify()', 'public.bw_trg_dispatch_push()']) f WHERE has_function_privilege(r, f, 'EXECUTE')`);
  ok(calls.length === 0, `nor can they run the job (${JSON.stringify(calls)})`);
  for (const [what, sql] of [
    ['the to-do', (task) => `DELETE FROM rehearsal_tasks WHERE id = '${task}'`],
    ['the account', () => `DELETE FROM auth.users WHERE id = '${MARTA}'`],
    ['the event', () => `DELETE FROM events WHERE id = '${GIG}'`],
    ['the band', () => `DELETE FROM bands WHERE id = '${BAND}'`],
  ]) {
    await fresh();
    await db.exec('BEGIN');
    const task = await give(what === 'the band' ? REH : GIG, 'x', [MARTA]);
    const before = await queued();
    await db.exec(sql(task));
    ok(before === 1 && (await queued()) === 0, `what waits goes with ${what} (${before} → ${await queued()})`);
    await db.exec('ROLLBACK');
  }
  // What is noted for Undo: the same, and it is let go after a day.
  const known = async () => Number((await q(`SELECT count(*) AS n FROM task_notice_known`))[0].n);
  const open = await q(`SELECT r, p FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p WHERE has_table_privilege(r, 'public.task_notice_known', p)`);
  ok(open.length === 0 && (await q(`SELECT relrowsecurity AS on FROM pg_class WHERE oid = 'public.task_notice_known'::regclass`))[0].on, `what Undo needs is nobody's to read either (${JSON.stringify(open)})`);
  ok((await q(`SELECT has_function_privilege('authenticated', 'public.bw_trg_task_removed_known()', 'EXECUTE') AS can`))[0].can === false, 'nor to call');
  for (const [what, sql] of [['the account', `DELETE FROM auth.users WHERE id = '${MARTA}'`], ['the event', `DELETE FROM events WHERE id = '${GIG}'`], ['the band', `DELETE FROM bands WHERE id = '${BAND}'`]]) {
    await db.exec('BEGIN');
    await db.exec(`DELETE FROM task_notice_known`);
    const task = await give(GIG, 'x', [MARTA]);
    await give(GIG, 'y', [MARTA]);
    await wait(3); await flush();
    await q(`DELETE FROM rehearsal_tasks WHERE id = $1`, [task]);
    const had = await known();
    await db.exec(sql);
    ok(had === 1 && (await known()) === 0, `it goes with ${what} (${had} → ${await known()})`);
    await db.exec('ROLLBACK');
  }
} else ok(false, 'task_notice_queue exists');

// ── It costs almost nothing when empty ──────────────────────────────────────
await fresh();
await db.exec(`CREATE SCHEMA IF NOT EXISTS cron; CREATE TABLE cron.job (jobid bigint, jobname text); CREATE TABLE cron.job_run_details (jobid bigint, end_time timestamptz);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $f$ INSERT INTO cron.job VALUES ((SELECT count(*) + 1 FROM cron.job), n || ' ' || s || ' ' || c) RETURNING jobid $f$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = n RETURNING true $f$;`);
await run(mig);
const jobs = await q(`SELECT jobname FROM cron.job`);
ok(jobs.length === 1 && jobs[0].jobname === 'bw-task-notices * * * * * SELECT public.bw_task_notice_flush()', `it runs every minute (${JSON.stringify(jobs)})`);
const src = (await q(`SELECT coalesce((SELECT prosrc FROM pg_proc WHERE proname = 'bw_task_notice_flush'), '') AS s`))[0].s;
const empty = src.indexOf('IF NOT EXISTS (SELECT 1 FROM public.task_notice_queue) THEN');
ok(empty > 0 && empty < src.indexOf('DELETE FROM public.task_notice_queue'), 'an empty table is one look and out, before any other work');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
