// Migration 257 (audit 12-15 C-5): the member named stage manager is told.
// One inbox line (its push follows from notifications) in their language;
// nothing for the person who made the change, a value that doesn't change,
// a cleared stage manager, a member who left, or a gig already played.
//
// PGlite with stand-ins for auth.uid(), the band tables and 253's short
// date helper, then the migration. Failing first: with /dev/null as the
// migration nobody is told and the "told" checks FAIL.
//
//   cd <dir with @electric-sql/pglite> && node stage_manager_notify.pglite.mjs <repo> [257-file]
//   node stage_manager_notify.pglite.mjs <repo> [257-file] [259-file]
//
// 259 (audit 12-17, 01 #10): "already played" is by the band's today, not
// UTC's. With /dev/null as the 259 file the "tonight" check FAILs.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/257_stage_manager_notify.sql`;
const MIG259 = process.argv[4] ?? `${REPO}/supabase/migrations/259_band_today_former_members.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MAYA, LUCA, LEFT, GIG, PAST] = [1, 2, 3, 4, 5, 6, 7].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, date date, event_date date, stage_manager_user_id uuid);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_i18n_short_date(d date, lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lang || ':' || d::text $$;

INSERT INTO public.profiles VALUES ('${ADMIN}', 'en'), ('${MAYA}', 'en'), ('${LUCA}', 'it'), ('${LEFT}', 'en');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MAYA}', 'member', true),
  ('${BAND}', '${LUCA}', 'member', true), ('${BAND}', '${LEFT}', 'member', false);
INSERT INTO public.events VALUES ('${GIG}', '${BAND}', 'Rooftop Session', current_date + 3, current_date + 3, NULL),
  ('${PAST}', '${BAND}', 'Old Gig', current_date - 3, current_date - 3, NULL);
`);

try {
  await db.exec(readFileSync(MIG, 'utf8'));
} catch (e) {
  console.log('migration failed:', e.message);
  process.exit(2);
}

const as = async (who, sql) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: who })}', false);`);
  await db.exec(sql);
};
const lines = async (who) => (await db.query(`SELECT title, body, data, type FROM public.notifications WHERE user_id = '${who}' ORDER BY created_at`)).rows;
const total = async () => Number((await db.query('SELECT count(*)::int n FROM public.notifications')).rows[0].n);

// The admin names Maya: Maya is told, in English, with what the role does.
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${MAYA}' WHERE id = '${GIG}'`);
let m = await lines(MAYA);
ok(m.length === 1, 'the member named stage manager gets one line');
ok(m[0]?.title === "You're the stage manager for Rooftop Session", 'the line names the gig');
ok(/In Live you play the audio and move everyone's screen\./.test(m[0]?.body ?? ''), 'the line says what the role does');
ok(m[0]?.data?.event_id === GIG && m[0]?.data?.kind === 'stage_manager', 'the line opens the gig');
ok((await lines(ADMIN)).length === 0, 'the admin who made the change hears nothing');

// The same member again, or any other column: nothing more.
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${MAYA}' WHERE id = '${GIG}'`);
await as(ADMIN, `UPDATE public.events SET title = 'Rooftop Session (late)' WHERE id = '${GIG}'`);
ok((await lines(MAYA)).length === 1, 'the same stage manager again: no new line');

// Cleared: back to the admins only, nobody told; NULL → NULL: nothing.
const before = await total();
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = NULL WHERE id = '${GIG}'`);
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = NULL WHERE id = '${GIG}'`);
ok((await total()) === before, 'a cleared stage manager tells nobody');

// Luca, Italian: told in Italian.
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${LUCA}' WHERE id = '${GIG}'`);
const l = await lines(LUCA);
ok(l.length === 1 && l[0].title.startsWith('Sei lo stage manager di'), 'told in their own language');

// Naming yourself: no line.
await as(MAYA, `UPDATE public.events SET stage_manager_user_id = '${MAYA}' WHERE id = '${GIG}'`);
ok((await lines(MAYA)).length === 1, 'the person who named themselves hears nothing');

// A member who left, or a gig already played: nobody told.
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${LEFT}' WHERE id = '${GIG}'`);
ok((await lines(LEFT)).length === 0, 'a member no longer active is not told');
await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${MAYA}' WHERE id = '${PAST}'`);
ok((await lines(MAYA)).length === 1, 'a gig already played tells nobody');

// The function is not callable by clients.
const grants = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_trg_stage_manager_notify()', 'EXECUTE') a,
  has_function_privilege('anon', 'public.bw_trg_stage_manager_notify()', 'EXECUTE') b`)).rows[0];
ok(grants && !grants.a && !grants.b, 'the trigger function is not callable by authenticated or anon');

// 259: tonight's gig, named in the evening. The session is put at UTC+14 and
// the band at UTC-12 (on Supabase: UTC and New York), so the session's
// current_date is after the band's today whatever the hour the suite runs.
await db.exec(`
CREATE TABLE public.bands (id uuid PRIMARY KEY, time_zone text);
INSERT INTO public.bands VALUES ('${BAND}', 'Etc/GMT+12');
CREATE FUNCTION public.bw_band_time_zone(p_band_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT coalesce((SELECT time_zone FROM bands WHERE id = p_band_id), 'America/New_York') $f$;
-- 259 also re-creates 258's and 250's functions (250's need the table for %ROWTYPE).
CREATE TABLE public.gig_series (id uuid PRIMARY KEY, band_id uuid);
`);
try { await db.exec(readFileSync(MIG259, 'utf8')); ok(true, '259 runs'); } catch (e) { ok(false, `259 runs: ${e.message}`); }
await db.exec(`SET TimeZone = 'Etc/GMT-14'`);
{
  const TONIGHT = id(8);
  const YESTERDAY = id(9);
  await db.exec(`INSERT INTO public.events VALUES
    ('${TONIGHT}', '${BAND}', 'Tonight at the Blue Note', (now() AT TIME ZONE 'Etc/GMT+12')::date, (now() AT TIME ZONE 'Etc/GMT+12')::date, NULL),
    ('${YESTERDAY}', '${BAND}', 'Last night', (now() AT TIME ZONE 'Etc/GMT+12')::date - 1, (now() AT TIME ZONE 'Etc/GMT+12')::date - 1, NULL)`);
  const before259 = (await lines(LUCA)).length;
  await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${LUCA}' WHERE id = '${TONIGHT}'`);
  ok((await lines(LUCA)).length === before259 + 1, '259: tonight\'s gig, named in the evening: the stage manager is told');
  const afterTonight = (await lines(LUCA)).length;
  await as(ADMIN, `UPDATE public.events SET stage_manager_user_id = '${LUCA}' WHERE id = '${YESTERDAY}'`);
  ok((await lines(LUCA)).length === afterTonight, '259: the band\'s yesterday is still already played');
}
await db.exec(`RESET TimeZone`);
const grants259 = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_trg_stage_manager_notify()', 'EXECUTE') a`)).rows[0];
ok(grants259 && !grants259.a, '259: the trigger function is still not callable by clients');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
