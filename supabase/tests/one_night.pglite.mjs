// Migration 355: "I can't" on one date of a repeating rehearsal. On the whole real schema, with production's rights and no
// more. Failing first: with /dev/null as 355 there is nothing to answer one night with, and the checks fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node one_night.pglite.mjs <repo>
//   node one_night.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { readFileSync } from 'node:fs';

const real = Date.now.bind(Date);
let shift = 0;
Date.now = () => real() + shift;
const clock = (iso) => { shift = Date.parse(iso) - real(); };
clock('2026-12-28T17:00:00Z'); // Monday noon in New York

const { PGlite } = await import('@electric-sql/pglite');
const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
const { uuid_ossp } = await import('@electric-sql/pglite/contrib/uuid_ossp');
const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/355_one_night.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; ok(a === b, a === b ? msg : `${msg}: ${a}, not ${b}`); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, SAM, LEO, MIA, JO, OUT, BAND, OTHER] = [1, 2, 3, 4, 5, 8, 90, 91].map(id);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '354' });
// Production's rights, no more: an app writes the rows its rules let it.
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT INSERT, UPDATE, DELETE ON events, event_members TO authenticated`);
const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
const applied = await schemaOf(db);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const as = async (uid, sql, args = [], role = 'authenticated') => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return [{ error: e.message }];
  }
};
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
for (const [u, name, lang] of [[ANA, 'Ana', 'en'], [SAM, 'Sam', 'it'], [LEO, 'Leo', 'en'], [MIA, 'Mia', 'en'], [JO, 'Jo', 'de'], [OUT, 'Out', 'en']]) {
  const mail = `${name.toLowerCase()}.mail@example.com`;
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, mail]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, name, mail, lang]);
}
for (const [b, name] of [[BAND, 'Velvet Static'], [OTHER, 'Harbor Lights']]) {
  await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, $2, $3)`, [b, name, ANA]);
  await q(`UPDATE bands SET time_zone = 'America/New_York' WHERE id = $1`, [b]);
}
for (const u of [ANA, SAM, LEO, MIA, JO]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, u === ANA || u === SAM ? 'admin' : 'member']);
await q(`UPDATE band_members SET joined_at = '2026-01-01T12:00:00Z'`);

const clear = () => db.exec('DELETE FROM notifications; DELETE FROM net.calls; DELETE FROM bw_event_reminders_sent; DELETE FROM answer_reminders');
let n = 100;
/** Tuesdays at 7 PM from September 1, as the app saves it. */
const tuesdays = async (lineup, over = {}, rule = { frequency: 'weekly', interval: 1 }) => {
  const e = id(n++);
  const f = { band_id: BAND, title: 'Tuesdays', event_type: 'rehearsal', status: 'confirmed', created_by: ANA, venue_name: 'Studio B', event_date: '2026-09-01', date: '2026-09-01', start_time: '19:00', end_time: '22:00', is_recurring: true, recurrence_rule: JSON.stringify(rule), created_at: '2026-08-01T12:00:00Z', ...over };
  const cols = Object.keys(f);
  await q(`INSERT INTO events (id, ${cols.join(', ')}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')})`, [e, ...cols.map((c) => f[c])]);
  for (const [u, s] of Object.entries(lineup)) await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, $3)`, [e, u, s]);
  await clear();
  return e;
};
const answer = async (u, e, night, a, more = {}) => {
  const r = (await as(u, `SELECT bw_answer_night(p_event => $1, p_night => $2, p_answer => $3, p_start => $4, p_said_at => $5, p_series => $6, p_user => $7) AS r`,
    [e, night, a, more.start ?? '19:00', more.at ?? null, more.series ? JSON.stringify(more.series) : null, more.user ?? null]))[0];
  return r.error ?? r.r.result;
};
const cant = async (e, night) => (await q(`SELECT em.user_id FROM event_members em WHERE em.event_id = $1 AND bw_cant_on($1, em.user_id, $2) ORDER BY 1`, [e, night]).catch(() => [])).map((r) => r.user_id);
const status = async (e, u) => (await q(`SELECT status FROM event_members WHERE event_id = $1 AND user_id = $2`, [e, u]))[0]?.status ?? null;
const told = async () => q(`SELECT user_id, type, title, body, data FROM notifications ORDER BY user_id, created_at`);
const remindedOn = async (e, day) => { await clear(); await q(`SELECT bw_event_remind($1, $2)`, [e, day]); return (await told()).map((x) => x.user_id); };
const [T, T2] = ['2027-01-05', '2027-01-12'];

if (!(await q(`SELECT to_regprocedure('public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid)') AS f`))[0].f) {
  const e = await tuesdays({ [LEO]: 'confirmed' });
  ok(false, 'a member can say no to one date');
  await as(LEO, `UPDATE event_members SET status = 'declined' WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
  same(await remindedOn(e, T2), [LEO], 'and is still told about the next one');
  console.log(`${fails} FAILED`);
  process.exit(1);
}

// ── one date, still in for the others ───────────────────────────────────────
{
  const e = await tuesdays({ [ANA]: 'confirmed', [SAM]: 'confirmed', [LEO]: 'confirmed', [MIA]: 'pending', [JO]: 'confirmed' });
  same(await answer(LEO, e, T, 'declined'), 'saved', 'Leo can\'t on January 5');
  same([await status(e, LEO), await cant(e, T), await cant(e, T2)], ['confirmed', [LEO], []], 'he is still in, and only that night is without him');
  const news = await told();
  same(news.map((x) => [x.user_id, x.type, x.title, x.body]), [
    [ANA, 'member_dropped_out', 'Leo can’t make Tue, Jan 5', 'Tuesdays: only this date. Leo is in for the others.'],
    [SAM, 'member_dropped_out', 'Leo non ci sarà mar 5 gen', 'Tuesdays: solo questa data. Alle altre Leo c’è.'],
  ], 'each leader hears it once, with that day, in their language');
  same([news[0].data.event_id, news[0].data.event_date, news[0].data.kind], [e, T, 'one_night'], 'and it opens that date');
  ok((await q(`SELECT count(*)::int AS c FROM net.calls`))[0].c === 2, 'on their phones too');
  same([await answer(LEO, e, T, 'declined'), (await told()).length], ['unchanged', 2], 'sent again: nobody hears it twice');

  same((await as(MIA, `SELECT user_id, night::text, answer FROM event_night_answers`)), [{ user_id: LEO, night: T, answer: 'declined' }], 'the band reads who can\'t on which night');
  same((await as(OUT, `SELECT * FROM event_night_answers`)).length, 0, 'somebody outside it reads nothing');
  ok(/permission denied/.test((await as(null, `SELECT * FROM event_night_answers`, [], 'anon'))[0]?.error ?? ''), 'nor somebody signed out');
  for (const [w, sql] of [['add', `INSERT INTO event_night_answers (event_id, user_id, night, answer) VALUES ('${e}', '${LEO}', '${T2}', 'declined')`], ['change', `UPDATE event_night_answers SET answer = 'confirmed'`], ['delete', `DELETE FROM event_night_answers`]]) {
    ok(/permission denied/.test((await as(LEO, sql))[0]?.error ?? ''), `nobody can ${w} one by hand, their own either`);
  }
  ok(/permission denied/.test((await as(null, `SELECT bw_answer_night('${e}', '${T}', 'declined')`, [], 'anon'))[0]?.error ?? ''), 'signed out nobody can answer');
  same([await answer(OUT, e, T, 'declined'), await answer(LEO, e, T, 'declined', { user: MIA })], ['not_on_event', 'other_user'], 'nor somebody not on it, nor for somebody else');

  same(await remindedOn(e, T), [ANA, SAM, MIA, JO], 'the day before January 5: everybody but Leo');
  same(await remindedOn(e, T2), [ANA, SAM, LEO, MIA, JO], 'and before January 12 Leo too');

  // Not answered yet: "only this date" is a yes to the others.
  await clear();
  const series = { repeats: true, anchor: '2026-09-01', rule: { frequency: 'weekly', interval: 1 } };
  same(await answer(MIA, e, T, 'declined', { series }), 'saved', 'Mia hadn\'t answered: "Only January 5"');
  same([await status(e, MIA), await cant(e, T), (await told()).filter((x) => x.user_id === ANA).length], ['confirmed', [LEO, MIA], 1], 'she is in for the others, and the leader gets one notice');

  // Another date taken out after he opened the app: his yes to the others was for a series that isn't this one. His no to
  // the night is kept, and nobody is told he is in for the rest.
  const cut = await tuesdays({ [ANA]: 'confirmed', [SAM]: 'confirmed', [LEO]: 'pending' }, {}, { frequency: 'weekly', interval: 1, skip_dates: ['2027-01-19'] });
  const late = (await as(LEO, `SELECT bw_answer_night(p_event => $1, p_night => $2, p_answer => 'declined', p_start => '19:00', p_series => $3) AS r`, [cut, T, JSON.stringify(series)]))[0].r;
  same([late.result, late.series_open, await status(cut, LEO), await cant(cut, T)], ['saved', true, 'pending', [LEO]], 'the series changed since he saw it: his no is kept, and he is still asked about the others');
  same((await told()).map((x) => [x.user_id, x.title, x.body]), [
    [ANA, 'Leo can’t make Tue, Jan 5', 'Tuesdays: only this date. Leo hasn’t answered for the others yet.'],
    [SAM, 'Leo non ci sarà mar 5 gen', 'Tuesdays: solo questa data. Per le altre Leo non ha ancora risposto.'],
  ], 'the leaders read that, not that he is in');
  await clear();
  same([await answer(LEO, cut, T, 'confirmed'), (await told()).filter((x) => x.user_id === ANA).map((x) => x.body)], ['saved', ['Tuesdays: Leo hasn’t answered for the other dates yet.']], 'taken back: the same');

  // Taken back.
  await clear();
  same(await answer(LEO, e, T, 'confirmed'), 'saved', 'Leo can after all');
  same([(await told()).map((x) => [x.user_id, x.type, x.title]), await cant(e, T)], [[[ANA, 'event_confirmed', 'Leo can make Tue, Jan 5 after all'], [SAM, 'event_confirmed', 'Leo ci sarà anche mar 5 gen']], [MIA]], 'the leaders hear that too, and he counts again');
  same(await answer(LEO, e, T, 'declined', { at: '2026-12-28T10:00:00Z' }), 'stale', 'a no kept on another phone from before that: refused');
  same(await cant(e, T), [MIA], 'and nothing changes');

  // Refused.
  same([await answer(LEO, e, '2027-01-06', 'declined'), await answer(LEO, e, T, 'declined', { start: '20:00' }), await answer(LEO, e, '2026-12-22', 'declined')], ['moved', 'moved', 'past'], 'not a Wednesday, not another time than the one on screen, not a night gone by');
  const gig = await tuesdays({ [LEO]: 'confirmed' }, { is_recurring: false, recurrence_rule: null, event_date: T, date: T });
  same(await answer(LEO, gig, T, 'declined'), 'moved', 'one that doesn\'t repeat has one answer');
  await q(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [e]);
  same(await answer(LEO, e, T, 'declined'), 'cancelled', 'nor one called off');
}

// ── Remind, free days, the setlist offline ──────────────────────────────────
{
  await q(`DELETE FROM events`);
  const e = await tuesdays({ [ANA]: 'confirmed', [LEO]: 'pending', [MIA]: 'pending' });
  const next = '2026-12-29';
  await q(`INSERT INTO event_night_answers (event_id, user_id, night, answer, start_time) VALUES ($1, $2, $3, 'declined', '19:00')`, [e, LEO, next]);
  same((await as(ANA, `SELECT bw_remind_unanswered('event', $1) AS r`, [e]))[0].r.sent, [MIA], 'Remind: not who said they can\'t come tomorrow');
  const first = await tuesdays({ [LEO]: 'confirmed', [MIA]: 'confirmed' }, { event_date: T, date: T });
  const free = async () => (await as(ANA, `SELECT free_count FROM bw_band_free_slots($1, $2, $2)`, [BAND, T]))[0].free_count;
  const was = await free();
  await answer(LEO, first, T, 'declined');
  same(await free(), was + 1, 'Who\'s free that day: Leo is');
  const set = id(700);
  await q(`INSERT INTO setlists (id, band_id, name, created_by) VALUES ($1, $2, 'Set', $3)`, [set, BAND, ANA]);
  await q(`INSERT INTO songs (id, band_id, title) VALUES ($1, $2, 'One')`, [id(701), BAND]);
  await q(`INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 1)`, [set, id(701)]);
  for (const u of [LEO, MIA]) await q(`INSERT INTO push_tokens (user_id, token, platform) VALUES ($1, $2, 'ios')`, [u, `t-${u}`]);
  const pack = await tuesdays({ [LEO]: 'confirmed', [MIA]: 'confirmed' });
  await answer(LEO, pack, next, 'declined');
  await q(`UPDATE events SET setlist_id = $2 WHERE id = $1`, [pack, set]);
  await clear();
  await q(`SELECT bw_live_pack_invite_sweep($1)`, [pack]);
  same((await told()).filter((x) => x.type === 'live_pack_ready').map((x) => x.user_id), [MIA], 'the setlist for tomorrow is offered to who comes');
  same((await as(ANA, `SELECT bw_live_pack_remind($1, $2) AS r`, [pack, LEO]))[0].r, false, 'and nobody is chased for it who doesn\'t');
  await q(`UPDATE profiles SET live_pack_auto = true WHERE id = ANY ($1)`, [[LEO, MIA]]);
  same((await q(`SELECT bw_live_pack_refresh_targets($1) AS r`, [pack]))[0].r, [MIA], 'nor does it download by itself on their phone');
}

// ── the phone's calendar ────────────────────────────────────────────────────
{
  await q(`DELETE FROM events`);
  const e = await tuesdays({ [LEO]: 'confirmed', [MIA]: 'confirmed' }, {}, { frequency: 'weekly', interval: 1, skip_dates: ['2026-10-06'] });
  await q(`INSERT INTO calendar_feeds (user_id, token) VALUES ($1, repeat('a', 64)), ($2, repeat('b', 64))`, [LEO, MIA]);
  const feed = async (t) => (await q(`SELECT bw_member_calendar_feed(repeat($1, 64)) AS f`, [t]))[0].f.events[0];
  const was = await feed('a');
  clock('2026-12-28T18:00:00Z');
  await answer(LEO, e, T, 'declined');
  const now = await feed('a');
  same(now.recurrence.skip_dates, ['2026-10-06', T], 'Leo\'s calendar: every Tuesday but that one');
  ok(new Date(now.updated_at) > new Date(was.updated_at), 'and it takes the change');
  same((await feed('b')).recurrence.skip_dates, ['2026-10-06'], 'Mia\'s is as it was');
  same((await q(`SELECT bw_member_calendar_event($1, $2) -> 'recurrence' -> 'skip_dates' AS s`, [LEO, e]))[0].s, ['2026-10-06', T], '"Add to calendar" too');
  await answer(LEO, e, T, 'confirmed');
  same((await feed('a')).recurrence.skip_dates, ['2026-10-06'], 'taken back: it is there again');
}

// ── member numbers ──────────────────────────────────────────────────────────
{
  await q(`DELETE FROM events`);
  const e = await tuesdays({ [LEO]: 'confirmed', [MIA]: 'confirmed' }, { event_date: '2026-12-01', date: '2026-12-01' });
  const nights = async (today) => Object.fromEntries((await as(ANA, `SELECT user_id, rehearsals FROM bw_member_stats($1, '2026-12-01', '2027-12-31', $2)`, [BAND, today])).map((r) => [r.user_id, r.rehearsals]));
  await answer(LEO, e, '2026-12-29', 'declined');
  let r = await nights('2027-01-20');
  same([r[LEO], r[MIA]], [7, 8], 'eight Tuesdays gone by: Leo was at seven');
  clock('2027-01-20T17:00:00Z');
  await as(LEO, `UPDATE event_members SET status = 'declined' WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
  r = await nights('2027-02-20');
  same(r[LEO], 7, 'he leaves the series: still seven, not eight');
  same((await q(`SELECT night::text FROM event_night_answers`)).map((x) => x.night), ['2026-12-29'], 'the night gone by is remembered');
  clock('2026-12-28T17:00:00Z');
}

// ── "Only this date", the series changed, ended, left ───────────────────────
{
  const e = await tuesdays({ [ANA]: 'confirmed', [LEO]: 'confirmed', [MIA]: 'confirmed' });
  await answer(LEO, e, T, 'declined');
  const move = async (to, fields = {}) => (await as(ANA, `SELECT bw_move_rehearsal_date($1, $2, $3, $4) AS r`, [e, T, to, JSON.stringify(fields)]))[0].r?.event_id;
  const one = await move(T, { venue_name: 'Studio C' });
  same([await status(one, LEO), await status(one, MIA)], ['declined', 'confirmed'], 'only this date, same day and time, another place: Leo still can\'t');
  same([await cant(e, T2), await status(e, LEO)], [[], 'confirmed'], 'and the series has him');
  await as(ANA, `SELECT bw_restore_rehearsal_date($1, $2)`, [e, T]);
  same(await cant(e, T), [LEO], 'the date put back: his no is still for it');
  await clear();
  const two = await move('2027-01-06');
  same([await status(two, LEO), (await told()).filter((x) => x.user_id === LEO).map((x) => x.type)], ['pending', ['event_invite']], 'moved to Wednesday: he is asked about Wednesday');

  await answer(LEO, e, T2, 'declined');
  await q(`UPDATE events SET start_time = '20:00' WHERE id = $1`, [e]);
  same([await cant(e, T2), await status(e, LEO)], [[], 'pending'], 'an hour later every week: everybody is asked again, the no was for 7 PM');
  await as(LEO, `UPDATE event_members SET status = 'confirmed' WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
  same(await answer(LEO, e, T2, 'declined', { start: '20:00' }), 'saved', 'and he can say it again for 8 PM');
  await as(LEO, `UPDATE event_members SET status = 'declined' WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
  await as(LEO, `UPDATE event_members SET status = 'confirmed' WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
  same(await cant(e, T2), [], 'no to all of it, then yes: yes to all of it (as an app from before answers)');

  await answer(MIA, e, T2, 'declined', { start: '20:00' });
  await q(`UPDATE events SET recurrence_rule = recurrence_rule || '{"until": "2027-01-05"}' WHERE id = $1`, [e]);
  same(await answer(MIA, e, T2, 'confirmed', { start: '20:00' }), 'moved', 'ended before it: nothing to answer');
  await q(`DELETE FROM event_members WHERE event_id = $1 AND user_id = $2`, [e, MIA]);
  same((await q(`SELECT 1 FROM event_night_answers WHERE user_id = $1 AND event_id = $2`, [MIA, e])).length, 0, 'taken off the lineup: gone with her');

  const last = await tuesdays({ [LEO]: 'confirmed', [MIA]: 'confirmed' }, { event_date: T, date: T });
  await answer(LEO, last, T, 'declined');
  await q(`UPDATE events SET is_recurring = false, recurrence_rule = NULL WHERE id = $1`, [last]);
  same([await status(last, LEO), await status(last, MIA)], ['declined', 'confirmed'], 'the repeat turned off: his no is his answer to the one date left');

  const left = await tuesdays({ [LEO]: 'confirmed', [MIA]: 'confirmed' });
  await answer(LEO, left, T, 'declined');
  await q(`UPDATE band_members SET is_active = false, left_at = now() WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
  same((await q(`SELECT 1 FROM event_night_answers WHERE user_id = $1 AND event_id = $2`, [LEO, left])).length, 0, 'out of the band: gone');
  await q(`DELETE FROM events WHERE id = $1`, [e]);
}

// ── an answer for all the dates, in every language ──────────────────────────
{
  await clear();
  await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin') ON CONFLICT DO NOTHING`, [OTHER, SAM]);
  const e = await tuesdays({ [MIA]: 'declined' });
  await as(MIA, `INSERT INTO notifications (user_id, band_id, type, title, body, data, read) VALUES ($1, $2, 'member_dropped_out', 'Mia can''t make Tuesdays', 'x', $3, false)`,
    [SAM, BAND, JSON.stringify({ event_id: e, event_title: 'Tuesdays', member_name: 'Mia', response: 'declined', all_dates: true })]);
  ok((await told())[0]?.body.endsWith('Si ripete: vale per tutte le sue date.'), `said in Italian too (${(await told())[0]?.body})`);
  await clear();
  await as(MIA, `INSERT INTO notifications (user_id, band_id, type, title, body, data, read) VALUES ($1, $2, 'member_dropped_out', 'Mia can''t make Tuesdays', 'x', $3, false)`,
    [SAM, BAND, JSON.stringify({ event_id: e, event_title: 'Tuesdays', member_name: 'Mia', response: 'declined', all_dates: true, note: 'New job' })]);
  ok((await told())[0]?.body.endsWith('Si ripete: vale per tutte le sue date.\n“New job”'), `and before her note (${(await told())[0]?.body})`);
}

// ── it stays, it goes ───────────────────────────────────────────────────────
for (const c of ['339_repeat_nights', '341_notice_next_night', '350_answers_reminded_and_kept', '351_notices_that_reach', '354_calendar_answer_needed', '355_one_night']) {
  const rows = (await db.exec(readFileSync(`${REPO}/supabase/checks/${c}.sql`, 'utf8'))).at(-1).rows;
  same(rows.filter((r) => !r.ok).map((r) => r.what ?? r), [], `check ${c}: all ${rows.length} true`);
}
const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
same(schemaDiff(applied, await schemaOf(db)), [], 'run again: nothing changes');
await db.exec(undoOf(MIG));
same(schemaDiff(before, await schemaOf(db)), [], 'undone: as it was before');
await db.exec(undoOf(MIG));
await db.exec(sql);
same(schemaDiff(applied, await schemaOf(db)), [], 'and on again');
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
