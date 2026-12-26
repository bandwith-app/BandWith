// Migration 335: a song's recording and its backing track, two files. On the whole real schema. Checks:
//   1. a song with one file is as it was, whatever is saved on it;
//   2. a track added: Stage's file is the track, the recording keeps its own timings, and back again;
//   3. saves from an app that doesn't know the second file (1.1.0): only what changed, every column as it
//      was read, its backing track switch, the file removed or replaced: never a file lost;
//   4. two people saving what they both read: the files change places once;
//   5. the second file is in use for 197: not deletable, not swept, collected once let go; only the band's;
//   6. linked in My songs, brought after a turn, and copied to another band after a turn;
//   7. who may read and write the columns; the undo written in 335, run as written.
// Failing first: with /dev/null as 335 there is no other_audio_url (ERROR).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_two_files.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/335_song_two_files.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '334' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects, songs TO authenticated`);
const clean = await schemaOf(db);
for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIYA, LEO, OTTO] = [1, 2, 3].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    if (!e.code || !/^(42501|BWF)/.test(e.code)) console.log('     ', e.code, e.message);
    return { error: e.message, code: e.code, rows: [], n: 0 };
  }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for (const [u, n] of [[PRIYA, 'Priya'], [LEO, 'Leo'], [OTTO, 'Otto']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $3)`, [VELVET, OWLS, PRIYA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'member'), ($1, $4, 'admin'), ($2, $4, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [VELVET, OWLS, LEO, PRIYA]);
const ref = (band, kind, name) => `sb://song-files/${band}/${kind}/${name}`;
const stored = async (r) => { await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-files', $1, '{"size": 1000}')`, [r.slice('sb://song-files/'.length)]); return r; };
const TAKE = await stored(ref(VELVET, 'audio', 'take.mp3')), TRACK = await stored(ref(VELVET, 'track', 'track.wav')), TRACK2 = await stored(ref(VELVET, 'track', 'track-2.wav')), CHART = await stored(ref(VELVET, 'chart', 'chart.pdf'));
// The recording's timings, and the track's.
const T_TAKE = { tempo_map: { v: 1, audio: 'take', segments: [{ bar: 0 }] }, first_downbeat_ms: 1200, track_arrangement: { audio: 'take' }, line_timing: { hash: 'words', lines: [1] } };
const T_TRACK = { tempo_map: { v: 1, audio: 'track', segments: [] }, first_downbeat_ms: 300, track_arrangement: { audio: 'track' }, line_timing: { hash: 'words', lines: [2] } };
let next = 100;
/** A song with one file, its recording, timed. */
const song = async (more = {}) => {
  const row = { id: id(next++), band_id: VELVET, title: 'Harbor Lights', status: 'ready', audio_url: TAKE, chart_url: CHART, backing_track: false, ...T_TAKE, ...more };
  const k = Object.keys(row);
  await q(`INSERT INTO songs (${k.join(', ')}) VALUES (${k.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v)));
  return row.id;
};
const read = (s) => one(`SELECT * FROM songs WHERE id = $1`, [s]);
/** What an app sends: these columns, over this song. */
const save = (uid, s, patch) => {
  const k = Object.keys(patch);
  return as(uid, `UPDATE songs SET ${k.map((c, i) => `${c} = $${i + 1}`).join(', ')} WHERE id = $${k.length + 1}`, [...Object.values(patch).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v)), s]);
};
const timing = (r) => ({ tempo_map: r.tempo_map, first_downbeat_ms: r.first_downbeat_ms, track_arrangement: r.track_arrangement, line_timing: r.line_timing });
const sorted = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sorted(o[k])])) : o);
const eq = (a, b) => same(sorted(a), sorted(b));
/** The song played with its track, both timed. */
const withTrack = async () => {
  const s = await song();
  await save(PRIYA, s, { audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
  await save(PRIYA, s, T_TRACK);
  return s;
};
const onTrack = (r) => r.audio_url === TRACK && r.other_audio_url === TAKE && r.backing_track === true && eq(timing(r), T_TRACK) && eq(r.other_audio_timing, T_TAKE);
const onTake = (r) => r.audio_url === TAKE && r.other_audio_url === TRACK && r.backing_track === false && eq(timing(r), T_TAKE) && eq(r.other_audio_timing, T_TRACK);

// ── 1. One file ─────────────────────────────────────────────────────────────
const plain = await song();
const was = await read(plain);
ok(was.audio_url === TAKE && was.other_audio_url === null && was.other_audio_timing === null && eq(timing(was), T_TAKE), 'one file: written as it is');
await save(PRIYA, plain, { backing_track: true });
let r = await read(plain);
ok(r.audio_url === TAKE && r.other_audio_url === null && r.backing_track === true && eq(timing(r), T_TAKE), 'one file, "with a track": the same file, its timings where they were');
await save(PRIYA, plain, { backing_track: false, audio_url: null });
r = await read(plain);
ok(r.audio_url === null && r.other_audio_url === null && r.other_audio_timing === null, 'one file removed: none');

// ── 2. A track, and back ────────────────────────────────────────────────────
const s = await song();
await save(PRIYA, s, { audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
r = await read(s);
ok(r.audio_url === TRACK && r.other_audio_url === TAKE, 'a track added: what is played on stage is the track');
ok(r.tempo_map === null && r.first_downbeat_ms === null && r.track_arrangement === null && eq(r.line_timing, T_TAKE.line_timing), 'nothing was timed on it yet; the lines keep their beats');
ok(eq(r.other_audio_timing, T_TAKE), 'the recording keeps its timings');
await save(PRIYA, s, T_TRACK);
ok(onTrack(await read(s)), 'timed: each file has its own');
await save(PRIYA, s, { audio_url: TAKE, other_audio_url: TRACK, backing_track: false });
ok(onTake(await read(s)), 'band only: the recording in front with its timings, the track kept with its own');
await save(PRIYA, s, { audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
ok(onTrack(await read(s)), 'and back');
await save(PRIYA, s, { audio_url: TRACK2 });
r = await read(s);
ok(r.audio_url === TRACK2 && r.other_audio_url === TAKE && eq(r.other_audio_timing, T_TAKE), 'the track replaced: the recording and its timings stay');
await save(PRIYA, s, { audio_url: TAKE, other_audio_url: null });
r = await read(s);
ok(r.audio_url === TAKE && r.other_audio_url === null && r.other_audio_timing === null && eq(timing(r), T_TAKE), 'the track removed: one file again, timed as before');
const bandOnly = await song();
await save(PRIYA, bandOnly, { other_audio_url: TRACK });
r = await read(bandOnly);
ok(r.audio_url === TAKE && eq(timing(r), T_TAKE) && r.other_audio_url === TRACK && r.other_audio_timing === null, 'a track kept while the band plays alone: the recording untouched');
// New words, and the track turned off, in one save.
const words = await withTrack();
await save(PRIYA, words, { backing_track: false, audio_url: TAKE, other_audio_url: TRACK, lyrics: 'New words', line_timing: { hash: 'new', lines: [9] } });
r = await read(words);
ok(eq(r.line_timing, { hash: 'new', lines: [9] }) && r.first_downbeat_ms === 1200, 'words changed in the same save: the lines of these words, the rest of its own file');

// ── 3. An app from before (1.1.0) ───────────────────────────────────────────
const COLS_110 = ['title', 'artist', 'genre', 'audio_url', 'chart_url', 'youtube_url', 'notes', 'lyrics', 'bpm', 'key', 'duration_seconds', 'time_signature', 'count_in_bars', 'pickup_beats', 'backing_track', 'line_timing', 'first_downbeat_ms', 'track_arrangement', 'tempo_map'];
const seen = (row) => Object.fromEntries(COLS_110.map((c) => [c, row[c]]));
const old = await withTrack();
await save(PRIYA, old, { title: 'Harbor Lights (live)' });
ok(onTrack(await read(old)), 'only the title: nothing moves');
await save(PRIYA, old, { ...seen(await read(old)), title: 'Harbor Lights' });
r = await read(old);
ok(onTrack(r) && r.title === 'Harbor Lights', 'every column sent back as it was read, with a new title: nothing moves');
await save(PRIYA, old, { backing_track: false });
ok(onTake(await read(old)), 'its switch turned off: the band plays with the recording, the track is kept');
await save(PRIYA, old, { backing_track: true });
ok(onTrack(await read(old)), 'and on again');
await save(PRIYA, old, { audio_url: null });
r = await read(old);
ok(r.audio_url === TAKE && r.other_audio_url === null && r.backing_track === false && eq(timing(r), T_TAKE), 'the file removed there is the track: the recording takes its place, timed, and does not start on stage');
const alone = await withTrack();
await save(PRIYA, alone, { backing_track: false });
await save(PRIYA, alone, { audio_url: null });
r = await read(alone);
ok(r.audio_url === TRACK && r.other_audio_url === null && r.backing_track === false && eq(timing(r), T_TRACK), 'the recording removed there: the track is kept, and does not start on stage');
const repl = await withTrack();
const TAKE2 = await stored(ref(VELVET, 'audio', 'take-2.mp3'));
await save(PRIYA, repl, { audio_url: TAKE2 });
r = await read(repl);
ok(r.audio_url === TAKE2 && r.other_audio_url === TAKE && eq(r.other_audio_timing, T_TAKE), 'a file replaced there: the one it showed, the other is never touched');

// ── 4. Two people at once ───────────────────────────────────────────────────
const two = await withTrack();
const both = seen(await read(two));
await save(PRIYA, two, { ...both, backing_track: false });
await save(PRIYA, two, { ...both, backing_track: false });
r = await read(two);
ok(onTake(r), 'the same turn sent twice with every column as it was read: made once, the right way');
const twice = await withTrack();
await save(PRIYA, twice, { backing_track: false });
await save(PRIYA, twice, { backing_track: false });
ok(onTake(await read(twice)), 'the same turn sent twice: made once');
const mixed = await withTrack();
await save(PRIYA, mixed, { audio_url: TAKE, other_audio_url: TRACK, backing_track: false });
await save(PRIYA, mixed, { audio_url: TAKE, other_audio_url: TRACK, backing_track: false });
ok(onTake(await read(mixed)), 'the new app\'s turn sent twice: made once');
await save(PRIYA, mixed, { backing_track: false });
ok(onTake(await read(mixed)), 'and the old app\'s after it: nothing');
const stale = await withTrack();
const before = seen(await read(stale));
await save(PRIYA, stale, { backing_track: false });
await save(PRIYA, stale, { ...before, title: 'Ferry Song' });
r = await read(stale);
ok(r.audio_url === TRACK && r.other_audio_url === TAKE && r.title === 'Ferry Song', 'every column sent back from before a turn: the files as that person saw them, none lost');
ok(eq(timing(r), T_TRACK) && eq(r.other_audio_timing, T_TAKE), 'and each with its own timings');

// A song whose track an older app replaced: both files are in the recordings' folder, only the switch tells.
const flat = await withTrack();
const NEWER = await stored(ref(VELVET, 'audio', 'newer-track.wav'));
await save(PRIYA, flat, { audio_url: NEWER });
await save(PRIYA, flat, { ...seen(await read(flat)), title: 'Flat' });
r = await read(flat);
ok(r.audio_url === NEWER && r.other_audio_url === TAKE, 'no folder to tell: every column sent back moves nothing');
for (let i = 0; i < 2; i++) await save(PRIYA, flat, { backing_track: false });
r = await read(flat);
ok(r.audio_url === TAKE && r.other_audio_url === NEWER && eq(timing(r), T_TAKE), 'and its switch, sent twice, turns them once');

// ── 5. 197's files ──────────────────────────────────────────────────────────
const inUse = async (x) => (await one(`SELECT bw_song_file_in_use($1) AS u`, [x.slice('sb://song-files/'.length)])).u;
await q(`DELETE FROM songs`);
await q(`DELETE FROM song_file_removals`);
const kept = await withTrack();
ok(await inUse(TAKE) && await inUse(TRACK), 'both files are in use');
let c = await as(PRIYA, `SELECT bw_song_files_claim_delete($1) AS r`, [[TAKE, TRACK]]);
ok(!c.error && !c.rows[0].r?.length, `no delete can be claimed on either (${JSON.stringify(c.error ?? c.rows[0].r)})`);
const gone = await as(PRIYA, `DELETE FROM storage.objects WHERE name = $1 RETURNING name`, [TAKE.slice('sb://song-files/'.length)]);
ok(!gone.rows.length, 'Storage refuses to delete the recording behind the track');
await q(`UPDATE storage.objects SET created_at = now() - interval '30 days'`);
await q(`INSERT INTO song_file_orphan_seen (path, band_id, first_seen_at) VALUES ($1, $2, now() - interval '9 days') ON CONFLICT DO NOTHING`, [TAKE.slice('sb://song-files/'.length), VELVET]);
const swept = (await as(PRIYA, `SELECT bw_song_file_sweep_list($1) AS l`, [VELVET])).rows[0].l;
ok(!swept.some((p) => /take\.mp3|track\.wav|chart\.pdf/.test(p)), `the clean-up lists none of the song's files (${swept.join(', ')})`);
await save(PRIYA, kept, { audio_url: TAKE, other_audio_url: null, backing_track: false });
ok(!(await inUse(TRACK)) && (await q(`SELECT 1 FROM song_file_removals WHERE path LIKE '%/track/track.wav'`)).length === 1, 'the track let go: the clean-up has it');
await save(PRIYA, kept, { other_audio_url: TRACK2 });
await q(`DELETE FROM songs WHERE id = $1`, [kept]);
ok((await q(`SELECT 1 FROM song_file_removals WHERE path LIKE '%/track/track-2.wav' OR path LIKE '%/audio/take.mp3'`)).length === 2, 'the song deleted: both of its files go to the clean-up');
await q(`DELETE FROM song_file_removals`);
const other = await song();
const THEIRS = await stored(ref(OWLS, 'track', 'theirs.wav'));
ok((await save(PRIYA, other, { other_audio_url: THEIRS })).code === '42501', 'another band\'s file can\'t be linked');
ok((await save(PRIYA, other, { other_audio_url: ref(VELVET, 'track', 'never-uploaded.wav') })).code === 'BWF02', 'nor one that was never uploaded');
const size = (await one(`SELECT bw_plan_storage_bytes($1) AS b`, [VELVET])).b;
ok(Number(size) === Number((await one(`SELECT count(*) * 1000 AS b FROM storage.objects WHERE name LIKE $1`, [`${VELVET}/%`])).b), `the band's storage count has the tracks (${size})`);

// ── 6. My songs, and another band ───────────────────────────────────────────
const lent = await withTrack();
const bring = async () => (await as(LEO, `SELECT bw_bring_songs($1, $2) AS r`, [VELVET, [lent]])).rows[0]?.r;
const link = async () => (await as(LEO, `SELECT bw_my_song_links() AS r`)).rows[0].r.find((l) => l.source_song_id === lent);
ok((await bring())?.added === 1, 'brought to My songs');
let l = await link();
ok(l.files.audio_url === TRACK && l.files.other_audio_url === TAKE && l.files.backing_track === true, 'the link lends both, and says which is which');
let mine = await read(l.song_id);
ok(mine.audio_url === null && mine.other_audio_url === null && eq(timing(mine), T_TRACK) && eq(mine.other_audio_timing, T_TAKE), 'my copy holds no file of the band, and both timings for when they play');
await save(PRIYA, lent, { backing_track: false });
l = await link();
ok(l.files.audio_url === TAKE && l.files.other_audio_url === TRACK && l.files.backing_track === false, 'after the band\'s turn, the link says it the new way');
await save(LEO, l.song_id, { title: 'My own title' });
mine = await read(l.song_id);
ok(eq(mine.other_audio_timing, T_TAKE), 'and a save on mine keeps the timings waiting there');
await q(`DELETE FROM songs WHERE id = $1`, [l.song_id]);
await bring();
mine = await read((await link()).song_id);
ok(eq(timing(mine), T_TAKE) && eq(mine.other_audio_timing, T_TRACK), 'brought after the turn: the timings that go with the files as they are');
// A recording that is a link to the web is mine too.
const web = await song({ audio_url: 'https://example.com/take.mp3' });
await save(PRIYA, web, { audio_url: TRACK, other_audio_url: 'https://example.com/take.mp3', backing_track: true });
await as(LEO, `SELECT bw_bring_songs($1, $2) AS r`, [VELVET, [web]]);
mine = await one(`SELECT s.* FROM songs s JOIN song_links k ON k.song_id = s.id WHERE k.source_song_id = $1`, [web]);
ok(mine.title === 'Harbor Lights' && (mine.audio_url === null || mine.audio_url === 'https://example.com/take.mp3'), `a recording on the web (${mine.audio_url})`);
// Copied to another band, after a turn: the app sends the files it copied.
const src = await withTrack();
await save(PRIYA, src, { backing_track: false });
const C_TAKE = await stored(ref(OWLS, 'audio', 'copy-take.mp3')), C_TRACK = await stored(ref(OWLS, 'track', 'copy-track.wav'));
const made = await as(PRIYA, `SELECT bw_copy_song_to_band($1, $2, $3, NULL, 'take', 'copy') AS id`, [src, OWLS, C_TAKE]);
ok(!made.error, `copied (${made.error ?? 'ok'})`);
r = await read(made.rows[0].id);
ok(r.audio_url === C_TAKE && r.other_audio_url === null && r.tempo_map.audio === 'copy' && r.other_audio_timing === null, 'the copy starts with the file in front, as an app from before makes it');
await save(PRIYA, r.id, { other_audio_url: C_TRACK, other_audio_timing: { ...T_TRACK, tempo_map: { ...T_TRACK.tempo_map, audio: 'copy-track' } } });
r = await read(r.id);
ok(r.audio_url === C_TAKE && r.other_audio_url === C_TRACK && r.other_audio_timing.tempo_map.audio === 'copy-track' && r.tempo_map.audio === 'copy', 'then its other file, with its timings');
await save(PRIYA, r.id, { backing_track: true });
r = await read(r.id);
ok(r.audio_url === C_TRACK && r.tempo_map.audio === 'copy-track' && r.other_audio_timing.tempo_map.audio === 'copy', 'and it turns like any other');

// ── 7. Who, and the undo ────────────────────────────────────────────────────
ok((await save(LEO, lent, { other_audio_url: null })).n === 0 && (await read(lent)).other_audio_url === TRACK, 'a member changes nothing');
ok(!!(await as(null, `SELECT other_audio_url FROM songs`)).error || !(await as(null, `SELECT other_audio_url FROM songs`)).rows.length, 'signed out: nothing');
ok((await one(`SELECT count(*) AS n FROM information_schema.column_privileges WHERE table_name = 'songs' AND column_name LIKE 'other_audio_%' AND grantee = 'authenticated' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE')`)).n === 6, 'both columns are read and written by people signed in');
ok(!!(await as(PRIYA, `SELECT * FROM bw_335_lines()`)).error, 'the list of changed lines is not for apps');
for (const row of await q(readFileSync(`${REPO}/supabase/checks/335_song_two_files.sql`, 'utf8'))) ok(row.ok, `check: ${row.what}`);
await db.exec(undoOf(MIG === '/dev/null' ? `${REPO}/supabase/migrations/335_song_two_files.sql` : MIG));
const diff = schemaDiff(clean, await schemaOf(db));
ok(!diff.length, `undone: the schema is what it was${diff.length ? `: ${diff.join('; ')}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
