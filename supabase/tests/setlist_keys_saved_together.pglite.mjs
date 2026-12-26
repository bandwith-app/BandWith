// Migration 340: a setlist saved with its keys, in one go. On the whole real schema. Checks:
//   1. an app that sends no key (1.1.0): the same calls before and after 340 leave the same rows and get the same
//      answers, field by field, conflicts and refusals too;
//   2. a key sent is written with the rest: on a row kept, on a new one, taken off with null, left as it is when not
//      sent; the song picked again on its old row; the same song twice, by row and by order;
//   3. all or nothing: a key that isn't one, or a save that fails half way, leaves names, order and keys as they were;
//   4. a conflict writes no key, and its answer is 188's;
//   5. the same save again writes nothing; a key alone makes the offline copies "not ready" (330);
//   6. who: admins of the band only;
//   7. 188's own suite, whole, with 340 on top;
//   8. twice, the check, the rights, the undo written in 340.
// Failing first: with /dev/null as 340 the key sent is not written.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node setlist_keys_saved_together.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/340_setlist_keys_saved_together.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '339' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON setlist_songs TO authenticated`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, BEN, LEO, VIC, BAND, OTHER, SL] = [1, 2, 3, 4, 11, 12, 21].map(id);
const [S1, S2, S3, S4, NOT_OURS] = [31, 32, 33, 34, 39].map(id);
const [R1, R2, R3, R4] = [41, 42, 43, 44].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
for (const [u, n] of [[ANA, 'Ana'], [BEN, 'Ben'], [LEO, 'Leo'], [VIC, 'Vic']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
for (const [b, n, by] of [[BAND, 'Velvet Static', ANA], [OTHER, 'Harbor Lane', VIC]]) await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, $2, $3)`, [b, n, by]);
for (const [b, u, role] of [[BAND, ANA, 'admin'], [BAND, BEN, 'admin'], [BAND, LEO, 'member'], [OTHER, VIC, 'admin']])
  await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [b, u, role]);
for (const [s, b, t, k] of [[S1, BAND, 'Harbor Lights', 'C'], [S2, BAND, 'Paper Boats', 'G'], [S3, BAND, 'Night Ferry', 'Am'], [S4, BAND, 'Canal Street', 'F'], [NOT_OURS, OTHER, 'Ferry Road', 'D']])
  await q(`INSERT INTO songs (id, band_id, title, key, added_by) VALUES ($1, $2, $3, $4, $5)`, [s, b, t, k, b === BAND ? ANA : VIC]);

/** The setlist as every case finds it: Harbor Lights in D here, the others in their own. */
const seed = async () => {
  await q(`DELETE FROM setlists WHERE id = $1`, [SL]);
  await q(`DELETE FROM setlist_song_tombstones`);
  await q(`INSERT INTO setlists (id, band_id, name, song_count, created_by) VALUES ($1, $2, 'Rooftop Session', 3, $3)`, [SL, BAND, ANA]);
  for (const [r, s, pos, set, notes, voices, key] of [[R1, S1, 1, 1, 'segue', { bv: [LEO] }, 'D'], [R2, S2, 2, 1, null, null, null], [R3, S3, 3, 2, 'encore', null, null]])
    await q(`INSERT INTO setlist_songs (id, setlist_id, song_id, position, set_number, notes, vocal_parts, key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [r, SL, s, pos, set, notes, voices, key]);
};
const rows = () => q(`SELECT id, song_id, position, set_number, notes, vocal_parts, key FROM setlist_songs WHERE setlist_id = $1 ORDER BY set_number, position, id`, [SL]);
const keys = async () => (await rows()).map((r) => r.key ?? '-').join();
const head = async () => (await q(`SELECT name, song_count FROM setlists WHERE id = $1`, [SL]))[0];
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

// ── 1. An app that doesn't know the key ──────────────────────────────────────
// Everything 1.1.0 can ask, its answers and what is stored after each, with new rows' ids named by their place.
const as110 = async () => {
  const told = [];
  const step = async (uid, songs, name, expected) => {
    const answer = await save(uid, songs, name, expected);
    const seen = new Map();
    const text = JSON.stringify({ answer, stored: await rows(), head: await head() });
    told.push(text.replace(/"id":\s?"([0-9a-f-]{36})"/g, (m, x) => (x.startsWith('00000000') ? m : `"id":"new ${seen.get(x) ?? (seen.set(x, seen.size), seen.size - 1)}"`)));
  };
  const loaded = async () => ({ name: (await head()).name, songs: (await rows()).map((r) => ({ id: r.id, song_id: r.song_id, set_number: r.set_number, vocal_parts: r.vocal_parts })) });
  await seed();
  await step(ANA, [{ song_id: S3 }, { song_id: S1 }, { song_id: S4, set_number: 2, notes: 'new' }], ' Rooftop, late ');
  await step(ANA, [{ id: R1, song_id: S1, notes: null }, { song_id: S1 }, { song_id: S3 }]);
  await step(BEN, [{ song_id: S1 }, { song_id: S2 }], null, { songs: [{ song_id: S1 }] });
  await step(BEN, [{ song_id: S2 }, { song_id: S1 }], 'Ben’s', await loaded());
  await step(BEN, []);
  await step(BEN, [{ song_id: S1 }, { song_id: NOT_OURS }]);
  await step(LEO, [{ song_id: S1 }]);
  await step(ANA, [{ song_id: 'x' }]);
  return told;
};
const was = await as110();
const before = await schemaOf(db);

// Without 188's function or 330's column: refused, nothing half done.
await db.exec(`BEGIN; ALTER TABLE setlist_songs RENAME COLUMN key TO key_`);
const early = await db.exec(readFileSync(MIG, 'utf8').replace(/^(BEGIN|COMMIT);$/gm, '')).then(() => 'ran', (e) => e.message);
await db.exec('ROLLBACK');
ok(/340 needs 188/.test(early), `before 330 it is refused (${early.slice(0, 60)})`);

await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));
const is = await as110();
ok(was.length === is.length && was.every((x, i) => x === is[i]), `1.1.0: the same ${was.length} calls, the same rows and answers${was.map((x, i) => (x === is[i] ? '' : `\n     was ${x}\n     is  ${is[i]}`)).join('')}`);
ok(!is.join().includes('"position": 1, "key"') && !JSON.stringify(await save(ANA, [{ song_id: S1 }])).includes('"key"'), 'and no key in an answer to an app that sent none');

// ── 2. The key goes with the rest ────────────────────────────────────────────
await seed();
let r = await save(ANA, [{ id: R1, song_id: S1, key: 'E' }, { song_id: S4, key: 'Bb' }, { song_id: S2 }, { id: R3, song_id: S3, set_number: 2, key: null }], 'Rooftop, late');
ok(!r.error && (await keys()) === 'E,Bb,-,-', `on a song that stays, on a new one, not sent, null (${r.error ?? (await keys())})`);
ok(JSON.stringify(r.rows?.map((x) => ('key' in x ? x.key : 'none'))) === '["E","Bb",null,null]', `the answer has each row's key (${JSON.stringify(r.rows?.map((x) => x.key))})`);
ok(r.rows?.map((x) => x.id).join() === (await rows()).map((x) => x.id).join() && (await head()).name === 'Rooftop, late', 'with the rows and the name of the same save');
const one = (await rows())[0];
ok(one.id === R1 && one.notes === 'segue' && JSON.stringify(one.vocal_parts) === JSON.stringify({ bv: [LEO] }), 'the row is the same one, with its note and who sings it');

await seed();
r = await save(ANA, [{ id: R1, song_id: S1 }, { id: R2, song_id: S2, key: 'A' }]);
ok((await keys()) === 'D,A' && r.rows?.[0]?.key === 'D', `an entry without a key leaves the row's (${await keys()}), and the answer says which it is`);
r = await save(ANA, [{ id: R1, song_id: S1, key: null }, { id: R2, song_id: S2 }]);
ok((await keys()) === '-,A', `null puts a song back in its own (${await keys()})`);
await save(ANA, [{ id: R2, song_id: S2, key: '' }]);
ok((await keys()) === '-', 'and so does an empty text');

// Taken out and picked again: a new entry on the song's old row. The key is the entry's, in the same save.
await seed();
await save(ANA, [{ id: R2, song_id: S2 }, { song_id: S1, key: null }, { id: R3, song_id: S3, set_number: 2 }]);
ok((await rows()).map((x) => `${x.id === R1 ? 'R1' : ''}${x.key ?? '-'}`).join() === '-,R1-,-', `a song picked again is not in the key it had (${await keys()})`);

// The same song twice.
await seed();
await q(`INSERT INTO setlist_songs (id, setlist_id, song_id, position, set_number, key) VALUES ($1,$2,$3,4,2,'F')`, [R4, SL, S1]);
await save(ANA, [{ id: R4, song_id: S1 }, { id: R2, song_id: S2 }, { id: R3, song_id: S3, set_number: 2 }, { id: R1, song_id: S1, set_number: 2, key: 'G' }]);
ok((await rows()).map((x) => `${x.id.slice(-2)}${x.key ?? '-'}`).join() === '44F,42-,43-,41G', `the same song twice, swapped: each row its own (${await keys()})`);
await save(ANA, [{ song_id: S1, key: 'A' }, { song_id: S1, key: 'B' }]);
ok((await rows()).map((x) => `${x.id.slice(-2)}${x.key ?? '-'}`).join() === '44A,41B', `and without naming the rows, in order (${await keys()})`);

// ── 3. All or nothing ────────────────────────────────────────────────────────
await seed();
const whole = JSON.stringify([await rows(), await head()]);
for (const bad of ['H', 'high', 'C'.repeat(21)]) {
  r = await save(ANA, [{ id: R2, song_id: S2, key: 'A' }, { id: R1, song_id: S1, key: bad }], 'Renamed');
  ok(r.code === '23514' && JSON.stringify([await rows(), await head()]) === whole, `"${bad.slice(0, 5)}" isn't a key: refused, nothing written (${r.code ?? 'saved'})`);
}
r = await save(ANA, [{ id: R1, song_id: S1, key: 'E' }, { song_id: NOT_OURS }]);
ok(r.code === '22023' && JSON.stringify([await rows(), await head()]) === whole, 'a song of another band: refused, no key written');

// ── 4. A conflict ────────────────────────────────────────────────────────────
r = await save(ANA, [{ id: R1, song_id: S1, key: 'E' }], null, { songs: [{ song_id: S2 }] });
ok(r.conflict === true && r.saved === false && JSON.stringify([await rows(), await head()]) === whole, 'changed meanwhile: no key is written');
ok(Object.keys(r.current.songs[0]).sort().join() === 'id,set_number,song_id,vocal_parts', 'and the answer is the one of before');
const loaded = { songs: r.current.songs };
r = await save(ANA, [{ id: R1, song_id: S1, key: 'E' }], null, loaded);
ok(r.saved === true && (await keys()) === 'E', '"save mine instead" writes it');

// ── 5. What moves on the phones ──────────────────────────────────────────────
await seed();
await db.exec(`CREATE TABLE touched (id uuid, op text); GRANT INSERT ON touched TO authenticated;
CREATE FUNCTION t_touched() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO touched VALUES (NEW.id, TG_OP); RETURN NULL; END $$;
CREATE TRIGGER t_touched AFTER INSERT OR UPDATE ON setlist_songs FOR EACH ROW EXECUTE FUNCTION t_touched();`);
const three = [{ id: R1, song_id: S1, key: 'E' }, { id: R2, song_id: S2 }, { id: R3, song_id: S3, set_number: 2 }];
await save(ANA, three);
ok((await q(`SELECT id FROM touched`)).map((x) => x.id).join() === R1, 'a new key alone touches that row only');
await q(`DELETE FROM touched`);
r = await save(ANA, three);
ok(r.saved === true && (await q(`SELECT 1 FROM touched`)).length === 0, 'the same save again writes nothing');
await db.exec(`DROP TRIGGER t_touched ON setlist_songs; DROP FUNCTION t_touched(); DROP TABLE touched;`);

// ── 6. Who ───────────────────────────────────────────────────────────────────
await seed();
for (const [who, uid] of [['a member', LEO], ['another band’s admin', VIC], ['a visitor', null]]) {
  r = await save(uid, [{ id: R1, song_id: S1, key: 'E' }]);
  ok(r.code === '42501' && (await keys()) === 'D,-,-', `${who} can't (${r.code ?? 'saved'})`);
}

// ── 7. 188's own suite, with 340 on top (188 run again, then 340 again) ──────
const here = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '188-'));
try {
  const both = join(here, '188-330-340.sql');
  writeFileSync(both, `${readFileSync(`${REPO}/supabase/migrations/188_setlist_save_transaction.sql`, 'utf8')}\nALTER TABLE public.setlist_songs ADD COLUMN IF NOT EXISTS key text;\n${readFileSync(MIG, 'utf8')}`);
  const suite = join(here, 'suite.pglite.mjs');
  writeFileSync(suite, readFileSync(`${REPO}/supabase/tests/setlist_save_transaction.pglite.mjs`, 'utf8'));
  const run = spawnSync(process.execPath, [suite, REPO, both], { encoding: 'utf8' });
  const lines = run.stdout.split('\n');
  ok(run.status === 0 && lines.filter((l) => l.startsWith('ok')).length > 40 && !lines.some((l) => l.startsWith('FAIL')), `188's suite: ${lines.filter((l) => l.startsWith('ok')).length} ok ${lines.filter((l) => /^(FAIL|ERROR)/.test(l)).join('; ')}${run.stderr.slice(0, 200)}`);
} finally {
  rmSync(here, { recursive: true });
}

// ── 8. The migration ─────────────────────────────────────────────────────────
const f = (await q(`SELECT count(*) OVER ()::int AS n, prosecdef, proconfig::text AS cfg, has_function_privilege('anon', oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', oid, 'EXECUTE') AS signed FROM pg_proc WHERE proname = 'bw_save_setlist_songs'`))[0];
ok(f.n === 1 && f.prosecdef && f.cfg === '{search_path=public}' && !f.anon && f.signed, `one function, 188's rights and search_path (${JSON.stringify(f)})`);
const after = schemaDiff(before, await schemaOf(db));
ok(after.length === 1 && /^changed function bw_save_setlist_songs/.test(after[0]), `nothing else is changed (${after.join('; ')})`);
const check = await q(readFileSync(`${REPO}/supabase/checks/340_setlist_keys_saved_together.sql`, 'utf8'));
ok(check.length === 5 && check.every((x) => x.ok === true), `its check: every row true (${check.filter((x) => !x.ok).map((x) => x.what)})`);
await seed();
await save(ANA, [{ id: R1, song_id: S1, key: 'E' }]);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo, run twice, leaves the database of before (${left.join('; ')})`);
ok((await keys()) === 'E', 'and the keys chosen');
r = await save(ANA, [{ id: R1, song_id: S1, key: 'F' }]);
ok(r.saved === true && (await keys()) === 'E' && !('key' in r.rows[0]), 'the answer then has no key: the app writes it after, as before');
await db.exec(readFileSync(MIG, 'utf8'));
await save(ANA, [{ id: R1, song_id: S1, key: 'F' }]);
ok((await keys()) === 'F', 'and 340 can go on again');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
