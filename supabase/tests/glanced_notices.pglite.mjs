// Dec 27: a row looked at in the app's list gets `read_at` alone; `read` stays false. On the whole real schema:
//   1. it leaves the icon's number, the last thing one can say of it;
//   2. band files (301) and an event's change (298): the next one still takes its place, and is new: the number is back;
//   3. a song's proposal taken back (108, 327) still leaves the admin's list;
//   4. new songs (337) are written into the row still unread, with no number: the app marks that one read,
//      and the next songs come in a row of their own;
//   5. a member may write it, on their own rows only.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node glanced_notices.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

const REPO = process.argv[2];
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, MARTA, BAND, GIG] = [1, 2, 11, 41].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};
const must = async (uid, sql, args) => { const r = await as(uid, sql, args); if (r.error) throw new Error(`${sql}: ${r.error}`); return r; };
const told = (u, type) => q(`SELECT id, title, body, data, read, read_at FROM notifications WHERE user_id = $1 AND type = $2 ORDER BY created_at, id`, [u, type]);
const number = async (u) => (await q(`SELECT n FROM bw_icon_numbers($1)`, [[u]]))[0]?.n ?? 0;
const clear = () => db.exec(`DELETE FROM notifications`);
/** What the app writes on leaving the list (services/notifications.ts, "looked"). */
const look = (u, whose = u) => as(u, `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read = false AND read_at IS NULL`, [whose]);

await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON songs, events, band_files TO authenticated`);
for (const [u, n] of [[ANA, 'Ana'], [MARTA, 'Marta']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [BAND, MARTA]);
await clear();

// ── 1 and 2. Band files ─────────────────────────────────────────────────────
const file = (n, name) => q(`INSERT INTO band_files (id, band_id, name, ref, uploaded_by) VALUES ($1, $2, $3, $4, $5)`, [id(n), BAND, name, `sb://band-files/${BAND}/${n}`, ANA]);
await file(61, 'Rider.pdf');
ok((await number(MARTA)) === 1, 'a band file: 1 on the icon');
const looked = await look(MARTA);
ok(!looked.error && (await number(MARTA)) === 0, `looked at: 0 (${looked.error ?? 'ok'})`);
ok((await told(MARTA, 'band_files_added'))[0].read === false, 'and still "not read" for the server');
await file(62, 'Stage plot.pdf');
let rows = await told(MARTA, 'band_files_added');
ok(rows.length === 1 && rows[0].data.files.length === 2 && !rows[0].read_at, `another file: one row for both, new (${rows.map((r) => r.title).join(' // ')})`);
ok((await number(MARTA)) === 1, 'and the number is back');
await clear();

// ── 2. A gig's change ───────────────────────────────────────────────────────
await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, created_by) VALUES ($1, $2, 'Rooftop Session', 'gig', 'confirmed', current_date + 20, current_date + 20, '20:00', $3)`, [GIG, BAND, ANA]);
await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed') ON CONFLICT (event_id, user_id) DO UPDATE SET status = 'confirmed'`, [GIG, MARTA]);
await clear();
for (const [what, first, second] of [
  ['a time', `load_in_time = '17:00'`, `venue_name = 'Aurora Rooftop'`],
  ['the notes', `notes = 'Wear all black'`, `notes = 'Wear all white'`],
]) {
  await must(ANA, `UPDATE events SET ${first} WHERE id = $1`, [GIG]);
  const [was, ...more] = await told(MARTA, 'event_update');
  ok(!!was && !more.length, `${what} changes: one notice (${was?.title})`);
  await look(MARTA);
  ok((await number(MARTA)) === 0, 'looked at: 0');
  await must(ANA, `UPDATE events SET ${second} WHERE id = $1`, [GIG]);
  rows = await told(MARTA, 'event_update');
  ok(rows.length === 1 && rows[0].id !== was.id && rows[0].data.replaces?.includes(was.id) && !rows[0].read_at && (await number(MARTA)) === 1,
     `again: a new one in its place, with the number (${rows.map((r) => `${r.title} / ${r.body}`).join(' // ')})`);
  await clear();
}

// ── 3. A proposal taken back ────────────────────────────────────────────────
await q(`INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'Harbor Lights', 'ready', $3)`, [id(71), BAND, ANA]);
await clear();
const [sug] = await q(`INSERT INTO song_suggestions (band_id, song_id, song_title, kind, proposed, created_by) VALUES ($1, $2, 'Harbor Lights', 'note', '{"note":"Slower"}', $3) RETURNING id`, [BAND, id(71), MARTA]);
if (!(await told(ANA, 'song_suggestion')).length) await q(`INSERT INTO notifications (user_id, band_id, type, title, reference_id) VALUES ($1, $2, 'song_suggestion', 'Marta suggests a note', $3)`, [ANA, BAND, sug.id]);
await look(ANA);
ok((await told(ANA, 'song_suggestion')).length === 1 && (await number(ANA)) === 0, 'a proposal, looked at by the admin');
await must(MARTA, `SELECT bw_withdraw_song_suggestion($1)`, [sug.id]);
ok((await told(ANA, 'song_suggestion')).length === 0, 'taken back: it leaves the admin’s list');
await clear();

// ── 4. New songs ────────────────────────────────────────────────────────────
let next = 80;
const songs = async (title) => {
  await must(ANA, `INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, $3, 'learning', $4)`, [id(next++), BAND, title, ANA]);
  await q(`UPDATE song_notice_queue SET first_at = first_at - interval '3 minutes', queued_at = queued_at - interval '3 minutes'`);
  await q(`SELECT bw_song_notice_flush()`);
};
await songs('Kitchen Radio');
await look(MARTA);
await songs('Paper Boats');
rows = await told(MARTA, 'song_added');
ok(rows.length === 1 && !!rows[0].read_at && (await number(MARTA)) === 0, 'read_at alone would hide the next songs: why the app marks this one read');
await clear();
await songs('Night Bus');
// Seen with no signal, saved later: the app writes only on the row as it was seen (created_at, as the API gives it).
const save = (held) => must(MARTA, `UPDATE notifications SET read = true, read_at = now() WHERE user_id = $1 AND created_at = $2::timestamptz AND NOT read`, [MARTA, held]);
const held = async () => (await q(`SELECT to_jsonb(created_at) #>> '{}' AS at FROM notifications WHERE user_id = $1 AND type = 'song_added' ORDER BY created_at DESC LIMIT 1`, [MARTA]))[0].at;
const seenAt = await held();
await songs('Old Pier');
await save(seenAt);
rows = await told(MARTA, 'song_added');
ok(rows.length === 1 && !rows[0].read && rows[0].data.song_ids.length === 2 && (await number(MARTA)) === 1, `more joined before it was saved: still new (${rows.map((r) => r.title).join(' // ')})`);
await save(await held());
ok((await number(MARTA)) === 0, 'seen as it is now: read');
await clear();
await songs('Night Bus');
await must(MARTA, `UPDATE notifications SET read = true, read_at = now() WHERE user_id = $1`, [MARTA]);
await songs('Tin Roof');
rows = await told(MARTA, 'song_added');
ok(rows.length === 2 && (await number(MARTA)) === 1, `read: the next songs are a new row, with the number (${rows.map((r) => r.title).join(' // ')})`);

// ── 5. Whose rows ───────────────────────────────────────────────────────────
await look(ANA, MARTA);
ok((await number(MARTA)) === 1, 'nobody looks for somebody else');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
