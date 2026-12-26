// Migration 323 (Dec 25, two phones): a gig made with its setlist brings one notice, not
// "Setlist updated" about a setlist nobody has seen; a possible gig's hours in English.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node new_setlist_told_once.pglite.mjs <repo> [323-file]
//   node new_setlist_told_once.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/323_new_setlist_told_once.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const fnFrom = (file, name) => {
  const s = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const at = s.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const q = s.slice(at).match(/AS (\$\w*\$)/)[1];
  return s.slice(at, s.indexOf(`${q};`, s.indexOf(q, at) + q.length) + q.length + 1);
};
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ANA, NEW, USED, OLD, SONG] = [1, 2, 10, 11, 12, 20].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $f$ SELECT NULL::uuid $f$;
CREATE TABLE public.setlists (id uuid PRIMARY KEY, band_id uuid, name text, created_at timestamptz DEFAULT now());
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, setlist_id uuid, title text, event_type text,
  event_date date, date date, start_time time, currency text, venue_name text, venue text);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text, email text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, is_active boolean DEFAULT true);
CREATE TABLE public.band_invitations (band_id uuid, email text, invitee_name text, created_at timestamptz DEFAULT now());
CREATE TABLE public.account_deletions_pending (user_id uuid, committed_at timestamptz);
CREATE TABLE public.songs (id uuid PRIMARY KEY, title text, artist text, added_by uuid);
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY, title text, created_by uuid, notes text, location text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar(255), body text, data jsonb DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_server_text(p_key text, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT p_key $f$;
CREATE FUNCTION public.bw_display_name(p_user uuid) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT coalesce(nullif(full_name, ''), email) FROM public.profiles WHERE id = p_user $f$;
CREATE FUNCTION public.bw_i18n_amount(p_amount numeric, p_currency text, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT '$' || p_amount::int $f$;
CREATE FUNCTION public.bw_trg_server_notification_text() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NEW; END $f$;
CREATE TABLE public.told (title text, body text, ref uuid);
CREATE FUNCTION public.bw_active_band_member_ids(p uuid) RETURNS uuid[] LANGUAGE sql AS $f$ SELECT ARRAY['${ANA}'::uuid] $f$;
CREATE FUNCTION public.bw_notify(p_users uuid[], p_band uuid, p_type text, p_title text, p_body text, p_data jsonb, p_ref uuid, p_kind text, p_every interval)
  RETURNS void LANGUAGE sql AS $f$ INSERT INTO public.told VALUES (p_title, p_body, p_ref) $f$;
CREATE FUNCTION public.bw_notify(p_users uuid[], p_band uuid, p_type text, p_title text, p_body text, p_data jsonb, p_ref uuid, p_kind text)
  RETURNS void LANGUAGE sql AS $f$ INSERT INTO public.notifications (user_id, band_id, type, title, body, data) SELECT u, p_band, p_type, p_title, p_body, p_data FROM unnest(p_users) u $f$;
`);
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_date_hold_details'));
await db.exec(fnFrom('046_server_notifications_and_push.sql', 'bw_notify_setlist'));
await db.exec(fnFrom('046_server_notifications_and_push.sql', 'bw_trg_setlist_changed'));
await db.exec(`CREATE TRIGGER bw_setlist_songs_changed AFTER INSERT OR DELETE OR UPDATE ON public.setlist_songs FOR EACH ROW EXECUTE FUNCTION public.bw_trg_setlist_changed()`);
for (const f of ['090_app_notifications_i18n.sql', '273_invite_no_start_time.sql', '288_invite_time_tbd_poll_carry.sql'])
  await db.exec(readFileSync(`${REPO}/supabase/migrations/${f}`, 'utf8'));
{ // 290's body, only created here: its trigger has its own suite (cancel_gig_quiet).
  const s = readFileSync(`${REPO}/supabase/migrations/290_cancel_gig_quiet_archive.sql`, 'utf8');
  const at = s.indexOf('CREATE OR REPLACE FUNCTION public.bw_trg_event_changed(');
  await db.exec(s.slice(at, s.indexOf('$function$;', at) + 11));
}
// The other functions that write a day or a name, only created here; the whole database runs in integration-chain.
await db.exec('SET check_function_bodies = off');
for (const [f, n] of [['116_rehearsal_roster_fees.sql', 'bw_trg_member_fee_changed'], ['292_lineup_spots.sql', 'bw_deputy_request_reply'], ['086_deputy_in_app.sql', 'bw_deputy_notify'],
  ['195_rehearsal_poll_privacy_publish.sql', 'bw_trg_events_skip_notice'], ['164_plan_grants.sql', 'bw_plan_ending_text'], ['180_account_deletion_safety.sql', 'bw_trg_band_member_changed']]) await db.exec(fnFrom(f, n));
await db.exec('CREATE TRIGGER bw_band_member_changed AFTER INSERT ON public.band_members FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_member_changed()');
const settings = async () => JSON.stringify((await db.query(`SELECT proname, prosecdef, proconfig, proacl::text FROM pg_proc
  WHERE proname IN ('bw_app_text', 'bw_trg_app_notification_text', 'bw_notify_setlist', 'bw_trg_event_changed') ORDER BY proname`)).rows);
await db.exec('REVOKE ALL ON FUNCTION public.bw_notify_setlist(uuid) FROM PUBLIC, anon, authenticated');
const kept = await settings();
// The undo the migration's header gives: each function's latest definition before it.
const UNDO = [['046_server_notifications_and_push', 'bw_notify_setlist'], ['178_date_on_hold', 'bw_date_hold_details'], ['090_app_notifications_i18n', 'bw_app_text'],
  ['288_invite_time_tbd_poll_carry', 'bw_trg_app_notification_text'], ['290_cancel_gig_quiet_archive', 'bw_trg_event_changed'], ['088_deputy_push_i18n', 'bw_i18n_short_date'],
  ['180_account_deletion_safety', 'bw_trg_band_member_changed'], ['116_rehearsal_roster_fees', 'bw_trg_member_fee_changed'], ['292_lineup_spots', 'bw_deputy_request_reply'],
  ['086_deputy_in_app', 'bw_deputy_notify'], ['195_rehearsal_poll_privacy_publish', 'bw_trg_events_skip_notice'], ['164_plan_grants', 'bw_plan_ending_text']];
const bodies = async () => Object.fromEntries((await db.query(`SELECT proname, pg_get_functiondef(oid) d FROM pg_proc WHERE proname = ANY($1)`, [UNDO.map((u) => u[1])])).rows.map((r) => [r.proname, r.d]));
const before = await bodies();
for (const _ of [1, 2]) await db.exec(readFileSync(MIG, 'utf8')); // twice: safe to run again
ok(kept === (await settings()), 'the functions keep their settings and grants');

const told = async (l) => Number((await db.query(`SELECT count(*) n FROM public.told WHERE ref = '${l}'`)).rows[0].n);
const addSong = (l) => db.exec(`INSERT INTO public.setlist_songs (setlist_id, song_id, position) VALUES ('${l}', '${SONG}', 1)`);

// The gig wizard's order: the setlist, its songs, then the gig.
await db.exec(`INSERT INTO public.setlists VALUES ('${NEW}', '${BAND}', 'Riverside Night setlist', now())`);
await addSong(NEW);
ok((await told(NEW)) === 0, 'a setlist just made, in no gig yet: nobody is told it changed');
await db.exec(`INSERT INTO public.events (band_id, setlist_id) VALUES ('${BAND}', '${NEW}')`);
await addSong(NEW);
ok((await told(NEW)) > 0, 'once a gig uses it, a change is told, however new it is');

await db.exec(`INSERT INTO public.setlists VALUES ('${USED}', '${BAND}', 'Summer set', now()); INSERT INTO public.events (band_id, setlist_id) VALUES ('${BAND}', '${USED}')`);
await addSong(USED);
ok((await told(USED)) > 0, 'a new setlist already in a gig: told');
await db.exec(`INSERT INTO public.setlists VALUES ('${OLD}', '${BAND}', 'Old favorites', now() - interval '1 day')`);
await addSong(OLD);
ok((await told(OLD)) > 0, 'an older setlist in no gig: told, as before');

const hours = async (lang, a, b) => (await db.query(`SELECT public.bw_date_hold_details('2026-12-05', ${a}, ${b}, 'Blue Note', 'New York', '${lang}') d`)).rows[0].d;
ok(/ · 10 PM–1:30 AM · Blue Note, New York$/.test(await hours('en', "'22:00'", "'01:30'")), `English: ${await hours('en', "'22:00'", "'01:30'")}`);
ok(/ · 8 PM · Blue Note/.test(await hours('en', "'20:00'", 'NULL')), 'English, no end');
ok(/ · 22:00–01:30 · /.test(await hours('it', "'22:00'", "'01:30'")), `Italian keeps the 24-hour clock: ${await hours('it', "'22:00'", "'01:30'")}`);
ok(!/PM|AM|:/.test(await hours('en', 'NULL', 'NULL')), 'no time, none said');

const live = (await db.query(readFileSync(`${REPO}/supabase/checks/323_told_once.sql`, 'utf8'))).rows;
ok(live.length === 13 && live.every((r) => r.ok), `the check reads 323 as live: ${live.filter((r) => !r.ok).map((r) => r.fn)}`);
const body = (await db.query(`SELECT prosrc s FROM pg_proc WHERE proname = 'bw_trg_event_changed'`)).rows[0].s;
ok(body.includes(`replace(to_char(coalesce(ev.start_time, ev."time"), 'FMHH12:MI AM'), ':00 ', ' ')`) && !/v_when := [^;]*HH24/.test(body), 'a cancelled or changed gig: the English clock');

// ── A gig invite in the reader's language: sentences (090's texts, 288's body) ──
{
  const LANGS = { it: id(31), es: id(32), fr: id(33), de: id(34), pt: id(35) };
  for (const [l, u] of Object.entries(LANGS)) await db.query(`INSERT INTO public.profiles VALUES ($1, 'Marta C.', $2)`, [u, l]);
  await db.query(`INSERT INTO public.events (id, title, event_type, event_date, start_time, currency) VALUES ($1, 'Rooftop Session', 'gig', '2026-12-13', '21:00', 'USD')`, [id(40)]);
  const invite = async (lang, extra) => (await db.query(`INSERT INTO public.notifications (user_id, type, title, body, data) VALUES ($1, 'event_invite', 'New Gig', 'x', $2) RETURNING body`,
    [LANGS[lang], JSON.stringify({ event_id: id(40), event_type: 'gig', creator_name: 'Leo M.', ...extra })])).rows[0].body;
  ok(/ St\. Mark's Pl\. \S/.test(await invite('it', { venue: "St. Mark's Pl.", member_fee: 300 })), 'a place that ends with a period keeps one');
  const it = await invite('it', { venue: 'Blue Note', member_fee: 300 });
  ok(it === 'Leo M. ha messo in calendario "Rooftop Session" per dom 13 dic alle 21:00. Blue Note. Il tuo compenso: $300. Conferma la tua disponibilità.', `it: ${it}`);
  for (const l of Object.keys(LANGS)) {
    const [fee, tbd, bare] = [await invite(l, { venue: 'Blue Note', member_fee: 300 }), await invite(l, { venue: 'Blue Note', fee_tbd: true }), await invite(l, {})];
    ok(/ Blue Note\. [^.|]+\$300\. \S/.test(fee) && / Blue Note\. [^.|]+: [^.|]+\. \S/.test(tbd) && ![fee, tbd, bare].some((b) => /[|@]|\.\.|  /.test(b)), `${l}: ${fee} // ${tbd} // ${bare}`);
  }
}

{ // Joined from an invite before typing a name: never the email when the invite has a name; theirs once they type it.
  const [LEO, NORA, IVO, BAND2] = [61, 62, 63, 64].map(id);
  await db.exec(`CREATE OR REPLACE FUNCTION public.bw_display_name(p_user uuid) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT coalesce(nullif(full_name, ''), email) FROM public.profiles WHERE id = p_user $f$;
    INSERT INTO public.profiles (id, full_name, email) VALUES ('${ANA}', 'Ana', 'ana@x.test'), ('${LEO}', 'Leo', 'leo@x.test'), ('${NORA}', NULL, 'nora@x.test'), ('${IVO}', NULL, 'ivo@x.test') ON CONFLICT (id) DO UPDATE SET email = excluded.email;
    INSERT INTO public.bands VALUES ('${BAND2}', 'The Late Trains');
    INSERT INTO public.band_members VALUES ('${BAND2}', '${ANA}'); DELETE FROM public.notifications;
    INSERT INTO public.band_invitations VALUES ('${BAND2}', 'nora@x.test', 'Nora Lane'), ('${BAND2}', 'ivo@x.test', NULL);
    INSERT INTO public.band_members VALUES ('${BAND2}', '${NORA}'), ('${BAND2}', '${IVO}');`);
  const titles = async () => (await db.query(`SELECT title FROM public.notifications WHERE type = 'member_joined' AND user_id = '${ANA}' ORDER BY title`)).rows.map((r) => r.title).join(' / ');
  ok((await titles()) === 'Nora Lane joined The Late Trains / ivo@x.test joined The Late Trains', `joined: ${await titles()}`);
  await db.exec(`UPDATE public.profiles SET full_name = 'Ivo Banks' WHERE id = '${IVO}'; UPDATE public.profiles SET full_name = 'Nora L.' WHERE id = '${NORA}'`);
  ok((await titles()) === 'Ivo Banks joined The Late Trains / Nora Lane joined The Late Trains', `named: ${await titles()}`);
}
{ // The day, as the app writes it.
  const day = async (l) => (await db.query(`SELECT public.bw_i18n_short_date('2026-12-05', ${l}) d`)).rows[0].d;
  ok((await day("'en'")) === 'Sat, Dec 5' && (await day('NULL')) === 'Sat, Dec 5' && (await day("'it'")) === 'sab 5 dic' && (await day("'de'")) === 'Sa 5. Dez', `days: ${await day("'en'")}, ${await day("'it'")}`);
  const end = (await db.query(`SELECT public.bw_plan_ending_text('body.trial', 'en', 'X', '2026-12-05') d`)).rows[0].d;
  ok(end.includes('Dec 5, 2026'), end);
}

{ // A hidden Apple address and no name yet: "A member" until they type it, in the reader's language too.
  const [APPLE, BAND3, TEO] = [65, 66, 67].map(id);
  await db.exec('DROP FUNCTION public.bw_server_text(text, text); DROP FUNCTION public.bw_display_name(uuid)');
  await db.exec(fnFrom('089_server_notifications_i18n.sql', 'bw_server_text'));
  await db.exec(fnFrom('312_hidden_email_name.sql', 'bw_display_name'));
  await db.exec(`INSERT INTO public.profiles (id, full_name, email, preferred_language) VALUES ('${APPLE}', NULL, 'x7k2@privaterelay.appleid.com', NULL), ('${TEO}', 'Teo', 'teo@x.test', 'it');
    INSERT INTO public.bands VALUES ('${BAND3}', 'Night Shift'); INSERT INTO public.band_members VALUES ('${BAND3}', '${ANA}'), ('${BAND3}', '${TEO}'); DELETE FROM public.notifications;
    INSERT INTO public.band_members VALUES ('${BAND3}', '${APPLE}')`);
  // As 089 writes it for an Italian reader.
  // (The bw_notify stand-in tells only Ana.)
  await db.query(`INSERT INTO public.notifications (user_id, type, title, body, data) VALUES ($1, 'member_joined', 'Un membro ora è in Night Shift', 'Saluta e aggiungi Un membro alla prossima formazione.', $2)`,
    [TEO, JSON.stringify({ member_user_id: APPLE, member_name: 'A member', band_name: 'Night Shift' })]);
  await db.exec(`UPDATE public.profiles SET full_name = 'Dana Reed' WHERE id = '${APPLE}'`);
  const rows = (await db.query(`SELECT user_id u, title, body FROM public.notifications WHERE type = 'member_joined'`)).rows;
  const of = (u) => rows.find((r) => r.u === u);
  ok(of(ANA)?.title === 'Dana Reed joined Night Shift', `hidden address: ${of(ANA)?.title}`);
  ok(of(TEO)?.title === 'Dana Reed ora è in Night Shift' && of(TEO)?.body === 'Saluta e aggiungi Dana Reed alla prossima formazione.', `hidden address, it: ${of(TEO)?.title} ${of(TEO)?.body}`);
}
{ // The undo, run: every function back as it was.
  for (const [file, name] of UNDO) await db.exec(fnFrom(`${file}.sql`, name));
  await db.exec('DROP TRIGGER bw_joined_name ON public.profiles; DROP FUNCTION public.bw_trg_joined_name()');
  const after = await bodies();
  const off = UNDO.map((u) => u[1]).filter((n) => !before[n] || after[n] !== before[n]);
  ok(off.length === 0, `undo gives back every body: ${off}`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
