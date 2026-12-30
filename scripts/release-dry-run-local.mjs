// Tries the release dry run (scripts/release-dry-run.mjs) on this computer: the whole schema as it is before
// the release, in memory, with the grants Supabase gives. Never talks to a real database.
//   cd <a folder with @electric-sql/pglite: npm ci --prefix supabase/tests/pglite-runner --ignore-scripts>
//   node <repo>/scripts/release-dry-run-local.mjs <the folder release-dry-run.mjs wrote>
// It proves that the file says OK and saves nothing, that it stops when it should, and what happens on the evening:
// each migration applied, then release-dry-run-second-half.sql (for a release with one half).
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const from = createRequire(`${process.cwd()}/x.js`);
const load = async (m) => { const x = await import(pathToFileURL(from.resolve(m)).href); return x.default?.PGlite || x.default?.pgcrypto || x.default?.uuid_ossp ? x.default : x; };
const { PGlite } = await load('@electric-sql/pglite'), { pgcrypto } = await load('@electric-sql/pglite/contrib/pgcrypto'), { uuid_ossp } = await load('@electric-sql/pglite/contrib/uuid_ossp');
const { fullSchema } = await import(pathToFileURL(`${REPO}/supabase/tests/fixtures/full-schema.mjs`).href);
const read = (p) => readFileSync(p, 'utf8');
const [DIR] = process.argv.slice(2);
const [RUN, HALF, FINGERPRINT] = ['release-dry-run.sql', 'release-dry-run-second-half.sql', 'release-dry-run-fingerprint.sql'].map((f) => read(`${DIR}/${f}`));
const [early, late] = read(`${REPO}/supabase/checks/release-sources.txt`).split(/^# == (?:first|second) half.*$/m).slice(1).map((t) => t.split('\n').map((l) => l.match(/^(\d{3})\s+#/)?.[1]).filter(Boolean));
if (late.length || !early.length) { console.error('for a release with one half only'); process.exit(1); }

const files = readdirSync(`${REPO}/supabase/migrations`).filter((f) => /^\d{3}_/.test(f)).sort();
const fileOf = (n) => `${REPO}/supabase/migrations/${files.find((f) => f.startsWith(`${n}_`))}`;
const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: files.map((f) => f.slice(0, 3)).filter((n) => n < early[0]).at(-1) });
// 101 took anon's tables away and left the signed-in users theirs: a grant on a whole table reaches the columns added to it.
// Not to read events: 081 gives its columns one by one (a gig's money isn't there), and 338 stops at a grant on the whole of it.
const WHOLE = 'songs, setlists, setlist_songs, event_members, messages, song_suggestions, tasks, band_members';
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON public.bands, public.events TO authenticated; GRANT SELECT, INSERT, UPDATE, DELETE ON ${WHOLE} TO authenticated`);

let bad = 0;
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const fingerprint = async (d = db) => JSON.stringify((await d.exec(FINGERPRINT)).find((x) => x.rows?.[0]?.fingerprint).rows[0]);
const run = async (sql, d = db) => {
  const t = Date.now();
  try { const r = await d.exec(sql); return `${r.map((x) => x.rows?.[0]?.result).filter(Boolean).join()} (${Date.now() - t} ms)`; } catch (e) { await d.exec('ROLLBACK').catch(() => {}); return `ERROR ${e.message}`; }
};

const before = await fingerprint();
let r = await run(RUN);
ok(r.startsWith('DRY RUN OK'), r.slice(0, 2000));
ok(before === (await fingerprint()), `the same fingerprint before and after: ${before}`);

// The same files as they are, inside BEGIN … ROLLBACK: the first COMMIT saves for real.
const naive = await db.clone();
await naive.exec(`BEGIN;\n${read(fileOf(early[0]))}\nROLLBACK;`);
ok(before !== (await fingerprint(naive)), `${early[0]} with its own COMMIT left in would have been saved: release-dry-run.mjs takes it out`);
await naive.close();

// Sent in pieces, each statement on its own, the dry run would save: the fingerprint file, run first, says so.
r = await run(FINGERPRINT.replace(/^(BEGIN|ROLLBACK);$/gm, '').replace('AS one;', 'AS one; COMMIT;')); ok(/one_session.*does not exist/.test(r), `the fingerprint file sent in pieces: ${r}`);

// It must be able to fail.
const last = early.at(-1), cut = RUN.lastIndexOf(`-- ===== supabase/migrations/${last}_`), end = RUN.indexOf('-- Half way:', cut);
r = await run(RUN.slice(0, cut) + RUN.slice(end)); ok(/FAILED[^]*nothing saved/.test(r), `without ${last} in it: ${r.slice(0, 200)}`);
const word = read(`${REPO}/supabase/checks/release-sources.txt`).split(/^# == first half.*$/m)[1].match(/^# until then: (?!col ~)([^,\n]+)/m)?.[1].trim();
if (word) { const at = RUN.indexOf('The new app on the database of today'); r = await run(RUN.slice(0, at) + RUN.slice(at).replace(`'${word}'`, `'-'`)); ok(/FAILED before the first migration/.test(r), `"${word}" off the "until then" list: ${r.slice(0, 220)}`); }
r = await run(HALF); ok(/STOPPED[^]*not in/.test(r), `the second file, too early: ${r.slice(0, 120)}`);
ok(before === (await fingerprint()), 'and none of these saved anything');

for (const n of early) {
  const t = performance.now(); await db.exec(read(fileOf(n))); console.log(`     ${n} applied, ${Math.round(performance.now() - t)} ms`);
  if (n === early[0]) { r = await run(RUN); ok(/STOPPED[^]*already in/.test(r), `the first file, once started: ${r.slice(0, 120)}`); }
}
const after = await fingerprint();
r = await run(HALF); ok(r.startsWith('DRY RUN OK'), `the second file, once all are in: ${r}`);
ok(after === (await fingerprint()), 'and it changes nothing');
console.log(bad ? `${bad} FAILED` : 'ALL OK');
process.exit(bad ? 1 : 0);
