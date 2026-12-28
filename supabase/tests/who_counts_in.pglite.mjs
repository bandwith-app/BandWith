// Migration 363: who counts the band in (bands.count_in_by). On the whole real schema, as signed-in people: members read
// it, only an admin of that band writes it, nobody signed out does either. Failing first: with /dev/null as 363 there is
// nothing to read.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node who_counts_in.pglite.mjs <repo> [363 | /dev/null]
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/363_who_counts_in.sql`;
const CHECK = (process.argv[3] && process.argv[3] !== '/dev/null' ? MIG : `${REPO}/supabase/migrations/363_who_counts_in.sql`).replace('/migrations/', '/checks/');
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };
const same = (is, want, msg) => { const [a, b] = [JSON.stringify(is), JSON.stringify(want)]; ok(a === b, a === b ? msg : `${msg}: ${a}, not ${b}`); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, LEO, OUT, BAND, OTHER] = [1, 2, 7, 90, 91].map(id);

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '362' });
await db.exec('GRANT USAGE ON SCHEMA auth, public TO authenticated, anon');
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
/** As that role and person: the rows, how many were written, or why not. */
const by = async (role, uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows, wrote: r.affectedRows ?? 0 };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.code ?? e.message };
  }
};
const reads = async (role, uid, band = BAND) => {
  const r = await by(role, uid, 'SELECT count_in_by FROM bands WHERE id = $1', [band]);
  return r.error ?? r.rows.map((x) => x.count_in_by);
};
const writes = async (role, uid, to, band = BAND) => {
  const r = await by(role, uid, 'UPDATE bands SET count_in_by = $2 WHERE id = $1', [band, to]);
  return r.error ?? r.wrote;
};
const DENIED = '42501';

for (const [u, name] of [[ANA, 'Ana'], [LEO, 'Leo'], [OUT, 'Out']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${name}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, 'en') ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, name, `${name}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by, time_zone) VALUES ($1, 'Velvet Static', $3, 'America/New_York'), ($2, 'The Lanterns', $4, 'America/New_York')`, [BAND, OTHER, ANA, OUT]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'admin'), ($1, $4, 'member'), ($2, $5, 'admin') ON CONFLICT DO NOTHING`, [BAND, OTHER, ANA, LEO, OUT]);
await q(`UPDATE bands SET count_in_style = 'up' WHERE id = $1`, [OTHER]);

const before = await schemaOf(db);
for (const run of ['363 runs', '363 runs again']) {
  try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, run); } catch (e) { ok(false, `${run}: ${e.message}`); await db.exec('ROLLBACK').catch(() => {}); }
}

same(await reads('authenticated', ANA), ['app'], 'a band that was there: the app counts');
// 363's own grants, before anything else is given: the column is read and written by its name.
same(await reads('authenticated', LEO), ['app'], 'a member reads it');
same(await writes('authenticated', ANA, 'band'), 1, 'an admin changes it');
same(await reads('authenticated', LEO), ['band'], 'and the member reads the change');
same(await reads('anon', null), DENIED, 'nobody signed out reads it');
same(await writes('anon', null, 'app'), DENIED, 'nor writes it');

// Production's INSERT / UPDATE / DELETE are table grants, to both roles: there only the rules hold.
await db.exec('GRANT INSERT, UPDATE, DELETE ON bands TO authenticated, anon');
same(await writes('authenticated', LEO, 'app'), 0, 'a member changes nothing');
same(await writes('authenticated', OUT, 'app'), 0, 'the admin of another band neither');
same(await reads('authenticated', OUT), [], 'who doesn’t read it');
ok([0, DENIED].includes(await writes('anon', null, 'app')), 'nor anybody signed out');
same(await reads('authenticated', ANA), ['band'], 'it is as the admin left it');
same(await writes('authenticated', ANA, 'drummer'), '23514', 'only the app or the band');
same(await writes('authenticated', ANA, null), '23502', 'and never nothing');
same(await writes('authenticated', ANA, 'app'), 1, 'back to the app');

// Apps already installed: their own column is there, read and written as before.
same((await by('authenticated', ANA, `UPDATE bands SET count_in_style = 'up' WHERE id = $1`, [BAND])).wrote, 1, 'an older app still saves its direction');
same((await by('authenticated', OUT, 'SELECT count_in_style FROM bands WHERE id = $1', [OTHER])).rows, [{ count_in_style: 'up' }], 'and reads it');

const rows = async () => { try { return (await q(readFileSync(CHECK, 'utf8'))).filter((r) => r.ok !== true).map((r) => r.what); } catch (e) { return [e.message]; } };
same(await rows(), [], 'its check is all true');

if (MIG !== '/dev/null') {
  await db.exec('REVOKE INSERT, UPDATE, DELETE ON bands FROM authenticated, anon');
  await db.exec(undoOf(MIG));
  // (The REVOKE takes 171's own column grant with it: only what 363 made is looked for.)
  same(schemaDiff(before, await schemaOf(db)).filter((x) => /count_in_by/.test(x)), [], 'the undo takes it off');
  ok((await rows()).length > 0, 'and the check says so');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL OK');
process.exit(fails ? 1 : 0);
