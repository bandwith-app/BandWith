// Local check of migration 214 (American "practice" in the rehearsal summary
// push) without Docker. Failing first: with /dev/null as the migration the
// function is missing.
//
//   mkdir -p /tmp/pg214 && cd /tmp/pg214 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/practice_push_text.pglite.mjs . && node practice_push_text.pglite.mjs <repo>
//   node practice_push_text.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/214_practice_push_text.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; GRANT USAGE ON SCHEMA public TO authenticated, anon;');
const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'runs (twice)');

const text = async (key, lang, vars) => {
  try {
    const r = await db.query('SELECT public.bw_rehearsal_summary_text($1, $2, $3::jsonb) AS t', [key, lang, JSON.stringify(vars)]);
    return r.rows[0].t;
  } catch (e) { return `ERROR ${e.message}`; }
};
const songs = { songs: 'Paper Boats, Harbor Lights +1' };
ok(await text('body.songs', 'en', songs) === 'To practice: Paper Boats, Harbor Lights +1.', 'English says "To practice" (American)');
ok(await text('body.songs', 'xx', songs) === 'To practice: Paper Boats, Harbor Lights +1.', 'an unknown language falls back to the same English');
ok(await text('body.songs', 'it', songs) === 'Da studiare: Paper Boats, Harbor Lights +1.', 'Italian unchanged');
ok(await text('body.songs', 'es', songs) === 'Para practicar: Paper Boats, Harbor Lights +1.', 'Spanish unchanged');
ok(await text('title', 'en', { event: 'Tuesday rehearsal' }) === 'Rehearsal done · Tuesday rehearsal', 'the title is unchanged');
ok(await text('body.notes', 'en', { n: '3' }) === 'Rehearsal notes to read: 3.', 'the notes line is unchanged');
ok(!(await text('body.songs', 'en', songs)).includes('practise'), 'no British "practise" left');

let denied = false;
try {
  await db.exec('SET ROLE authenticated;');
  await db.query(`SELECT public.bw_rehearsal_summary_text('title', 'en', '{}'::jsonb)`);
} catch { denied = true; } finally { await db.exec('RESET ROLE;'); }
ok(denied, 'not callable by the app (authenticated)');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
