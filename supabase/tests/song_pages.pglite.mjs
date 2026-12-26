// Migration 336: the pages of a song. On the whole real schema. Checks:
//   1. who uploads, reads and deletes the added files; under a song of the band only, not without end;
//   2. saving the pages: admins, the whole row or nothing, two people at once, files and pages that match;
//   3. an upload that stopped halfway: no song shows it, and it is told to the app to delete, not before a week;
//   4. another first file, the song deleted: the pages go, their files are told to the app, a week later;
//      the first file only moves (a suggestion accepted, now or by a later try, or 197's repair): the pages follow;
//   5. My songs: its owner has pages too, nobody else sees them; a band's row is found by its first file;
//   6. the added files count for the band's storage and stop at its limit;
//   7. nothing else changes: the first file is where it was; the undo written in 336.
// Failing first: with /dev/null as 336 there is no song_pages (ERROR).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_pages.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/336_song_pages.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '335' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects, songs TO authenticated`);
const clean = await schemaOf(db);
for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIYA, LEO, OTTO] = [1, 2, 3].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [SONG, OTHER, THEIRS] = [21, 22, 23].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${JSON.stringify(uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows || r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, code: e.code, rows: [], n: 0 };
  }
};

for (const [u, n] of [[PRIYA, 'Priya'], [LEO, 'Leo'], [OTTO, 'Otto']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $4)`, [VELVET, OWLS, PRIYA, OTTO]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'member'), ($1, $4, 'admin'), ($2, $5, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [VELVET, OWLS, LEO, PRIYA, OTTO]);
const chart = async (band, name) => { await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-files', $1, '{"size": 1000}')`, [`${band}/chart/${name}`]); return `sb://song-files/${band}/chart/${name}`; };
const FIRST = await chart(VELVET, 'first.pdf'), SECOND = await chart(VELVET, 'second.pdf');
await q(`INSERT INTO songs (id, band_id, title, status, chart_url) VALUES ($1, $4, 'Harbor Lights', 'ready', $6), ($2, $4, 'Ferry Lights', 'ready', NULL), ($3, $5, 'Theirs', 'ready', NULL)`, [SONG, OTHER, THEIRS, VELVET, OWLS, FIRST]);

const file = (name, song = SONG, band = VELVET) => `${band}/${song}/${name}`;
const upload = (uid, path, size = 1000) => as(uid, `INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-pages', $1, $2) RETURNING name`, [path, JSON.stringify({ size })]);
const drop = async (uid, path) => { await as(uid, `DELETE FROM storage.objects WHERE bucket_id = 'song-pages' AND name = $1`, [path]); return !(await one(`SELECT 1 FROM storage.objects WHERE bucket_id = 'song-pages' AND name = $1`, [path])); };
const older = (path) => q(`UPDATE storage.objects SET created_at = now() - interval '8 days' WHERE name = $1`, [path]);
const weekLater = () => q(`UPDATE song_page_files_left SET left_at = left_at - interval '8 days'`);
const f = (...paths) => paths.map((path) => ({ path, name: 'photo.jpg' }));
const save = async (uid, { song = SONG, ref = FIRST, files = [], pages = null, starts = [], seen = null } = {}) => {
  const r = await as(uid, `SELECT bw_save_song_pages($1, $2, $3, $4, $5, $6) AS r`, [song, ref, JSON.stringify(files), pages && JSON.stringify(pages), JSON.stringify(starts), seen]);
  return r.rows[0]?.r ?? { error: r.code };
};
const row = (song = SONG) => one(`SELECT * FROM song_pages WHERE song_id = $1`, [song]);
const unused = async (uid, band = VELVET) => { const r = await as(uid, `SELECT * FROM bw_song_pages_unused($1) AS n`, [band]); return r.error ? r.code : r.rows.map((x) => x.n); };

// ── 1. The files ────────────────────────────────────────────────────────────
const A = file('a.jpg'), B = file('b.jpg');
ok((await upload(PRIYA, A)).n === 1 && (await upload(PRIYA, B)).n === 1, 'an admin adds a photo');
for (const [uid, who] of [[LEO, 'a member'], [OTTO, 'another band\'s admin'], [null, 'someone signed out']]) ok((await upload(uid, file('x.jpg'))).code === '42501', `${who} does not`);
ok((await upload(PRIYA, file('x.jpg', THEIRS))).code === '42501' && (await upload(PRIYA, file('x.jpg', THEIRS, OWLS))).code === '42501', 'nor under a song that isn\'t the band\'s');
ok((await upload(PRIYA, `${VELVET}/x.jpg`)).code === '42501' && (await upload(PRIYA, 'nonsense/x/y.jpg')).code === '42501' && (await upload(PRIYA, `${VELVET}/${SONG}/deep/x.jpg`)).code === '42501', 'nor outside the song\'s own folder');
const seesFiles = async (uid) => (await as(uid, `SELECT name FROM storage.objects WHERE bucket_id = 'song-pages'`)).rows.length;
ok((await seesFiles(LEO)) === 2 && (await seesFiles(OTTO)) === 0, 'a member reads them, another band does not');

// ── 2. Saving ───────────────────────────────────────────────────────────────
const PAGES = [{ id: '1', n: 1, w: 600, h: 800 }, { id: 'pa', file: A, w: 600, h: 800 }, { id: 'pb', file: B, w: 600, h: 800 }];
const STARTS = [{ s: 'verse|0', p: '1', y: 0.1 }, { s: 'chorus|0', p: 'pa', y: 0.2 }];
ok((await save(LEO, { files: f(A, B), pages: PAGES })).error === '42501' && (await save(OTTO, { files: f(A, B), pages: PAGES })).error === '42501', 'a member doesn\'t save them, nor another band\'s admin');
ok((await save(PRIYA, { files: f(file('gone.jpg')), pages: [{ id: 'x', file: file('gone.jpg') }] })).error === '22023', 'a file that isn\'t there is refused');
ok((await save(PRIYA, { files: f(A), pages: PAGES })).error === '22023' && (await save(PRIYA, { files: f(A, B), pages: PAGES.slice(0, 2) })).error === '22023', 'so are pages of a file not listed, and a file with no page');
ok((await save(PRIYA, { files: 'x' })).error === '22023' && !(await row()), 'and a wrong shape. Nothing was written');
const first = await save(PRIYA, { files: f(A, B), pages: PAGES, starts: STARTS });
let r = await row();
ok(first.status === 'saved' && !first.unused.length && r.files.length === 2 && r.pages.length === 3 && r.starts.length === 2 && r.updated_by === PRIYA, 'an admin saves them, whole');
ok((await one(`SELECT chart_url FROM songs WHERE id = $1`, [SONG])).chart_url === FIRST, 'the first file is where an older app looks for it');
ok((await as(LEO, `SELECT * FROM song_pages`)).rows.length === 1 && !(await as(OTTO, `SELECT * FROM song_pages`)).rows.length && !!(await as(null, `SELECT * FROM song_pages`)).error, 'members read them, others don\'t');
ok(!!(await as(PRIYA, `UPDATE song_pages SET pages = NULL`)).error && !!(await as(PRIYA, `DELETE FROM song_pages`)).error, 'nobody writes the table directly');
ok((await save(PRIYA, { files: f(A), pages: PAGES.slice(0, 2) })).status === 'conflict' && (await row()).pages.length === 3, 'someone who read them before that save writes nothing over it');
ok((await save(PRIYA, { ref: SECOND, files: f(A, B), pages: PAGES, seen: first.updated_at })).status === 'conflict', 'nor someone looking at another first file');
ok(!(await drop(PRIYA, A)), 'a photo in use can\'t be deleted');
const second = await save(PRIYA, { files: f(A), pages: PAGES.slice(0, 2), starts: STARTS, seen: first.updated_at });
ok(second.status === 'saved' && second.unused.join() === B, 'a page removed: its file is told, at once');
ok(!(await drop(LEO, B)) && (await drop(PRIYA, B)), 'an admin deletes it, a member doesn\'t');

// ── 3. An upload that stopped halfway ───────────────────────────────────────
const HALF = file('half.jpg');
await upload(PRIYA, HALF);
ok(!(await row()).files.some((x) => x.path === HALF) && !(await unused(PRIYA)).length, 'one that went up a moment ago may be on its way to a song: left alone');
await q(`UPDATE storage.objects SET created_at = now() - interval '6 days' WHERE name = $1`, [HALF]);
ok(!(await unused(PRIYA)).length, 'six days later still nothing is given to delete');
await older(HALF);
await older(A);
ok((await unused(PRIYA)).join() === HALF, 'a week later it is told to the app, the song\'s own is not');
ok((await unused(LEO)) === '42501' && (await unused(OTTO)) === '42501', 'only to an admin of the band');
ok(await drop(PRIYA, HALF), 'and it goes');
await q(`INSERT INTO storage.objects (bucket_id, name) SELECT 'song-pages', $1 || n || '.jpg' FROM generate_series(1, 120) n`, [file('many-')]);
ok((await upload(PRIYA, file('more.jpg'))).code === '42501' && (await upload(PRIYA, file('one.jpg', OTHER))).n === 1, 'one song\'s folder is not filled without end; the others go on');
await q(`DELETE FROM storage.objects WHERE name LIKE '%/many-%'`);

// ── 4. The first file changes, the song goes ────────────────────────────────
await as(PRIYA, `UPDATE songs SET title = 'Harbor Lights 2', chart_url = chart_url WHERE id = $1`, [SONG]);
ok(!!(await row()), 'the song saved again with the same first file: the pages stay');
await as(PRIYA, `UPDATE songs SET chart_url = $2 WHERE id = $1`, [SONG, SECOND]);
ok(!(await row()) && !(await unused(PRIYA)).length, 'another first file, from an older app too: these were not its pages. Their files, old as they are, wait a week from now');
await weekLater();
ok((await unused(PRIYA)).join() === A, 'and are told then');
const third = await save(PRIYA, { ref: SECOND, starts: STARTS.slice(0, 1) });
ok(third.status === 'saved' && (await row()).pages === null, 'only the places, on the first file as it is');
ok((await save(PRIYA, { ref: SECOND, seen: third.updated_at })).updated_at === null && !(await row()), 'nothing left to say: no row');
await save(PRIYA, { ref: SECOND, files: f(A), pages: [{ id: '1', n: 1 }, { id: 'pa', file: A }] });
await as(PRIYA, `DELETE FROM songs WHERE id = $1`, [SONG]);
ok(!(await row()) && !(await unused(PRIYA)).length, 'the song deleted: its pages go, the files wait a week again');
await weekLater();
ok((await unused(PRIYA)).join() === A && (await drop(PRIYA, A)), 'then they are told, and can go');

// A member suggests a song with a PDF, an admin adds pages and accepts it: the file moves to the band's folder (197).
const suggested = async (n, name) => {
  const song = id(n), path = `${VELVET}/suggestions/${LEO}/chart/${name}`, added = file('added.jpg', song);
  await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-files', $1, '{"size": 1000}')`, [path]);
  await q(`INSERT INTO songs (id, band_id, title, status, chart_url) VALUES ($1, $2, 'Pier 45', 'suggested', $3)`, [song, VELVET, `sb://song-files/${path}`]);
  await upload(PRIYA, added);
  const s = await save(PRIYA, { song, ref: `sb://song-files/${path}`, files: f(added), pages: [{ id: '1', n: 1 }, { id: 'pa', file: added }], starts: STARTS.slice(1) });
  ok(s.status === 'saved', `${name}: an admin adds a page to a suggested song`);
  await older(added);
  await as(PRIYA, `UPDATE songs SET status = 'ready' WHERE id = $1`, [song]);
  return { song, path, added, seen: s.updated_at };
};
const call = async (uid, sql, args) => { const r = await as(uid, `SELECT ${sql} AS r`, args); if (r.error) throw new Error(`${sql}: ${r.error}`); return r.rows[0].r; };
const adopt = async (s) => {
  const c = await call(PRIYA, `bw_song_file_adopt_begin($1, 'chart_url')`, [s.song]);
  await call(PRIYA, `bw_song_file_copy_reserve($1, 'chart_url', $2, $3)`, [s.song, c.from, c.to]);
  await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-files', $1, '{"size": 1000}')`, [c.to]);
  return { c, r: await call(PRIYA, `bw_song_file_adopt_repoint($1, 'chart_url', $2, $3)`, [s.song, c.from, c.to]) };
};
const whole = async (s, what) => {
  const now = await row(s.song), { chart_url } = await one(`SELECT chart_url FROM songs WHERE id = $1`, [s.song]);
  ok(chart_url !== `sb://song-files/${s.path}` && now?.chart_ref === chart_url && now.files[0].path === s.added && now.pages.length === 2 && now.starts.length === 1, `${what}: its pages went with it, whole`);
  ok(+(now?.updated_at ?? 0) === +new Date(s.seen), `${what}: who had them open can still save`);
  await call(PRIYA, `bw_song_file_sweep_list($1)`, [VELVET]);
  await weekLater();
  ok(!(await unused(PRIYA)).includes(s.added) && !(await drop(PRIYA, s.added)) && !!(await row(s.song)), `${what}: after a week and the clean-up, pages and files are there`);
};
const kept = await suggested(41, 'pier.pdf');
ok((await adopt(kept)).r.won, 'accepted: the first file moves');
await whole(kept, 'accepted');
// The first try stopped after its copy; another day the app tries again, and lands on another name.
const again = await suggested(42, 'again.pdf');
const begun = await call(PRIYA, `bw_song_file_adopt_begin($1, 'chart_url')`, [again.song]);
ok(begun.won && (await row(again.song)).chart_ref === `sb://song-files/${again.path}`, 'a try that stopped: nothing changed');
await q(`UPDATE song_file_adoptions SET updated_at = now() - interval '1 day' WHERE song_id = $1`, [again.song]);
const other = begun.to.replace('.pdf', '-2.pdf');
await call(PRIYA, `bw_song_file_copy_reserve($1, 'chart_url', $2, $3)`, [again.song, begun.from, other]);
await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-files', $1, '{"size": 1000}')`, [other]);
ok((await call(PRIYA, `bw_song_file_adopt_repoint($1, 'chart_url', $2, $3)`, [again.song, begun.from, other])).won, 'tried again later: it moves');
await whole(again, 'later');
// An older app moved the file and its link of it failed: 197's list repairs it.
const lost = await suggested(43, 'lost.pdf');
await q(`UPDATE storage.objects SET name = $2 WHERE bucket_id = 'song-files' AND name = $1`, [lost.path, `${VELVET}/chart/lost.pdf`]);
await call(PRIYA, `bw_song_file_sweep_list($1)`, [VELVET]);
await whole(lost, 'repaired');
// A suggestion's file replaced by another one is still another one.
const swapped = await suggested(44, 'swapped.pdf');
await as(PRIYA, `UPDATE songs SET chart_url = $2 WHERE id = $1`, [swapped.song, SECOND]);
ok(!(await row(swapped.song)), 'a suggested file replaced by another: these were not its pages');

// ── 5. My songs ─────────────────────────────────────────────────────────────
const mine = (await as(LEO, `SELECT bw_my_space(true) AS id`)).rows[0].id;
const MINE = id(31), myChart = await chart(mine, 'mine.pdf'), P = file('p.jpg', MINE, mine);
await q(`INSERT INTO songs (id, band_id, title, status, chart_url) VALUES ($1, $2, 'Late Ferry', 'learning', $3)`, [MINE, mine, myChart]);
ok((await upload(LEO, P)).n === 1 && (await save(LEO, { song: MINE, ref: myChart, files: f(P), pages: [{ id: '1', n: 1 }, { id: 'p', file: P }] })).status === 'saved', 'in My songs its owner adds pages');
ok(!(await as(PRIYA, `SELECT * FROM song_pages WHERE band_id = $1`, [mine])).rows.length && (await upload(PRIYA, file('y.jpg', MINE, mine))).code === '42501', 'and nobody else sees or adds them');
await q(`UPDATE songs SET chart_url = $2 WHERE id = $1`, [OTHER, FIRST]);
ok((await save(PRIYA, { song: OTHER, starts: STARTS.slice(0, 1) })).status === 'saved' && (await as(LEO, `SELECT song_id FROM song_pages WHERE chart_ref = $1`, [FIRST])).rows.length === 1 && !(await as(OTTO, `SELECT 1 FROM song_pages WHERE chart_ref = $1`, [FIRST])).rows.length,
  'a band\'s pages are found by their first file, by who is in the band only');

// ── 6. The band's storage ───────────────────────────────────────────────────
const before = Number((await one(`SELECT bw_plan_storage_bytes($1) AS n`, [VELVET])).n);
await upload(PRIYA, file('big.jpg', OTHER), 5000);
ok(Number((await one(`SELECT bw_plan_storage_bytes($1) AS n`, [VELVET])).n) === before + 5000, 'an added photo counts for the band\'s storage');
await q(`INSERT INTO platform_switches (key, enabled) VALUES ('plans_enforced', true) ON CONFLICT (key) DO UPDATE SET enabled = true`);
const plan = (await one(`SELECT bw_band_effective_plan($1, now()) AS p`, [VELVET])).p;
await q(`INSERT INTO plan_limits (plan, key, value) VALUES ($1, 'storage_mb', 1) ON CONFLICT (plan, key) DO UPDATE SET value = 1`, [plan]);
ok((await upload(PRIYA, file('too-big.jpg', OTHER), 2_000_000)).code === '42501' && (await upload(PRIYA, file('small.jpg', OTHER), 10)).n === 1, 'and stops at its limit, as the first file does');
await q(`UPDATE platform_switches SET enabled = false WHERE key = 'plans_enforced'`);

// ── 7. The checks, and the undo ─────────────────────────────────────────────
ok(!!(await as(PRIYA, `SELECT * FROM bw_336_lines()`)).error, 'the list of changed lines is not for apps');
for (const c of await q(readFileSync(`${REPO}/supabase/checks/336_song_pages.sql`, 'utf8'))) ok(c.ok, `check: ${c.what}`);
await db.exec(undoOf(MIG === '/dev/null' ? `${REPO}/supabase/migrations/336_song_pages.sql` : MIG));
const diff = schemaDiff(clean, await schemaOf(db));
ok(!diff.length, `undone: the schema is what it was${diff.length ? `: ${diff.join('; ')}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
