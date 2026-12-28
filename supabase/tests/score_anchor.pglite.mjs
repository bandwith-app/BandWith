// Migration 346: song_scores.anchor, what a song was when its score's file arrived. On the whole real schema.
//   1. a score that is there takes its song as it is now; 2. a new file, by bw_save_score, takes the song, or what
//   the app sent with it; the same file saved again keeps it; another file replaces it; 3. the song changing moves
//   nothing; members of the band read it, nobody writes it; 4. run twice leaves the same, and the undo gives back
//   the schema from before. Failing first: with /dev/null as 346 there is no anchor.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node score_anchor.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/346_score_anchor.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '344' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects, songs TO authenticated`);
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIYA, LEO] = [1, 2].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [HARBOR, FERRY] = [21, 22].map(id);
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
const rpc = async (uid, sql, args) => { const r = await as(uid, `SELECT ${sql} AS r`, args); if (r.error) console.log('     ', r.error); return r.error ? { error: r.error } : r.rows[0].r; };

for (const [u, n] of [[PRIYA, 'Priya'], [LEO, 'Leo']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $3)`, [VELVET, OWLS, PRIYA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'member'), ($1, $4, 'admin'), ($2, $4, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [VELVET, OWLS, LEO, PRIYA]);
await q(`INSERT INTO songs (id, band_id, title, status, key, bpm) VALUES ($1, $2, 'Harbor Lights', 'ready', 'F', 90)`, [HARBOR, VELVET]);
await q(`UPDATE songs SET lyrics = $2, chord_chart = $3 WHERE id = $1`, [HARBOR, '# Verse 1\n[F]Harbor [C7/E]lights {all}[Bb]on',
  { sections: [{ label: 'A', bars: [{ chords: ['F', 'C7'] }, { chords: ['%'] }] }, { bars: [] }] }]);
await q(`INSERT INTO songs (id, band_id, title, status) VALUES ($1, $2, 'Night Ferry', 'ready')`, [FERRY, VELVET]);
const save = async (song, name, form = null) => {
  const path = `${VELVET}/${song}/${name}.musicxml`;
  await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-scores', $1, '{"size": 100}') ON CONFLICT DO NOTHING`, [path]);
  const r = await rpc(PRIYA, `bw_save_score($1, $2, 'a.musicxml', '[{"id": "P1", "name": "Voice"}]'::jsonb, $3::jsonb, 'file', '{}'::jsonb)`, [song, path, form && JSON.stringify(form)]);
  if (r?.error) throw new Error(r.error);
};
const anchor = async (song = HARBOR) => (await one(`SELECT anchor FROM song_scores WHERE song_id = $1`, [song]))?.anchor;
const now = { key: 'F', chart: ['F', 'C7', '%'], lyrics: ['F', 'C7/E', 'Bb'] };
const same = (a, b) => JSON.stringify([a?.key, a?.chart, a?.lyrics]) === JSON.stringify([b?.key, b?.chart, b?.lyrics]);

// ── 1. The scores there are ─────────────────────────────────────────────────
await save(HARBOR, 'one');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result
ok(same(await anchor(), now), `a score that was there takes its song (${JSON.stringify(await anchor())})`);
const checked = (await db.query(readFileSync(`${REPO}/supabase/checks/346_score_anchor.sql`, 'utf8'))).rows;
ok(checked.length === 4 && checked.every((r) => r.ok), `its own check says yes (${checked.filter((r) => !r.ok).map((r) => r.what)})`);

// ── 2. A file arrives ───────────────────────────────────────────────────────
await q(`UPDATE songs SET key = 'G' WHERE id = $1`, [HARBOR]);
ok((await anchor()).key === 'F', 'the song changing moves nothing');
await save(HARBOR, 'one');
ok((await anchor()).key === 'F', 'the same file saved again keeps it');
await save(HARBOR, 'two');
ok((await anchor()).key === 'G', 'another file takes the song as it is');
const sent = { key: 'D', chart: ['D'], lyrics: [] };
await save(HARBOR, 'three', { anchor: sent, measures: [], chart: { sections: [] } });
ok(same(await anchor(), sent), 'what the app sent with the file');
await save(HARBOR, 'three', { anchor: { key: 'A', chart: [], lyrics: [] } });
ok(same(await anchor(), sent), 'not with the same file again');
await save(HARBOR, 'four', { anchor: 'nonsense' });
ok((await anchor()).key === 'G', 'something else in its place: the song');
await save(FERRY, 'five');
ok(same(await anchor(FERRY), { key: null, chart: [], lyrics: [] }), 'a song with no key and no chords');
ok(!!(await rpc(PRIYA, `bw_remove_score($1)`, [FERRY])) && (await anchor(FERRY)) === undefined, 'removed, its anchor goes with it');

await q(`UPDATE songs SET lyrics = $2 WHERE id = $1`, [HARBOR, '[C]'.repeat(60000)]);
await save(HARBOR, 'seven');
ok((await anchor()) === null, 'a song too big to keep: no anchor, and the save goes through');
await q(`UPDATE songs SET lyrics = NULL WHERE id = $1`, [HARBOR]);
await save(HARBOR, 'eight');

// ── 3. Who reads and writes ─────────────────────────────────────────────────
ok((await as(LEO, `SELECT anchor FROM song_scores WHERE song_id = $1`, [HARBOR])).rows.length === 1, 'a member reads it');
ok(!!(await as(PRIYA, `UPDATE song_scores SET anchor = NULL WHERE song_id = $1`, [HARBOR])).error, 'not even an admin writes it');
ok(!!(await as(PRIYA, `SELECT bw_score_anchor($1)`, [HARBOR])).error, 'nor calls what reads the song for it');

// ── 4. The undo ─────────────────────────────────────────────────────────────
await db.exec(undoOf(MIG));
const diff = schemaDiff(before, await schemaOf(db));
ok(!diff.length, `the undo gives back the schema from before (${JSON.stringify(diff)})`);
await db.exec(mig);
ok((await anchor()).key === 'G', 'and 346 runs again after it');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
