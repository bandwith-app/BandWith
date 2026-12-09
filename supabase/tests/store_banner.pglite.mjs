// Local check of migration 229 (the smart banner's two opt-in switches and
// the public bw_store_banner() that reads them) without Docker: PGlite, with
// 173 (app_flags) applied first.
//
//   mkdir -p /tmp/pg229 && cd /tmp/pg229 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/store_banner.pglite.mjs . && node store_banner.pglite.mjs <repo>/supabase/migrations/173_app_flags.sql <repo>/supabase/migrations/229_store_banner.sql
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; -- as on Supabase
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
`);
await db.exec(readFileSync(process.argv[2], 'utf8'));
const mig = readFileSync(process.argv[3], 'utf8');
await db.exec(mig);
await db.exec(mig);
ok(true, 'migration runs twice');

const as = async (role) => { await db.exec('RESET ROLE'); if (role) await db.exec(`SET ROLE ${role}`); };
const read = async (role) => { await as(role); return (await db.query('SELECT public.bw_store_banner() AS v')).rows[0].v; };

// ---- both rows are there, both OFF
await as(null);
const rows = (await db.query(`SELECT key, enabled FROM public.app_flags WHERE key LIKE 'store_banner_%' ORDER BY key`)).rows;
ok(rows.length === 2 && rows.every((r) => r.enabled === false), `two rows, both off: ${JSON.stringify(rows)}`);

// ---- anyone reads the two values, off by default
for (const role of ['anon', 'authenticated']) {
  const v = await read(role);
  ok(v.ios === false && v.android === false, `${role} reads both off: ${JSON.stringify(v)}`);
}

// ---- anon still has nothing on the table itself
await as('anon');
let denied = false;
try { await db.query('SELECT key FROM public.app_flags'); } catch { denied = true; }
ok(denied, 'anon cannot select app_flags directly');
await as('anon');
denied = false;
try { await db.query(`UPDATE public.app_flags SET enabled = true WHERE key = 'store_banner_ios'`); } catch { denied = true; }
ok(denied, 'anon cannot turn a switch on');
await as('authenticated');
denied = false;
try { await db.query(`UPDATE public.app_flags SET enabled = true WHERE key = 'store_banner_ios'`); } catch { denied = true; }
ok(denied, 'a signed-in user cannot turn a switch on');

// ---- the owner's flip lands, one store at a time
await as(null);
await db.exec(`UPDATE public.app_flags SET enabled = true WHERE key = 'store_banner_android'`);
let v = await read('anon');
ok(v.android === true && v.ios === false, `android on, ios off: ${JSON.stringify(v)}`);

// ---- re-running the migration does not turn a flipped switch back off
await as(null);
await db.exec(mig);
v = await read('anon');
ok(v.android === true, 'a second run keeps the owner\'s flip');

// ---- a deleted row reads as off (fails closed)
await as(null);
await db.exec(`DELETE FROM public.app_flags WHERE key = 'store_banner_android'`);
v = await read('anon');
ok(v.android === false && v.ios === false, `no row → off: ${JSON.stringify(v)}`);

// ---- only two booleans come back
ok(Object.keys(v).sort().join(',') === 'android,ios', `only android and ios: ${Object.keys(v)}`);

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
