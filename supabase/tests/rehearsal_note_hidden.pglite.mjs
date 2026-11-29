// Local check of migration 200 (rehearsal notes hidden from Home, plan
// "live v2 & feedback" Q4) without Docker: PGlite with the 132 notes table
// (its columns that matter here) and 132's own helper.
// Failing first: with /dev/null as the migration every check FAILs.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && cp <repo>/supabase/tests/rehearsal_note_hidden.pglite.mjs .
//   node rehearsal_note_hidden.pglite.mjs <repo>
//   node rehearsal_note_hidden.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/200_rehearsal_note_hidden.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, OTHER_BAND, ADMIN, MEMBER, OUTSIDER] = [1, 2, 3, 4, 5].map(id);
const [NOTE, NOTE2, FOREIGN] = [20, 21, 22].map(id);

// 132's helper, as on main.
const src132 = readFileSync(`${REPO}/supabase/migrations/132_rehearsal_notes.sql`, 'utf8');
const at = src132.indexOf('CREATE OR REPLACE FUNCTION public.bw_rehearsal_note_band(');
const helper = src132.slice(at, src132.indexOf('$function$;', src132.indexOf('$function$', at) + 10) + '$function$;'.length);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE TABLE public.rehearsal_notes (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'open');
${helper}
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}'), ('${OUTSIDER}');
INSERT INTO bands VALUES ('${BAND}'), ('${OTHER_BAND}');
INSERT INTO band_members VALUES ('${BAND}','${ADMIN}','admin',true), ('${BAND}','${MEMBER}','member',true), ('${OTHER_BAND}','${OUTSIDER}','admin',true);
INSERT INTO rehearsal_notes (id, band_id) VALUES ('${NOTE}', '${BAND}'), ('${NOTE2}', '${BAND}'), ('${FOREIGN}', '${OTHER_BAND}');
`);

const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // idempotent

async function as(user, fn) {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', true); SET LOCAL ROLE authenticated;`);
  try { const r = await fn(); await db.exec('COMMIT'); return r; } catch (e) { await db.exec('ROLLBACK'); return { error: e.message }; }
}
const hide = (user, note, forUser = user) => as(user, () => db.query(`INSERT INTO rehearsal_note_hidden (note_id, user_id) VALUES ($1, $2)`, [note, forUser]));
const mine = async (user) => {
  const r = await as(user, () => db.query(`SELECT note_id FROM rehearsal_note_hidden ORDER BY note_id`));
  return r.error ? r : r.rows.map((x) => x.note_id);
};

ok(!(await hide(MEMBER, NOTE)).error, 'a member hides a note of their band');
ok(!(await hide(ADMIN, NOTE)).error && !(await hide(ADMIN, NOTE2)).error, 'the admin hides notes for themselves');
const m = await mine(MEMBER);
ok(Array.isArray(m) && m.length === 1 && m[0] === NOTE, 'a member reads only their own rows (not the admin’s)');
const a = await mine(ADMIN);
ok(Array.isArray(a) && a.length === 2, 'the admin reads only their own rows too');
ok(!!(await hide(ADMIN, NOTE2, MEMBER)).error, 'nobody hides a note for someone else (not even an admin)');
ok(!!(await hide(OUTSIDER, NOTE)).error, 'someone outside the band cannot hide its note');
ok(!!(await hide(MEMBER, FOREIGN)).error, 'a member cannot hide another band’s note');
const twice = await hide(MEMBER, NOTE);
ok(!!twice.error && /duplicate|unique/i.test(twice.error), 'the same hide twice is one row (primary key)');
await as(MEMBER, () => db.query(`DELETE FROM rehearsal_note_hidden WHERE note_id = $1`, [NOTE2]));
ok((await mine(ADMIN)).length === 2, "a member's delete never removes the admin's rows");
await as(MEMBER, () => db.query(`DELETE FROM rehearsal_note_hidden WHERE note_id = $1`, [NOTE]));
ok((await mine(MEMBER)).length === 0, 'Show on Home: a member removes their own row');
const upd = await as(ADMIN, () => db.query(`UPDATE rehearsal_note_hidden SET hidden_at = now() WHERE note_id = $1`, [NOTE]));
ok(!!upd.error, 'rows are not updated (add or remove only)');
const anon = await (async () => {
  await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
  try { await db.query(`SELECT 1 FROM rehearsal_note_hidden`); await db.exec('COMMIT'); return false; } catch { await db.exec('ROLLBACK'); return true; }
})();
ok(anon, 'nothing for anon');
const rls = await db.query(`SELECT relrowsecurity FROM pg_class WHERE relname = 'rehearsal_note_hidden'`);
ok(rls.rows[0]?.relrowsecurity === true, 'RLS is on');
await db.exec(`DELETE FROM rehearsal_notes WHERE id = '${NOTE2}'`);
ok((await mine(ADMIN)).length === 1, 'a deleted note takes its hidden rows with it');
await db.exec(`DELETE FROM auth.users WHERE id = '${ADMIN}'`);
ok((await db.query(`SELECT count(*)::int AS n FROM rehearsal_note_hidden`).catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n === 0, 'a deleted account takes its rows with it');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
