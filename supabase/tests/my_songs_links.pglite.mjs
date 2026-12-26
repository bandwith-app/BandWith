// Migration 326: a band's songs and setlists brought to My songs, and what each side changed.
// On the whole real schema. Checks:
//   1. a song brought: what travels, what stays (the band's files, who else sings, others' notes);
//   2. twice, by two rows with one name, one I already have: never a second copy, nothing of mine
//      written over; a song that waits for an answer is not brought;
//   3. a setlist with its order, its sets and its notes; twice: the same one;
//   4. where a song stands: the band's now over base, its files only for a member, gone, left, back;
//   5. taking the band's changes: the parts I picked, the rest stays; nothing on a song I didn't see;
//   6. nobody else reads a link or brings from a band that is not theirs, and no app writes one;
//   7. one file on two rows: Storage lets it go with the last;
//   8. the parts are compared as the app compares them (fixtures/song-parts.json);
//   9. the undo written in 326, run as written: the schema is what it was, the songs brought stay.
// Failing first: with /dev/null as 326 there is no bw_bring_songs (ERROR).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node my_songs_links.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/326_my_songs_links.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '325' });
const clean = await db.clone(); // to compare with, once undone
for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [LEO, MARTA, PRIYA, OTTO] = [1, 2, 3, 4].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [HARBOR, TWIN, FERRY, WAITS, PORCH, OTHERS] = [21, 22, 23, 24, 25, 26].map(id);
const SET = id(31), GIGSET = id(32);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
/** As an app: the signed-in person's role and claims (null: signed out). */
const as = async (uid, sql, args = []) => {
  const claims = uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' };
  await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${JSON.stringify(claims)}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows, n: /^\s*select/i.test(sql) ? r.rows.length : (r.affectedRows ?? 0) };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};
const bring = async (uid, band, songs, setlist = null) => { const r = await as(uid, `SELECT bw_bring_songs($1, $2, $3) AS r`, [band, songs, setlist]); return r.error ? { error: r.error } : r.rows[0].r; };
const links = async (uid, song = null) => (await as(uid, `SELECT bw_my_song_links($1) AS r`, [song])).rows[0]?.r;
const linkTo = async (uid, source) => (await links(uid)).find((l) => l.source_song_id === source);
const take = async (uid, song, band, parts, seen) => { const r = await as(uid, `SELECT bw_take_band_song($1, $2, $3, $4) AS r`, [song, band, parts, seen]); return r.error ? { error: r.error } : r.rows[0].r; };
/** The band's song as the app sees it: the link's base with what changed over it. */
const now = (l) => ({ ...l.base, ...l.song });

for (const [u, n] of [[LEO, 'Leo'], [MARTA, 'Marta'], [PRIYA, 'Priya'], [OTTO, 'Otto']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $4)`, [VELVET, OWLS, PRIYA, OTTO]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member'), ($4, $2, 'admin')`, [VELVET, LEO, MARTA, OWLS]);
const words = '[G]Harbor lights on the {bv}water{/bv}\nFerry turning home';
await q(`INSERT INTO songs (id, band_id, title, artist, status, key, bpm, time_signature, duration_seconds, notes, lyrics, chord_chart, genre, youtube_url, audio_url, chart_url,
           vocal_parts, start_cue, tempo_map, track_arrangement, backing_track, line_timing, first_downbeat_ms, arrangement, times_played, added_by)
         VALUES ($1, $2, 'Harbor Lights', 'Nora Whitfield', 'ready', 'G', 88, '4/4', 212, 'Watch the ending', $3, '{"time": "4/4", "sections": []}', 'Pop', 'https://example.com/v', $4, $5,
           $6, $7, '{"audio": "abcd1234", "segments": []}', '{"audio": "abcd1234"}', true, '{"lines": []}', 1200, '{"sections": []}', 9, $8)`,
  [HARBOR, VELVET, words, `sb://song-files/${VELVET}/take.mp3`, `sb://song-files/${VELVET}/chart.pdf`,
    JSON.stringify({ lead: [LEO, MARTA], bv: [MARTA], singers: [{ id: MARTA, parts: ['bv'] }, { id: LEO, parts: ['lead'], label: 'L' }], lines: { a: LEO, b: MARTA, c: 'all' } }),
    JSON.stringify({ who: { userId: PRIYA, instrument: 'drums' }, count: 4 }), PRIYA]);
await q(`INSERT INTO songs (id, band_id, title, artist, status, bpm) VALUES ($1, $5, 'Harbor  lights', 'Nora Whitfield', 'learning', 100), ($2, $5, 'Ferry Song', NULL, 'learning', 96), ($4, $5, 'Porch Song', 'The Night Owls', 'archived', 120),
           ($3, $6, 'Ferry Song', NULL, 'ready', 98)`, [TWIN, FERRY, OTHERS, PORCH, VELVET, OWLS]);
await q(`INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'Not Decided Yet', 'suggested', $3)`, [WAITS, VELVET, MARTA]);
await q(`INSERT INTO song_personal_notes (song_id, user_id, anchor, body) VALUES ($1, $2, '{"type": "song"}', 'Capo 2'), ($1, $3, '{"type": "song"}', 'Marta only')`, [HARBOR, LEO, MARTA]);
await q(`INSERT INTO song_personal_files (song_id, user_id, name, ref, size, kind) VALUES ($1, $2, 'My part', $3, 10, 'chart')`, [HARBOR, LEO, `sb://personal-files/${LEO}/part.pdf`]);
await q(`INSERT INTO storage.objects (bucket_id, name) VALUES ('personal-files', $1), ('personal-files', $2)`, [`${LEO}/part.pdf`, `${LEO}/loose.pdf`]);
await q(`INSERT INTO setlists (id, band_id, name, description, created_by) VALUES ($1, $2, 'Friday set', 'Two sets', $3)`, [SET, VELVET, PRIYA]);
await q(`INSERT INTO setlist_songs (setlist_id, song_id, position, set_number, notes, start_cue, vocal_parts) VALUES ($1, $2, 5, 1, NULL, NULL, NULL), ($1, $3, 2, 1, 'Slow it down', $5, $6), ($1, $4, 3, 1, NULL, NULL, NULL), ($1, $3, 9, 2, 'Again', NULL, NULL)`,
  [SET, FERRY, HARBOR, WAITS, JSON.stringify({ who: { userId: MARTA } }), JSON.stringify({ lead: [MARTA] })]);
const GRANTS = `GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects, songs, setlists, setlist_songs, song_personal_files, song_personal_notes TO authenticated, anon`;
await db.exec(`${GRANTS}; DELETE FROM notifications`);
await clean.exec(GRANTS);

// ── 1. A song brought ───────────────────────────────────────────────────────
ok(JSON.stringify(await links(LEO)) === '[]', 'no links yet, and no place is made by asking');
ok(!(await q(`SELECT 1 FROM bands WHERE personal_owner = $1`, [LEO])).length, 'no place yet');
const first = await bring(LEO, VELVET, [HARBOR]);
ok(first.added === 1 && first.there === 0 && first.setlist_id === null, `one song added (${JSON.stringify(first)})`);
const place = (await one(`SELECT id FROM bands WHERE personal_owner = $1`, [LEO]))?.id;
const l1 = await linkTo(LEO, HARBOR);
const mine = await one(`SELECT * FROM songs WHERE id = $1`, [l1.song_id]);
ok(mine.band_id === place && mine.added_by === LEO && mine.updated_by === LEO, 'in my place, mine');
ok(mine.title === 'Harbor Lights' && mine.key === 'G' && mine.bpm === 88 && mine.duration_seconds === 212 && mine.lyrics === words && mine.notes === 'Watch the ending' && mine.chord_chart.time === '4/4' && mine.youtube_url && mine.genre === 'Pop' && mine.status === 'ready',
  'title, key, tempo, length, words, chart, note and links travel');
ok(mine.audio_url === null && mine.chart_url === null, 'the band\'s files stay its own');
ok(mine.backing_track === true && mine.tempo_map?.audio === 'abcd1234' && mine.first_downbeat_ms === 1200, 'what was timed on its recording is there for when it plays');
ok(mine.times_played === 0 && mine.last_played_at === null, 'times played start from zero');
ok(JSON.stringify(mine.vocal_parts) === JSON.stringify({ lead: [LEO], lines: { a: LEO, c: 'all' }, singers: [{ id: LEO, label: 'L', parts: ['lead'] }] }), `who sings what: only me (${JSON.stringify(mine.vocal_parts)})`);
ok(mine.start_cue.who.instrument === 'drums' && !mine.start_cue.who.userId, 'who starts it: the instrument, not the person');
ok((await q(`SELECT body FROM song_personal_notes WHERE song_id = $1`, [mine.id])).map((r) => r.body).join() === 'Capo 2', 'my own note came, Marta\'s did not');
ok((await q(`SELECT 1 FROM song_personal_files WHERE song_id = $1`, [mine.id])).length === 1, 'my own file too');
ok((await q(`SELECT 1 FROM song_personal_notes WHERE song_id = $1`, [HARBOR])).length === 2, 'and the originals are still on the band\'s song');
ok(!(await q(`SELECT 1 FROM notifications`)).length, 'nobody is told');

// ── 2. Never twice, never over mine ─────────────────────────────────────────
const again = await bring(LEO, VELVET, [HARBOR, HARBOR]);
ok(again.added === 0 && again.there === 1, 'brought again: already there');
const twin = await bring(LEO, VELVET, [TWIN]);
ok(twin.added === 1 && (await linkTo(LEO, TWIN)).song_id !== mine.id, 'another song of the band with the same name is another song of mine');
const own = (await as(LEO, `INSERT INTO songs (band_id, title, status, bpm, lyrics) VALUES ($1, 'Ferry Song ', 'learning', 101, 'My words') RETURNING id`, [place])).rows[0].id;
const have = await bring(LEO, VELVET, [FERRY]);
ok(have.added === 0 && have.there === 1 && (await linkTo(LEO, FERRY)).song_id === own, 'one I already have: linked, not doubled');
const ownNow = await one(`SELECT * FROM songs WHERE id = $1`, [own]);
ok(ownNow.bpm === 101 && ownNow.lyrics === 'My words', 'and nothing of mine is written over');
await bring(LEO, OWLS, [OTHERS]);
ok((await links(LEO, own)).length === 2 && (await links(LEO, own)).map((l) => l.band_name).sort().join() === 'Night Owls,Velvet Static', 'the same song of a second band: one song of mine, two links');
const none = await bring(LEO, VELVET, [WAITS, OTHERS, id(98)]);
ok(none.added === 0 && none.there === 0, 'a song still waiting for an answer, one of another band, one that is not there: skipped');
await as(LEO, `INSERT INTO songs (band_id, title, status) VALUES ($1, 'Кино', 'ready')`, [place]);
await q(`INSERT INTO songs (id, band_id, title, status) VALUES ($1, $2, 'Дом', 'ready'), ($3, $2, '???', 'ready'), ($4, $2, '!!!', 'ready')`, [id(41), VELVET, id(42), id(43)]);
ok((await bring(LEO, VELVET, [id(41), id(42), id(43)])).added === 3, 'titles in another alphabet, or all marks, are not taken for each other');
ok((await one(`SELECT bw_song_name_key('L’Été  indien', 'JOE') = bw_song_name_key('L''Ete indien ', 'Joe') AS same`)).same, 'accents, curly quotes and capitals don\'t make another song');

// ── 3. A setlist ────────────────────────────────────────────────────────────
// 330's column, whether it is there yet or not: the key of a song in this setlist only.
for (const d of [clean, db]) await d.exec('ALTER TABLE setlist_songs ADD COLUMN IF NOT EXISTS key text');
await db.exec(`UPDATE setlist_songs SET key = 'F' WHERE setlist_id = '${SET}' AND position = 2`);
const set = await bring(LEO, VELVET, null, SET);
const rows = await q(`SELECT x.*, s.title FROM setlist_songs x JOIN songs s ON s.id = x.song_id WHERE x.setlist_id = $1 ORDER BY x.position`, [set.setlist_id]);
ok(rows.map((r) => `${r.set_number}/${r.position} ${r.title.trim()}`).join('; ') === '1/1 Harbor Lights; 1/2 Ferry Song; 2/3 Harbor Lights', `its order and its sets (${rows.map((r) => `${r.set_number}/${r.position} ${r.title}`).join('; ')})`);
ok(rows[0].notes === 'Slow it down' && rows[0].vocal_parts === null && rows[0].key === 'F' && rows[1].key === null && !rows[0].start_cue.who.userId && rows[0].song_id === mine.id, 'the note and the key of that night, nobody\'s parts, my own songs');
const sl = await one(`SELECT * FROM setlists WHERE id = $1`, [set.setlist_id]);
ok(sl.band_id === place && sl.name === 'Friday set' && sl.song_count === 3 && sl.total_duration_seconds === 424 && sl.created_by === LEO, 'in my place, with its count and length');
ok((await bring(LEO, VELVET, null, SET)).setlist_id === set.setlist_id && (await q(`SELECT 1 FROM setlists WHERE band_id = $1`, [place])).length === 1, 'sent again: the same setlist');
await q(`INSERT INTO setlists (id, band_id, name) VALUES ($1, $2, 'Private night')`, [GIGSET, VELVET]);
await q(`INSERT INTO events (id, band_id, title, status, event_type, created_by, event_date, start_time, setlist_id) VALUES ($1, $2, 'Private night', 'quote', 'gig', $3, current_date + 9, '20:00', $4)`, [id(61), VELVET, PRIYA, GIGSET]);
ok((await one(`SELECT bw_setlist_quote_hidden($1, $2) AS hidden, bw_setlist_quote_hidden($3, $2) AS other`, [GIGSET, LEO, SET])).hidden === true, 'the set of a gig still being quoted: hidden from who isn\'t an admin (178)');
ok(/Not your setlist/.test((await bring(LEO, VELVET, null, GIGSET)).error), 'the set of a gig only the admins see is not mine to take');
ok(/Not your setlist/.test((await bring(LEO, OWLS, null, SET)).error), 'nor a setlist of another band');

// ── 4. Where it stands ──────────────────────────────────────────────────────
ok(JSON.stringify(l1.song) === '{}' && l1.member && l1.base.lyrics === words && l1.proposal === null, 'the same as the band\'s: nothing sent twice');
ok(l1.recording && l1.files.audio_url.endsWith('take.mp3') && l1.files.chart_url.endsWith('chart.pdf') && l1.files.score === false, 'its recording and sheet, by name, while I\'m in the band');
await q(`UPDATE songs SET key = 'A', notes = NULL WHERE id = $1`, [HARBOR]);
ok(JSON.stringify((await linkTo(LEO, HARBOR)).song) === '{"key":"A","notes":null}', 'the band changed the key and dropped the note: just those');
await q(`UPDATE songs SET status = 'archived' WHERE id = $1`, [HARBOR]);
ok((await linkTo(LEO, HARBOR)).song === null && (await linkTo(LEO, HARBOR)).files === null, 'put away by the band: no longer there');
await q(`UPDATE songs SET status = 'ready' WHERE id = $1`, [HARBOR]);
await q(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO]);
await q(`UPDATE bands SET name = 'New Name' WHERE id = $1`, [VELVET]);
{
  const l = await linkTo(LEO, HARBOR);
  ok(!l.member && l.song === null && l.files === null && l.recording && l.band_name === 'Velvet Static', 'out of the band: my copy, the name I knew, nothing of theirs');
  ok(/Not your/.test((await take(LEO, mine.id, VELVET, ['key'], now(l))).error) && /Not your band/.test((await bring(LEO, VELVET, [HARBOR])).error), 'and nothing more to take');
}
await q(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO]);
await q(`UPDATE bands SET name = 'Velvet Static' WHERE id = $1`, [VELVET]);

// ── 5. Taking the band's changes ────────────────────────────────────────────
await as(LEO, `UPDATE songs SET bpm = 92 WHERE id = $1`, [mine.id]);
await q(`UPDATE songs SET lyrics = lyrics || E'\\nOne more line' WHERE id = $1`, [HARBOR]);
const seen = now(await linkTo(LEO, HARBOR));
await q(`UPDATE songs SET bpm = 90 WHERE id = $1`, [HARBOR]);
ok((await take(LEO, mine.id, VELVET, ['words'], seen)).status === 'conflict' && (await take(LEO, mine.id, VELVET, ['words'], null)).status === 'conflict', 'it changed while I was looking, or I don\'t say what I saw: nothing');
ok((await one(`SELECT lyrics FROM songs WHERE id = $1`, [mine.id])).lyrics === words, 'nothing written');
const taken = await take(LEO, mine.id, VELVET, ['words', 'note'], now(await linkTo(LEO, HARBOR)));
ok(taken.status === 'taken' && taken.song.lyrics.endsWith('One more line') && taken.song.notes === null && taken.song.key === 'G' && taken.song.bpm === 92, 'the words and the empty note I picked; my key and my tempo stay');
ok(JSON.stringify((await linkTo(LEO, HARBOR)).song) === '{}', 'and the rest is seen: no longer news');
ok(/Not your/.test((await take(MARTA, mine.id, VELVET, ['words'], seen)).error), 'not on somebody else\'s song');
ok(/Not your/.test((await take(LEO, HARBOR, VELVET, ['words'], seen)).error), 'nor on the band\'s');

// ── 6. Nobody else ──────────────────────────────────────────────────────────
for (const [who, name] of [[MARTA, 'a bandmate'], [PRIYA, 'the band\'s admin'], [OTTO, 'an outsider']]) {
  ok(!(await as(who, `SELECT 1 FROM song_links`)).n && JSON.stringify(await links(who, mine.id)) === '[]' && !(await as(who, `SELECT 1 FROM songs WHERE id = $1`, [mine.id])).n, `${name} sees neither the link nor my song`);
}
ok(!!(await as(null, `SELECT bw_my_song_links()`)).error && !!(await as(null, `SELECT bw_bring_songs($1, NULL, NULL)`, [VELVET])).error, 'signed out: refused');
ok(/Not your band/.test((await bring(OTTO, VELVET, [HARBOR])).error), 'an outsider brings nothing');
ok(!(await q(`SELECT 1 FROM bands WHERE personal_owner = $1`, [OTTO])).length, 'and no place is made for them');
ok(/Not your band/.test((await bring(LEO, place, [mine.id])).error), 'My songs is not a band to bring from');
for (const sql of [`INSERT INTO song_links (song_id, owner_id, band_id, band_name, source_song_id, base) VALUES ('${mine.id}', '${LEO}', '${VELVET}', 'x', '${id(97)}', '{}')`, `UPDATE song_links SET base = '{}'`, `DELETE FROM song_links`]) {
  ok(/permission denied/.test((await as(LEO, sql)).error ?? ''), `no app writes a link (${sql.slice(0, 6)})`);
}
const inner = await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_copy_song_row', 'bw_write_song_parts', 'bw_song_fields', 'bw_same_song_part', 'bw_song_parts_changed', 'bw_song_as_seen', 'bw_song_name_key', 'bw_vocal_parts_of', 'bw_song_part_fields')
                          AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))`);
ok(!inner.length, `the inner ones can't be called (${inner.map((r) => r.proname).join() || 'none'})`);

// ── 7. One file, two rows ───────────────────────────────────────────────────
const files = await q(`SELECT id, song_id FROM song_personal_files ORDER BY song_id = $1`, [mine.id]);
await as(LEO, `DELETE FROM song_personal_files WHERE id = $1`, [files[0].id]);
ok((await as(LEO, `DELETE FROM storage.objects WHERE name = $1`, [`${LEO}/part.pdf`])).n === 0, 'removed from the band\'s song: the file stays for my copy');
await as(LEO, `DELETE FROM song_personal_files WHERE id = $1`, [files[1].id]);
ok((await as(MARTA, `DELETE FROM storage.objects WHERE name = $1`, [`${LEO}/part.pdf`])).n === 0, 'nobody else removes it');
ok((await as(LEO, `DELETE FROM storage.objects WHERE name = $1`, [`${LEO}/part.pdf`])).n === 1, 'removed from both: it goes');
ok((await as(LEO, `DELETE FROM storage.objects WHERE name = $1`, [`${LEO}/loose.pdf`])).n === 1, 'one on no song goes, as before');

// ── 8. Compared as the app does ─────────────────────────────────────────────
const cases = JSON.parse(readFileSync(`${REPO}/supabase/tests/fixtures/song-parts.json`, 'utf8'));
const off = [];
for (const c of cases.changed) {
  const said = (await one(`SELECT bw_song_parts_changed($1, $2, $1) AS p`, [cases.from, { ...cases.from, ...c.to }])).p;
  if (said.join() !== c.parts.join()) off.push(`${c.name}: ${said.join()}`);
}
ok(!off.length, `${cases.changed.length} pairs of versions: the same parts as the app${off.map((x) => `\n       ${x}`).join('')}`);

// ── 9. The undo, with links and files in use ────────────────────────────────
{
  const u = await db.clone();
  const mineNow = (await u.query(`SELECT count(*)::int AS n FROM songs WHERE band_id = '${place}'`)).rows[0].n;
  let said = null;
  try { await u.exec(undoOf(MIG)); } catch (e) { said = e.message; }
  if (said) await u.exec('ROLLBACK');
  const left = schemaDiff(await schemaOf(clean), await schemaOf(u));
  ok(!said && !left.length, `undone: the schema is what it was${said ? `: ${said}` : ''}${left.slice(0, 12).map((x) => `\n       ${x}`).join('')}`);
  ok(mineNow > 0 && (await u.query(`SELECT count(*)::int AS n FROM songs WHERE band_id = '${place}'`)).rows[0].n === mineNow, `the ${mineNow} songs brought stay mine`);
}

// ── The end of it ───────────────────────────────────────────────────────────
await q(`DELETE FROM songs WHERE id = $1`, [HARBOR]);
ok((await linkTo(LEO, HARBOR)).song === null && (await one(`SELECT 1 AS x FROM songs WHERE id = $1`, [mine.id])), 'the band deletes its song: mine stays');
await q(`INSERT INTO songs (id, band_id, title, artist, status) VALUES ($1, $2, 'Harbor Lights', 'Nora Whitfield', 'ready')`, [id(27), VELVET]);
ok((await bring(LEO, VELVET, [id(27)])).there === 1 && (await linkTo(LEO, id(27))).song_id === mine.id, 'adds it again: the same song of mine, linked to the new one');
await q(`DELETE FROM bands WHERE id = $1`, [VELVET]);
ok((await links(LEO)).filter((l) => l.band_id === VELVET).every((l) => !l.member && l.band_name === 'Velvet Static'), 'the band goes: my songs and its name stay');
await as(LEO, `DELETE FROM songs WHERE id = $1`, [mine.id]);
ok(!(await links(LEO, mine.id)).length, 'I delete mine: its links go');
await q(`DELETE FROM auth.users WHERE id = $1`, [LEO]);
ok(!(await q(`SELECT 1 FROM song_links`)).length && !(await q(`SELECT 1 FROM songs WHERE band_id = $1`, [place])).length, 'the account goes: links and songs with it');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
