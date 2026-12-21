// Local check of migration 273 (urgent 12-20 #73: a gig with no start time is
// never announced at 20:00) without Docker. PGlite with the tables and helpers
// 090's trigger reads (stand-ins for bw_i18n_short_date, bw_server_text,
// bw_display_name, bw_i18n_amount), 090 itself, then 273 twice. The app sends
// an invite with data.event_time null when the gig has no start time; 090
// rewrote it for an Italian reader as "... alle 20:00." Checks:
//   1. an it / es / fr / de / pt reader, gig with no start time: no "20:00",
//      the day only, the rest of the text as before (fee, "Confirm" line);
//   2. a quote's availability check with no time: the day only too;
//   3. the time sent by the app, or the event's own start time, still shows;
//   4. an English reader keeps the app's text; the trigger's grants are 090's.
// Failing first: with /dev/null as the migration, check 1 and 2 FAIL.
//
//   cd <dir with @electric-sql/pglite> && node invite_no_time_i18n.pglite.mjs <repo> [273-file]
//   node invite_no_time_i18n.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/273_invite_no_start_time.sql`;
const db = new PGlite();
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [BAND, LEO, GIG_NO_TIME, GIG_21, QUOTE_NO_TIME] = [1, 2, 3, 4, 5].map(id);
const READERS = { it: id(11), es: id(12), fr: id(13), de: id(14), pt: id(15), en: id(16) };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, event_type text, event_date date, date date,
  start_time time, currency text, venue_name text, venue text);
CREATE TABLE public.songs (id uuid PRIMARY KEY, title text, artist text, added_by uuid);
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY, title text, created_by uuid);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar(255), body text, data jsonb DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now());
-- Stand-ins for the live helpers (088, 089).
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS
  $f$ SELECT CASE WHEN p_date IS NULL THEN '' ELSE to_char(p_date, 'DD/MM') END $f$;
CREATE FUNCTION public.bw_server_text(p_key text, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT p_key $f$;
CREATE FUNCTION public.bw_display_name(p_user uuid) RETURNS text LANGUAGE sql STABLE AS
  $f$ SELECT full_name FROM public.profiles WHERE id = p_user $f$;
CREATE FUNCTION public.bw_i18n_amount(p_amount numeric, p_currency text, p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS
  $f$ SELECT '$' || p_amount::int $f$;
CREATE FUNCTION public.bw_trg_server_notification_text() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NEW; END $f$;
`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/090_app_notifications_i18n.sql`, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8')); // applied twice: same result

await db.query(`INSERT INTO profiles (id, full_name, preferred_language) VALUES
  ($1, 'Leo M.', 'en'), ($2, 'Marta C.', 'it'), ($3, 'Jonah R.', 'es'), ($4, 'Lena P.', 'fr'), ($5, 'Sam O.', 'de'), ($6, 'Ana B.', 'pt'), ($7, 'Kim D.', 'en')`,
  [LEO, READERS.it, READERS.es, READERS.fr, READERS.de, READERS.pt, READERS.en]);
await db.query(`INSERT INTO events (id, band_id, title, event_type, event_date, start_time, currency) VALUES
  ($1, $4, 'Tech Summit Afterparty', 'gig', '2026-12-13', NULL, 'USD'),
  ($2, $4, 'Rooftop Session', 'gig', '2026-12-14', '21:00', 'USD'),
  ($3, $4, 'Rachel''s 40th', 'private', '2026-12-19', NULL, 'USD')`, [GIG_NO_TIME, GIG_21, QUOTE_NO_TIME, BAND]);

/** The app's insert (src/lib/services/notifications.ts notifyEventMembersCreated), English text. */
const invite = async (user, event, time, extra = {}) => {
  const data = { event_id: event, event_title: null, event_date: null, event_time: time, event_type: 'gig', creator_id: LEO,
                 creator_name: 'Leo M.', member_fee: 300, requires_rsvp: true, ...extra };
  const r = await db.query(`INSERT INTO notifications (user_id, band_id, type, title, body, data)
    VALUES ($1, $2, 'event_invite', 'New Gig', 'Leo M. scheduled "Tech Summit Afterparty" for Sun, Dec 13. | Your fee: $300 Confirm your availability.', $3)
    RETURNING title, body`, [user, BAND, JSON.stringify(data)]);
  return r.rows[0];
};

// 1. No start time, every language: the day only.
const DAY_ONLY = {
  it: 'Leo M. ha messo in calendario "Tech Summit Afterparty" per 13/12. | Il tuo compenso: $300 Conferma la tua disponibilità.',
  es: 'Leo M. ha programado "Tech Summit Afterparty" para el 13/12. | Tu caché: $300 Confirma tu disponibilidad.',
  fr: 'Leo M. a programmé "Tech Summit Afterparty" le 13/12. | Ton cachet : $300 Confirme ta disponibilité.',
  de: 'Leo M. hat "Tech Summit Afterparty" für 13/12 geplant. | Deine Gage: $300 Bestätige deine Verfügbarkeit.',
  pt: 'Leo M. agendou "Tech Summit Afterparty" para 13/12. | Seu cachê: $300 Confirme sua disponibilidade.',
};
for (const [lang, want] of Object.entries(DAY_ONLY)) {
  const n = await invite(READERS[lang], GIG_NO_TIME, null);
  ok(!n.body.includes('20:00') && !n.body.includes('\u0001'), `${lang}: no start time, no 20:00 (${n.body})`);
  ok(n.body === want, `${lang}: the day only, the rest as before`);
}
{ // the time sent empty (an older build sending '') reads the same
  const n = await invite(READERS.it, GIG_NO_TIME, '');
  ok(n.body === DAY_ONLY.it, `it: event_time '' is no time too (${n.body})`);
}

// 2. A quote's availability check with no time.
{
  const n = await invite(READERS.it, QUOTE_NO_TIME, null, { tentative: true, event_type: 'private' });
  ok(n.body.startsWith('Leo M. sta preparando un preventivo per "Rachel\'s 40th" il 19/12. Non ancora confermato')
     && !n.body.includes('20:00'), `it: availability check with no time: the day only (${n.body})`);
}

// 3. A time still shows: the app's, else the event's own.
{
  const sent = await invite(READERS.it, GIG_NO_TIME, '19:30');
  ok(sent.body.includes('per 13/12 alle 19:30.'), `it: the time the app sent (${sent.body})`);
  const own = await invite(READERS.de, GIG_21, null);
  ok(own.body.includes('für 14/12 um 21:00 geplant.'), `de: the event's own start time (${own.body})`);
}

// 4. English keeps the app's text; the trigger function keeps 090's settings and grants.
{
  const n = await invite(READERS.en, GIG_NO_TIME, null);
  ok(n.body.startsWith('Leo M. scheduled "Tech Summit Afterparty" for Sun, Dec 13.'), 'en: the app\'s own text');
  const f = (await db.query(`SELECT prosecdef, proconfig, has_function_privilege('authenticated', oid, 'EXECUTE') AS auth_exec
    FROM pg_proc WHERE proname = 'bw_trg_app_notification_text'`)).rows;
  ok(f.length === 1 && f[0].prosecdef === true && String(f[0].proconfig) === 'search_path=public' && f[0].auth_exec === false,
     'trigger function: one body, SECURITY DEFINER, search_path public, not executable by authenticated');
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
