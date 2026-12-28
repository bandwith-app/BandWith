// Migration 359: "For the band" (sets, meal, parking, what is already there).
// A member reads the new columns, an admin writes them, a wrong value is
// refused, and a sub who said yes finds them on their link.
//
// PGlite with stand-ins for the tables, 298's own bw_deputy_request_extras,
// then the migration, twice. With /dev/null as the migration the checks FAIL.
//
//   cd <dir with @electric-sql/pglite> && node gig_for_the_band.pglite.mjs <repo> [359-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/359_gig_for_the_band.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, OUT, GIG, BARE] = [1, 2, 3, 4, 5, 6].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, notes text, dress_code varchar(100),
  estimated_guests integer, performance_minutes integer, setlist_id uuid, fee numeric);
CREATE TABLE public.setlist_songs (setlist_id uuid, song_id uuid, set_number int, position int);
CREATE TABLE public.songs (id uuid, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.deputy_requests (token text PRIMARY KEY, band_id uuid, event_id uuid, status text, closed_reason text);
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('status', status, 'closed', status = 'cancelled') FROM public.deputy_requests WHERE token = p_token $$;
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MEMBER}', 'member');
INSERT INTO public.events (id, band_id, title, notes, dress_code, performance_minutes, fee) VALUES
  ('${GIG}', '${BAND}', 'Hudson Valley Wedding', 'Ask for Nora.', 'Suits', 90, 3200), ('${BARE}', '${BAND}', 'Rooftop Session', NULL, NULL, NULL, 1800);
INSERT INTO public.deputy_requests VALUES ('yes', '${BAND}', '${GIG}', 'available', NULL), ('maybe', '${BAND}', '${GIG}', 'maybe', NULL),
  ('asked', '${BAND}', '${GIG}', 'pending', NULL), ('no', '${BAND}', '${GIG}', 'unavailable', NULL),
  ('closed', '${BAND}', '${GIG}', 'cancelled', 'covered'), ('bare', '${BAND}', '${BARE}', 'available', NULL);
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON public.events FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = events.band_id AND m.user_id = auth.uid()));
CREATE POLICY edit ON public.events FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = events.band_id AND m.user_id = auth.uid() AND m.role = 'admin'));
GRANT SELECT ON public.band_members TO authenticated;
-- 081: by column, and the fee is not one of them.
GRANT SELECT (id, band_id, title, notes, dress_code, estimated_guests, performance_minutes) ON public.events TO authenticated;
GRANT INSERT, UPDATE ON public.events TO authenticated;
`);
// 298's own function, as it is written there.
const s298 = readFileSync(`${REPO}/supabase/migrations/298_every_change_told_once.sql`, 'utf8');
const from = s298.indexOf('CREATE OR REPLACE FUNCTION public.bw_deputy_request_extras');
await db.exec(s298.slice(from, s298.indexOf('$$;', from) + 3));

const mig = readFileSync(MIG, 'utf8');
try {
  await db.exec(mig);
  const once = (await db.query(`SELECT pg_get_functiondef('public.bw_deputy_request_extras(text)'::regprocedure) d`)).rows[0].d;
  await db.exec(mig);
  const twice = (await db.query(`SELECT pg_get_functiondef('public.bw_deputy_request_extras(text)'::regprocedure) d`)).rows[0].d;
  ok(once === twice, 'run twice: the same');
} catch (e) {
  console.log('migration failed:', e.message);
  process.exit(2);
}

const as = async (who, sql, role = 'authenticated') => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${who ? JSON.stringify({ sub: who }) : ''}', false); SET ROLE ${role};`);
  try { const r = await db.query(sql); return { rows: r.rows, n: r.affectedRows }; } catch (e) { return { error: e.code ?? e.message }; } finally { await db.exec('RESET ROLE'); }
};
const NEW = 'set_count, meal_included, meal_time, meal_place, arrival_notes, on_site';
const extras = async (token) => (await db.query(`SELECT public.bw_deputy_request_extras('${token}') x`)).rows[0].x ?? {};

const wrote = await as(ADMIN, `UPDATE public.events SET set_count = 2, meal_included = true, meal_time = '18:30', meal_place = 'Staff room',
  arrival_notes = 'Lot behind, side door', on_site = ARRAY['pa', 'drums', 'Smoke machine'] WHERE id = '${GIG}'`);
ok(!wrote.error && wrote.n === 1, 'an admin writes them');
const read = await as(MEMBER, `SELECT ${NEW} FROM public.events WHERE id = '${GIG}'`);
ok(read.rows?.[0]?.set_count === 2 && read.rows[0].on_site?.length === 3 && read.rows[0].meal_place === 'Staff room', 'a member reads them');
ok((await as(MEMBER, `UPDATE public.events SET set_count = 3 WHERE id = '${GIG}'`)).n === 0, 'a member does not write them');
ok((await as(MEMBER, `SELECT fee FROM public.events`)).error === '42501', 'the fee is still not theirs to read');
ok((await as(OUT, `SELECT ${NEW} FROM public.events`)).rows?.length === 0, 'someone outside the band reads nothing');
ok((await as(null, `SELECT ${NEW} FROM public.events`, 'anon')).error === '42501', 'nor does a visitor');
for (const [what, set] of [['no sets as 0', 'set_count = 0'], ['21 sets', 'set_count = 21'], ['a place over 100 characters', `meal_place = repeat('a', 101)`],
  ['parking over 300 characters', `arrival_notes = repeat('a', 301)`], ['an empty list', `on_site = '{}'`], ['thirteen things', `on_site = array_fill('x'::text, ARRAY[13])`]]) {
  ok((await as(ADMIN, `UPDATE public.events SET ${set} WHERE id = '${GIG}'`)).error === '23514', `refused: ${what}`);
}
ok(!(await as(ADMIN, `UPDATE public.events SET arrival_notes = repeat('a', 300) WHERE id = '${BARE}'`)).error, '300 characters are fine');
await db.exec(`UPDATE public.events SET arrival_notes = NULL WHERE id = '${BARE}'`);

const yes = await extras('yes');
ok(yes.notes === 'Ask for Nora.', 'a sub who said yes still reads the notes');
ok(yes.for_band?.set_count === 2 && yes.for_band.performance_minutes === 90 && yes.for_band.dress_code === 'Suits' && yes.for_band.meal_time === '18:30:00'
  && yes.for_band.arrival_notes === 'Lot behind, side door' && yes.for_band.on_site?.length === 3, 'and what is now in its own fields');
ok(!('fee' in (yes.for_band ?? {})) && !('client_name' in (yes.for_band ?? {})), 'nothing about money or the client');
ok(!!(await extras('maybe')).for_band, 'so does a sub not sure yet');
for (const t of ['asked', 'no', 'closed']) ok((await extras(t)).for_band === undefined, `not on a request that is "${t}"`);
ok((await extras('bare')).for_band === null, 'a gig that says nothing: nothing');

// The undo in the header: the function as it was, the columns gone, and it goes back in.
const undo = mig.slice(mig.indexOf('-- @undo') + 8, mig.indexOf('-- @end')).replace(/^-- ?/gm, '');
await db.exec(undo);
const gone = (await db.query(`SELECT count(*)::int n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'events' AND column_name IN ('set_count', 'arrival_notes', 'on_site')`)).rows[0].n;
ok(gone === 0 && (await extras('yes')).for_band === undefined && (await extras('yes')).notes === 'Ask for Nora.', 'undone: no column, the notes as before');
await db.exec(mig);
ok((await extras('bare')).for_band === null, 'and it goes back in');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
