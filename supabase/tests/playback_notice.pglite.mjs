// Migration 358: the notice to who is named says "playback", in the six
// languages, and its body no longer says Live (the word of the real gig only);
// the data and who is told stay as they were.
//
// PGlite with stand-ins (as stage_manager_notify), then 257, 259 and 358.
// Failing first: with /dev/null as the 358 file the English check FAILs.
//
//   node playback_notice.pglite.mjs <repo> [358-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const file = (name) => `${REPO}/supabase/migrations/${name}.sql`;
const MIG = process.argv[3] ?? file('358_playback_notice');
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
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, date date, event_date date, stage_manager_user_id uuid, status text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_i18n_short_date(d date, lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lang || ':' || d::text $$;

INSERT INTO public.profiles VALUES ('${ADMIN}', 'en'), ('${MAYA}', 'en'), ('${LUCA}', 'it'), ('${LEFT}', 'en');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MAYA}', 'member', true),
  ('${BAND}', '${LUCA}', 'member', true), ('${BAND}', '${LEFT}', 'member', false);
INSERT INTO public.events VALUES ('${GIG}', '${BAND}', 'Rooftop Session', current_date + 3, current_date + 3, NULL, 'confirmed'),
  ('${PAST}', '${BAND}', 'Old Gig', current_date - 3, current_date - 3, NULL, 'confirmed');
`);

const as = async (who, sql) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: who })}', false);`);
  await db.exec(sql);
};
const titles = async (who) => (await db.query(`SELECT title, body, data FROM public.notifications WHERE user_id = '${who}' ORDER BY created_at`)).rows;
const name = async (who) => as(ADMIN, `UPDATE public.events SET stage_manager_user_id = NULL WHERE id = '${GIG}';
  UPDATE public.events SET stage_manager_user_id = '${who}' WHERE id = '${GIG}'`);

await db.exec(`
CREATE TABLE public.bands (id uuid PRIMARY KEY, time_zone text);
INSERT INTO public.bands VALUES ('${BAND}', 'America/New_York');
CREATE FUNCTION public.bw_band_time_zone(p_band_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT coalesce((SELECT time_zone FROM bands WHERE id = p_band_id), 'America/New_York') $f$;
CREATE TABLE public.gig_series (id uuid PRIMARY KEY, band_id uuid);
`);
await db.exec(readFileSync(file('257_stage_manager_notify'), 'utf8'));
await db.exec(readFileSync(file('259_band_today_former_members'), 'utf8'));
await name(MAYA);
ok((await titles(MAYA))[0]?.title === "You're the stage manager for Rooftop Session", 'before 358: the old words');

// Production's body has no "259" comment (Dec 29 dry run): 358 holds on to code, never to a comment. The chain runs the repo's body.
await db.exec(`DO $d$ BEGIN EXECUTE replace(pg_get_functiondef('public.bw_trg_stage_manager_notify()'::regprocedure), E'  -- 259: today where the band is.\\n', ''); END $d$`);
ok(!(await db.query(`SELECT pg_get_functiondef('public.bw_trg_stage_manager_notify()'::regprocedure) d`)).rows[0].d.includes('-- 259'), "the body as production has it");
for (const run of ['358 runs', '358 runs again']) {
  try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, run); } catch (e) { ok(false, `${run}: ${e.message}`); }
}
await name(MAYA);
const m = (await titles(MAYA)).at(-1);
ok(m?.title === 'You run playback for Rooftop Session', 'in English it says playback');
ok((m?.body ?? '').endsWith(" · You play the audio and move everyone's screen."), 'the body keeps the date and no longer says Live');
ok(m?.data?.event_id === GIG && m?.data?.kind === 'stage_manager', 'it opens the gig by the same kind');
await name(LUCA);
ok((await titles(LUCA)).at(-1)?.title === 'La regia è tua: Rooftop Session', 'in Italian too');
ok(!/\bLive\b/.test((await titles(LUCA)).at(-1)?.body ?? 'Live'), 'the Italian body neither');
for (const [lang, head] of [['es', 'Llevas la cabina: '], ['fr', 'Tu as la régie : '], ['de', 'Du hast die Regie: '], ['pt', 'A cabine é sua: ']]) {
  await db.exec(`UPDATE public.profiles SET preferred_language = '${lang}' WHERE id = '${LUCA}'`);
  await name(MAYA);
  await name(LUCA);
  const last = (await titles(LUCA)).at(-1);
  ok(last?.title === `${head}Rooftop Session` && !/\bLive\b/.test(last?.body ?? 'Live'), `and in ${lang}`);
}
const before = (await titles(MAYA)).length;
for (const off of ['cancelled', 'completed', 'draft']) {
  await db.exec(`UPDATE public.events SET status = '${off}' WHERE id = '${GIG}'`);
  await name(MAYA);
  ok((await titles(MAYA)).length === before, `nobody is told of one that is ${off}`);
}
await db.exec(`UPDATE public.events SET status = 'tentative' WHERE id = '${GIG}'`);
await name(MAYA);
ok((await titles(MAYA)).length === before + 1, 'a possible one is told, as before');
const undo = readFileSync(file('358_playback_notice'), 'utf8').match(/^-- @undo\n([\s\S]*?)^-- @end$/m)[1].replace(/^-- ?/gm, '');
await db.exec(undo);
await db.exec(undo);
await db.exec(`UPDATE public.events SET status = 'draft' WHERE id = '${GIG}'`);
await name(MAYA);
ok((await titles(MAYA)).at(-1).title === "You're the stage manager for Rooftop Session", 'the undo, twice: as before 358');
await db.exec(readFileSync(MIG, 'utf8'));
const grants = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_358_lines()', 'EXECUTE') a,
  has_function_privilege('anon', 'public.bw_358_lines()', 'EXECUTE') b`)).rows[0];
ok(grants && !grants.a && !grants.b, 'no app can call its lines');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
