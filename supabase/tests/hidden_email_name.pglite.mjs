// Local check of migration 312 (a hidden Apple address is never shown as a
// name) without Docker: PGlite, 066's bw_display_name first, then 312 twice.
//
//   mkdir -p /tmp/pg312 && cd /tmp/pg312 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/hidden_email_name.pglite.mjs . && node hidden_email_name.pglite.mjs <repo>/supabase/migrations/066_real_names.sql <repo>/supabase/migrations/312_hidden_email_name.sql
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; -- as on Supabase
CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, full_name text);
INSERT INTO public.profiles VALUES
  ('00000000-0000-4000-8000-000000000001', 'x7k2pq9w@privaterelay.appleid.com', NULL),
  ('00000000-0000-4000-8000-000000000002', 'X7K2PQ9W@PrivateRelay.AppleID.com', 'x7k2pq9w'),
  ('00000000-0000-4000-8000-000000000003', 'a1b2c3@privaterelay.appleid.com', 'Sam Rivera'),
  ('00000000-0000-4000-8000-000000000004', 'alex@example.com', NULL),
  ('00000000-0000-4000-8000-000000000005', 'dana@example.com', 'Dana Cole'),
  ('00000000-0000-4000-8000-000000000006', NULL, NULL);
`);
const src066 = readFileSync(process.argv[2], 'utf8');
const from = src066.indexOf('CREATE OR REPLACE FUNCTION public.bw_display_name');
await db.exec(src066.slice(from, src066.indexOf('$$;', from) + 3));
const name = async (n) => (await db.query('SELECT public.bw_display_name($1) AS v', [`00000000-0000-4000-8000-00000000000${n}`])).rows[0]?.v;
ok((await name(1)) === 'x7k2pq9w@privaterelay.appleid.com', 'before: the random address was the name');

const mig = readFileSync(process.argv[3], 'utf8');
await db.exec(mig);
await db.exec(mig);
ok(true, 'migration runs twice');

ok((await name(1)) === 'A member', 'hidden address, no name: A member');
ok((await name(2)) === 'A member', 'hidden address in capitals, its start stored as the name: A member');
ok((await name(3)) === 'Sam Rivera', 'hidden address with a name: the name');
ok((await name(4)) === 'alex@example.com', 'a real address still stands in for the name');
ok((await name(5)) === 'Dana Cole', 'a name is a name');
ok((await name(6)) === 'A member', 'nothing at all: A member, as before');

for (const role of ['anon', 'authenticated']) {
  const { rows } = await db.query(`SELECT has_function_privilege('${role}', 'public.bw_display_name(uuid)', 'EXECUTE') AS v`);
  ok(rows[0].v === false, `${role} can't call it`);
}

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
