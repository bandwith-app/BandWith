// Writes the whole database as one SQL file for a real Supabase (supabase start), in the order
// prod got it: the bridge and the release list of supabase/tests/integration-chain.pglite.mjs.
//   node e2e/two-people/build-db.mjs <out.sql>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (p) => readFileSync(`${root}/${p}`, 'utf8');
const bridgeText = read('supabase/tests/fixtures/replay-bridge.sql');
const order = (bridgeText.match(/^-- @order (.+)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
const skip = new Set([...bridgeText.matchAll(/^-- @skip (\S+)/gm)].map((m) => m[1]));
const subs = [...bridgeText.matchAll(/^-- @sub (\S+) (.+?) => (.+)$/gm)].map((m) => ({ file: m[1], from: m[2], to: m[3] }));
const before = new Map();
for (const m of bridgeText.matchAll(/^-- @before (\S+)\n([\s\S]*?)(?=^-- @|(?![\s\S]))/gm)) before.set(m[1], (before.get(m[1]) ?? '') + m[2]);

// Supabase's own Postgres refuses DROP POLICY IF EXISTS on a missing table (PGlite skips it).
const early = 'CREATE TABLE IF NOT EXISTS public.subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid);\n';
before.set('071_member_permissions.sql', early + (before.get('071_member_permissions.sql') ?? ''));

// Columns prod has with another type than the first migrations gave them (made by hand before 018):
// a function that returns them answers 400 with the old one.
const PROD_TYPES = 'ALTER TABLE public.events ALTER COLUMN venue_name TYPE text;\n';
before.set('071_member_permissions.sql', PROD_TYPES + before.get('071_member_permissions.sql'));

const release = read('supabase/checks/release-sources.txt').split('\n').filter((l) => /^\d{3}\s/.test(l)).map((l) => l.trim().split(/\s+/)[0]);
const files = readdirSync(`${root}/supabase/migrations`).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
const inRelease = new Set(release);
const body = (f) => {
  let s = read(`supabase/migrations/${f}`);
  for (const x of subs.filter((y) => y.file === f)) s = s.replace(x.from, x.to);
  return `\n\\echo ${f}\n${before.get(f) ?? ''}\n${s}\n`;
};
const first = [...order, ...files.filter((f) => !order.includes(f))].filter((f) => !skip.has(f) && f.slice(0, 3) !== '177' && !inRelease.has(f.slice(0, 3)));
// 320 and later are newer than the release list: after it.
const late = first.filter((f) => Number(f.slice(0, 3)) > 315);
const file = (n) => files.find((f) => f.startsWith(`${n}_`));
const plain = (s) => s.replace(/^BEGIN;$/gm, '').replace(/^COMMIT;$/gm, '');
const out = ["SET client_min_messages = 'error';"];
for (const f of first.filter((x) => !late.includes(x))) out.push(body(f));
for (const n of release) {
  if (n === '198' || n === '177') continue;
  if (n === '170') out.push(`BEGIN;\n${plain(body(file('170')))}\n${plain(body(file('198')))}\nCOMMIT;`);
  else out.push(body(file(n)));
}
for (const f of late) out.push(body(f));
writeFileSync(process.argv[2], out.join('\n'));
console.log(`${first.length} + ${release.length} migrations`);
