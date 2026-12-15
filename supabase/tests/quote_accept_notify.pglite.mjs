// Migration 246 (owner's quote list 12-15, point 2): a quote accepted tells
// the admins AND the members (push + inbox), and leaves a card on Home until
// it is dealt with: admins "Quote accepted – create the gig" until the gig is
// confirmed; members "Date confirmed" (day, time, place, nothing else) until
// they tap Got it, the date ends, or the quote is no longer accepted.
//
// PGlite with the pieces 246 builds on, taken from their migrations (168
// bw_quote_gig_id, 178 date-hold helpers, 088 short date, 099 bw_quote_notify),
// then the migration. Failing first: with /dev/null as the migration members
// get nothing and the RPCs are missing.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_accept_notify.pglite.mjs <repo> [246-file]
//   node quote_accept_notify.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/246_quote_accept_member_notify.sql`;
const migration = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** One function's live definition, as its migration writes it. */
const fnFrom = (file, name) => {
  const src = migration(file);
  const start = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`${name} not in ${file}`);
  const end = src.indexOf('\n$$;', start);
  return src.slice(start, end + 4);
};

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADA, OTTO, MARTA, SAM, GONE, OTHER_BAND, STRANGER] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [Q1, Q2, Q3, EV1] = [101, 102, 103, 201].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, user_id uuid, role text DEFAULT 'member',
  is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, status varchar DEFAULT 'tentative',
  event_type text DEFAULT 'gig', event_date date, date date, start_time time, "time" time, end_time time, venue_name text, venue text,
  venue_city varchar, quote_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, status varchar DEFAULT 'sent', client_name varchar, event_name varchar,
  event_date date, event_time_start time, event_time_end time, venue_name varchar, venue_city varchar, total numeric,
  accepted_at timestamptz, responded_at timestamptz, converted_to_event_id uuid, updated_at timestamptz);
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid UNIQUE, band_id uuid, status text DEFAULT 'sent',
  responded_at timestamptz);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255),
  body text, data jsonb DEFAULT '{}', read boolean DEFAULT false, reference_id uuid, reference_type varchar, created_at timestamptz DEFAULT now());
-- Supabase's default grants.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
`);
for (const [file, name] of [
  ['088_deputy_push_i18n.sql', 'bw_i18n_short_date'],
  ['168_quote_balance.sql', 'bw_quote_gig_id'],
  ['178_date_on_hold.sql', 'bw_date_hold_today'],
  ['178_date_on_hold.sql', 'bw_date_hold_details'],
  ['178_date_on_hold.sql', 'bw_date_hold_people'],
  ['099_quote_client_link.sql', 'bw_quote_notify'],
]) await db.exec(fnFrom(file, name));

const today = (await db.query(`SELECT public.bw_date_hold_today()::text AS d`)).rows[0].d;
const later = (await db.query(`SELECT (public.bw_date_hold_today() + 20)::text AS d`)).rows[0].d;
const past = (await db.query(`SELECT (public.bw_date_hold_today() - 3)::text AS d`)).rows[0].d;

await db.exec(`
INSERT INTO auth.users VALUES ('${ADA}'), ('${OTTO}'), ('${MARTA}'), ('${SAM}'), ('${GONE}'), ('${STRANGER}');
INSERT INTO profiles VALUES ('${ADA}', 'Ada Admin', 'es'), ('${OTTO}', 'Otto Admin', 'en'), ('${MARTA}', 'Marta Keys', 'it'),
  ('${SAM}', 'Sam Drums', NULL), ('${GONE}', 'Gina Gone', 'en'), ('${STRANGER}', 'Stan Other', 'en');
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Horns'), ('${OTHER_BAND}', 'Other Band');
INSERT INTO band_members (band_id, user_id, role, is_active) VALUES
  ('${BAND}', '${ADA}', 'admin', true), ('${BAND}', '${OTTO}', 'admin', true),
  ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${SAM}', 'member', true), ('${BAND}', '${GONE}', 'member', false),
  ('${OTHER_BAND}', '${STRANGER}', 'member', true);
-- Q1: a wizard quote with its tentative event (the date on hold).
INSERT INTO events (id, band_id, title, status, event_date, start_time, end_time, venue_name, venue_city, quote_id)
  VALUES ('${EV1}', '${BAND}', 'Holiday Party', 'tentative', '${later}', '20:00', '23:00', 'Brooklyn Bowl', 'Brooklyn', '${Q1}');
INSERT INTO quotes (id, band_id, status, client_name, event_name, event_date, event_time_start, event_time_end, venue_name, venue_city, total, converted_to_event_id)
  VALUES ('${Q1}', '${BAND}', 'sent', 'Riverside Events', 'Holiday Party', '${later}', '20:00', '23:00', 'Brooklyn Bowl', 'Brooklyn', 4200, '${EV1}'),
         ('${Q2}', '${BAND}', 'sent', 'Hoboken Hall', 'Spring Gala', '${later}', '19:00', NULL, 'Hoboken Hall', 'Hoboken', 3100, NULL),
         ('${Q3}', '${BAND}', 'sent', 'Old Client', 'Yesterday Gig', '${past}', '21:00', NULL, 'Bowery', 'New York', 900, NULL);
INSERT INTO quote_links (quote_id, band_id) VALUES ('${Q1}', '${BAND}');
`);

const as = async (uid, sql, params) => {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : '';
    await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};
const notes = async (where = 'true') => (await db.query(`SELECT * FROM notifications WHERE ${where} ORDER BY created_at, user_id`)).rows;
const reminders = (uid) => as(uid, `SELECT * FROM bw_my_quote_reminders()`);

await db.exec(readFileSync(MIG, 'utf8'));

// ── 1. The client accepts Q1 on the link page (as respond does it) ──────────
// respond (187): the link first, then the quote, then bw_quote_notify, one
// transaction, run by the definer (anon caller).
await db.exec(`
BEGIN;
UPDATE quote_links SET status = 'accepted', responded_at = now() WHERE quote_id = '${Q1}';
UPDATE quotes SET status = 'accepted', accepted_at = now(), responded_at = now() WHERE id = '${Q1}';
SELECT public.bw_quote_notify('${Q1}', 'quote_accepted', 'Riverside Events accepted the quote', 'Holiday Party · $4,200.00',
  jsonb_build_object('kind', 'accepted', 'eventTitle', 'Holiday Party', 'total', '$4,200.00', 'accepted_name', 'Rita River'));
COMMIT;
`);
let rows = await notes(`type = 'date_hold_changed'`);
const marta = rows.find((n) => n.user_id === MARTA);
const sam = rows.find((n) => n.user_id === SAM);
ok(rows.length === 2 && !!marta && !!sam, `members are told when the client accepts (${rows.map((n) => n.user_id.slice(-2)).join(',')})`);
ok(marta?.data?.kind === 'confirmed' && marta?.title === 'Data confermata', `in their language (${marta?.title})`);
ok(/^\S+ \d+ \S+ · 20:00–23:00 · Brooklyn Bowl, Brooklyn\. /.test(marta?.body ?? ''), `day · time · place (${marta?.body})`);
ok(sam?.title === 'Date confirmed' && /The client said yes/.test(sam?.body ?? ''), `English by default (${sam?.title} / ${sam?.body})`);
const memberText = JSON.stringify(rows);
ok(!/Riverside|Holiday Party|4,?200|Rita/.test(memberText), 'members: no client, title, money or signer anywhere in the notice');
ok(!marta?.data?.event_id && !marta?.data?.quote_id, 'members: no event or quote id in the data (the push opens Home)');
ok(!rows.some((n) => [ADA, OTTO, GONE, STRANGER].includes(n.user_id)), 'not the admins, an inactive member or another band');
rows = await notes(`type = 'quote_accepted'`);
ok(rows.length === 2 && rows.every((n) => [ADA, OTTO].includes(n.user_id)), `each admin gets ONE accepted notice (${rows.length})`);
ok(rows.every((n) => n.data?.source === 'quote_link'), "those are the link page's own (099 puts them in the reader's language)");

// ── 2. The cards ────────────────────────────────────────────────────────────
let r = await reminders(MARTA);
let card = r.rows.find((x) => x.quote_id === Q1);
ok(!r.error && card?.kind === 'date_confirmed' && card.acked === false, `Marta's card: date confirmed (${r.error ?? JSON.stringify(card)})`);
const isoDay = (v) => (v instanceof Date ? v.toISOString() : String(v ?? '')).slice(0, 10);
ok(isoDay(card?.event_date) === later, `with the day (${isoDay(card?.event_date)})`);
ok(card?.venue_name === 'Brooklyn Bowl' && card?.venue_city === 'Brooklyn' && String(card?.start_time).startsWith('20:00'), 'the place and the time');
ok(card?.client_name == null && card?.title == null && card?.accepted_at == null, 'no client, title or acceptance time for a member');
ok(card?.band_name === 'The Hudson Horns', 'the band named');
r = await reminders(ADA);
card = r.rows.find((x) => x.quote_id === Q1);
ok(card?.kind === 'create_gig' && card.client_name === 'Riverside Events' && card.event_id === EV1, `Ada's card: create the gig (${JSON.stringify(card)})`);
ok(!r.rows.some((x) => x.kind === 'date_confirmed'), 'an admin gets the admin card only');
r = await reminders(STRANGER);
ok(!r.error && r.rows.length === 0, 'another band sees nothing');
r = await reminders(GONE);
ok(!r.error && r.rows.length === 0, 'an inactive member sees nothing');
r = await as(null, `SELECT * FROM bw_my_quote_reminders()`);
ok(!!r.error || r.rows.length === 0, 'signed out: nothing');

// ── 3. Got it, per person ───────────────────────────────────────────────────
r = await as(MARTA, `SELECT bw_quote_reminder_ack($1) AS ok`, [Q1]);
ok(r.rows[0]?.ok === true, `Got it (${r.error ?? r.rows[0]?.ok})`);
r = await reminders(MARTA);
ok(r.rows.find((x) => x.quote_id === Q1)?.acked === true, 'still listed, acked (Home drops the hold row of that date)');
r = await reminders(SAM);
ok(r.rows.find((x) => x.quote_id === Q1)?.acked === false, "Sam's card is still there");
r = await as(MARTA, `SELECT * FROM quote_date_reminders`);
ok(!!r.error, `no direct read of the table (${r.error ? 'refused' : JSON.stringify(r.rows)})`);
r = await as(MARTA, `UPDATE quote_date_reminders SET acked_at = NULL`);
ok(!!r.error || r.n === 0, 'no direct write either');
r = await as(SAM, `SELECT bw_quote_reminder_ack($1) AS ok`, [Q2]);
ok(r.rows[0]?.ok === false, 'Got it on a card you do not have: nothing');

// ── 4. The gig confirmed: the admin card goes, the member card stays ───────
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${EV1}'`);
r = await reminders(ADA);
ok(!r.rows.some((x) => x.quote_id === Q1), 'gig confirmed: no more "create the gig"');
r = await reminders(SAM);
ok(r.rows.some((x) => x.quote_id === Q1 && x.kind === 'date_confirmed'), 'the member card stays until Got it');

// ── 5. Back to sent: gone; accepted again: back, unacked, told again ───────
await db.exec(`UPDATE events SET status = 'tentative' WHERE id = '${EV1}'; UPDATE quotes SET status = 'sent' WHERE id = '${Q1}'`);
r = await reminders(MARTA);
ok(!r.rows.some((x) => x.quote_id === Q1), 'quote no longer accepted: the member card goes');
r = await reminders(ADA);
ok(!r.rows.some((x) => x.quote_id === Q1), 'and the admin card');

// ── 6. An admin accepts in the app (a plain update, as acceptQuote) ────────
const before = (await notes()).length;
r = await as(ADA, `UPDATE quotes SET status = 'accepted', accepted_at = now() WHERE id = $1`, [Q1]);
ok(!r.error, `Ada marks Q1 accepted (${r.error ?? 'ok'})`);
rows = (await notes()).slice(before);
ok(rows.filter((n) => n.type === 'date_hold_changed').length === 2, 'members told again');
const ottoApp = rows.find((n) => n.type === 'quote_accepted' && n.user_id === OTTO);
ok(!!ottoApp && ottoApp.data?.source === 'app' && ottoApp.data?.quote_id === Q1, 'the other admin is told (accepted in the app)');
ok(/^Riverside Events accepted the quote$/.test(ottoApp?.title ?? '') && /Holiday Party · .*Brooklyn Bowl, Brooklyn\. Create the gig\.$/.test(ottoApp?.body ?? ''),
  `with the date (${ottoApp?.body})`);
ok(!rows.some((n) => n.user_id === ADA), 'not the admin who did it');
r = await reminders(MARTA);
ok(r.rows.find((x) => x.quote_id === Q1)?.acked === false, 'accepted again: the card is back for Marta, not acked');

// The member who accepts (an admin demoted later, an old build): not told about their own act.
await db.exec(`UPDATE band_members SET role = 'member' WHERE user_id = '${OTTO}'`);
const b2 = (await notes()).length;
r = await as(OTTO, `UPDATE quotes SET status = 'accepted' WHERE id = $1`, [Q2]);
rows = (await notes()).slice(b2);
ok(!r.error && !rows.some((n) => n.user_id === OTTO), 'nobody is told about their own acceptance');
ok(rows.filter((n) => n.type === 'quote_accepted').map((n) => n.user_id).join() === ADA, 'Ada (still admin) is told');
await db.exec(`UPDATE band_members SET role = 'admin' WHERE user_id = '${OTTO}'`);
r = await reminders(ADA);
card = r.rows.find((x) => x.quote_id === Q2);
ok(card?.kind === 'create_gig' && card.event_id == null && card.venue_name === 'Hoboken Hall', 'a quote with no gig at all: create the gig, from the quote');

// ── 7. A date already gone: no notice, no card ─────────────────────────────
const b3 = (await notes()).length;
await as(ADA, `UPDATE quotes SET status = 'accepted' WHERE id = $1`, [Q3]);
rows = (await notes()).slice(b3);
ok(!rows.some((n) => n.type === 'date_hold_changed'), 'past date: members are not told');
r = await reminders(ADA);
ok(!r.rows.some((x) => x.quote_id === Q3), 'past date: no admin card');

// ── 8. Declined: gone ───────────────────────────────────────────────────────
await db.exec(`UPDATE quotes SET status = 'declined' WHERE id = '${Q2}'`);
r = await reminders(ADA);
ok(!r.rows.some((x) => x.quote_id === Q2), 'declined: the admin card goes');
r = await reminders(SAM);
ok(!r.rows.some((x) => x.quote_id === Q2), 'declined: the member card goes');

// ── 9. Re-run safe ──────────────────────────────────────────────────────────
r = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(r === null, `safe to run again (${r ?? 'ok'})`);
const triggers = (await db.query(`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'bw_quote_accepted_notify'`)).rows[0].n;
ok(triggers === 1, `one trigger (${triggers})`);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
