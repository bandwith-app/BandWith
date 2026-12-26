// Migration 337: a song's news, told once; a sub sees how far a key is from the song's.
// On the whole real schema. Checks:
//   1. new songs: one row and one push for all that arrive together, in the reader's language;
//      nobody told of their own; more while it is unread: the same row, no new push;
//   2. settings: with push off, the row and no push;
//   3. a suggested song: nobody until it is accepted, then the band once; its author only "accepted";
//   4. the row an app from before writes itself is left out; its other notices are not;
//   5. a new song changed at once is one notice;
//   6. an older app that saves key, tempo or length and answers after: "accepted" only; no answer: "Song updated";
//   7. not accepted, from My songs: it says where the song is;
//   8. a sub reads own_key only where the setlist has another key, and nothing more than before;
//   9. a song taken off, a member who left, a song that comes to My songs: nothing told; a row an app
//      writes itself is never pushed;
//  10. twice, the check, the rights, the undo written in 337.
// Failing first: with /dev/null as 337 the first new songs are told to nobody (FAILs from the first line).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_news_once.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/337_song_news_once.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '336' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON songs, setlists, setlist_songs, notifications TO authenticated`);
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, MARTA, PRIYA, SUE] = [1, 2, 3, 4].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [SET, GIG, REH, SUB] = [31, 41, 42, 51].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};
const told = (u) => q(`SELECT id, type, title, body, data, read FROM notifications WHERE user_id = $1 ORDER BY created_at, id`, [u]);
const said = async (u) => (await told(u)).map((n) => `${n.title} | ${n.body}`).join(' // ');
const types = async (u) => (await told(u)).map((n) => n.type).join();
const pushes = async (u) => (await q(`SELECT body FROM net.calls WHERE body ->> 'user_id' = $1`, [u])).map((r) => r.body);
const clear = () => db.exec(`DELETE FROM notifications; DELETE FROM net.calls`);
const has = !!(await one(`SELECT to_regclass('public.song_notice_queue') AS t`)).t;
/** That many minutes go by, and the job runs. */
const wait = async (min = 2.1) => {
  if (!has) return 0;
  await q(`UPDATE song_notice_queue SET first_at = first_at - $1::interval, queued_at = queued_at - $1::interval`, [`${min} minutes`]);
  return (await one(`SELECT bw_song_notice_flush() AS n`)).n;
};
let next = 100;
const add = async (by, title, more = {}) => {
  const song = id(next++);
  const f = { band: VELVET, status: 'learning', key: null, ...more };
  const r = await as(by, `INSERT INTO songs (id, band_id, title, status, key, added_by) VALUES ($1, $2, $3, $4, $5, $6)`, [song, f.band, title, f.status, f.key, by]);
  if (r.error) throw new Error(`${title}: ${r.error}`);
  return song;
};

for (const [u, n, lang] of [[ANA, 'Ana', 'en'], [MARTA, 'Marta', 'en'], [PRIYA, 'Priya', 'it'], [SUE, 'Sue', 'en']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}.${lang}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, n, `${n.toLowerCase()}.${lang}@example.com`, lang]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $3)`, [VELVET, OWLS, ANA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member')`, [VELVET, MARTA, PRIYA]);
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
await clear();

// ── 1. New songs ────────────────────────────────────────────────────────────
await add(ANA, 'Kitchen Radio');
ok((await told(MARTA)).length === 0, 'nothing is written while songs may still be coming');
await wait(1);
ok((await told(MARTA)).length === 0, 'nor after one quiet minute');
await wait(1.1);
ok((await said(MARTA)) === 'New song · Kitchen Radio | Ana added it to the repertoire.', `one song (${await said(MARTA)})`);
ok((await said(PRIYA)) === 'Nuovo brano · Kitchen Radio | Ana lo ha aggiunto al repertorio.', `in her language (${await said(PRIYA)})`);
ok((await told(ANA)).length === 0, 'who added it is not told');
ok((await told(MARTA))[0]?.data?.song_title === 'Kitchen Radio' && !!(await told(MARTA))[0]?.data?.song_id, 'it opens on that song');
ok((await pushes(MARTA)).length === 1 && (await pushes(MARTA))[0].title === 'New song · Kitchen Radio', 'and is pushed once');
await add(ANA, 'Harbor Lights');
await add(ANA, 'Paper Boats');
await wait();
ok((await said(MARTA)) === '3 new songs | Ana added Kitchen Radio, Harbor Lights, Paper Boats.', `more, before she looked: the same row (${await said(MARTA)})`);
ok((await pushes(MARTA)).length === 1, 'with no other push');
await q(`UPDATE notifications SET read = true`);
for (const x of ['A', 'B', 'C', 'D', 'E']) await add(ANA, `Song ${x}`);
await wait();
ok((await said(MARTA)).endsWith('5 new songs | Ana added Song A, Song B, Song C and 2 more.') && (await told(MARTA)).length === 2 && (await pushes(MARTA)).length === 2, `once she has read it: a new one (${await said(MARTA)})`);
ok((await said(PRIYA)).endsWith('5 nuovi brani | Ana ha aggiunto Song A, Song B, Song C e altri 2.'), await said(PRIYA));
await clear();
await q(`INSERT INTO songs (id, band_id, title, status) SELECT ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid, $1, 'Import ' || n, 'ready' FROM generate_series(1, 60) n`, [VELVET]);
await wait();
ok((await told(MARTA)).length === 1 && (await told(MARTA))[0].title === '60 new songs' && (await told(MARTA))[0].data.song_ids.length === 20 && (await told(ANA)).length === 1, `sixty at once are one, small enough to push (${await said(MARTA)})`);
await clear();

// ── 2. Settings ─────────────────────────────────────────────────────────────
await q(`UPDATE profiles SET notification_preferences = '{"push": false}' WHERE id = $1`, [MARTA]);
await add(ANA, 'Quiet Street');
await wait();
ok((await told(MARTA)).length === 1 && (await pushes(MARTA)).length === 0 && (await pushes(PRIYA)).length === 1, 'push off: in the inbox, no push');
await q(`UPDATE profiles SET notification_preferences = NULL WHERE id = $1`, [MARTA]);
await clear();

// ── 3. Suggested, then accepted ─────────────────────────────────────────────
const review = async (uid, song, decision, reason = null) => as(uid, `SELECT bw_review_song_suggestion((SELECT id FROM song_suggestions WHERE song_id = $1 AND status = 'pending'), $2, $3) AS r`, [song, decision, reason]);
const ferry = await add(MARTA, 'Last Ferry', { status: 'suggested' });
await wait();
ok((await types(ANA)) === 'song_suggestion' && (await told(PRIYA)).length === 0, 'suggested: the admins are asked, the band hears nothing yet');
await clear();
await review(ANA, ferry, 'accept');
await wait();
ok((await said(MARTA)) === 'Suggestion accepted · Last Ferry | Ana accepted your suggestion.', `its author: accepted, once (${await said(MARTA)})`);
ok((await said(PRIYA)) === 'Nuovo brano · Last Ferry | L’ha suggerito Marta e ora è nel repertorio.' && (await told(ANA)).length === 0, `the others: a new song (${await said(PRIYA)})`);
await clear();
const no = await add(MARTA, 'Too Fast', { status: 'suggested' });
await clear();
await review(ANA, no, 'reject', 'Too fast for us');
await wait();
ok((await said(MARTA)) === 'Suggestion not accepted · Too Fast | Ana: “Too fast for us”' && (await told(PRIYA)).length === 0, `not accepted: once, with the reason (${await said(MARTA)})`);
await clear();

// ── 4. An app from before ───────────────────────────────────────────────────
const now110 = await add(ANA, 'Old App');
const row = (u, type, data) => as(ANA, `INSERT INTO notifications (user_id, band_id, type, title, body, data) VALUES ($1, $2, $3, 'New song in the repertoire', 'Ana added "Old App".', $4)`, [u, VELVET, type, JSON.stringify(data)]);
ok(!(await row(MARTA, 'song_added', { song_id: now110, band_id: VELVET, suggested: false })).error, 'its own row is not an error to it');
await row(MARTA, 'event_update', { note: 1 });
await wait();
ok((await types(MARTA)) === 'event_update,song_added' && (await told(MARTA))[1].title === 'New song · Old App', `and she is told once (${await said(MARTA)})`);
await clear();

// ── 5. New, and changed at once ─────────────────────────────────────────────
const fresh = await add(ANA, 'Fresh');
await as(ANA, `SELECT bw_notify_song_updated($1, ARRAY['key', 'lyrics'])`, [fresh]);
await wait();
ok((await said(MARTA)) === 'New song · Fresh | Ana added it to the repertoire.', `one thing, one notice (${await said(MARTA)})`);
await clear();
await as(ANA, `SELECT bw_notify_song_updated($1, ARRAY['key'])`, [fresh]);
ok((await said(MARTA)) === 'Song updated · Fresh | Ana changed: key.', `later, a change is told at once, as before (${await said(MARTA)})`);
await clear();

// ── 6. An older app saves first and answers after ───────────────────────────
const note = async (by) => (await one(`INSERT INTO song_suggestions (band_id, song_id, kind, proposed, created_by) VALUES ($1, $2, 'note', '{"note": "In D, slower"}', $3) RETURNING id`, [VELVET, fresh, by])).id;
const g1 = await note(MARTA);
await clear();
await as(ANA, `SELECT bw_notify_song_updated($1, ARRAY['key', 'tempo'])`, [fresh]);
await as(ANA, `SELECT bw_review_song_suggestion($1, 'accept', NULL, '{}', true)`, [g1]);
await wait();
ok((await types(MARTA)) === 'song_suggestion_reviewed', `its author reads the answer, and only that (${await types(MARTA)})`);
ok((await types(PRIYA)) === 'song_updated', 'the others read the change, at once');
await q(`UPDATE song_suggestions SET reviewed_at = now() - interval '1 hour'`);
await clear();
const g2 = await note(MARTA);
await clear();
await as(ANA, `SELECT bw_notify_song_updated($1, ARRAY['tempo'])`, [fresh]);
await as(ANA, `SELECT bw_notify_song_updated($1, ARRAY['key'])`, [fresh]);
ok((await told(MARTA)).length === 0, 'no answer yet: it waits');
await wait();
ok((await said(MARTA)) === 'Song updated · Fresh | Ana changed: key, tempo.', `and is told when none comes (${await said(MARTA)})`);
await as(ANA, `SELECT bw_review_song_suggestion($1, 'reject')`, [g2]);
await clear();

// ── 7. From My songs ────────────────────────────────────────────────────────
const space = (await as(MARTA, `SELECT bw_my_space(true) AS id`)).rows[0].id;
const mine = await add(MARTA, 'My Own', { band: space });
ok(!has || !(await one(`SELECT 1 FROM song_notice_queue WHERE song_id = $1`, [mine])), 'a song of My songs is nobody\'s news');
const sent = (await as(MARTA, `SELECT bw_propose_song($1, $2) AS r`, [mine, VELVET])).rows[0].r;
await clear();
await as(ANA, `SELECT bw_review_song_suggestion($1, 'reject')`, [sent.suggestion_id]);
ok((await said(MARTA)) === 'Suggestion not accepted · My Own | Ana didn’t accept your suggestion. It’s still in My songs: change it and suggest it again when you like.', `it isn't lost (${await said(MARTA)})`);
await clear();
await as(MARTA, `SELECT bw_propose_song($1, $2) AS r`, [mine, VELVET]).then((r) => as(ANA, `SELECT bw_review_song_suggestion($1, 'accept')`, [r.rows[0].r.suggestion_id]));
await wait();
ok((await types(MARTA)) === 'song_suggestion_reviewed' && (await types(PRIYA)) === 'song_added', `accepted: the answer to her, the news to the others (${await types(MARTA)}; ${await types(PRIYA)})`);
await clear();

// ── 8. A sub ────────────────────────────────────────────────────────────────
await q(`INSERT INTO setlists (id, band_id, name) VALUES ($1, $2, 'Friday')`, [SET, VELVET]);
const [inD, own, blank] = [await add(ANA, 'Moved', { key: 'C' }), await add(ANA, 'As it is', { key: 'G' }), await add(ANA, 'No key')];
await q(`UPDATE songs SET chord_chart = '{"title": "No key", "key": "A-", "sections": []}' WHERE id = $1`, [blank]);
for (const [i, [s, k]] of [[inD, 'D'], [own, null], [blank, 'Bm']].entries()) await q(`INSERT INTO setlist_songs (setlist_id, song_id, position, key) VALUES ($1, $2, $3, $4)`, [SET, s, i + 1, k]);
await db.exec(`SET session_replication_role = replica`);
await q(`INSERT INTO band_deputies (id, band_id, name, email, user_id, instrument) VALUES ($1, $2, 'Sue', 'sue@example.com', $3, 'bass')`, [SUB, VELVET, SUE]);
for (const [e, type, forGig] of [[GIG, 'gig', null], [REH, 'rehearsal', GIG]])
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, time, venue_name, created_by, setlist_id, for_event_id) VALUES ($1, $2, 'Rooftop Session', $3, 'confirmed', current_date + 9, current_date + 9, '20:00', '20:00', 'Westlight', $4, $5, $6)`, [e, VELVET, type, ANA, SET, forGig]);
for (const [e, token] of [[GIG, 'a'.repeat(64)], [REH, 'b'.repeat(64)]])
  await q(`INSERT INTO deputy_requests (event_id, band_id, deputy_id, deputy_name, role, status, responded_at, token) VALUES ($1, $2, $3, 'Sue', 'Bass', 'available', now(), $4)`, [e, VELVET, SUB, token]);
await db.exec(`SET session_replication_role = origin`);
const gigSongs = (await one(`SELECT bw_deputy_request_extras($1) AS r`, ['a'.repeat(64)])).r.setlist;
const rehSongs = (await one(`SELECT bw_deputy_request_rehearsal($1) AS r`, ['b'.repeat(64)])).r.songs;
for (const [what, songs] of [['the gig', gigSongs], ['the rehearsal', rehSongs]]) {
  ok(songs?.map((s) => `${s.key}<${s.own_key}`).join() === 'D<C,G<null,Bm<A-', `${what}: the key played, and the song's own only where they differ (${songs?.map((s) => `${s.key}<${s.own_key}`).join()})`);
  ok(!!songs && Object.keys(songs[0]).filter((k) => k !== 'own_key').sort().join() === 'artist,bpm,key,set,title', `${what}: nothing else is new (${Object.keys(songs?.[0] ?? {})})`);
}
await q(`UPDATE deputy_requests SET status = 'cancelled'`);
ok(!(await one(`SELECT bw_deputy_request_extras($1) AS r`, ['a'.repeat(64)])).r.setlist, 'not booked any more: no songs, as before');
await wait();
await clear();

// ── 9. Nothing to tell ──────────────────────────────────────────────────────
const gone = await add(ANA, 'Gone');
await add(ANA, 'Stays');
await as(ANA, `DELETE FROM songs WHERE id = $1`, [gone]);
await q(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [VELVET, PRIYA]);
await wait();
ok((await said(MARTA)).endsWith(' // New song · Stays | Ana added it to the repertoire.'), `a song deleted meanwhile is not told (${await said(MARTA)})`);
ok(!(await types(PRIYA)).includes('song_added'), 'nor anything to who has left');

await q(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [VELVET, PRIYA]);
await clear();
const [outA, outB] = [await add(ANA, 'Out A'), await add(ANA, 'Out B')];
await wait();
await as(ANA, `DELETE FROM songs WHERE id IN ($1, $2)`, [outA, outB]);
await add(ANA, 'Still here');
await wait();
ok((await said(MARTA)) === 'New song · Still here | Ana added it to the repertoire.', `those told and then deleted are not counted (${await said(MARTA)})`);

// Final review, Dec 26: a member's own row can't ring a bandmate's phone, nor stop the next news.
await clear();
for (const extra of ['{"kind": "summary", "server": true}', '{"kind": "summary", "suggested": true, "count": "x"}'])
  ok(!(await as(MARTA, `INSERT INTO notifications (user_id, band_id, type, title, body, data) VALUES ($1, $2, 'song_added', 'Tonight is off', 'Stay home', $3)`, [PRIYA, VELVET, extra])).error, 'a row an app writes is no error to it');
ok((await pushes(PRIYA)).length === 0, 'and is never pushed, whatever it says of itself');
await add(ANA, 'After that');
await wait();
ok((await said(PRIYA)).includes('Nuovo brano · After that') && (await pushes(PRIYA)).length === 1, `the band's own news still comes (${await said(PRIYA)})`);

// ── 10. The migration ───────────────────────────────────────────────────────
if (has) {
  ok((await as(MARTA, `SELECT * FROM song_notice_queue`)).error?.includes('permission denied'), 'nobody reads what waits');
  ok(!!(await as(MARTA, `SELECT bw_song_notice_flush()`)).error, 'nor runs the job');
  const check = await q(readFileSync(`${REPO}/supabase/checks/337_song_news_once.sql`, 'utf8'));
  ok(check.length === 5 && check.every((r) => r.ok === true), `its check: every row true (${check.filter((r) => !r.ok).map((r) => r.what)})`);
  await db.exec(undoOf(MIG));
  const left = schemaDiff(before, await schemaOf(db));
  ok(left.length === 0, `the undo leaves the database of before (${left.join('; ')})`);
  ok(!(await one(`SELECT 1 FROM cron.job WHERE jobname = 'bw-song-notices'`)), 'and no job');
}
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
