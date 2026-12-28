// Migration 354 (a member's walk, C5): a date not answered yet reached the phone's calendar as confirmed.
//
// PGlite with 233's two live functions, then the migration twice, its undo, and once more.
// Failing first: with /dev/null as the migration the checks on the answer fail.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node calendar_answer_needed.pglite.mjs <repo> [354-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/354_calendar_answer_needed.sql`;
const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA] = [1, 2, 3].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true, left_at timestamptz);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, event_type varchar, status varchar, "date" date, event_date date, "time" time, start_time time, end_time time,
  load_in_time time, soundcheck_time time, venue text, venue_name text, venue_city text, venue_address text, address text, quote_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb,
  created_by uuid, updated_at timestamptz DEFAULT '2026-12-01 10:00+00');
CREATE TABLE public.event_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid, user_id uuid, role text, status varchar, responded_at timestamptz);
CREATE TABLE public.calendar_feeds (user_id uuid, token text);
CREATE FUNCTION public.bw_event_deputy_hidden(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.bw_event_quote_hidden(uuid, uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
INSERT INTO public.profiles VALUES ('${ADMIN}', 'en'), ('${MARTA}', 'it');
INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static');
INSERT INTO public.band_members (band_id, user_id, role) VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MARTA}', 'member');
INSERT INTO public.calendar_feeds VALUES ('${MARTA}', repeat('a', 64)), ('${ADMIN}', repeat('b', 64));
INSERT INTO public.events (id, band_id, title, event_type, status, event_date, start_time, created_by) VALUES
  ('${id(10)}', '${BAND}', 'Asked', 'gig', 'confirmed', current_date + 5, '20:00', '${ADMIN}'),
  ('${id(11)}', '${BAND}', 'Said yes', 'gig', 'confirmed', current_date + 6, '20:00', '${ADMIN}'),
  ('${id(12)}', '${BAND}', 'Said no', 'gig', 'confirmed', current_date + 7, '20:00', '${ADMIN}'),
  ('${id(13)}', NULL, 'My own', 'personal', 'confirmed', current_date + 8, '20:00', '${MARTA}');
INSERT INTO public.event_members (event_id, user_id, status, responded_at) VALUES
  ('${id(10)}', '${MARTA}', 'pending', NULL), ('${id(11)}', '${MARTA}', 'confirmed', '2026-12-20 10:00+00'), ('${id(12)}', '${MARTA}', 'declined', '2026-12-20 10:00+00');
`);
const m233 = readFileSync(`${REPO}/supabase/migrations/233_privacy_small_guards.sql`, 'utf8');
for (const name of ['bw_member_calendar_feed', 'bw_member_calendar_event']) {
  const i = m233.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  await db.exec(m233.slice(i, m233.indexOf('$$;\n', i) + 4));
}
await db.exec(`REVOKE ALL ON FUNCTION public.bw_member_calendar_feed(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.bw_member_calendar_feed(text) TO anon, authenticated;
  REVOKE ALL ON FUNCTION public.bw_member_calendar_event(uuid, uuid) FROM PUBLIC, anon, authenticated;`);
const def = async () => (await db.query(`SELECT string_agg(pg_get_functiondef(p.oid), '' ORDER BY p.proname) AS d FROM pg_proc p WHERE p.proname LIKE 'bw\\_member\\_calendar%'`)).rows[0].d;
const before = await def();

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql);

const feed = async (t) => Object.fromEntries((await db.query(`SELECT bw_member_calendar_feed(repeat($1, 64)) AS f`, [t])).rows[0].f.events.map((e) => [e.title, e]));
let mine = await feed('a');
ok(mine.Asked?.answer_needed === true, `a date not answered yet says so (${mine.Asked?.answer_needed})`);
ok(mine['Said yes']?.answer_needed === false, `one said yes to doesn't (${mine['Said yes']?.answer_needed})`);
ok(mine['My own']?.answer_needed === false, `nor one of their own (${mine['My own']?.answer_needed})`);
ok(!mine['Said no'], 'one said no to is not there');
ok(new Date(mine['Said yes'].updated_at).toISOString() === '2026-12-20T10:00:00.000Z', `the entry changes with the answer (${mine['Said yes'].updated_at})`);
const runs = await feed('b');
ok(Object.values(runs).length === 3 && Object.values(runs).every((e) => e.answer_needed === false), 'who runs the band and isn’t on the lineup is asked nothing');

await db.exec(`UPDATE public.event_members SET status = 'confirmed', responded_at = '2026-12-27 10:00+00' WHERE event_id = '${id(10)}'`);
mine = await feed('a');
ok(mine.Asked?.answer_needed === false && new Date(mine.Asked.updated_at) > new Date('2026-12-26'), 'answered: it is a date like the others, and newer');
await db.exec(`UPDATE public.event_members SET status = 'declined' WHERE event_id = '${id(10)}'`);
ok(!(await feed('a')).Asked, 'declined: it goes');
await db.exec(`UPDATE public.event_members SET status = 'invited', responded_at = NULL WHERE event_id = '${id(10)}'`);
const one = (await db.query(`SELECT bw_member_calendar_event($1, $2) AS e`, [MARTA, id(10)])).rows[0].e;
ok(one?.answer_needed === true, `the one-event file says it too (${one?.answer_needed})`);
const may = async (role, fn) => (await db.query(`SELECT has_function_privilege($1, $2, 'EXECUTE') AS y`, [role, fn])).rows[0].y;
ok((await may('anon', 'public.bw_member_calendar_feed(text)')) && !(await may('authenticated', 'public.bw_member_calendar_event(uuid, uuid)')), 'who may call them is as before');
ok(!JSON.stringify(mine).includes('fee'), 'no money in it');

const rows = (await db.query(readFileSync(`${REPO}/supabase/checks/354_calendar_answer_needed.sql`, 'utf8')).catch(() => ({ rows: [] }))).rows;
ok(rows.length === 3 && rows.every((x) => x.ok), `its check says it is live, whole (${rows.length} rows)`);
const undo = sql.split('-- @undo\n')[1]?.split('-- @end')[0].replace(/^-- ?/gm, '');
if (undo) {
  ok(!(await may('authenticated', 'public.bw_354_lines()')), 'no app calls its list of lines');
  await db.exec(undo);
  await db.exec(undo);
  ok((await def()) === before, 'the undo leaves both functions as they were');
  await db.exec(sql);
  ok((await feed('a')).Asked?.answer_needed === true, 'and it goes on again');
} else ok(false, 'it has an undo');
console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
