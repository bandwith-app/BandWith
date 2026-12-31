// Migration 366: a set's own name, and the spares. On the whole real schema. Checks:
//   1. names and the spares mark are written with the save, trimmed and cut at 40; null takes them off;
//   2. a list without them (an older app, Stage's order) keeps them with their set: moved, reordered, a song added;
//   3. "expected" with them: another admin's rename is a conflict;
//   4. an older app's calls get the same answers as before;
//   5. a song alone moved out of the spares by a list that says so is a normal song;
//   6. who: admins only; twice, the check, the undo.
// Failing first: with /dev/null as 366 nothing is written.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node set_names.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/366_set_names.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '364' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON setlist_songs TO authenticated; GRANT SELECT ON setlists TO authenticated`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, BAND, SL] = [1, 3, 11, 21].map(id);
const [S1, S2, S3, S4, S5] = [31, 32, 33, 34, 35].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
for (const [u, n] of [[ANA, 'Ana'], [LEO, 'Leo']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [BAND, ANA]);
for (const [u, role] of [[ANA, 'admin'], [LEO, 'member']]) await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [BAND, u, role]);
for (const [s, t] of [[S1, 'Harbor Lights'], [S2, 'Paper Boats'], [S3, 'Night Ferry'], [S4, 'Canal Street'], [S5, 'Low Tide']])
  await q(`INSERT INTO songs (id, band_id, title, added_by) VALUES ($1, $2, $3, $4)`, [s, BAND, t, ANA]);

const seed = async () => {
  await q(`DELETE FROM setlists WHERE id = $1`, [SL]);
  await q(`DELETE FROM setlist_song_tombstones`);
  await q(`INSERT INTO setlists (id, band_id, name, song_count, created_by) VALUES ($1, $2, 'Rooftop Session', 0, $3)`, [SL, BAND, ANA]);
};
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : ''}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return r.rows;
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, code: e.code };
  }
};
const save = async (uid, songs, name = null, expected = null) => {
  const r = await as(uid, `SELECT bw_save_setlist_songs($1, $2::jsonb, $3, $4::jsonb) AS r`, [SL, JSON.stringify(songs), name, expected && JSON.stringify(expected)]);
  return r.error ? r : r[0].r;
};
const rows = () => q(`SELECT * FROM setlist_songs WHERE setlist_id = $1 ORDER BY set_number, position`, [SL]);
/** "1:Harbor Warm-up" style: set number, song number, mark. */
const look = async () => (await rows()).map((r) => `${r.set_number}:${Number(r.song_id.slice(-2)) - 30}${r.set_name ? `:${r.set_name}` : ''}${r.spare ? ':spare' : ''}`).join(' ');
const e = (song_id, set_number, more = {}) => ({ song_id, set_number, ...more });
const marked = () => [
  e(S1, 1, { set_name: 'Warm-up', spare: false }), e(S2, 1, { set_name: 'Warm-up', spare: false }),
  e(S3, 2, { set_name: null, spare: false }), e(S4, 3, { set_name: null, spare: true }),
];

// What an older app is answered before 366.
const older = async () => {
  await seed();
  const out = [await save(ANA, [e(S1, 1), e(S2, 2)]), await save(ANA, [e(S2, 1)], null, { songs: [e(S1, 1)] })];
  return JSON.stringify(out).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (x) => (x.startsWith('00000000') ? x : 'new'));
};
const was = await older();
const before = await schemaOf(db);

await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));
const is = await older();
ok(is === was, `an app that names no set: the same answers as before${is === was ? '' : `\n     was ${was}\n     is  ${is}`}`);

await seed();
let r = await save(ANA, marked());
ok(!r.error && (await look()) === '1:1:Warm-up 1:2:Warm-up 2:3 3:4:spare', `written with the songs (${r.error ?? (await look())})`);
await save(ANA, [e(S1, 1, { set_name: `  ${'x'.repeat(45)}  `, spare: false })]);
ok((await rows())[0].set_name === 'x'.repeat(40), 'trimmed, cut at 40');
await save(ANA, [e(S1, 1, { set_name: '   ', spare: false })]);
ok((await rows())[0].set_name === null, 'empty is no name');

// ── an older app keeps them ──
await seed();
await save(ANA, marked());
await save(ANA, [e(S3, 1), e(S2, 2), e(S1, 2), e(S4, 3)]);
ok((await look()) === '1:3 2:2:Warm-up 2:1:Warm-up 3:4:spare', `sets swapped, songs reordered: the name goes with its set (${await look()})`);
await save(ANA, [e(S3, 1), e(S2, 2), e(S1, 2), e(S5, 2), e(S4, 3)]);
ok((await look()) === '1:3 2:2:Warm-up 2:1:Warm-up 2:5:Warm-up 3:4:spare', `a song added takes its set's (${await look()})`);
await save(ANA, [e(S3, 1), e(S2, 1), e(S1, 1), e(S4, 1), e(S5, 2)]);
ok((await look()) === '1:3:Warm-up 1:2:Warm-up 1:1:Warm-up 1:4:Warm-up 2:5', `sets merged: the one with most songs stays, a spare moved into it is a song (${await look()})`);
await seed();
await save(ANA, marked());
await save(ANA, [e(S1, 1), e(S2, 1), e(S3, 2), e(S5, 3)]);
ok((await look()) === '1:1:Warm-up 1:2:Warm-up 2:3 3:5:spare', `every other set as it was, the last one keeps its number: the same block, still the Spares (${await look()})`);
await seed();
await save(ANA, marked());
await save(ANA, [e(S1, 1), e(S2, 1), e(S5, 3)]);
ok((await look()) === '1:1:Warm-up 1:2:Warm-up 3:5', `another set changed too: in doubt it is played (${await look()})`);
await seed();
await save(ANA, marked());
await save(ANA, [e(S2, 1), e(S1, 1), e(S3, 2), e(S5, 3)]);
ok((await look()) === '1:2:Warm-up 1:1:Warm-up 2:3 3:5', `a set only reordered is changed too (${await look()})`);
await seed();
await save(ANA, marked());
await save(ANA, [e(S1, 1), e(S2, 1), e(S3, 2)]);
ok((await look()) === '1:1:Warm-up 1:2:Warm-up 2:3', `the spares taken out are gone (${await look()})`);

// ── in doubt a song is played ──
/** Set 1 = the first `played` songs, the rest are Spares. */
const start = async (played, spares, name = null) => {
  await seed();
  await save(ANA, [...played.map((s) => e(s, 1, { set_name: name, spare: false })), ...spares.map((s) => e(s, 2, { set_name: null, spare: true }))]);
};
/** What an older app sends; twice, as an outbox may (the second changes nothing). */
const old = async (list, want, msg) => {
  await save(ANA, list);
  const once = await look();
  await save(ANA, list);
  const twice = await look();
  ok(once === want && twice === want, `${msg} (${once}${twice === once ? '' : `, again ${twice}`})`);
};
await start([S1], [S2, S3, S4], 'Warm-up');
await old([e(S1, 1), e(S2, 1), e(S3, 1), e(S4, 2)], '1:1:Warm-up 1:2:Warm-up 1:3:Warm-up 2:4:spare', 'two spares moved into Set 1: they are played, the one left is the spare');
await start([S1, S2], [S3, S4, S5], 'Warm-up');
await old([e(S1, 1), e(S2, 1), e(S3, 1), e(S4, 1), e(S5, 1)], '1:1:Warm-up 1:2:Warm-up 1:3:Warm-up 1:4:Warm-up 1:5:Warm-up', 'the break between 2 songs and 3 spares removed: all 5 are played');
await start([S1], [S2, S3]);
await old([e(S1, 1), e(S2, 2), e(S3, 1)], '1:1 1:3 2:2:spare', 'one spare moved into Set 1');
await start([S1, S2], [S3, S4]);
await old([e(S1, 1), e(S2, 2), e(S3, 2), e(S4, 2)], '1:1 2:2 2:3 2:4', 'a played song moved into the Spares: the mix is a normal set');
await start([S1], [S2, S3]);
await old([e(S1, 1), e(S3, 2), e(S2, 2)], '1:1 2:3:spare 2:2:spare', 'the spares reordered');
await start([S1], [S2, S3]);
await old([e(S1, 1), e(S2, 2), e(S3, 2), e(S4, 2)], '1:1 2:2:spare 2:3:spare 2:4:spare', 'a song added to the Spares');
await start([S1], [S2]);
await old([e(S1, 1), e(S3, 1), e(S2, 2)], '1:1 1:3 2:2:spare', 'a song added to Set 1');
await start([S1], [S2, S3]);
await old([e(S1, 1)], '1:1', 'every spare deleted');
await start([S1], [S2], 'Warm-up');
await old([e(S2, 1), e(S1, 2)], '1:2:spare 2:1:Warm-up', 'one song each, the two sets swapped: the spare is still the spare');
await start([S1], [S2, S3, S4]);
await old([e(S1, 1), e(S2, 2), e(S3, 3), e(S4, 3)], '1:1 2:2 3:3:spare 3:4:spare', 'the Spares split in two: only one of the two is Spares');
await start([S1], [S2, S3]);
await old([e(S1, 1), e(S2, 2), e(S3, 3)], '1:1 2:2 3:3:spare', 'split evenly: the last one');

await start([S1, S2], [S3, S1]);
await old([e(S2, 1), e(S3, 2), e(S1, 2)], '1:2 2:3:spare 2:1:spare', 'the played copy of a song taken out: the spare copy keeps its own row');
await start([S1, S2], [S3, S1]);
await old([e(S1, 1), e(S2, 1), e(S3, 2)], '1:1 1:2 2:3:spare', 'the spare copy taken out: the played one keeps its row');

// ── conflicts ──
await seed();
await save(ANA, marked());
const loaded = { songs: marked().map(({ song_id, set_number, set_name, spare }) => ({ song_id, set_number, set_name, spare })) };
await q(`UPDATE setlist_songs SET set_name = 'Late' WHERE setlist_id = $1 AND set_number = 1`, [SL]);
r = await save(ANA, marked(), null, loaded);
ok(r.conflict === true && r.current.songs[0].set_name === 'Late', `a name changed meanwhile is a conflict (${JSON.stringify(r).slice(0, 90)})`);
r = await save(ANA, marked(), null, { songs: r.current.songs });
ok(r.saved === true && (await rows())[0].set_name === 'Warm-up', '"save mine instead" writes mine');
r = await save(ANA, [e(S1, 1), e(S2, 1), e(S3, 2), e(S4, 3)], null, { songs: [e(S1, 1), e(S2, 1), e(S3, 2), e(S4, 3)] });
ok(r.saved === true && (await look()) === '1:1:Warm-up 1:2:Warm-up 2:3 3:4:spare', 'an older app, with its own expected: no conflict, the marks stay');

// ── a spare moved into a set, said by the list ──
await save(ANA, [...marked().slice(0, 3), e(S4, 2, { set_name: null, spare: false })]);
ok((await look()) === '1:1:Warm-up 1:2:Warm-up 2:3 2:4', `into a set: a normal song (${await look()})`);

// ── who, and the migration ──
r = await save(LEO, marked());
ok(r.code === '42501', 'a member can’t');
r = await as(LEO, `SELECT set_name, spare FROM setlist_songs WHERE setlist_id = $1`, [SL]);
ok(!r.error && r.length === 4, `a member reads them (${r.error ?? r.length})`);
r = await as(ANA, `SELECT bw_setlist_set_marks($1, '[]', '[]')`, [SL]);
ok(r.code === '42501', 'the helper is not called from outside');
const check = await q(readFileSync(`${REPO}/supabase/checks/366_set_names.sql`, 'utf8'));
ok(check.length === 5 && check.every((x) => x.ok === true), `its check: every row true (${check.filter((x) => !x.ok).map((x) => x.what)})`);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
const now = await schemaOf(db);
const left = schemaDiff(before, now);
if (left.length) { const k = 'function bw_save_setlist_songs(uuid,jsonb,text,jsonb)'; const a = before.get(k).split('\n'), b = now.get(k).split('\n'); console.log(a.filter((l) => !b.includes(l)), b.filter((l) => !a.includes(l))); }
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
await db.exec(readFileSync(MIG, 'utf8'));
await save(ANA, marked());
ok((await rows()).some((x) => x.spare), 'and 366 can go on again');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
