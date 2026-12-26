// The whole real schema on PGlite, for a suite that needs every table, rule and trigger at once:
// 001 to the last migration of the checkout, the release in the order of release-sources.txt, on
// integration-chain's stubs and bridge (as rehearsal_subs_series does).
//
//   const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
//   const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '324' });
//
// until: the last migration to run (its three digits); the suite runs the rest itself.
//
// The columns take production's types after 322, the level production was read at (prod-columns.sql).
import { readFileSync, readdirSync } from 'node:fs';

export async function fullSchema({ PGlite, pgcrypto, uuid_ossp }, repo, { until = '999' } = {}) {
  const read = (p) => readFileSync(`${repo}/${p}`, 'utf8');
  const stubs = read('supabase/tests/integration-chain.pglite.mjs').match(/const STUBS = `\n([\s\S]*?)\n`;/)[1].replace(/\\\$/g, '$');
  const bridge = read('supabase/tests/fixtures/replay-bridge.sql');
  const order = (bridge.match(/^-- @order (.+)$/m)?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
  const skip = new Set([...bridge.matchAll(/^-- @skip (\S+)/gm)].map((m) => m[1]));
  const subs = [...bridge.matchAll(/^-- @sub (\S+) (.+?) => (.+)$/gm)].map((m) => ({ file: m[1], from: m[2], to: m[3] }));
  const before = new Map();
  for (const m of bridge.matchAll(/^-- @before (\S+)\n([\s\S]*?)(?=^-- @|(?![\s\S]))/gm)) before.set(m[1], (before.get(m[1]) ?? '') + m[2]);
  const release = read('supabase/checks/release-sources.txt').split('\n').filter((l) => /^\d{3}\s/.test(l)).map((l) => l.slice(0, 3));
  const files = readdirSync(`${repo}/supabase/migrations`).filter((f) => /^\d{3}_.*\.sql$/.test(f) && f.slice(0, 3) <= until).sort();
  const released = release.map((n) => files.find((f) => f.startsWith(`${n}_`))).filter(Boolean);
  const sequence = [...order, ...files.filter((f) => !order.includes(f))]
    .filter((f) => !skip.has(f) && !release.includes(f.slice(0, 3)) && f.slice(0, 3) !== '177' && f <= released.at(-1))
    .concat(released)
    .concat(files.filter((f) => !skip.has(f) && f > released.at(-1)));
  const db = new PGlite({ extensions: { pgcrypto, uuid_ossp } });
  await db.exec(stubs);
  let shaped = false;
  const shape = async () => {
    if (shaped) return;
    shaped = true;
    await db.exec(read('supabase/tests/fixtures/prod-columns.sql'));
  };
  for (const f of sequence) {
    if (f.slice(0, 3) > '322') await shape();
    let text = read(`supabase/migrations/${f}`).replace(/^\s*CREATE EXTENSION[^;]*\b(pg_net|pg_cron|pg_graphql|pg_stat_statements|supabase_vault|pgjwt)\b[^;]*;/gim, '-- (stubbed)');
    for (const s of subs.filter((x) => x.file === f)) text = text.replace(s.from, s.to);
    try {
      if (before.has(f)) await db.exec(before.get(f));
      await db.exec(text);
    } catch (e) {
      throw new Error(`applying ${f}: ${e.message}`);
    }
  }
  if (until >= '322') await shape();
  return db;
}
