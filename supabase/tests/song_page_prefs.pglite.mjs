// Migration 331 (Repertoire 2.0, block 7): how a person reads their songs, for them alone.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_page_prefs.pglite.mjs <repo> [331-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = readFileSync(process.argv[3] ?? `${REPO}/supabase/migrations/331_song_page_prefs.sql`, 'utf8');
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [ME, OTHER] = [1, 2].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA storage; GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
INSERT INTO auth.users VALUES ('${ME}'), ('${OTHER}');`);
const schemaBefore = await schemaOf(db);
await db.exec(MIG);

const as = async (who, sql) => {
  await db.exec(who ? `SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${who}"}', false);` : 'SET ROLE anon;');
  try { return (await db.query(sql)).rows; } catch (e) { return e.code; } finally { await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '', false);`); }
};
const save = (who, prefs, of = who) => as(who, `INSERT INTO public.song_page_prefs (user_id, prefs) VALUES ('${of}', '${JSON.stringify(prefs)}') ON CONFLICT (user_id) DO UPDATE SET prefs = excluded.prefs, updated_at = now() RETURNING prefs`);

ok((await save(ME, { opens: 'structure' }))[0]?.prefs.opens === 'structure', 'mine is saved');
ok((await save(ME, { opens: 'lyrics' }))[0]?.prefs.opens === 'lyrics', 'and saved over, one row');
ok((await as(ME, 'SELECT * FROM public.song_page_prefs')).length === 1, 'I read mine');
ok((await as(OTHER, 'SELECT * FROM public.song_page_prefs')).length === 0, 'nobody else reads it');
ok((await save(OTHER, { opens: 'score' }, ME)) === '42501', 'nor writes it');
ok((await as(OTHER, `UPDATE public.song_page_prefs SET prefs = '{}' RETURNING 1`)).length === 0, 'nor changes it');
ok((await as(null, 'SELECT * FROM public.song_page_prefs')) === '42501', 'signed out: nothing');
ok((await save(ME, [])) === '23514', 'only an object');
ok((await save(ME, { x: 'y'.repeat(9000) })) === '23514', 'never a big one');
await db.exec(MIG);
ok((await as(ME, 'SELECT prefs FROM public.song_page_prefs'))[0].prefs.opens === 'lyrics', 'run twice: still there');
await db.exec(`DELETE FROM auth.users WHERE id = '${ME}'`);
ok((await db.query('SELECT count(*)::int AS n FROM public.song_page_prefs')).rows[0].n === 0, 'gone with the account');
const checks = (await db.query(readFileSync(`${REPO}/supabase/checks/331_song_page_prefs.sql`, 'utf8'))).rows;
ok(checks.length === 4 && checks.every((r) => r.ok === true), 'the check says true');
// The undo in its header, run as the owners would, with choices saved.
await save(OTHER, { opens: 'score' });
const undo = undoOf(process.argv[3] ?? `${REPO}/supabase/migrations/331_song_page_prefs.sql`);
for (const time of ['', ', and twice']) {
  const said = await db.exec(undo).then(() => null, (e) => e.message);
  if (said) await db.exec('ROLLBACK');
  ok(!said, `the undo runs${time}${said ? `: ${said}` : ''}`);
}
const left = schemaDiff(schemaBefore, await schemaOf(db));
ok(!left.length, `after it the schema is what it was${left.length ? `: ${left.join('; ')}` : ''}`);
await db.exec(MIG);
ok((await save(OTHER, { opens: 'score' }))[0]?.prefs.opens === 'score', 'and 331 can go on again');
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
