// Migration 365: what a band's admins write on a song for everyone, with the pencil.
// On the whole real schema. Checks:
//   1. an admin writes, changes and rubs out; a member reads and can do nothing else;
//   2. another band's admin, somebody signed out and a sub without an account read nothing;
//      a proposed song's marks are its admins' only, like the song;
//   3. two admins keep both what they wrote; no longer an admin: refused; five hundred on a song;
//   4. what was there (band_marks, everyone's own marks) is as it was;
//   5. copied to another band and brought to My songs they go along; a removed member and a
//      deleted account leave them; a deleted song takes them;
//   6. run twice, the check says true, the undo leaves the schema as it was.
// Failing first: with /dev/null as 365 there is no such table.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_band_pencil_marks.pglite.mjs <repo> [365-file]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/365_band_pencil_marks.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '364' });
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, PRIYA, LEO, OTTO] = [1, 2, 3, 4].map(id);
const [VELVET, OWLS, LARKS] = [11, 12, 13].map(id);
const [HARBOR, ASKED, COPY] = [21, 22, 23].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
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
    return { error: e.message, code: e.code, rows: [], n: 0 };
  }
};

for (const [u, n] of [[ANA, 'Ana'], [PRIYA, 'Priya'], [LEO, 'Leo'], [OTTO, 'Otto']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $4), ($2, 'Night Owls', $5), ($3, 'The Larks', $4)`, [VELVET, OWLS, LARKS, ANA, OTTO]);
for (const [band, u, role] of [[VELVET, ANA, 'admin'], [VELVET, PRIYA, 'admin'], [VELVET, LEO, 'member'], [OWLS, OTTO, 'admin'], [LARKS, ANA, 'admin']]) {
  await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [band, u, role]);
  await q(`UPDATE band_members SET role = $3 WHERE band_id = $1 AND user_id = $2`, [band, u, role]);
}
const signs = { v: 1, lines: [{ a: 'ferry turning home|0', k: 'stop' }] };
await q(`INSERT INTO songs (id, band_id, title, status, lyrics) VALUES ($1, $2, 'Harbor Lights', 'ready', $4), ($3, $2, 'Asked For', 'suggested', NULL)`, [HARBOR, VELVET, ASKED, 'Harbor lights on the water\nFerry turning home']);
await q(`UPDATE songs SET band_marks = $2 WHERE id = $1`, [HARBOR, JSON.stringify(signs)]).catch(() => {});
const breath = { a: 'ferry turning home|0|1', k: 'breath' };
await q(`INSERT INTO song_personal_marks (id, song_id, user_id, mark) VALUES ($1, $2, $3, $4)`, [id(900), HARBOR, LEO, JSON.stringify(breath)]);
const marksWere = async () => JSON.stringify([await q(`SELECT band_marks FROM songs WHERE id = $1`, [HARBOR]), await q(`SELECT id, mark FROM song_personal_marks WHERE song_id = $1 ORDER BY id`, [HARBOR])]);
const was = await marksWere();
// Production's own grant on songs (the fixture gives none): 365's policies read the song as the person.
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT SELECT ON songs, band_members TO authenticated`);
const schemaBefore = await schemaOf(db);

for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result
ok((await marksWere()) === was, 'no row that was there changed');

const [M1, M2, M3, M4] = [101, 102, 103, 104].map(id);
const save = (uid, mark, mid, song = HARBOR) =>
  as(uid, `INSERT INTO song_band_pencil_marks (id, song_id, mark) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET mark = excluded.mark RETURNING id`, [mid, song, JSON.stringify(mark)]);
const read = async (uid, song = HARBOR) => (await as(uid, `SELECT id, mark FROM song_band_pencil_marks WHERE song_id = $1 ORDER BY id`, [song])).rows;

// ── 1. Who writes ───────────────────────────────────────────────────────────
ok((await save(ANA, breath, M1)).n === 1, 'an admin writes for the band');
ok((await save(ANA, breath, M1)).n === 1 && (await read(ANA)).length === 1, 'sent again after a lost answer: still one');
ok((await q(`SELECT written_by FROM song_band_pencil_marks WHERE id = $1`, [M1]))[0].written_by === ANA, 'who wrote it is the database\'s to say');
const writer = async (mid) => (await q(`SELECT written_by FROM song_band_pencil_marks WHERE id = $1`, [mid]))[0]?.written_by;
await as(ANA, `INSERT INTO song_band_pencil_marks (id, song_id, written_by, mark) VALUES ($1, $2, $3, $4)`, [M3, HARBOR, LEO, JSON.stringify(breath)]);
ok((await writer(M3)) === ANA, 'nobody writes in another\'s name');
await as(ANA, `UPDATE song_band_pencil_marks SET written_by = NULL WHERE id = $1`, [M3]);
ok((await writer(M3)) === ANA, 'nor takes a name off');
await q(`UPDATE song_band_pencil_marks SET written_by = NULL WHERE id = $1`, [M3]);
ok((await writer(M3)) === ANA, 'nor does the database, while the account is there');
ok((await save(ANA, breath, M3)).n === 1 && (await writer(M3)) === ANA, 'sent again: the same row, the same writer');
await as(ANA, `DELETE FROM song_band_pencil_marks WHERE id = $1`, [M3]);
ok((await read(LEO)).length === 1, 'a member reads it');
ok((await save(LEO, breath, M2)).code === '42501', 'a member writes nothing');
ok((await save(LEO, { ...breath, k: 'circle' }, M1)).code === '42501', 'nor over one by its id');
ok((await as(LEO, `UPDATE song_band_pencil_marks SET mark = '{"a":"x","k":"stop"}'`)).n === 0, 'changes nothing');
ok((await as(LEO, `DELETE FROM song_band_pencil_marks`)).n === 0 && (await read(ANA)).length === 1, 'and rubs nothing out');
ok((await save(PRIYA, { ...breath, k: 'circle' }, M2)).n === 1 && (await read(ANA)).length === 2, 'two admins: both stay');
ok((await save(PRIYA, { ...breath, a: 'ferry turning home|0|2' }, M1)).n === 1, 'one admin moves the other\'s');
ok((await q(`SELECT written_by FROM song_band_pencil_marks WHERE id = $1`, [M1]))[0].written_by === ANA, 'who wrote it first stays');

// ── 2. Nobody else's eyes ───────────────────────────────────────────────────
ok((await read(OTTO)).length === 0, 'another band\'s admin reads nothing');
ok((await save(OTTO, breath, M3)).code === '42501', 'writes nothing');
ok((await save(OTTO, breath, M1)).code === '42501', 'not over one by its id');
ok((await as(OTTO, `DELETE FROM song_band_pencil_marks`)).n === 0, 'deletes nothing');
for (const sql of [`SELECT * FROM song_band_pencil_marks`, `INSERT INTO song_band_pencil_marks (song_id, mark) VALUES ('${HARBOR}', '{"a":"x","k":"stop"}')`, `DELETE FROM song_band_pencil_marks`])
  ok((await as(null, sql)).code === '42501', `signed out (a sub or a guest with a link): ${sql.split(' ')[0].toLowerCase()} refused`);
ok((await as(ANA, `SELECT bw_trg_band_pencil_mark()`)).error !== undefined, 'the trigger\'s function is nobody\'s to call');
ok((await save(ANA, breath, M3, ASKED)).n === 1 && (await read(ANA, ASKED)).length === 1, 'an admin writes on a proposed song');
ok((await as(LEO, `SELECT id FROM songs WHERE id = $1`, [ASKED])).n === (await read(LEO, ASKED)).length, 'a member reads its marks only if they read the song');

// ── 3. Admin no more, and how much ──────────────────────────────────────────
await q(`UPDATE band_members SET role = 'member' WHERE band_id = $1 AND user_id = $2`, [VELVET, PRIYA]);
ok((await save(PRIYA, breath, M4)).code === '42501', 'no longer an admin: a new mark is refused');
ok((await save(PRIYA, breath, M2)).code === '42501', 'and a change');
ok((await as(PRIYA, `DELETE FROM song_band_pencil_marks WHERE id = $1`, [M2])).n === 0 && (await read(PRIYA)).some((r) => r.id === M2), 'a delete touches nothing, and it is still read');
for (const bad of [[], 'x', { k: 'stop' }, { a: 'x' }, { a: 'x', k: 'text', t: 'a'.repeat(2001) }]) ok((await save(ANA, bad, M4)).code === '23514', `not a mark: ${JSON.stringify(bad).slice(0, 30)}`);
const has = (await read(ANA)).length;
await as(ANA, `INSERT INTO song_band_pencil_marks (song_id, mark) SELECT $1, jsonb_build_object('a', 'w' || g, 'k', 'stop') FROM generate_series(1, $2::int) g`, [HARBOR, 500 - has]);
ok((await read(ANA)).length === 500, 'five hundred on a song');
const over = await save(ANA, breath, M4);
ok(over.code === '23514' && /too_many_marks/.test(over.error), 'the next one says so');
ok((await save(ANA, breath, M1)).n === 1, 'one of them still changes');
await as(ANA, `DELETE FROM song_band_pencil_marks WHERE mark ->> 'k' = 'stop'`);
ok((await marksWere()) === was, 'band signs and everyone\'s own marks are as they were');

// ── 4. Copies ───────────────────────────────────────────────────────────────
const copied = await as(ANA, `SELECT bw_copy_song_to_band($1, $2, p_new_id => $3) AS r`, [HARBOR, LARKS, COPY]);
ok(!copied.error, `copied to another band (${copied.error ?? 'ok'})`);
ok((await read(ANA, COPY)).length === (await read(ANA)).length, 'with the band\'s marks');
const writers = async (song) => (await q(`SELECT written_by FROM song_band_pencil_marks WHERE song_id = $1`, [song])).map((r) => r.written_by).sort().join();
ok((await writers(COPY)) === (await writers(HARBOR)) && (await writers(COPY)).includes(PRIYA), 'the copy keeps who wrote each');
ok(!(await q(`SELECT 1 FROM song_personal_marks WHERE song_id = $1`, [COPY])).length, 'and nobody\'s own');
await as(ANA, `SELECT bw_copy_song_to_band($1, $2, p_new_id => $3) AS r`, [HARBOR, LARKS, COPY]);
ok((await read(ANA, COPY)).length === 2, 'asked again: not twice');
const brought = await as(LEO, `SELECT bw_bring_songs($1, $2) AS r`, [VELVET, [HARBOR]]);
ok(brought.rows[0]?.r.added === 1, `brought to My songs (${brought.error ?? 'one song'})`);
const mine = await q(`SELECT user_id, mark FROM song_personal_marks WHERE song_id NOT IN ($1, $2)`, [HARBOR, COPY]);
ok(mine.length === 3 && mine.every((r) => r.user_id === LEO), `my own and the band's, as mine (${mine.length})`);
ok((await q(`SELECT count(*)::int AS n FROM song_band_pencil_marks`))[0].n === 5, 'nothing for a band there');

// Room for one only, after mine: brought all the same.
const FULL = id(24);
await q(`INSERT INTO songs (id, band_id, title, status) VALUES ($1, $2, 'Full Page', 'ready')`, [FULL, VELVET]);
await as(LEO, `INSERT INTO song_personal_marks (song_id, mark) SELECT $1, jsonb_build_object('a', 'm' || g, 'k', 'stop') FROM generate_series(1, 499) g`, [FULL]);
await as(ANA, `INSERT INTO song_band_pencil_marks (song_id, mark) SELECT $1, jsonb_build_object('a', 'b' || g, 'k', 'stop') FROM generate_series(1, 5) g`, [FULL]);
const second = await as(LEO, `SELECT bw_bring_songs($1, $2) AS r`, [VELVET, [FULL]]);
ok(second.rows[0]?.r.added === 1, `a song with no room left for all is brought (${second.error ?? 'ok'})`);
ok((await q(`SELECT count(*)::int AS n FROM song_personal_marks p JOIN songs s ON s.id = p.song_id WHERE s.title = 'Full Page' AND s.id <> $1`, [FULL]))[0].n === 500, 'as far as five hundred');

// ── 5. Gone, or not ─────────────────────────────────────────────────────────
await q(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [VELVET, PRIYA]);
ok((await read(ANA)).length === 2 && (await read(PRIYA)).length === 0, 'a removed member: the marks stay, and they read none');
// Somebody else runs the bands she was the only admin of.
for (const band of [VELVET, LARKS]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = 'admin'`, [band, OTTO]);
const gone = await db.query(`DELETE FROM profiles WHERE id = $1`, [ANA]).then(() => null, (e) => e.message);
if (gone) console.log('     (the account: ', gone, ')');
const after = await q(`SELECT id, written_by FROM song_band_pencil_marks WHERE song_id = $1 ORDER BY id`, [HARBOR]);
ok(!gone && after.length === 2 && after.find((r) => r.id === M1).written_by === null, 'a deleted account leaves them to the band');
await q(`DELETE FROM songs WHERE id = $1`, [HARBOR]);
ok(!(await q(`SELECT 1 FROM song_band_pencil_marks WHERE song_id = $1`, [HARBOR])).length, 'gone with the song');

// ── 6. The check and the undo ───────────────────────────────────────────────
const checks = await q(readFileSync(`${REPO}/supabase/checks/365_band_pencil_marks.sql`, 'utf8'));
ok(checks.length === 8 && checks.every((r) => r.ok === true), `the check says true (${checks.filter((r) => r.ok !== true).map((r) => r.what).join(', ') || 'all'})`);
const release = await q(readFileSync(`${REPO}/supabase/checks/release_migrations.sql`, 'utf8')).catch((e) => e.message);
const row = Array.isArray(release) ? release.find((r) => Object.values(r).includes('365')) : null;
ok(!!row && Object.values(row).includes(true), `its row in release_migrations.sql is true (${Array.isArray(release) ? JSON.stringify(row) : release})`);
const undo = undoOf(MIG);
for (const time of ['', ', and twice']) {
  const said = await db.exec(undo).then(() => null, (e) => e.message);
  if (said) await db.exec('ROLLBACK');
  ok(!said, `the undo runs${time}${said ? `: ${said}` : ''}`);
}
const left = schemaDiff(schemaBefore, await schemaOf(db));
ok(!left.length, `after it the schema is what it was${left.length ? `: ${left.join('; ')}` : ''}`);
await db.exec(readFileSync(MIG, 'utf8'));
ok((await q(`SELECT count(*)::int AS n FROM song_band_pencil_marks`))[0].n === 0, 'and 365 can go on again');
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
