// Migration 334 (Repertoire 2.0, block 10): what a person writes on a song with the pencil.
// On the whole real schema. Checks:
//   1. mine is saved, changed, moved and rubbed out; only on a song I can read;
//   2. nobody else reads, changes or deletes it: not a bandmate, not an admin, not signed out;
//   3. two devices of one person keep both what they wrote; the same change sent twice is one;
//   4. a note of 2,000 letters fits whole, in any alphabet; not one more; five hundred on a song;
//   5. today's notes (109) are as they were, letter by letter;
//   6. brought to My songs: mine come, others' don't; gone with the song and with the account;
//   7. run twice, the check says true, the undo leaves the schema as it was.
// Failing first: with /dev/null as 334 there is no such table.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_personal_marks.pglite.mjs <repo> [334-file]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/334_song_personal_marks.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '333' });
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [LEO, MARTA, PRIYA, OTTO] = [1, 2, 3, 4].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [HARBOR, THEIRS] = [21, 22].map(id);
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

for (const [u, n] of [[LEO, 'Leo'], [MARTA, 'Marta'], [PRIYA, 'Priya'], [OTTO, 'Otto']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $4)`, [VELVET, OWLS, PRIYA, OTTO]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member') ON CONFLICT DO NOTHING`, [VELVET, LEO, MARTA]);
await q(`INSERT INTO band_members (band_id, user_id, role) SELECT $1, $2, 'admin' WHERE NOT EXISTS (SELECT 1 FROM band_members WHERE band_id = $1 AND user_id = $2)`, [VELVET, PRIYA]);
await q(`INSERT INTO songs (id, band_id, title, status, lyrics) VALUES ($1, $2, 'Harbor Lights', 'ready', $5), ($3, $4, 'Somewhere Else', 'ready', NULL)`, [HARBOR, VELVET, THEIRS, OWLS, 'Harbor lights on the water\nFerry turning home']);
// Today's notes, the longest there can be among them.
const long = 'è'.repeat(1999) + '。';
const anchors = [{ type: 'song' }, { type: 'line', line: 'ferry turning home', occ: 0 }, { type: 'word', line: 'harbor lights on the water', occ: 0, word: 4 }, { type: 'chord', line: 'a line that is gone', occ: 1, chord: 'G' }];
for (const [i, a] of anchors.entries()) await q(`INSERT INTO song_personal_notes (song_id, user_id, anchor, body) VALUES ($1, $2, $3, $4)`, [HARBOR, LEO, JSON.stringify(a), i === 1 ? long : `Note ${i}`]);
const notes = () => q(`SELECT id, song_id, user_id, anchor, body, created_at, updated_at FROM song_personal_notes ORDER BY id`);
const letters = async () => (await q(`SELECT sum(char_length(body))::int AS n FROM song_personal_notes`))[0].n;
const [notesBefore, lettersBefore] = [JSON.stringify(await notes()), await letters()];
const schemaBefore = await schemaOf(db);

for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon`);

const [M1, M2, M3] = [101, 102, 103].map(id);
const save = (uid, mark, mid, song = HARBOR, of = uid) =>
  as(uid, `INSERT INTO song_personal_marks (id, song_id, user_id, mark) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET mark = excluded.mark RETURNING id`, [mid, song, of, JSON.stringify(mark)]);
const read = async (uid) => (await as(uid, `SELECT id, mark, updated_at FROM song_personal_marks ORDER BY id`)).rows;
const breath = { a: 'ferry turning home|0|1', k: 'breath' };

// ── 1. Mine ─────────────────────────────────────────────────────────────────
ok((await save(LEO, breath, M1)).n === 1, 'a mark of mine is saved');
ok((await save(LEO, breath, M1)).n === 1 && (await read(LEO)).length === 1, 'sent again after a lost answer: still one');
ok((await save(LEO, { ...breath, a: 'ferry turning home|0|2' }, M1)).n === 1 && (await read(LEO))[0].mark.a.endsWith('|2'), 'moved to another word');
await as(LEO, `UPDATE song_personal_marks SET song_id = $1, user_id = $2 WHERE id = $3`, [THEIRS, LEO, M1]);
ok((await q(`SELECT song_id FROM song_personal_marks WHERE id = $1`, [M1]))[0].song_id === HARBOR, 'it never changes song');
ok((await save(LEO, breath, M2, THEIRS)).code === '42501', 'not on a song of a band I am not in');

// ── 2. Nobody else's eyes ───────────────────────────────────────────────────
ok((await q(`SELECT role FROM band_members WHERE band_id = $1 AND user_id = $2`, [VELVET, PRIYA]))[0]?.role === 'admin', '(Priya is the band\'s admin)');
for (const [uid, who] of [[MARTA, 'a bandmate'], [PRIYA, 'the band\'s admin'], [OTTO, 'another band\'s admin']]) {
  ok((await read(uid)).length === 0, `${who} reads nothing`);
  ok((await as(uid, `UPDATE song_personal_marks SET mark = '{"a":"x","k":"stop"}' WHERE id = $1`, [M1])).n === 0, `${who} changes nothing`);
  ok((await as(uid, `DELETE FROM song_personal_marks WHERE id = $1`, [M1])).n === 0, `${who} deletes nothing`);
  ok((await save(uid, breath, M1)).code === '42501', `${who} can't write over it by its id`);
  ok((await save(uid, breath, M3, HARBOR, LEO)).code === '42501', `${who} can't write in my name`);
}
for (const sql of [`SELECT * FROM song_personal_marks`, `INSERT INTO song_personal_marks (song_id, user_id, mark) VALUES ('${HARBOR}', '${LEO}', '{"a":"x","k":"stop"}')`, `DELETE FROM song_personal_marks`])
  ok((await as(null, sql)).code === '42501', `signed out: ${sql.split(' ')[0].toLowerCase()} refused`);
ok((await as(PRIYA, `SELECT bw_trg_personal_mark()`)).error !== undefined, 'the trigger\'s function is nobody\'s to call');
ok((await save(MARTA, { ...breath, k: 'circle' }, M3)).n === 1 && (await read(MARTA)).length === 1 && (await read(LEO)).length === 1, 'the same word, two people: each their own');
await as(PRIYA, `DELETE FROM song_personal_marks`);
ok((await q(`SELECT 1 FROM song_personal_marks`)).length === 2, 'an admin who deletes them all deletes none');

// ── 3. Two devices ──────────────────────────────────────────────────────────
await save(LEO, { a: 'harbor lights on the water|0|0', k: 'circle' }, id(201));
await save(LEO, { a: 'harbor lights on the water|0|4', k: 'marker', t: 'y' }, id(202));
ok((await read(LEO)).length === 3, 'written with no signal on two devices: both are there');
ok((await as(LEO, `DELETE FROM song_personal_marks WHERE id = $1`, [id(202)])).n === 1 && (await as(LEO, `DELETE FROM song_personal_marks WHERE id = $1`, [id(202)])).n === 0, 'rubbed out on one, then on the other: gone, and no error');

// ── 4. How much ─────────────────────────────────────────────────────────────
ok((await save(LEO, { a: 'ferry turning home|0|0', k: 'text', t: '😀'.repeat(2000) }, id(203))).n === 1, 'two thousand letters, four bytes each');
ok((await save(LEO, { a: 'ferry turning home|0|0', k: 'text', t: 'a'.repeat(2001) }, id(204))).code === '23514', 'not one more');
ok((await save(LEO, { a: 'x', k: 'draw', d: '1'.repeat(17000) }, id(204))).code === '23514', 'nor a line that never ends');
for (const bad of [[], 'x', { k: 'stop' }, { a: 1, k: 'stop' }, { a: 'x' }]) ok((await save(LEO, bad, id(204))).code === '23514', `not a mark: ${JSON.stringify(bad)}`);
const has = (await read(LEO)).length;
await as(LEO, `INSERT INTO song_personal_marks (song_id, mark) SELECT $1, jsonb_build_object('a', 'w' || g, 'k', 'stop') FROM generate_series(1, $2::int) g`, [HARBOR, 500 - has]);
ok((await read(LEO)).length === 500, 'five hundred on a song');
const over = await save(LEO, breath, id(205));
ok(over.code === '23514' && /too_many_marks/.test(over.error), 'the next one says so');
ok((await save(LEO, breath, M1)).n === 1, 'one of the five hundred still changes');
ok((await save(MARTA, breath, id(206))).n === 1, 'and a bandmate has their own five hundred');

// ── 5. Today's notes ────────────────────────────────────────────────────────
ok(JSON.stringify(await notes()) === notesBefore, 'today\'s notes are as they were');
ok((await letters()) === lettersBefore && lettersBefore > 2000, `letters before and after: ${lettersBefore}, ${await letters()}`);

// ── 6. To My songs, and gone ────────────────────────────────────────────────
await as(LEO, `DELETE FROM song_personal_marks WHERE mark ->> 'k' = 'stop'`);
for (const [i, m] of (await q(`SELECT id FROM song_personal_marks WHERE user_id = $1 ORDER BY id`, [LEO])).entries()) await q(`UPDATE song_personal_marks SET mark = mark || jsonb_build_object('n', $2::int) WHERE id = $1`, [m.id, i]);
await q(`ALTER TABLE song_personal_marks DISABLE TRIGGER song_personal_marks_keep`);
await q(`UPDATE song_personal_marks SET created_at = '2026-12-20T20:00:00Z'::timestamptz - (mark ->> 'n')::int * interval '1 minute' WHERE user_id = $1`, [LEO]);
await q(`ALTER TABLE song_personal_marks ENABLE TRIGGER song_personal_marks_keep`);
const order = (rows) => rows.map((r) => r.n).join();
const orderWas = order(await q(`SELECT mark ->> 'n' AS n FROM song_personal_marks WHERE song_id = $1 AND user_id = $2 ORDER BY created_at, id`, [HARBOR, LEO]));
const kept = (await read(LEO)).map((r) => JSON.stringify(r.mark)).sort();
const brought = await as(LEO, `SELECT bw_bring_songs($1, $2) AS r`, [VELVET, [HARBOR]]);
ok(brought.rows[0]?.r.added === 1, `brought to My songs (${brought.error ?? 'one song'})`);
const there = await q(`SELECT user_id, mark FROM song_personal_marks WHERE song_id <> $1`, [HARBOR]);
ok(there.every((r) => r.user_id === LEO) && JSON.stringify(there.map((r) => JSON.stringify(r.mark)).sort()) === JSON.stringify(kept) && kept.length === 3, `my marks came whole, nobody else's (${there.length})`);
const orderIs = order(await q(`SELECT mark ->> 'n' AS n FROM song_personal_marks WHERE song_id <> $1 ORDER BY created_at, id`, [HARBOR]));
ok(orderIs === orderWas && orderIs.length === 5, `in the order they were written (${orderWas}, ${orderIs})`);
ok((await q(`SELECT count(*)::int AS n FROM song_personal_notes WHERE song_id <> $1`, [HARBOR]))[0].n === anchors.length, 'and my notes, as before 334');
ok((await as(LEO, `UPDATE song_personal_marks SET mark = mark || '{"t":"mine"}' WHERE song_id <> $1`, [HARBOR])).n === 3, 'I write on my own song');
await q(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [VELVET, MARTA]);
ok((await read(MARTA)).length === 2 && (await save(MARTA, breath, id(207))).code === '42501', 'who leaves the band keeps theirs, and writes no more there');
await q(`DELETE FROM profiles WHERE id = $1`, [MARTA]);
ok(!(await q(`SELECT 1 FROM song_personal_marks WHERE user_id = $1`, [MARTA])).length, 'gone with the account');
await q(`DELETE FROM songs WHERE id = $1`, [HARBOR]);
ok(!(await q(`SELECT 1 FROM song_personal_marks WHERE song_id = $1`, [HARBOR])).length, 'gone with the song');

// ── 7. The check and the undo ───────────────────────────────────────────────
const checks = await q(readFileSync(`${REPO}/supabase/checks/334_song_personal_marks.sql`, 'utf8'));
ok(checks.length === 7 && checks.every((r) => r.ok === true), `the check says true (${checks.filter((r) => r.ok !== true).map((r) => r.what).join(', ') || 'all'})`);
const undo = undoOf(MIG);
for (const time of ['', ', and twice']) {
  const said = await db.exec(undo).then(() => null, (e) => e.message);
  if (said) await db.exec('ROLLBACK');
  ok(!said, `the undo runs${time}${said ? `: ${said}` : ''}`);
}
const left = schemaDiff(schemaBefore, await schemaOf(db));
ok(!left.length, `after it the schema is what it was${left.length ? `: ${left.join('; ')}` : ''}`);
await db.exec(readFileSync(MIG, 'utf8'));
ok((await q(`SELECT count(*)::int AS n FROM song_personal_marks`))[0].n === 0, 'and 334 can go on again');
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
