// Migration 357: which date a moved night took the place of. On the whole real schema. Failing first: with /dev/null as 357
// nothing says it.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node moved_from.pglite.mjs <repo> [357 | /dev/null] [355]
//
// The third argument is another 355 than the repository's: every order with it and 356 is tried.
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const real = Date.now.bind(Date);
const shift = Date.parse('2026-12-28T17:00:00Z') - real(); // Monday noon in New York
Date.now = () => real() + shift;

const { PGlite } = await import('@electric-sql/pglite');
const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
const { uuid_ossp } = await import('@electric-sql/pglite/contrib/uuid_ossp');
const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/357_moved_from.sql`;
const dir = `${REPO}/supabase/migrations`;
const ONE = process.argv[4] ?? readdirSync(dir).filter((f) => f.startsWith('355_')).map((f) => `${dir}/${f}`)[0];
const M195 = `${dir}/195_rehearsal_poll_privacy_publish.sql`;
const M356 = `${dir}/356_past_night_alone.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; ok(a === b, a === b ? msg : `${msg}: ${a}, not ${b}`); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, OUT, BAND, OTHER] = [1, 2, 7, 90, 91].map(id);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '356' });
const run = (f) => db.exec(readFileSync(f, 'utf8'));
// As the project's own setup leaves them: INSERT / UPDATE / DELETE are table grants, SELECT is by column (081).
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events, event_members TO authenticated`);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const by = async (role, uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message, hint: e.hint }];
  }
};
const as = (uid, sql, args) => by('authenticated', uid, sql, args);
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
for (const [u, name] of [[ANA, 'Ana'], [LEO, 'Leo'], [OUT, 'Out']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, name, `${name}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by, time_zone) VALUES ($1, 'Velvet Static', $3, 'America/New_York'), ($2, 'The Lanterns', $4, 'America/New_York')`, [BAND, OTHER, ANA, OUT]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'admin'), ($1, $4, 'member'), ($2, $5, 'admin') ON CONFLICT DO NOTHING`, [BAND, OTHER, ANA, LEO, OUT]);

let n = 200;
/** A weekly rehearsal, Tuesdays from Dec 1. */
const weekly = async (title = 'Rehearsal') => {
  const e = id(n++);
  await q(`INSERT INTO events (id, band_id, title, event_type, status, created_by, venue_name, event_date, date, start_time, end_time, is_recurring, recurrence_rule)
           VALUES ($1, $2, $3, 'rehearsal', 'confirmed', $4, 'Studio 9', '2026-12-01', '2026-12-01', '19:00', '22:00', true, $5)`,
  [e, BAND, title, ANA, JSON.stringify({ freq: 'weekly', interval: 1, until: '2027-06-01' })]);
  for (const u of [ANA, LEO]) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT DO NOTHING`, [e, u]);
  return e;
};
const move = async (series, from, to, fields = {}, client = null) => {
  const r = (await as(ANA, `SELECT bw_move_rehearsal_date($1, $2, $3, $4, $5, 'America/New_York') AS r`, [series, from, to, fields, client]))[0];
  return r.error ? { error: r.error, hint: r.hint } : r.r;
};
const restore = async (series, day) => (await as(ANA, `SELECT bw_restore_rehearsal_date($1, $2, 'America/New_York') AS r`, [series, day]))[0];
/** 'none' when there is no such column. */
const from = async (e) => {
  const r = (await q(`SELECT to_jsonb(ev) AS row FROM events ev WHERE id = $1`, [e]))[0]?.row;
  return r && 'moved_from' in r ? r.moved_from : 'none';
};
const clear = () => db.exec('DELETE FROM notifications; DELETE FROM net.calls; DELETE FROM sub_email_outbox');
const heard = async () => [
  ...(await q(`SELECT type || ' ' || user_id AS x FROM notifications`)),
  ...(await q(`SELECT 'push' AS x FROM net.calls`)),
  ...(await q(`SELECT 'email ' || kind AS x FROM sub_email_outbox`)),
].map((r) => r.x).sort();

// A night moved before 357, by a band that lives already.
const S = await weekly();
const old = await move(S, '2027-01-05', '2027-01-07');
await clear();
await move(S, '2027-01-12', '2027-01-14');
const usual = await heard();
await clear();

/** 195's notice has a key of that name in its own data. */
const naming = async () => (await q(`SELECT p.proname AS f FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.prosrc ~ '\\mmoved_from\\M' ORDER BY 1`)).map((r) => r.f);
const named = await naming();
same(named, ['bw_trg_events_skip_notice'], 'before it');
const before = await schemaOf(db);
await run(MIG);
const applied = await schemaOf(db);
same(await heard(), [], 'putting it on tells nobody');

// ── Moved ───────────────────────────────────────────────────────────────────
const moved = await move(S, '2026-12-29', '2026-12-31');
ok(!moved.error, `a night moved to another day${moved.error ? `: ${moved.error}` : ''}`);
same(await heard(), usual, 'who hears is as before');
same(await from(moved.event_id), '2026-12-29', 'the moved night knows the date it took the place of');
if ((await from(moved.event_id)) === 'none') { console.log(`\n${fails} FAILED (nothing else can be tried)`); process.exit(1); }
same(await from(S), null, 'the series has none');
same(await from(old.event_id), null, 'one moved before 357 has none: it keeps today\'s words');
// Changed where it is first (a time, a cost), then moved by an ordinary edit.
{
  const r = await move(S, '2027-01-19', '2027-01-19', { start_time: '20:00' });
  same(await from(r.event_id), '2027-01-19', 'a night changed where it is keeps its own date');
  await as(ANA, `UPDATE events SET event_date = '2027-01-21', date = '2027-01-21' WHERE id = $1`, [r.event_id]);
  same(await from(r.event_id), '2027-01-19', 'and knows it when an ordinary edit moves it later');
}
{
  const c = id(400);
  await move(S, '2027-01-26', '2027-01-28', {}, c);
  same((await move(S, '2027-01-26', '2027-01-28', {}, c)).replayed, true, 'a retry makes nothing more');
  same(await from(c), '2027-01-26', 'and the date stays');
}
{
  const r = await move(S, '2027-02-02', '2027-02-04', { moved_from: '2020-01-01', notes: 'Bring the snare' });
  same(await from(r.event_id), '2027-02-02', 'sent among the changes: the server\'s own counts');
  const alone = await move(S, '2027-02-09', '2027-02-09', { moved_from: '2020-01-01' });
  same(await from(alone.event_id), '2027-02-09', 'also on a night that stays on its day');
}

// ── Moved again, by an ordinary edit ────────────────────────────────────────
{
  await as(ANA, `UPDATE events SET event_date = '2027-01-02', date = '2027-01-02' WHERE id = $1`, [moved.event_id]);
  same((await q(`SELECT to_char(event_date, 'YYYY-MM-DD') AS d FROM events WHERE id = $1`, [moved.event_id]))[0].d, '2027-01-02', 'moved once more');
  same(await from(moved.event_id), '2026-12-29', 'the first date stays');
}
// Made weekly itself, and a night of that one moved: its own date, never the older one.
{
  const r = await move(S, '2027-02-16', '2027-02-17');
  await as(ANA, `UPDATE events SET is_recurring = true, recurrence_rule = $2 WHERE id = $1`, [r.event_id, JSON.stringify({ freq: 'weekly', interval: 1, until: '2027-06-01' })]);
  const again = await move(r.event_id, '2027-02-24', '2027-02-24', { start_time: '18:00' });
  ok(!again.error, `a night of a series that was a moved night${again.error ? `: ${again.error}` : ''}`);
  same(await from(again.event_id), '2027-02-24', 'its own date goes on it, nothing of the older one');
}

// ── Who reads it, who writes it ─────────────────────────────────────────────
same(await as(LEO, `SELECT to_char(moved_from, 'YYYY-MM-DD') AS f FROM events WHERE id = $1`, [moved.event_id]), [{ f: '2026-12-29' }], 'a member of the band reads it');
same(await as(OUT, `SELECT moved_from FROM events WHERE id = $1`, [moved.event_id]), [], 'nobody of another band');
ok(/permission denied/.test((await by('anon', null, `SELECT moved_from FROM events WHERE id = $1`, [moved.event_id]))[0]?.error ?? ''), 'nor who isn\'t signed in');
{
  const say = (sql, args) => as(ANA, sql, args);
  await say(`UPDATE events SET moved_from = '2020-01-01', notes = 'x' WHERE id = $1`, [moved.event_id]);
  same([await from(moved.event_id), (await q(`SELECT notes FROM events WHERE id = $1`, [moved.event_id]))[0].notes], ['2026-12-29', 'x'], 'an admin can\'t change it; the rest of the same save is kept');
  await say(`UPDATE events SET moved_from = NULL WHERE id = $1`, [moved.event_id]);
  same(await from(moved.event_id), '2026-12-29', 'nor take it away');
  const r = await say(`INSERT INTO events (id, band_id, title, event_type, status, created_by, event_date, parent_event_id, moved_from) VALUES ($1, $2, 'Rehearsal', 'rehearsal', 'confirmed', $3, '2027-03-01', $4, '2027-03-02')`, [id(410), BAND, ANA, S]);
  ok(!r[0]?.error, `a new event that brings one is saved${r[0]?.error ? `: ${r[0].error}` : ''}`);
  same(await from(id(410)), null, 'without it');
  await as(LEO, `UPDATE events SET moved_from = NULL WHERE id = $1`, [moved.event_id]);
  await as(OUT, `UPDATE events SET moved_from = NULL WHERE id = $1`, [moved.event_id]);
  same(await from(moved.event_id), '2026-12-29', 'nor a member, nor another band');
}
// What a client, a sub or a calendar gets is written out column by column: none of them names it.
if (MIG !== '/dev/null') {
  same((await naming()).filter((f) => !named.includes(f)), ['bw_357_lines', 'bw_move_rehearsal_date', 'bw_restore_rehearsal_date', 'bw_trg_event_moved_from_kept', 'bw_trg_events_keep_skip_dates'], 'no other function names it');
  same((await q(`SELECT DISTINCT view_name AS v FROM information_schema.view_column_usage WHERE view_schema = 'public' AND table_name = 'events' AND column_name = 'moved_from'`)), [], 'no view shows it');
}

// ── Taken back ──────────────────────────────────────────────────────────────
{
  const T = await weekly('Rehearsal B');
  const [a, b] = [await move(T, '2027-01-05', '2027-01-06'), await move(T, '2027-01-12', '2027-01-13')];
  const other = await move(S, '2027-03-02', '2027-03-03');
  const twin = await move(T, '2027-03-02', '2027-03-04');
  await clear();
  ok(!(await restore(T, '2027-01-05')).error, 'the old date is put back in the series');
  same([await from(a.event_id), await from(b.event_id)], [null, '2027-01-12'], 'the night that had left it isn\'t "moved" any more; the other still is');
  const told = await heard();
  await restore(T, '2027-03-02');
  same([await from(twin.event_id), await from(other.event_id)], [null, '2027-03-02'], 'the same date of another series: untouched');
  await clear();
  await db.exec(`UPDATE events SET moved_from = moved_from`);
  same(await heard(), [], `writing it alone tells nobody (the date put back told ${told.length})`);
}

// ── The whole series on another day: 195 shifts its deleted dates, and the nights that left them follow ──
{
  const skips = async (e) => (await q(`SELECT recurrence_rule -> 'skip_dates' AS s FROM events WHERE id = $1`, [e]))[0].s;
  const start = (e, d) => as(ANA, `UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [e, d]);
  const W = await weekly('Rehearsal W');
  const away = await move(W, '2027-01-05', '2027-01-08');
  const here = await move(W, '2027-01-12', '2027-01-12', { start_time: '20:00' });
  const over = await move(W, '2026-12-08', '2026-12-08', { fee: 60 });
  const lone = await move(S, '2027-03-23', '2027-03-24');
  await clear();
  const r = await start(W, '2026-12-02'); // Tuesdays to Wednesdays
  ok(!r[0]?.error, `the series goes to Wednesdays${r[0]?.error ? `: ${r[0].error}` : ''}`);
  same(await skips(W), ['2026-12-09', '2027-01-06', '2027-01-13'], 'its deleted dates go with it (195)');
  same([await from(away.event_id), await from(here.event_id)], ['2027-01-06', '2027-01-13'], 'so do the dates its nights left');
  same(await from(over.event_id), '2026-12-08', 'a night gone by, on a date gone by: as it was');
  same(await from(lone.event_id), '2027-03-23', 'a night of another series: untouched');
  same((await q(`SELECT to_char(event_date, 'YYYY-MM-DD') AS d FROM events WHERE id = ANY ($1) ORDER BY 1`, [[away.event_id, here.event_id]])).map((x) => x.d), ['2027-01-08', '2027-01-12'], 'the nights themselves stay where they are');
  same((await heard()).filter((x) => x.startsWith('event_cancelled')), [], 'no night is said to be off');
  await start(W, '2026-12-16'); // along its own Wednesdays
  same([await skips(W), await from(away.event_id)], [['2026-12-09', '2027-01-06', '2027-01-13'], '2027-01-06'], 'a later start on the same weekday moves none of them');
  ok(!(await restore(W, '2027-01-06')).error, 'the date is put back after that');
  same([await from(away.event_id), await from(here.event_id)], [null, '2027-01-13'], 'and the night that had left it isn\'t "moved" any more');

  // By the month: each keeps its month, and the last day of a shorter one.
  const M = id(n++);
  await q(`INSERT INTO events (id, band_id, title, event_type, status, created_by, event_date, date, start_time, is_recurring, recurrence_rule) VALUES ($1, $2, 'Monthly', 'rehearsal', 'confirmed', $3, '2027-01-15', '2027-01-15', '19:00', true, $4)`, [M, BAND, ANA, JSON.stringify({ freq: 'monthly', interval: 1, until: '2027-12-31' })]);
  const feb = await move(M, '2027-02-15', '2027-02-16');
  await start(M, '2027-01-31');
  same([await skips(M), await from(feb.event_id)], [['2027-02-28'], '2027-02-28'], 'a monthly one from the 15th to the 31st: Feb 28');

  // Who can't touch the series moves nothing.
  await as(LEO, `UPDATE events SET event_date = '2026-12-18' WHERE id = $1`, [W]);
  same(await from(here.event_id), '2027-01-13', 'a member changes neither');
}

// ── Twice, off, and with 195, 355 and 356 ───────────────────────────────────
if (MIG !== '/dev/null') {
  await run(MIG);
  same(schemaDiff(applied, await schemaOf(db)), [], 'run twice, nothing changes');
  const check = async () => (await db.exec(readFileSync(`${REPO}/supabase/checks/357_moved_from.sql`, 'utf8'))).at(-1).rows.filter((r) => r.ok !== true);
  same(await check(), [], 'its check is all true');
  same(await from(moved.event_id), '2026-12-29', 'and what was written stays');
  await run(M195);
  ok((await check()).length > 0, '195 run again takes the lines off: the check says so');
  await run(`${dir}/${readdirSync(dir).find((f) => f.startsWith('350_'))}`);
  // 355 is in the repository's own order by now: 195 took its lines off too.
  const oneIn = (await q(`SELECT to_regprocedure('public.bw_355_lines()') IS NOT NULL AS yes`))[0].yes;
  if (oneIn) await run(ONE);
  await run(M356);
  await run(MIG);
  same(await check(), [], 'and 357 after it puts them back');
  await db.exec(undoOf(MIG));
  await run(MIG);
  await db.exec(undoOf(M356));
  same(await check(), [], '356 off: 357 is whole');
  await run(M356);
  same(await check(), [], '356 on again: too');
  await db.exec(undoOf(MIG));
  same(schemaDiff(before, await schemaOf(db)).filter((x) => /moved_from|357/.test(x)), [], 'the undo takes everything off');
  await db.exec(undoOf(MIG));
  const off = await move(S, '2027-03-09', '2027-03-10');
  ok(!off.error, 'and a night still moves');
  if (ONE && existsSync(ONE)) {
    if (oneIn) await db.exec(undoOf(ONE));
    const bare = await schemaOf(db);
    await run(ONE);
    const one = await schemaOf(db);
    await run(MIG);
    const both = await schemaOf(db);
    same(await check(), [], '355 then 357');
    same(await from((await move(S, '2027-03-16', '2027-03-17')).event_id), '2027-03-16', 'a moved night knows its date with both');
    await db.exec(undoOf(MIG));
    same(schemaDiff(one, await schemaOf(db)), [], '357 off: 355 is whole');
    await db.exec(undoOf(ONE));
    same(schemaDiff(bare, await schemaOf(db)), [], '355 off too: as before');
    await run(MIG);
    await run(ONE);
    same(schemaDiff(both, await schemaOf(db)), [], '357 then 355: the same database');
    await db.exec(undoOf(ONE));
    same(await check(), [], '355 off: 357 is whole');
  } else console.log('      no 355 here: its orders are not tried');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
