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
-- A residency (250): what its two functions touch.
ALTER TABLE public.events ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.events ADD event_type text, ADD status text, ADD event_date date, ADD start_time time, ADD end_time time,
  ADD venue text, ADD venue_name text, ADD venue_address text, ADD venue_city text, ADD price numeric, ADD currency text,
  ADD series_id uuid, ADD created_by uuid;
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text, role text, fee numeric, responded_at timestamptz);
CREATE TABLE public.gig_series (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, venue_name text,
  venue_address text, venue_city text, weekdays smallint[], start_time time, end_time time, start_date date, end_date date,
  night_fee numeric, currency text, notes text, created_by uuid);
CREATE TABLE public.gig_series_members (series_id uuid, user_id uuid, role text, fee numeric);
CREATE TABLE public.gig_series_requests (request_id uuid PRIMARY KEY, user_id uuid, result jsonb);
CREATE FUNCTION public.bw_is_band_admin(b uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u AND role = 'admin') $$;
CREATE FUNCTION public.bw_is_band_member(b uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u) $$;
CREATE FUNCTION public.bw_gig_series_request_done(r uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT result FROM public.gig_series_requests WHERE request_id = r $$;
CREATE FUNCTION public.bw_gig_series_dates(w smallint[], a date, b date, n int) RETURNS date[] LANGUAGE sql STABLE AS $$
  SELECT ARRAY(SELECT a + 7 * i FROM generate_series(0, n - 1) i) $$;
CREATE FUNCTION public.bw_series_lineup(b uuid, l jsonb) RETURNS TABLE (user_id uuid, role text, fee numeric) LANGUAGE sql STABLE AS $$
  SELECT (x ->> 'user_id')::uuid, x ->> 'role', (x ->> 'fee')::numeric FROM jsonb_array_elements(l) x $$;
CREATE FUNCTION public.bw_series_invite(s uuid, i uuid[], e boolean) RETURNS void LANGUAGE sql AS $$ SELECT $$;
-- The quiet inbox line (280 as 298 and 341 leave it): what it reads.
ALTER TABLE public.events ADD date date, ADD is_recurring boolean, ADD recurrence_rule jsonb, ADD quote_id uuid;
ALTER TABLE public.deputy_requests ADD id uuid DEFAULT gen_random_uuid(), ADD deputy_id uuid;
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, user_id uuid);
CREATE TABLE public.bands (id uuid, name text);
CREATE TABLE public.profiles (id uuid, preferred_language text);
CREATE TABLE public.gig_series_bulk_marks (txid bigint, series_id uuid);
CREATE TABLE public.notifications (id uuid DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text, body text,
  data jsonb, read boolean, reference_id uuid, reference_type text);
CREATE FUNCTION public.bw_series_lang(p uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT coalesce((SELECT preferred_language FROM public.profiles WHERE id = p), 'en') $$;
CREATE FUNCTION public.bw_b8_event_mark(p text) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('t.mark', true), '')::jsonb $$;
CREATE FUNCTION public.bw_b8_event_over(e public.events) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(e.event_date < current_date, false) $$;
CREATE FUNCTION public.bw_event_quote_private(e uuid, s text, t text, q uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(s, '') IN ('tentative', 'quoted') $$;
CREATE FUNCTION public.bw_event_notice_day(a date, b boolean, c jsonb, d uuid) RETURNS date LANGUAGE sql STABLE AS $$ SELECT a $$;
CREATE FUNCTION public.bw_event_recipient_ids(e uuid, b uuid, p boolean) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT coalesce(array_agg(user_id), '{}') FROM public.event_members WHERE event_id = e AND status <> 'declined' $$;
CREATE FUNCTION public.bw_b8_text(k text, l text, a jsonb) RETURNS text LANGUAGE sql STABLE AS $$ SELECT k || '|' || coalesce(a ->> 'title', a ->> 'old', '') $$;
`);
// 259's and 260's own functions, as they are written there.
for (const [file, name] of [['259_band_today_former_members', 'bw_series_add_nights'], ['260_gig_series_requests', 'bw_create_gig_series']]) {
  const s = readFileSync(`${REPO}/supabase/migrations/${file}.sql`, 'utf8');
  const at = s.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  await db.exec(s.slice(at, s.indexOf('$f$;', at) + 4));
}
// 298's own function, as it is written there.
const s298 = readFileSync(`${REPO}/supabase/migrations/298_every_change_told_once.sql`, 'utf8');
const from = s298.indexOf('CREATE OR REPLACE FUNCTION public.bw_deputy_request_extras');
await db.exec(s298.slice(from, s298.indexOf('$$;', from) + 3));
const notice = s298.indexOf('CREATE OR REPLACE FUNCTION public.bw_trg_event_details_notice');
await db.exec(s298.slice(notice, s298.indexOf('EXECUTE FUNCTION public.bw_trg_event_details_notice();', notice) + 56));

const changed = s298.indexOf('CREATE OR REPLACE FUNCTION public.bw_trg_deputy_gig_changed()');
await db.exec(s298.slice(changed, s298.indexOf('$$;', changed) + 3));

const mig = readFileSync(MIG, 'utf8');
try {
  await db.exec(mig);
  const defs = async () => (await db.query(`SELECT string_agg(pg_get_functiondef(oid), '' ORDER BY proname) d FROM pg_proc
    WHERE proname IN ('bw_deputy_request_extras', 'bw_create_gig_series', 'bw_series_add_nights')`)).rows[0].d;
  const once = await defs();
  await db.exec(mig);
  const twice = await defs();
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

// A gig that repeats every week: what New gig said is on every night, the ones added later too.
const series = async (forBand, request = null) => (await db.query(`SELECT set_config('request.jwt.claims', '{"sub":"${ADMIN}"}', false)`), (await db.query(
  `SELECT public.bw_create_gig_series('${BAND}', $1, $2, $3) r`, [{ venue_name: 'Blue Note', weekdays: [5], start_date: '2099-01-02', count: 3,
    notes: 'Ask for Nora.', ...(forBand === undefined ? {} : { for_band: forBand }) }, JSON.stringify([{ user_id: MEMBER }]), request])).rows[0].r);
const nights = async (s) => (await db.query(`SELECT ${NEW}, performance_minutes, dress_code, notes FROM public.events WHERE series_id = '${s}' ORDER BY event_date`)).rows;
const said = { set_count: 3, performance_minutes: 135, dress_code: 'All black', meal_included: true, meal_time: '19:15', meal_place: 'Green room',
  arrival_notes: 'Stage door on 3rd St', on_site: ['pa', 'Smoke machine'] };
const made = await series(said, id(90));
const all = await nights(made.series_id);
ok(all.length === 3 && all.every((n) => n.set_count === 3 && n.performance_minutes === 135 && n.dress_code === 'All black' && n.meal_included === true
  && n.meal_time === '19:15:00' && n.meal_place === 'Green room' && n.arrival_notes === 'Stage door on 3rd St' && n.on_site.join() === 'pa,Smoke machine'
  && n.notes === 'Ask for Nora.'), 'every night of a residency is made with what was said for the band');
ok((await series(said, id(90))).series_id === made.series_id && (await nights(made.series_id)).length === 3, 'the same request again makes nothing');
await db.query(`SELECT public.bw_series_add_nights('${made.series_id}', ARRAY['2099-02-06']::date[])`);
ok((await nights(made.series_id)).every((n) => n.dress_code === 'All black' && n.set_count === 3), 'a night added later has it too');
for (const [what, bad] of [['a list', ['x']], ['something huge', { arrival_notes: 'x'.repeat(290), extra: Array.from({ length: 900 }, (_, i) => `${i}x`) }]]) {
  ok(await series(bad).then(() => false, (e) => e.code === '23514'), `a series doesn't keep ${what}`);
}
const full = { set_count: 20, performance_minutes: 600, dress_code: '\u{1F3A9}'.repeat(100), meal_included: true, meal_time: '19:15', meal_place: '\u{1F35D}'.repeat(100),
  arrival_notes: '\u{1F697}'.repeat(300), on_site: Array.from({ length: 12 }, (_, i) => `${i}${'\u00e8'.repeat(70)}`) };
ok((await nights((await series(full)).series_id)).length === 3, 'every field full fits');
for (const nothing of [undefined, null, { on_site: null }]) {
  const bare = await nights((await series(nothing)).series_id);
  ok(bare.length === 3 && bare.every((n) => n.set_count === null && n.dress_code === null && n.meal_included === null && n.on_site === null),
    `nothing said (${JSON.stringify(nothing)}): nights with none`);
}

// A change for the band is one quiet line in the inbox.
const [SUB, DEP, IT, GIG2] = [11, 12, 13, 14].map(id);
await db.exec(`INSERT INTO public.bands VALUES ('${BAND}', 'The Harbor Five');
  INSERT INTO public.band_members VALUES ('${BAND}', '${IT}', 'member');
  INSERT INTO public.profiles VALUES ('${IT}', 'it');
  INSERT INTO public.band_deputies VALUES ('${DEP}', '${SUB}');
  INSERT INTO public.events (id, band_id, title, status, event_type, event_date, dress_code) VALUES ('${GIG2}', '${BAND}', 'Harbor Night', 'confirmed', 'gig', '2099-03-01', 'Suits');
  INSERT INTO public.event_members (event_id, user_id, status) VALUES ('${GIG2}', '${ADMIN}', 'confirmed'), ('${GIG2}', '${MEMBER}', 'confirmed'), ('${GIG2}', '${IT}', 'invited'), ('${GIG2}', '${OUT}', 'declined');
  INSERT INTO public.deputy_requests (token, band_id, event_id, status, deputy_id) VALUES ('sub2', '${BAND}', '${GIG2}', 'available', '${DEP}')`);
const lines = async () => (await db.query(`SELECT user_id, type, title, data, reference_type FROM public.notifications ORDER BY user_id`)).rows;
const change = async (set, who = ADMIN) => { await db.query(`SELECT set_config('request.jwt.claims', '{"sub":"${who}"}', false)`); await db.exec(`UPDATE public.events SET ${set} WHERE id = '${GIG2}'`); };
const clear = () => db.exec('DELETE FROM public.notifications');

await change(`dress_code = 'All black'`);
let got = await lines();
ok(got.map((n) => n.user_id).join() === [MEMBER, SUB, IT].sort().join(), 'told: the lineup and the sub with an account, not who said no nor who did it');
ok(got.every((n) => n.data.skip_push === 'true' && n.data.kind === 'details' && n.data.details.join() === 'dress'), 'quiet: no phone notification');
ok(got.find((n) => n.user_id === MEMBER).title === 'Harbor Night: new details for the band' && got.find((n) => n.user_id === MEMBER).data.b8_body === 'Changed: dress code', 'in words');
ok(got.find((n) => n.user_id === IT).data.b8_body === 'Cambiato: dress code', 'in their language');
const sub = got.find((n) => n.user_id === SUB);
ok(sub.type === 'deputy_gig_changed' && sub.reference_type === 'deputy_request' && !!sub.data.deputy_request_id && !('event_id' in sub.data), 'the sub’s line opens their Sub gigs');
await change(`meal_included = true, meal_time = '19:00'`);
await change(`arrival_notes = 'Side door', on_site = ARRAY['pa'], set_count = 2`);
got = await lines();
ok(got.length === 3 && got.every((n) => n.data.replaces?.length === 1), 'several changes: still one line each');
ok(got.find((n) => n.user_id === MEMBER).data.b8_body === 'Changed: sets, dress code, meal, parking and entrance, what is already there', 'that says them all');
await change(`title = 'Harbor Night II'`);
got = await lines();
ok(got.find((n) => n.user_id === MEMBER).data.details.includes('title') && got.find((n) => n.user_id === MEMBER).data.details.includes('dress'), 'a new name keeps what was unread');
ok(got.length === 3 && got.find((n) => n.user_id === SUB).data.details.includes('title') && got.find((n) => n.user_id === SUB).data.details.includes('dress'), 'the sub’s too');

await clear();
await change(`title = 'Harbor Night'`);
got = await lines();
ok(got.length === 3 && got.every((n) => n.data.b8_title === 'details.name.title|Harbor Night'), 'a name alone: 280’s words, to the lineup and the sub');
await clear();
await change(`notes = 'Ask for Sam.'`);
ok((await lines()).length === 3, 'so are the notes');
await change(`notes = NULL`);
await clear();
await change(`performance_minutes = 90, set_count = NULL`);
await clear();
await change(`performance_minutes = 120`);
ok((await lines()).length === 0, 'the length with no sets said: not a line');
for (const [what, set] of [['a possible gig', `status = 'tentative'`], ['a canceled one', `status = 'cancelled'`], ['a past one', `status = 'confirmed', event_date = '2000-01-01'`]]) {
  await db.exec(`UPDATE public.events SET ${set} WHERE id = '${GIG2}'`);
  await clear();
  await change(`dress_code = 'Smart casual'`);
  await change(`dress_code = 'Suits'`);
  ok((await lines()).length === 0, `nothing for ${what}`);
}
await db.exec(`UPDATE public.events SET status = 'confirmed', event_date = '2099-03-01' WHERE id = '${GIG2}'; SELECT set_config('t.mark', '{}', false)`);
await clear();
await change(`title = 'Moved', meal_place = 'Green room'`);
got = await lines();
ok(got.length === 3 && got.every((n) => n.data.details.join() === 'meal'), 'with a new time in the same save: the band’s things are still said');
await db.exec(`SELECT set_config('t.mark', '', false)`);

// The undo in the header: the function as it was, the columns gone, and it goes back in.
const undo = mig.slice(mig.indexOf('-- @undo') + 8, mig.indexOf('-- @end')).replace(/^-- ?/gm, '');
await db.exec(undo);
await db.exec(undo); // twice: safe to run again
const gone = (await db.query(`SELECT count(*)::int n FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'events' AND column_name IN ('set_count', 'arrival_notes', 'on_site')`)).rows[0].n;
ok(gone === 0 && (await extras('yes')).for_band === undefined && (await extras('yes')).notes === 'Ask for Nora.', 'undone: no column, the notes as before');
ok((await db.query(`SELECT pg_get_triggerdef(oid) d FROM pg_trigger WHERE tgname = 'bw_event_details_notice'`)).rows[0].d.includes('bw_trg_event_details_notice()'), 'and 298’s own line is back');
await db.exec(mig);
ok((await extras('bare')).for_band === null, 'and it goes back in');

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
