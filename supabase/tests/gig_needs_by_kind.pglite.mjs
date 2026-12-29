// Migration 364: bands.gig_not_needed, what a new gig needs by kind. On the whole real schema: admins write it,
// members read it, its shape and size are held; run twice leaves the same. Failing first: with /dev/null as 364.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node gig_needs_by_kind.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/364_gig_needs_by_kind.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '344' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // run twice: the same

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIYA, LEO] = [1, 2].map(id);
const VELVET = id(11);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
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
for (const [u, n] of [[PRIYA, 'Priya'], [LEO, 'Leo']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [VELVET, PRIYA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'member'), ($1, $2, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [VELVET, PRIYA, LEO]);

const read = async (uid) => (await as(uid, `SELECT gig_not_needed AS v FROM bands WHERE id = $1`, [VELVET])).rows[0]?.v;
const write = (uid, v) => as(uid, `UPDATE bands SET gig_not_needed = $2::jsonb WHERE id = $1 RETURNING id`, [VELVET, JSON.stringify(v)]);
ok(JSON.stringify(await read(LEO)) === '{}', 'a member reads it: nothing changed yet');
ok((await write(PRIYA, { club: ['rider'] })).rows.length === 1, 'an admin writes it');
ok((await write(LEO, { club: [] })).rows.length === 0, 'a member does not');
ok(JSON.stringify(await read(LEO)) === '{"club":["rider"]}', 'what the admin wrote stays');
ok(!!(await write(PRIYA, ['rider'])).error, 'a list is refused');
ok(!!(await write(PRIYA, { x: 'a'.repeat(3000) })).error, 'more than 2000 bytes is refused');
const checks = await q(readFileSync(`${REPO}/supabase/checks/364_gig_needs_by_kind.sql`, 'utf8').replace(/^--.*$/gm, ''));
ok(checks.length === 3 && checks.every((c) => c.ok), `its check: every row true (${checks.filter((c) => !c.ok).map((c) => c.what).join('; ')})`);
await db.exec(undoOf(MIG));
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo in its header, twice: as before (${left.join('; ')})`);
await db.exec(mig);
ok(JSON.stringify(await read(LEO)) === '{}', 'and it goes back in');
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
