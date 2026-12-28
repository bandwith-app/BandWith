// Migration 346: songs.score_shift, how far the band has moved a song from its digital score's file. On the whole
// real schema. Checks:
//   1. the column: 0 on every song, -11..11, read and written by people signed in; a save without it keeps it;
//   2. a score file added, replaced or removed puts it at 0; the same file saved again keeps it;
//   3. a copy to another band starts at 0; a My songs copy carries it, and it goes with the key when a change is
//      taken or accepted between the two;
//   4. run twice leaves the same, and the undo written in 346 gives back the schema from before.
// Failing first: with /dev/null as 346 there is no score_shift (ERROR).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_score_shift.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/346_song_score_shift.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '344' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects, songs TO authenticated`);
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result
const checked = (await db.query(readFileSync(`${REPO}/supabase/checks/346_song_score_shift.sql`, 'utf8'))).rows;

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIYA, LEO] = [1, 2].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [HARBOR] = [21].map(id);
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
const shift = async (song = HARBOR) => (await one(`SELECT score_shift AS n FROM songs WHERE id = $1`, [song])).n;
const move = (n, key, song = HARBOR, uid = PRIYA) => as(uid, `UPDATE songs SET score_shift = $2, key = $3 WHERE id = $1`, [song, n, key]);

// ── 1. The column ───────────────────────────────────────────────────────────
ok(checked.length === 5 && checked.every((r) => r.ok), `its own check says yes (${checked.filter((r) => !r.ok).map((r) => r.what)})`);
ok((await shift()) === 0, 'a song starts at 0');
ok(!(await move(2, 'G')).error && (await shift()) === 2, 'an admin writes it with the key');
ok(!!(await move(12, 'F')).error && !!(await move(-12, 'F')).error, 'outside -11..11: refused');
await as(PRIYA, `UPDATE songs SET bpm = 92 WHERE id = $1`, [HARBOR]);
ok((await shift()) === 2, 'a save without it (an app from before) keeps it');
ok((await as(LEO, `SELECT score_shift FROM songs WHERE id = $1`, [HARBOR])).rows[0]?.score_shift === 2, 'a member reads it');

// ── 2. The score file ───────────────────────────────────────────────────────
const file = async (name) => {
  const path = `${VELVET}/${HARBOR}/${name}.musicxml`;
  await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-scores', $1, '{"size": 100}') ON CONFLICT DO NOTHING`, [path]);
  return path;
};
const save = async (name) => rpc(PRIYA, `bw_save_score($1, $2, 'a.musicxml', '[{"id": "P1", "name": "Voice"}]'::jsonb, NULL, 'file', '{}'::jsonb)`, [HARBOR, await file(name)]);
await save('one');
ok((await shift()) === 0, 'a score added: 0');
await move(3, 'G#');
await save('one');
ok((await shift()) === 3, 'the same file saved again keeps it');
await save('two');
ok((await shift()) === 0, 'another file: 0');
await move(-2, 'Eb');
await rpc(PRIYA, `bw_remove_score($1)`, [HARBOR]);
ok((await shift()) === 0, 'removed: 0');

// ── 3. Between bands and My songs ───────────────────────────────────────────
await save('three');
await move(2, 'G');
const copy = await rpc(PRIYA, `bw_copy_song_to_band($1, $2)`, [HARBOR, OWLS]);
ok(typeof copy === 'string' && (await shift(copy)) === 0, 'copied to another band (no score travels): 0');

const space = (await as(LEO, `SELECT bw_my_space(true) AS id`)).rows[0].id;
await rpc(LEO, 'bw_bring_songs($1, $2)', [VELVET, [HARBOR]]);
const mine = (await one(`SELECT id FROM songs WHERE band_id = $1`, [space])).id;
ok((await shift(mine)) === 2, 'brought to My songs: it shows the band\'s score, as far');

await move(4, 'A');
const seen = (await one(`SELECT bw_song_fields(s) AS f FROM songs s WHERE id = $1`, [HARBOR])).f;
ok((await rpc(LEO, 'bw_take_band_song($1, $2, $3, $4)', [mine, VELVET, ['key'], seen])).song?.score_shift === 4 && (await shift(mine)) === 4, 'the band\'s key taken: its number with it');

await move(5, 'A#', mine, LEO);
const sent = await rpc(LEO, 'bw_propose_song($1, $2)', [mine, VELVET]);
ok(sent.status === 'pending' && (await shift()) === 4, 'sent to the admins: nothing moves yet');
await move(6, 'B', mine, LEO); // changed after it was sent: what was sent is what counts
const asNow = (await one(`SELECT bw_song_fields(s) AS f FROM songs s WHERE id = $1`, [HARBOR])).f;
ok((await rpc(PRIYA, `bw_review_song_version($1, 'accept', $2, NULL, $3)`, [sent.suggestion_id, ['key'], asNow])).status === 'accepted' && (await shift()) === 5 && (await one(`SELECT key FROM songs WHERE id = $1`, [HARBOR])).key === 'A#', 'accepted: the key with the number it was sent with');

// An admin's own My songs change goes straight in.
await rpc(PRIYA, 'bw_bring_songs($1, $2)', [VELVET, [HARBOR]]);
const priyas = (await one(`SELECT k.song_id AS id FROM song_links k WHERE k.owner_id = $1 AND k.source_song_id = $2`, [PRIYA, HARBOR])).id;
await move(-1, 'E', priyas, PRIYA);
const hers = (await one(`SELECT bw_song_fields(s) AS f FROM songs s WHERE id = $1`, [HARBOR])).f;
ok((await rpc(PRIYA, 'bw_propose_song($1, $2, NULL, $3)', [priyas, VELVET, hers])).status === 'added' && (await shift()) === -1, 'an admin\'s own, in at once, with its number');

// ── 4. The undo ─────────────────────────────────────────────────────────────
await db.exec(undoOf(MIG));
const diff = schemaDiff(before, await schemaOf(db));
ok(!diff.length, `the undo gives back the schema from before (${JSON.stringify(diff)})`);
await db.exec(mig);
ok((await shift()) === 0, 'and 346 runs again after it');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
