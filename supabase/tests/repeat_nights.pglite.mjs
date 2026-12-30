// Migration 339: a repeating rehearsal after its first night. On the whole real schema. Checks:
//   1. member numbers: every night that happened counts once: weekly, every two weeks, monthly from the 31st,
//      ended, a night taken out, the first one taken out, cancelled, deleted, one that starts later, a year only;
//      from the day the member joined to the day they left; a series not answered; gigs and money as before;
//      a band with none; who reads whose;
//   2. offline copies: the next night is in the window (its day and its words); a series is offered once, its next
//      nights are told only to who downloaded since (also when the phone took its row off), never twice; an invitation of before 339 was the first night's;
//      the day-before reminder for what doesn't repeat and for a series' first night;
//      ended, taken out, cancelled, deleted, more than 7 days away: nobody is told;
//   3. a copy downloaded for a night that has passed isn't ready any more, for the sweep and for Remind; one downloaded since is;
//   4. a changed setlist or song: the phones are refreshed and the copies not ready, after the first night too;
//   5. around midnight: bands fourteen hours ahead and twelve behind the server;
//   6. the server's nights are the app's (the vectors of src/lib/__tests__/recurrence*.test.ts);
//   7. a big band's numbers, and a song in many sets, come at once (a band's time zone is slow to read);
//   8. undone and done again, and after 198 run again alone;
//      twice, the check, the rights, the undo.
// Failing first: with /dev/null as 339 the first lines fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node repeat_nights.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync, readdirSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/339_repeat_nights.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => ok(JSON.stringify(is) === JSON.stringify(want), JSON.stringify(is) === JSON.stringify(want) ? msg : `${msg}: ${JSON.stringify(is)}, not ${JSON.stringify(want)}`);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '338' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, MIA, VISITOR, BAND, EMPTY, EAST, WEST] = [1, 2, 3, 4, 11, 12, 13, 14].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message }];
  }
};
for (const [u, n] of [[ANA, 'Ana'], [LEO, 'Leo'], [MIA, 'Mia'], [VISITOR, 'Vic']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
for (const [b, name, zone] of [[BAND, 'Velvet Static', 'UTC'], [EMPTY, 'Harbor Lights', 'UTC'], [EAST, 'Early Birds', 'Pacific/Kiritimati'], [WEST, 'Night Owls', 'Etc/GMT+12']]) {
  await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, $2, $3)`, [b, name, ANA]);
  // Straight in the column: the zones here are only a way to be on another day than the server.
  await db.exec(`SET session_replication_role = replica; UPDATE bands SET time_zone = '${zone}' WHERE id = '${b}'; SET session_replication_role = origin`);
  for (const [u, role] of [[ANA, 'admin'], [LEO, 'member']]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [b, u, role]);
}
await q(`UPDATE profiles SET preferred_language = 'en'`);
await q(`UPDATE band_members SET joined_at = '2024-01-01T12:00:00Z'`);

let next = 100;
/** A rehearsal as the app saves it. */
const event = async (first, rule, more = {}) => {
  const e = id(next++);
  const f = { band_id: BAND, title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', created_by: ANA, venue_name: 'Studio B', ...more };
  const cols = Object.keys(f);
  await q(`INSERT INTO events (id, event_date, date, is_recurring, recurrence_rule, ${cols.join(', ')}) VALUES ($1, $2, $2, $3, $4, ${cols.map((_, i) => `$${i + 5}`).join(', ')})`,
    [e, first, !!rule, rule ? JSON.stringify(rule) : null, ...cols.map((c) => f[c])]);
  return e;
};
const says = (e, u, status, more = {}) => q(`INSERT INTO event_members (event_id, user_id, status, fee) VALUES ($1, $2, $3, $4)
  ON CONFLICT (event_id, user_id) DO UPDATE SET status = excluded.status, fee = excluded.fee`, [e, u, status, more.fee ?? null]);
const weekly = (more = {}) => ({ freq: 'weekly', interval: 1, ...more });

// As every Supabase project starts: signed-in people may write the table, its rules say which rows.
await db.exec(`GRANT UPDATE ON event_members TO authenticated`);
// The state of before, for the undo.
const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));

// ── 1. member numbers ──────────────────────────────────────────────────────
const YEAR = ['2026-01-01', '2026-12-31', '2026-11-16'];
const stats = async (by = ANA, band = BAND, days = YEAR) => new Map((await as(by, `SELECT * FROM bw_member_stats($1, $2, $3, $4)`, [band, ...days])).map((r) => [r.user_id, r]));
/** Leo's rehearsals with only this one in the band. */
const nights = async (first, rule, { answer = 'confirmed', days = YEAR, field = 'rehearsals', ...more } = {}) => {
  const e = await event(first, rule, more);
  await says(e, LEO, answer);
  const n = (await stats(ANA, BAND, days)).get(LEO)?.[field];
  await q(`DELETE FROM events WHERE id = $1`, [e]);
  return n;
};
same(await nights('2026-10-06', weekly()), 6, 'every Tuesday since October 6, on November 16: six rehearsals, not one');
same(await nights('2026-10-06', { freq: 'biweekly', interval: 1 }), 3, 'every two weeks: three');
same(await nights('2026-10-06', weekly({ interval: 2 })), 3, 'every two weeks, as the older apps wrote it: three');
same(await nights('2026-01-31', { freq: 'monthly', interval: 1 }), 10, 'every month from January 31: ten, also in the months without a 31st');
same(await nights('2026-10-06', weekly({ until: '2026-10-20' })), 3, 'ended on October 20: three');
same(await nights('2026-10-06', weekly({ count: 2 })), 3, 'ended after two repeats: three');
same(await nights('2026-10-06', weekly({ skip_dates: ['2026-10-13', '2026-11-03'] })), 4, 'two nights taken out: four');
same(await nights('2026-10-06', weekly({ skip_dates: ['2026-10-06'] })), 5, 'the first one taken out: five');
same(await nights('2026-10-06', weekly(), { status: 'cancelled' }), 0, 'a series called off: none, as today');
same(await nights('2026-11-16', weekly()), 0, 'one that starts today has not happened yet');
same(await nights('2026-11-09', weekly()), 1, 'today is not counted until it is over');
same(await nights('2025-12-02', weekly()), 45, 'one that started last year: the nights of this year only');
same(await nights('2025-12-02', weekly(), { days: ['2025-01-01', '2025-12-31', '2026-11-16'] }), 5, 'and last year its five');
same(await nights('2025-03-04', weekly({ until: '2025-05-27' })), 0, 'one that ended last year: none this year');
same(await nights('2026-10-06', null), 1, 'one that does not repeat: one');
same(await nights('2026-10-06', { freq: 'daily' }), 1, 'a rule nobody knows: its first night only, as the app');
same(await nights('2026-10-06', weekly(), { answer: 'declined' }), 0, 'a member who said no was at none');
same(await nights('2026-10-06', weekly(), { answer: 'declined', field: 'declined' }), 1, 'and said no once, not every week');
same(await nights('2026-10-06', weekly(), { answer: 'pending', field: 'pending' }), 1, 'a series not answered yet still waits after its first night');
same(await nights('2026-10-06', weekly({ until: '2026-11-10' }), { answer: 'pending', field: 'pending' }), 0, 'and not once it has ended');
await q(`UPDATE band_members SET joined_at = '2026-10-20T15:00:00Z' WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
same(await nights('2026-10-06', weekly()), 4, 'a member who joined on October 20: that night and the ones after');
await q(`UPDATE band_members SET left_at = '2026-11-04T15:00:00Z' WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
same(await nights('2026-10-06', weekly()), 3, 'and left on November 4: not the ones after');
await q(`UPDATE band_members SET joined_at = '2024-01-01T12:00:00Z', left_at = NULL WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
await q(`UPDATE band_members SET joined_at = '2026-10-21T01:00:00Z' WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
same(await nights('2026-10-06', weekly()), 4, 'joined at 9 PM on October 20 in New York: that night counts, though the server was on the 21st');
await q(`UPDATE band_members SET joined_at = '2024-01-01T12:00:00Z' WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
await q(`UPDATE bands SET time_zone = 'UTC' WHERE id = $1`, [BAND]);
{
  const gig = await event('2026-10-09', null, { event_type: 'club', title: 'Rooftop Session' });
  const repeats = await event('2026-10-10', weekly(), { event_type: 'club', title: 'Saturday club' });
  await says(gig, LEO, 'confirmed', { fee: 200 });
  await says(repeats, LEO, 'confirmed', { fee: 150 });
  const r = (await stats()).get(LEO);
  same([r.gigs_played, r.gigs_upcoming, r.rehearsals, Number(r.earned), Number(r.paid), Number(r.sent)], [2, 0, 0, 350, 0, 0], 'gigs and their money are counted as before, one that repeats too');
  const series = await event('2026-10-06', weekly());
  await says(series, LEO, 'confirmed');
  await says(series, ANA, 'confirmed');
  const own = await stats(LEO);
  same([own.size, own.get(LEO)?.rehearsals], [1, 6], 'a member reads only their own row, with the same number');
  same((await stats(VISITOR)).size, 0, 'someone outside the band reads nothing');
  await q(`DELETE FROM events WHERE id = $1`, [series]);
  same((await stats()).get(LEO).rehearsals, 0, 'the series deleted: its nights are gone with it');
  await q(`DELETE FROM events WHERE id = ANY ($1)`, [[gig, repeats]]);
}
same([...(await stats(ANA, EMPTY)).values()].map((r) => [r.rehearsals, r.gigs_played, r.declined, r.pending]), [[0, 0, 0, 0], [0, 0, 0, 0]], 'a band with no rehearsal: zeros for everybody');

// ── 1b. what was played stays played ───────────────────────────────────────
const KEPT = 'event_member_nights';
const hasKept = !!(await one(`SELECT to_regclass('public.event_member_nights') AS t`)).t;
const nightsDay = hasKept && (await one(`SELECT oid::regprocedure::text AS f FROM pg_proc WHERE proname = 'bw_nights_day'`)).f;
/** The clock of the kept nights, for a case that takes weeks: the one function that reads it. */
const realDay = hasKept ? (await one(`SELECT pg_get_functiondef($1::regprocedure) AS f`, [nightsDay])).f : null;
const clock = async (at) => realDay && db.exec(at ? realDay.replace('now() AS at', `'${at}'::timestamptz AS at`) : realDay);
ok(!realDay || realDay.includes('now() AS at'), 'only one function of 339 reads the clock');
const { cases } = JSON.parse(readFileSync(`${REPO}/supabase/tests/fixtures/kept-nights.json`, 'utf8'));
const joinLeo = (at) => q(`INSERT INTO band_members (band_id, user_id, role, joined_at) VALUES ($1, $2, 'member', $3)`, [BAND, LEO, at]);
await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [BAND]);
for (const c of cases) {
  await q(`UPDATE band_members SET joined_at = $3 WHERE band_id = $1 AND user_id = $2`, [BAND, LEO, c.joined ?? '2024-01-01T12:00:00Z']);
  const made = c.created ?? `${c.first}T00:00:00Z`;
  await clock(made);
  const e = await event(c.first, c.rule ?? weekly(), { start_time: c.start ?? '20:00', created_at: made });
  await says(e, LEO, c.answer ?? 'confirmed');
  await says(e, ANA, 'confirmed');
  for (const s of c.steps) {
    await clock(s.at);
    if (s.answer) await q(`UPDATE event_members SET status = $3 WHERE event_id = $1 AND user_id = $2`, [e, LEO, s.answer]);
    if (s.series) {
      const f = { ...s.series, ...(s.series.event_date ? { date: s.series.event_date } : {}) };
      const cols = Object.keys(f);
      await q(`UPDATE events SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [e, ...cols.map((k) => (k === 'recurrence_rule' ? JSON.stringify(f[k]) : f[k]))]);
    }
    // As bw_skip_rehearsal_date does: any other write's list is not listened to (195).
    if (s.skip) await db.exec(`BEGIN; SELECT set_config('bw.skip_add', 'on', true); UPDATE events SET recurrence_rule = recurrence_rule || '{"skip_dates": ["${s.skip}"]}' WHERE id = '${e}'; COMMIT`);
    if (s.band === 'leaves') await q(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
    if (s.band === 'joins') await joinLeo(s.at);
    if (s.band === 'aside' || s.band === 'back') await q(`UPDATE band_members SET is_active = $3 WHERE band_id = $1 AND user_id = $2`, [BAND, LEO, s.band === 'back']);
    if (s.lineup === 'out') await q(`DELETE FROM event_members WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
    else if (s.lineup) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, $3)`, [e, LEO, s.lineup]);
  }
  const y = c.year ?? 2026;
  same((await stats(ANA, BAND, [`${y}-01-01`, `${y}-12-31`, c.today])).get(LEO)?.rehearsals, c.nights, `kept: ${c.what}`);
  await q(`DELETE FROM events WHERE id = $1`, [e]);
}
await clock(null);
await q(`UPDATE band_members SET joined_at = '2024-01-01T12:00:00Z' WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
// Whatever a member writes, in any order: a night counts if their answer was yes that night, or if they had
// never answered before it and their first answer after it was a yes. Four answers, every way there is.
{
  const ANSWERS = ['confirmed', 'pending', 'declined', 'out'];
  const ways = ANSWERS.flatMap((a) => ANSWERS.flatMap((b) => ANSWERS.flatMap((c) => ANSWERS.map((d) => [a, b, c, d]))));
  const people = ways.map((_, i) => id(5000 + i));
  await q(`INSERT INTO auth.users (id, email) SELECT u, u || '@example.com' FROM unnest($1::uuid[]) u`, [people]);
  await q(`INSERT INTO profiles (id, full_name, email) SELECT u, 'Way', u || '@example.com' FROM unnest($1::uuid[]) u ON CONFLICT (id) DO NOTHING`, [people]);
  await q(`INSERT INTO band_members (band_id, user_id, role, joined_at) SELECT $1, u, 'member', '2024-01-01T12:00:00Z' FROM unnest($2::uuid[]) u`, [BAND, people]);
  await clock('2026-10-06T00:00:00Z');
  const e = await event('2026-10-06', weekly(), { start_time: '20:00', created_at: '2026-10-06T00:00:00Z' });
  const from = ['2026-10-06', '2026-10-15', '2026-10-29', '2026-11-12'];
  for (const [n, day] of from.entries()) {
    if (n) await clock(`${day}T17:00:00Z`);
    for (const a of ANSWERS) {
      const move = (was) => people.filter((_, i) => ways[i][n] === a && (n === 0 || (ways[i][n - 1] === 'out') === was));
      if (a === 'out') { if (n) await q(`DELETE FROM event_members WHERE event_id = $1 AND user_id = ANY ($2)`, [e, move(false)]); continue; }
      await q(`INSERT INTO event_members (event_id, user_id, status) SELECT $1, u, $3 FROM unnest($2::uuid[]) u`, [e, n ? move(true) : move(false), a]);
      if (n) await q(`UPDATE event_members SET status = $3 WHERE event_id = $1 AND user_id = ANY ($2)`, [e, move(false), a]);
    }
  }
  const nights = ['2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'];
  const counts = (w) => nights.filter((x) => {
    const n = from.filter((d) => d <= x).length - 1;
    const answered = (a) => a === 'confirmed' || a === 'declined';
    return w[n] === 'confirmed' || (!w.slice(0, n + 1).some(answered) && w.slice(n + 1).find(answered) === 'confirmed');
  }).length;
  const got = await stats(ANA, BAND, ['2026-01-01', '2026-12-31', '2026-11-30']);
  same(ways.map((w, i) => `${w.join(', ')}: ${got.get(people[i])?.rehearsals ?? 0}`), ways.map((w) => `${w.join(', ')}: ${counts(w)}`), 'the 256 ways to answer four times: none counts a night they had said no to');
  await q(`DELETE FROM events WHERE id = $1`, [e]);
  await q(`DELETE FROM auth.users WHERE id = ANY ($1)`, [people]);
  await clock(null);
}
if (hasKept) {
  same((await one(`SELECT count(*)::int AS n FROM ${KEPT}`)).n, 0, 'a series deleted takes its kept nights with it');
  const old = await event('2026-10-06', weekly(), { start_time: '20:00', created_at: '2026-10-01T00:00:00Z' });
  await says(old, LEO, 'confirmed');
  await clock('2026-11-12T17:00:00Z');
  // As 1.1.0 answers: straight on their own row.
  const [sent] = await as(LEO, `UPDATE event_members SET status = 'declined', responded_at = now() WHERE event_id = $1 AND user_id = $2 RETURNING status`, [old, LEO]);
  same([sent?.status ?? sent?.error, (await stats()).get(LEO).rehearsals], ['declined', 6], 'a member answers from the app of today: saved, and their six nights stay');
  same((await stats(LEO)).get(LEO).rehearsals, 6, 'they read the same number as the admin');
  for (const [who, sql] of [
    ['read', `SELECT * FROM ${KEPT}`],
    ['add to', `INSERT INTO ${KEPT} (event_id, user_id, nights, since) VALUES ('${old}', '${MIA}', '{2026-10-06}', '2026-10-06')`],
    ['change', `UPDATE ${KEPT} SET nights = '{2026-10-06}'`],
    ['empty', `DELETE FROM ${KEPT}`],
  ]) {
    for (const u of [LEO, ANA]) ok(/permission denied/.test((await as(u, sql))[0]?.error ?? ''), `${u === LEO ? 'a member' : 'an admin'} can't ${who} the kept nights`);
  }
  const copy = (u) => as(u, `SELECT event_id, nights::text[] AS nights, counts_from::text AS since FROM bw_my_kept_nights()`);
  same(await copy(LEO), [{ event_id: old, nights: ['2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10'], since: '2026-11-12' }], 'their own copy of their data has their kept nights');
  same(await copy(ANA), [], 'and nobody else’s');
  // Something wrong in there never stops an answer, a change or a goodbye.
  await db.exec(`ALTER TABLE ${KEPT} RENAME TO nights_away`);
  await q(`UPDATE event_members SET status = 'confirmed' WHERE event_id = $1 AND user_id = $2`, [old, LEO]);
  await q(`UPDATE events SET start_time = '19:00' WHERE id = $1`, [old]);
  same((await one(`SELECT status FROM event_members WHERE event_id = $1 AND user_id = $2`, [old, LEO])).status, 'pending', 'the kept nights broken: answers and changes are saved all the same');
  await db.exec(`ALTER TABLE nights_away RENAME TO ${KEPT}`);
  await clock(null);
  // An account, a band: deleted with everything kept, no leftovers.
  const [GONE, THEIRS] = [id(71), id(72)];
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, 'gone@example.com')`, [GONE]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, 'Gone', 'gone@example.com') ON CONFLICT (id) DO NOTHING`, [GONE]);
  await q(`INSERT INTO band_members (band_id, user_id, role, joined_at) VALUES ($1, $2, 'member', '2024-01-01T12:00:00Z')`, [BAND, GONE]);
  await says(old, GONE, 'confirmed');
  await q(`UPDATE events SET start_time = '18:00' WHERE id = $1`, [old]);
  await says(old, GONE, 'confirmed');
  same((await one(`SELECT cardinality(nights) > 0 AS y FROM ${KEPT} WHERE user_id = $1`, [GONE])).y, true, 'someone with nights kept');
  await q(`DELETE FROM auth.users WHERE id = $1`, [GONE]);
  same((await one(`SELECT count(*)::int AS n FROM ${KEPT} WHERE user_id = $1`, [GONE])).n, 0, 'their account deleted: nothing of theirs is left');
  await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Short Lived', $2)`, [THEIRS, ANA]);
  await q(`INSERT INTO band_members (band_id, user_id, role, joined_at) VALUES ($1, $2, 'admin', '2024-01-01T12:00:00Z'), ($1, $3, 'member', '2024-01-01T12:00:00Z') ON CONFLICT DO NOTHING`, [THEIRS, ANA, LEO]);
  const last = await event('2026-10-06', weekly(), { band_id: THEIRS, start_time: '20:00', created_at: '2026-10-01T00:00:00Z' });
  await says(last, LEO, 'confirmed');
  await q(`DELETE FROM bands WHERE id = $1`, [THEIRS]);
  same((await one(`SELECT count(*)::int AS n FROM ${KEPT} WHERE event_id = $1`, [last])).n, 0, 'a band deleted: the same');
  await q(`DELETE FROM events WHERE id = $1`, [old]);
}
// Left before 339, with the day written, and back on the same row.
{
  const e = await event('2026-10-06', weekly(), { start_time: '20:00', created_at: '2026-10-01T00:00:00Z' });
  await says(e, LEO, 'confirmed');
  await db.exec(`SET session_replication_role = replica; UPDATE band_members SET is_active = false, left_at = '2026-10-15T17:00:00Z' WHERE band_id = '${BAND}' AND user_id = '${LEO}'; SET session_replication_role = origin`);
  same((await stats()).get(LEO).rehearsals, 2, 'left before 339: the nights up to that day, as before');
  await clock('2026-11-05T17:00:00Z');
  await q(`UPDATE band_members SET is_active = true, left_at = NULL WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
  same((await stats()).get(LEO).rehearsals, 3, 'and back: those, and the ones since');
  await clock(null);
  await q(`DELETE FROM events WHERE id = $1`, [e]);
}
await q(`UPDATE bands SET time_zone = 'UTC' WHERE id = $1`, [BAND]);

// ── 2. offline copies ──────────────────────────────────────────────────────
const SETLIST = id(31); const SONG = id(41); const OTHER = id(42);
for (const [s, title] of [[SONG, 'Neon Skyline'], [OTHER, 'Ferry Home']]) await q(`INSERT INTO songs (id, band_id, title, artist) VALUES ($1, $2, $3, 'Velvet Static')`, [s, BAND, title]);
await q(`INSERT INTO setlists (id, band_id, name, created_by) VALUES ($1, $2, 'Tuesday set', $3)`, [SETLIST, BAND, ANA]);
await q(`INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 1)`, [SETLIST, SONG]);
await q(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1, 'token-leo', 'ios')`, [LEO]);
const day = async (n) => (await one(`SELECT (current_date + $1::int)::text AS d`, [n])).d;
const window = async (e) => (await q(`SELECT event_date::text AS d FROM bw_live_pack_window_events($1)`, [e])).map((r) => r.d);
const told = async (e, u = LEO) => (await q(`SELECT data ->> 'night' AS night, data ->> 'round' AS round, title FROM notifications WHERE type = 'live_pack_ready' AND user_id = $1 AND data ->> 'event_id' = $2 ORDER BY created_at`, [u, e]));
const sweep = async (e = null) => (await one(`SELECT bw_live_pack_invite_sweep($1) AS n`, [e])).n;
/** A series with the setlist, answered by Leo. */
const series = async (first, rule, more = {}) => {
  const e = await event(first, rule, { setlist_id: SETLIST, ...more });
  await says(e, LEO, 'confirmed');
  await q(`DELETE FROM notifications WHERE type = 'live_pack_ready'`);
  await q(`DELETE FROM live_pack_refresh_queue`);
  return e;
};
const gone = (e) => q(`DELETE FROM events WHERE id = $1`, [e]);
{
  const e = await series(await day(-11), weekly());
  same(await window(e), [await day(3)], 'a weekly rehearsal whose first night was 11 days ago: its next one, in 3 days, is in the window');
  await sweep();
  const first = await told(e);
  same(first.map((n) => n.night), [await day(3)], 'its people are asked to download it, for that night');
  const word = (await one(`SELECT bw_live_pack_day($1::date, 'en') AS w`, [await day(3)])).w;
  ok(first[0]?.title.startsWith(word), `and the invitation says that day (${first[0]?.title})`);
  await sweep();
  await sweep(e);
  same((await told(e)).length, 1, 'the same night is told once');
  // A week on: as if today's rows were from before.
  const weekOn = async (night, days) => q(`UPDATE notifications SET data = data || jsonb_build_object('night', $2::text), created_at = now() - make_interval(days => $3)
    WHERE type = 'live_pack_ready' AND data ->> 'event_id' = $1 AND data ->> 'night' = $4`, [e, await day(night), days, await day(3)]);
  await weekOn(-4, 7);
  await sweep();
  same((await told(e)).length, 1, 'no answer, or "Not now": the next night asks nothing');
  await q(`INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at) VALUES ($1, $2, 'phone', 'v1', now() - interval '6 days')`, [e, LEO]);
  await sweep();
  await sweep();
  same((await told(e)).map((n) => n.night), [await day(-4), await day(3)], 'downloaded last week: the next night is told, once');
  // They download this night's too, then a song changes: not ready, and still not asked twice for the same night.
  await q(`UPDATE live_pack_status SET downloaded_at = now() + interval '1 second', partial = true WHERE event_id = $1`, [e]);
  await sweep();
  same((await told(e)).length, 2, 'their copy not ready again after a change: the same night is not told twice');
  await q(`DELETE FROM live_pack_status`);
  await q(`DELETE FROM notifications WHERE type = 'live_pack_ready' AND user_id <> $1`, [LEO]);
  await gone(e);
  same(await sweep(), 0, 'deleted: nobody is told');
}
{
  const e = await series(await day(-6), weekly());
  await q(`INSERT INTO notifications (user_id, band_id, type, title, body, data, read, created_at) VALUES ($1, $2, 'live_pack_ready', 'x', 'x', $3, false, now() - interval '9 days')`,
    [LEO, BAND, JSON.stringify({ kind: 'invite', round: 1, event_id: e })]);
  await sweep();
  same((await told(e)).length, 1, 'an invitation of before 339, not answered: the series was offered already');
  await q(`INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at) VALUES ($1, $2, 'phone', 'v1', now() - interval '8 days')`, [e, LEO]);
  await sweep();
  same((await told(e)).map((n) => n.night), [null, await day(1)], 'and answered with a download: it was the first night’s, the next one is told');
  await q(`UPDATE notifications SET created_at = now() - interval '2 days' WHERE type = 'live_pack_ready' AND data ? 'night'`);
  await sweep();
  same((await told(e)).length, 2, 'the day before a night nobody is asked twice');
  await gone(e);
}
for (const [rule, rounds, what] of [[null, ['1', '2'], 'a rehearsal that does not repeat: asked, and once more the day before, as today'], [weekly(), ['1', '2'], 'the first night of a series: the same']]) {
  const e = await series(await day(1), rule);
  await sweep();
  await q(`UPDATE notifications SET created_at = now() - interval '2 days' WHERE type = 'live_pack_ready'`);
  await sweep();
  await sweep();
  same((await told(e)).map((n) => n.round), rounds, what);
  await gone(e);
}
{
  // Weekly since last week: tonight's is its second night. Leo downloaded the first one's.
  const e = await series(await day(-6), weekly());
  await q(`INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at) VALUES ($1, $2, 'phone', 'v1', now() - interval '8 days')`, [e, LEO]);
  await sweep();
  same((await told(e)).map((n) => n.round), ['1'], 'the second night of a series, offered then for the first time');
  await q(`UPDATE notifications SET created_at = now() - interval '2 days' WHERE type = 'live_pack_ready'`);
  await sweep();
  same((await told(e)).map((n) => n.round), ['1'], 'and no reminder the day before: only the first night has it');
  await gone(e);
}
{
  // The phone deletes its row when a copy expires (forgetPackStatus): who downloaded is remembered all the same.
  const near = (await one(`SELECT min(n) AS n FROM generate_series(1, 6) n WHERE extract(day FROM current_date + n) <= 28`)).n;
  const monthAgo = async () => (await one(`SELECT ((current_date + $1::int) - interval '1 month')::date::text AS d`, [near])).d;
  const invited = (e, night, ago, more = {}) => q(`INSERT INTO notifications (user_id, band_id, type, title, body, data, read, created_at) VALUES ($1, $2, 'live_pack_ready', 'x', 'x', $3, false, $4::date - make_interval(days => $5))`,
    [LEO, BAND, JSON.stringify({ kind: 'invite', round: 1, event_id: e, night, ...more }), night, ago]);
  /** As the phone writes it: its own row, with the day of the copy. */
  const phone = (e, night, ago) => as(LEO, `INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at) VALUES ($1, $2, 'phone', 'v1', $3::date - make_interval(days => $4)) RETURNING 1 AS y`, [e, LEO, night, ago]);
  const expired = (e) => as(LEO, `DELETE FROM live_pack_status WHERE event_id = $1 AND user_id = $2 RETURNING 1 AS y`, [e, LEO]);
  const cases = [
    ['every week', await day(-4), weekly(), await day(3)],
    ['every two weeks', await day(-11), { freq: 'biweekly', interval: 1 }, await day(3)],
    ['every month', await monthAgo(), { freq: 'monthly', interval: 1 }, await day(near)],
  ];
  for (const [what, first, rule, then] of cases) {
    const e = await series(first, rule);
    await invited(e, first, 5);
    same([await phone(e, first, 4), await expired(e)], [[{ y: 1 }], [{ y: 1 }]], `${what}: the phone writes its copy down, and takes it off when it expires`);
    await sweep();
    await sweep();
    same((await told(e)).map((n) => n.night), [first, then], `${what}: who downloaded the last night is told the next one, once`);
    // "Not now" to this one: it ends there. The copy of the last night, written again now with its old day, is no yes.
    await phone(e, first, 3);
    await expired(e);
    await q(`UPDATE notifications SET data = jsonb_set(data, '{night}', to_jsonb($2::text)), created_at = now() - interval '6 days' WHERE type = 'live_pack_ready' AND data ->> 'event_id' = $1 AND data ->> 'night' = $3`, [e, await day(-1), then]);
    await sweep();
    same((await told(e)).length, 2, `${what}: "Not now" after having downloaded once ends it`);
    await gone(e);
  }
  const [, first, rule, then] = cases[1];
  {
    // Automatic download: never a question, and none starts because of a copy that expired.
    const e = await series(first, rule);
    await q(`UPDATE profiles SET live_pack_auto = true WHERE id = $1`, [LEO]);
    await phone(e, first, 4);
    await expired(e);
    await sweep();
    same([(await told(e)).length, (await q(`SELECT 1 FROM live_pack_refresh_queue WHERE event_id = $1`, [e])).length], [0, 1], 'automatic download on: no question, a silent refresh');
    await q(`UPDATE profiles SET live_pack_auto = false WHERE id = $1`, [LEO]);
    await sweep();
    await q(`UPDATE notifications SET data = jsonb_set(data, '{night}', to_jsonb($2::text)), created_at = now() - interval '8 days' WHERE type = 'live_pack_ready' AND data ->> 'event_id' = $1`, [e, first]);
    await sweep();
    same((await told(e)).length, 1, 'switched off later: the series is offered once, as to anyone, and not again');
    await gone(e);
  }
  {
    // Out of the band and back: nothing while out, and what was is still so.
    for (const [took, want] of [[true, [first, then]], [false, [first]]]) {
      const e = await series(first, rule);
      await invited(e, first, 5);
      if (took) await phone(e, first, 4);
      if (took) await expired(e);
      await q(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
      await sweep();
      const out = (await told(e)).filter((n) => n.night === then).length;
      await q(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
      await q(`UPDATE band_members SET joined_at = '2024-01-01T12:00:00Z' WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
      await says(e, LEO, 'confirmed');
      const kept = (await told(e)).length;
      await sweep();
      same([out, kept, (await told(e)).map((n) => n.night)], [0, 1, want], `removed and back, ${took ? 'had downloaded: told the next night' : 'had not answered: not asked again'}`);
      await gone(e);
    }
  }
  {
    // The memory can't be written: the phone's own row is saved all the same.
    const e = await series(first, rule);
    await invited(e, first, 5);
    await q(`CREATE FUNCTION test_refuse() RETURNS trigger LANGUAGE plpgsql AS $x$ BEGIN RAISE EXCEPTION 'refused'; END $x$`);
    await q(`CREATE TRIGGER test_refuse BEFORE UPDATE ON notifications FOR EACH ROW EXECUTE FUNCTION test_refuse()`);
    const wrote = await phone(e, first, 4).catch((x) => x.message);
    await q(`DROP TRIGGER test_refuse ON notifications`);
    await q(`DROP FUNCTION test_refuse()`);
    same([wrote, (await q(`SELECT 1 AS y FROM live_pack_status WHERE event_id = $1 AND user_id = $2`, [e, LEO])).length], [[{ y: 1 }], 1], 'an error while remembering it: the phone saves its row all the same');
    await gone(e);
  }
  {
    // A gig that does not repeat: nothing is written on its invitation.
    const e = await series(await day(2), null);
    await sweep();
    await phone(e, await day(2), 0);
    same((await one(`SELECT data ? 'downloaded' AS y FROM notifications WHERE type = 'live_pack_ready' AND data ->> 'event_id' = $1`, [e])).y, false, 'one that does not repeat: its invitation stays as it is');
    await gone(e);
  }
}
for (const [what, first, rule, more, want] of [
  ['every two weeks, in 9 days', -5, { freq: 'biweekly' }, {}, []],
  ['every two weeks, in 4 days', -10, { freq: 'biweekly' }, {}, [4]],
  ['ended last week', -14, 'until', {}, []],
  ['called off', -11, weekly(), { status: 'cancelled' }, []],
  ['a gig only asked about', -11, weekly(), { status: 'quote', event_type: 'club' }, []],
  ['a series of gigs on one row', -11, weekly(), { event_type: 'club' }, [3]],
  ['on tonight', -7, weekly(), {}, [0]],
  ['first night in 5 days', 5, weekly(), {}, [5]],
  ['first night in 8 days', 8, weekly(), {}, []],
  ['one gig last night', -1, null, { event_type: 'club' }, []],
]) {
  const e = await series(await day(first), rule === 'until' ? weekly({ until: await day(-7) }) : rule, more);
  same(await window(e), await Promise.all(want.map(day)), `${what}: ${want.length ? 'in the window' : 'not in the window'}`);
  await gone(e);
}
{
  const e = await series(await day(-11), weekly({ skip_dates: [await day(3)] }));
  same(await window(e), [], 'the next night taken out: the one after is 10 days away, nobody is told yet');
  await gone(e);
  const f = await series(await day(2), weekly({ interval: 1, skip_dates: [await day(2)] }));
  same(await window(f), [], 'a first night still ahead, taken out: never announced');
  await gone(f);
  const g = await series('2026-01-31', { freq: 'monthly' });
  const at = (await one(`SELECT bw_event_next_day('2026-01-31', true, '{"freq":"monthly"}', current_date) AS d, bw_event_next_day('2026-01-31', true, '{"freq":"monthly"}', current_date) <= current_date + 7 AS near`));
  same((await window(g)).length, at.near ? 1 : 0, 'every month: in its last week only');
  await gone(g);
}

for (const c of JSON.parse(readFileSync(`${REPO}/supabase/tests/fixtures/next-night.json`, 'utf8')).cases) {
  same((await one(`SELECT bw_event_night_from($1::date, true, $2::jsonb, $3::date)::text AS d`, [c.first, JSON.stringify(c.rule), c.from])).d, c.next, `the next night, as the app says it: ${c.what}`);
}

// ── 3. a copy of last week ─────────────────────────────────────────────────
{
  const e = await series(await day(-11), weekly());
  const copy = (days) => q(`INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at) VALUES ($1, $2, 'phone', 'v1', now() - make_interval(days => $3))
    ON CONFLICT (event_id, user_id, device_id) DO UPDATE SET downloaded_at = excluded.downloaded_at, partial = false`, [e, LEO, days]);
  const ready = async () => (await one(`SELECT NOT partial AS r FROM live_pack_status WHERE event_id = $1`, [e])).r;
  await copy(5);
  await sweep();
  same([await ready(), (await told(e)).length], [false, 1], 'downloaded for last week’s night: not ready for the next one, and asked');
  await q(`DELETE FROM live_pack_status`);
  await copy(4);
  same(await ready() && (await sweep(), await ready()), false, 'downloaded on that night’s own day: the same');
  await q(`DELETE FROM live_pack_status`);
  await q(`DELETE FROM notifications WHERE type = 'live_pack_ready'`);
  await copy(1);
  await sweep();
  same([await ready(), (await told(e)).length], [true, 0], 'downloaded since: ready, and nobody is asked');
  // An admin's Remind, before the daily sweep has passed.
  const remind = async () => (await as(ANA, `SELECT bw_live_pack_remind($1, $2) AS y`, [e, LEO]))[0];
  same((await remind()).y, false, 'Remind, with this night’s copy on their phone: nothing to ask');
  await q(`DELETE FROM live_pack_status`);
  await copy(5);
  same([(await remind()).y, await ready()], [true, false], 'Remind, with last week’s copy: sent, and it isn’t ready any more');
  await gone(e);
  const once = await series(await day(3), null);
  await q(`INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at) VALUES ($1, $2, 'phone', 'v1', now() - interval '20 days')`, [once, LEO]);
  await sweep();
  same((await one(`SELECT NOT partial AS r FROM live_pack_status WHERE event_id = $1`, [once])).r, true, 'one that does not repeat: its copy stays ready');
  await gone(once);
}

// ── 4. a change after the first night ──────────────────────────────────────
const queued = async (e) => (await one(`SELECT count(*)::int AS n FROM live_pack_refresh_queue WHERE event_id = $1`, [e])).n;
for (const [what, first, rule, want] of [['going on', -11, weekly(), [1, true]], ['in 9 days', -5, { freq: 'biweekly' }, [0, true]], ['ended', -14, 'until', [0, false]], ['one night, long gone', -11, null, [0, false]]]) {
  const e = await series(await day(first), rule === 'until' ? weekly({ until: await day(-7) }) : rule);
  for (const [change, sql, args] of [
    ['a song added to the setlist', `INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 2)`, [SETLIST, OTHER]],
    ['a song’s words changed', `UPDATE songs SET lyrics = coalesce(lyrics, '') || 'la', updated_at = now() + interval '1 second' WHERE id = $1`, [SONG]],
  ]) {
    await q(`DELETE FROM live_pack_refresh_queue`);
    await q(`INSERT INTO live_pack_status (event_id, user_id, device_id, version) VALUES ($1, $2, 'phone', 'v1') ON CONFLICT (event_id, user_id, device_id) DO UPDATE SET partial = false, downloaded_at = now() + interval '1 second'`, [e, LEO]);
    await q(sql, args);
    same([await queued(e), (await one(`SELECT partial FROM live_pack_status WHERE event_id = $1`, [e])).partial], want, `${what}, ${change}: ${want[0] ? 'the phones are refreshed' : 'no refresh'}, the copies ${want[1] ? 'not ready' : 'as they are'}`);
  }
  await q(`DELETE FROM setlist_songs WHERE song_id = $1`, [OTHER]);
  await gone(e);
}

// ── 5. around midnight ─────────────────────────────────────────────────────
for (const [band, zone] of [[EAST, 'Pacific/Kiritimati'], [WEST, 'Etc/GMT+12']]) {
  const at = async (n) => (await one(`SELECT ((now() AT TIME ZONE $1)::date + $2::int)::text AS d`, [zone, n])).d;
  const list = id(band === EAST ? 32 : 33);
  await q(`INSERT INTO setlists (id, band_id, name, created_by) VALUES ($1, $2, 'Set', $3)`, [list, band, ANA]);
  await q(`INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 1)`, [list, SONG]);
  const tonight = await event(await at(-7), weekly(), { band_id: band, setlist_id: list });
  same(await window(tonight), [await at(0)], `${zone}: tonight’s rehearsal is tonight’s until the band’s own midnight`);
  const last = await event(await at(-8), weekly(), { band_id: band, setlist_id: list });
  same(await window(last), [await at(6)], `${zone}: last night’s is over, its next one is`);
  const single = await event(await at(0), null, { band_id: band, setlist_id: list });
  same(await window(single), [await at(0)], `${zone}: the same for tonight’s gig that does not repeat`);
  await q(`DELETE FROM events WHERE id = ANY ($1)`, [[tonight, last, single]]);
}

// ── 6. the app's nights ────────────────────────────────────────────────────
if (await one(`SELECT 1 AS y WHERE to_regprocedure('public.bw_event_nights(date, boolean, jsonb, date, date)') IS NOT NULL`)) {
  const list = async (first, rule, from, to) => (await one(`SELECT bw_event_nights($1, true, $2, $3, $4)::text[] AS n`, [first, JSON.stringify(rule), from, to])).n;
  same(await list('2027-01-31', { freq: 'monthly' }, '2027-01-01', '2027-06-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30'], 'monthly from the 31st: the last day of a shorter month, and back to the 31st');
  same(await list('2026-12-15', weekly({ interval: 3 }), '2026-12-16', '2027-02-28'), ['2027-01-05', '2027-01-26', '2027-02-16'], 'every three weeks, from the day after the first');
  same(await list('2026-10-06', weekly({ until: '2026-10-20', skip_dates: ['2026-10-13'] }), '2026-10-01', '2026-12-31'), ['2026-10-06', '2026-10-20'], 'up to its end, that day included, without the night taken out');
  same(await list('2026-10-06', weekly(), '2026-12-31', '2026-01-01'), [], 'a period the wrong way round: none');
  same((await list('2020-01-01', weekly(), '0001-01-01', '9999-01-01')).length, 400, 'a made-up period stops at 400');
}

// ── 7. at once ─────────────────────────────────────────────────────────────
{
  const people = Array.from({ length: 10 }, (_, i) => id(500 + i));
  for (const [i, u] of people.entries()) {
    await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `member${i}@example.com`]);
    await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`, [u, `Member ${i}`, `member${i}@example.com`]);
    await q(`INSERT INTO band_members (band_id, user_id, role, joined_at) VALUES ($1, $2, 'member', '2024-01-01T12:00:00Z') ON CONFLICT DO NOTHING`, [EMPTY, u]);
  }
  const many = [];
  await q(`INSERT INTO setlists (id, band_id, name, created_by) VALUES ($1, $2, 'Long set', $3)`, [id(34), EMPTY, ANA]);
  await q(`INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 1)`, [id(34), SONG]);
  for (let i = 0; i < 10; i++) {
    const e = await event(`2025-11-${String(17 + i).padStart(2, '0')}`, weekly(), { band_id: EMPTY, setlist_id: id(34) });
    many.push(e);
    for (const u of people) await says(e, u, 'confirmed');
  }
  await db.exec('ANALYZE events; ANALYZE event_members; ANALYZE band_members');
  const time = async (fn) => { const t = performance.now(); const r = await fn(); return [performance.now() - t, r]; };
  const [ms, r] = await time(() => stats(ANA, EMPTY, ['2025-11-17', '2026-11-16', '2026-11-16']));
  same(people.map((u) => r.get(u)?.rehearsals), people.map(() => 517), 'ten weekly series for a year, ten members: 517 rehearsals each');
  ok(ms < 1000, `and they come at once (${Math.round(ms)} ms)`);
  const [moved] = await time(() => q(`UPDATE events SET start_time = '19:30' WHERE id = $1`, [many[0]]));
  ok(moved < 1000, `a series moved after a year, ten yeses kept: at once (${Math.round(moved)} ms)`);
  if (hasKept) {
    // Sixty people, about a hundred nights: what the kept nights add to a new time, and to everybody's answers.
    const crowd = Array.from({ length: 60 }, (_, i) => id(6000 + i));
    await q(`INSERT INTO auth.users (id, email) SELECT u, u || '@example.com' FROM unnest($1::uuid[]) u`, [crowd]);
    await q(`INSERT INTO profiles (id, full_name, email) SELECT u, 'Crowd', u || '@example.com' FROM unnest($1::uuid[]) u ON CONFLICT (id) DO NOTHING`, [crowd]);
    await q(`INSERT INTO band_members (band_id, user_id, role, joined_at) SELECT $1, u, 'member', '2024-01-01T12:00:00Z' FROM unnest($2::uuid[]) u`, [EMPTY, crowd]);
    const big = async () => {
      const e = await event((await one(`SELECT (current_date - 704)::text AS d`)).d, weekly(), { band_id: EMPTY, start_time: '20:00', created_at: '2024-01-01T00:00:00Z' });
      await q(`INSERT INTO event_members (event_id, user_id, status) SELECT $1, u, 'confirmed' FROM unnest($2::uuid[]) u`, [e, crowd]);
      return e;
    };
    const took = async () => {
      const [e, f] = [await big(), await big()];
      const [move] = await time(() => q(`UPDATE events SET start_time = '19:00' WHERE id = $1`, [e]));
      const [answers] = await time(() => q(`UPDATE event_members SET status = 'declined' WHERE event_id = $1`, [f]));
      const kept = (await one(`SELECT count(*)::int AS n, min(cardinality(nights)) AS least FROM ${KEPT} WHERE event_id = ANY ($1)`, [[e, f]]));
      await q(`DELETE FROM events WHERE id = ANY ($1)`, [[e, f]]);
      return { move, answers, kept };
    };
    const onOff = (w) => db.exec(`ALTER TABLE events ${w} TRIGGER bw_event_0000_nights; ALTER TABLE event_members ${w} TRIGGER bw_event_member_nights`);
    await took();
    await onOff('DISABLE');
    const without = await took();
    await onOff('ENABLE');
    // The best of three: another program's load isn't its cost. Before: 2,866 and 1,200 ms.
    const withIt = await took();
    for (let i = 0; i < 2; i++) {
      const again = await took();
      for (const k of ['move', 'answers']) withIt[k] = Math.min(withIt[k], again[k]);
    }
    const ms = (n) => Math.round(n);
    ok(withIt.kept.n === 120 && withIt.kept.least >= 100, `sixty people, a hundred nights each, kept for all (${JSON.stringify(withIt.kept)})`);
    ok(withIt.move - without.move < 1500, `a new time for sixty people: ${ms(without.move)} ms without, ${ms(withIt.move)} with`);
    ok(withIt.answers - without.answers < 1500, `sixty answers at once: ${ms(without.answers)} ms without, ${ms(withIt.answers)} with`);
    await q(`DELETE FROM auth.users WHERE id = ANY ($1)`, [crowd]);
  }
  await q(`INSERT INTO push_tokens (user_id, token, platform) SELECT u, 'token-' || u, 'ios' FROM unnest($1::uuid[]) u`, [people]);
  for (const [what, fn] of [
    ['the window of every band', () => q(`SELECT * FROM bw_live_pack_window_events(NULL)`)],
    ['the refresh after a song changed', () => q(`SELECT bw_live_pack_queue(NULL, $1)`, [SONG])],
    ['the daily sweep', () => sweep()],
  ]) {
    const [took] = await time(fn);
    ok(took < 1000, `${what}, with those ten series: at once (${Math.round(took)} ms)`);
  }
  await q(`DELETE FROM events WHERE id = ANY ($1)`, [many]);
}

// ── 8. twice, the check, the rights, the undo ──────────────────────────────
const mine = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
same(schemaDiff(mine, await schemaOf(db)), [], 'run twice: the same');
for (const fn of ['bw_event_night_from(date, boolean, jsonb, date)', 'bw_event_nights(date, boolean, jsonb, date, date)', 'bw_live_pack_window_events(uuid)', 'bw_live_pack_invite_sweep(uuid)', 'bw_live_pack_night_passed(uuid)', 'bw_live_pack_downloaded()',
  'bw_nights_zone(uuid)', 'bw_nights_day(text, time, timestamptz)', 'bw_nights_rule(jsonb)', 'bw_keep_nights(public.events, uuid[], date[], date, date, date)', 'bw_trg_event_member_nights()', 'bw_trg_event_nights()', 'bw_trg_band_member_nights()']) {
  same((await one(`SELECT to_regprocedure($1) IS NULL OR has_function_privilege('authenticated', to_regprocedure($1), 'EXECUTE') OR has_function_privilege('anon', to_regprocedure($1), 'EXECUTE') AS y`, [`public.${fn}`])).y, false, `no app can call ${fn.split('(')[0]}`);
}
const rights = (m) => [...m].filter(([k]) => k.startsWith('function ')).map(([k, v]) => [k, v.slice(v.lastIndexOf('$') + 1), /search_path[^\n]*/i.exec(v)?.[0]]);
const now = new Map(rights(await schemaOf(db)).map(([k, ...r]) => [k, JSON.stringify(r)]));
same(rights(before).filter(([k, ...r]) => now.get(k) !== JSON.stringify(r)).map(([k]) => k), [], 'every function keeps its rights and its search_path');
const check = await q(readFileSync(`${REPO}/supabase/checks/339_repeat_nights.sql`, 'utf8'));
ok(check.length === 7 && check.every((r) => r.ok === true), `its check: every row true (${check.filter((r) => !r.ok).map((r) => r.what)})`);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
const works = async () => (await q(readFileSync(`${REPO}/supabase/checks/339_repeat_nights.sql`, 'utf8'))).every((r) => r.ok === true);
await db.exec(readFileSync(MIG, 'utf8'));
same([await works(), schemaDiff(mine, await schemaOf(db))], [true, []], 'undone and done again: as it was');
// 198 run again alone brings its own bodies back, Remind's too: 339 after it.
await db.exec(readFileSync(readdirSync(`${REPO}/supabase/migrations`).filter((x) => x.startsWith('198_')).map((x) => `${REPO}/supabase/migrations/${x}`)[0], 'utf8'));
same(await works(), false, '198 run again alone: the check says so');
await db.exec(readFileSync(MIG, 'utf8'));
same(await works(), true, 'and 339 after it puts it right');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
