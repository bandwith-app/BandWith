// Migration 369: a club or pub gig's invite isn't "New event" in the other languages; who runs playback on a draft gig
// is told when it is confirmed, once. PGlite: 257, 259, 358 and 090, 273, 288, then 369 twice, then its undo.
// Failing first: with /dev/null as the 369 file the checks of both FAIL.
//
//   node notice_kind_playback_confirmed.pglite.mjs <repo> [369-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const file = (name) => `${REPO}/supabase/migrations/${name}.sql`;
const MIG = process.argv[3] ?? file('369_notice_kind_and_playback_confirmed');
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
await db.exec(readFileSync(file('358_playback_notice'), 'utf8'));
await db.exec(`UPDATE public.events SET stage_manager_user_id = NULL WHERE id = '${GIG}'; DELETE FROM public.notifications;
ALTER TABLE public.profiles ADD COLUMN full_name text;
ALTER TABLE public.events ADD COLUMN event_type text, ADD COLUMN start_time time, ADD COLUMN currency text, ADD COLUMN venue_name text, ADD COLUMN venue text;
CREATE TABLE public.songs (id uuid PRIMARY KEY, title text, artist text, added_by uuid);
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY, title text, created_by uuid, notes text, location text);
CREATE FUNCTION public.bw_server_text(p_key text, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT p_key $f$;
CREATE FUNCTION public.bw_display_name(p_user uuid) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT full_name FROM public.profiles WHERE id = p_user $f$;
CREATE FUNCTION public.bw_i18n_amount(p_amount numeric, p_currency text, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT '$' || p_amount::int $f$;
CREATE FUNCTION public.bw_trg_server_notification_text() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NEW; END $f$;`);
for (const m of ['090_app_notifications_i18n', '273_invite_no_start_time', '288_invite_time_tbd_poll_carry']) await db.exec(readFileSync(file(m), 'utf8'));
for (const run of ['369 runs', '369 runs again']) {
  try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, run); } catch (e) { ok(false, `${run}: ${e.message}`); }
}

const head = async (kind) => (await db.query(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
  VALUES ('${LUCA}', '${BAND}', 'event_invite', 'New Gig', 'x', '${JSON.stringify({ event_id: GIG, event_type: kind })}') RETURNING title`)).rows[0].title;
for (const kind of ['gig', 'club', 'pub']) ok(await head(kind) === 'Nuovo gig', `a ${kind} invite says a new gig`);
ok(await head('other') === 'Nuovo evento', 'another event stays an event');

const sm = async () => (await db.query(`SELECT title FROM public.notifications WHERE user_id = '${MAYA}' AND data ->> 'kind' = 'stage_manager'`)).rows;
const set = (cols) => as(ADMIN, `UPDATE public.events SET ${cols} WHERE id = '${GIG}'`);
await set(`status = 'draft'`);
await set(`stage_manager_user_id = '${MAYA}'`);
ok((await sm()).length === 0, 'on a draft nobody is told');
await set(`status = 'draft'`);
await set(`status = 'confirmed'`);
ok((await sm()).length === 1 && (await sm())[0].title === 'You run playback for Rooftop Session', 'confirmed: they are told');
await set(`status = 'confirmed'`);
await set(`status = 'tentative'`);
ok((await sm()).length === 1, 'and not again');
await set(`status = 'draft', stage_manager_user_id = NULL`);
await set(`status = 'confirmed', stage_manager_user_id = '${MAYA}'`);
ok((await sm()).length === 2, 'named and confirmed in one save: one notice');
await set(`status = 'draft'`);
await set(`status = 'cancelled'`);
ok((await sm()).length === 2, 'a draft called off tells nobody');
await set(`status = 'draft'`);
await as(MAYA, `UPDATE public.events SET status = 'confirmed' WHERE id = '${GIG}'`);
ok((await sm()).length === 2, 'who confirms it themselves hears nothing');

const undo = readFileSync(file('369_notice_kind_and_playback_confirmed'), 'utf8').match(/^-- @undo\n([\s\S]*?)^-- @end$/m)[1].replace(/^-- ?/gm, '');
await db.exec(undo);
await db.exec(undo);
ok(await head('club') === 'Nuovo evento', 'the undo, twice: as before 369');
await set(`status = 'draft'`);
await set(`status = 'confirmed'`);
ok((await sm()).length === 2, 'and nothing on confirming');
await db.exec(readFileSync(file('369_notice_kind_and_playback_confirmed'), 'utf8'));
const checks = (await db.query(readFileSync(`${REPO}/supabase/checks/369_notice_kind_and_playback_confirmed.sql`, 'utf8'))).rows;
ok(checks.length === 3 && checks.every((r) => r.ok), 'its check reads all true');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
