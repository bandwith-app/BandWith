// Migration 268 (final audit 12-18 #10): a deleted or cancelled gig takes its
// quote's Home cards with it. Before, 246's bw_my_quote_reminders fell back to
// the accepted quote's own date: members kept "Date confirmed" for a gig that
// no longer exists and admins were asked to create it again.
//
// PGlite as quote_accept_notify.pglite.mjs (246 and what it builds on), then
// 268. Failing first: with /dev/null as 268 the deleted and cancelled cases FAIL.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_gig_retired.pglite.mjs <repo> [268-file]
//   node quote_gig_retired.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/268_quote_gig_retired.sql`;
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
const [Q4, EV2] = [104, 202].map(id);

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

await db.exec(migration('246_quote_accept_member_notify.sql'));
await db.exec(readFileSync(MIG, 'utf8'));

// ── 1. Q1 accepted, its gig confirmed: Marta has her card, Ada nothing to do ──
await db.exec(`
BEGIN;
UPDATE quote_links SET status = 'accepted', responded_at = now() WHERE quote_id = '${Q1}';
UPDATE quotes SET status = 'accepted', accepted_at = now(), responded_at = now() WHERE id = '${Q1}';
SELECT public.bw_quote_notify('${Q1}', 'quote_accepted', 'Riverside Events accepted the quote', 'Holiday Party · $4,200.00',
  jsonb_build_object('kind', 'accepted', 'eventTitle', 'Holiday Party', 'total', '$4,200.00', 'accepted_name', 'Rita River'));
COMMIT;
UPDATE events SET status = 'confirmed' WHERE id = '${EV1}';
`);
const has = async (uid, q, kind) => (await reminders(uid)).rows.some((x) => x.quote_id === q && x.kind === kind);
ok(await has(MARTA, Q1, 'date_confirmed'), "before: Marta's card for the confirmed gig");
ok(!(await has(ADA, Q1, 'create_gig')), 'before: no "create the gig" for a confirmed gig');

// ── 2. The admin deletes the gig (as the app does; 002's FK clears the link) ──
await db.exec(`
DELETE FROM events WHERE id = '${EV1}';
UPDATE quotes SET converted_to_event_id = NULL WHERE converted_to_event_id = '${EV1}';
`);
ok(!(await has(MARTA, Q1, 'date_confirmed')), 'deleted gig: Marta no longer sees the date as confirmed');
ok(!(await has(ADA, Q1, 'create_gig')), 'deleted gig: the admin is not asked to create it again');
const kept = (await db.query(`SELECT status FROM quotes WHERE id = '${Q1}'`)).rows[0]?.status;
ok(kept === 'accepted', `the quote stays as a record (${kept})`);

// ── 3. An accepted quote still waiting for its first gig keeps its card ──────
await db.exec(`UPDATE quotes SET status = 'accepted', accepted_at = now() WHERE id = '${Q2}';`);
ok(await has(ADA, Q2, 'create_gig'), 'an accepted quote with no gig yet: "create the gig" stays');

// ── 4. A cancelled gig: the member's card goes too ───────────────────────────
await db.exec(`
INSERT INTO quotes (id, band_id, status, client_name, event_name, event_date, venue_name, total, converted_to_event_id, accepted_at)
  VALUES ('${Q4}', '${BAND}', 'accepted', 'Jersey Wedding Co', 'June Wedding', '${later}', 'The Asbury', 2500, '${EV2}', now());
INSERT INTO events (id, band_id, title, status, event_date, venue_name, quote_id)
  VALUES ('${EV2}', '${BAND}', 'June Wedding', 'confirmed', '${later}', 'The Asbury', '${Q4}');
INSERT INTO quote_date_reminders (user_id, quote_id, band_id) VALUES ('${MARTA}', '${Q4}', '${BAND}');
`);
ok(await has(MARTA, Q4, 'date_confirmed'), "before: Marta's card for the June gig");
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${EV2}';`);
ok(!(await has(MARTA, Q4, 'date_confirmed')), 'cancelled gig: Marta no longer sees the date as confirmed');
ok(!(await has(ADA, Q4, 'create_gig')), 'cancelled gig: the admin is not asked to create it');

// ── 5. Re-audit #7: a copy of the retired Q1 (Duplicate, an older app sends every column) is a new
// booking: once its client accepts, with no gig yet, the admin is asked to create it ──
const Q5 = id(105);
await db.exec(`
INSERT INTO quotes (id, band_id, status, client_name, event_name, event_date, venue_name, total, gig_retired_at)
  SELECT '${Q5}', band_id, 'draft', 'Hudson Yards Events', 'Holiday Party II', event_date, venue_name, total, gig_retired_at
    FROM quotes WHERE id = '${Q1}';
UPDATE quotes SET status = 'accepted', accepted_at = now() WHERE id = '${Q5}';
`);
const copied = (await db.query(`SELECT gig_retired_at FROM quotes WHERE id = '${Q5}'`)).rows[0]?.gig_retired_at;
ok(copied == null, `re-audit #7: a new quote never starts retired (${copied ?? 'null'})`);
ok(await has(ADA, Q5, 'create_gig'), 're-audit #7: the copy, accepted with no gig yet: "create the gig" is asked');
ok((await db.query(`SELECT gig_retired_at FROM quotes WHERE id = '${Q1}'`)).rows[0]?.gig_retired_at != null, 're-audit #7: the original keeps its mark');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
