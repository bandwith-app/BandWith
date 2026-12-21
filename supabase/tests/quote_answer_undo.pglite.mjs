// Migration 294 (12-20 #142, #144, #161): the band's own record of a client's
// answer. "Accepted" is two steps with their results (the quote, then its gig);
// the musicians hear "Date confirmed" only once the gig is confirmed; an answer
// marked by mistake can be undone; "Revert to quote" brings back a quote the
// band marked Accepted itself and says why when it can't.
//
// PGlite as quote_gig_retired.pglite.mjs (246, 268 and what they build on),
// plus 099's admin check and 261's confirm step, then the migration under test.
// Failing first: with /dev/null as 294 the members are told while the gig is on
// hold, and the mark, its Undo and the revert do not exist.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_answer_undo.pglite.mjs <repo> [294-file]
//   node quote_answer_undo.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/294_quote_answer_undo.sql`;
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
const [BAND, ADA, OTTO, MARTA, SAM, STRANGER] = [1, 2, 3, 4, 5, 6].map(id);
const [Q1, Q2, Q3, Q4, Q5, Q6, Q7, Q8] = [101, 102, 103, 104, 105, 106, 107, 108].map(id);
const [EV1, EV3, EV4, EV5, EV6, EV7, EV8] = [201, 203, 204, 205, 206, 207, 208].map(id);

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
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, created_by uuid, title text,
  status varchar DEFAULT 'tentative', event_type text DEFAULT 'gig', event_date date, date date, start_time time, "time" time,
  end_time time, venue_name text, venue text, venue_city varchar, quote_id uuid, fee numeric, currency text DEFAULT 'USD',
  deposit_paid boolean DEFAULT false, payment_status varchar(20) DEFAULT 'pending',
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_test_touch() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $f$;
CREATE TRIGGER update_events_updated_at BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_test_touch();
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, status varchar DEFAULT 'sent', client_name varchar, event_name varchar,
  event_date date, event_time_start time, event_time_end time, venue_name varchar, venue_city varchar, total numeric, currency varchar,
  accepted_at timestamptz, responded_at timestamptz, response_type varchar, rejection_reason text, sent_at timestamptz,
  viewed_at timestamptz, converted_to_event_id uuid, updated_at timestamptz);
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid UNIQUE, band_id uuid, status text DEFAULT 'sent',
  snapshot jsonb, version int NOT NULL DEFAULT 1, pdf_url text, pdf_version int, first_viewed_at timestamptz, responded_at timestamptz,
  accepted_name text, accepted_version int, accepted_snapshot jsonb, accepted_pdf_url text, decline_reason text, updated_at timestamptz);
CREATE TABLE public.quote_activity (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid, band_id uuid, kind text, body text,
  channel text, version int, actor_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.event_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid, user_id uuid, status text DEFAULT 'invited');
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255),
  body text, data jsonb DEFAULT '{}', read boolean DEFAULT false, reference_id uuid, reference_type varchar, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- 073's, as it is live.
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND public.bw_is_band_admin(e.band_id, p_user_id)); $f$;
-- 178's bw_trg_event_changed, its "Gig confirmed" part (draft, pending or
-- tentative -> confirmed: the gig's recipients, bw_notify skipping the actor),
-- under its own trigger name: the order of the AFTER triggers is part of 294.
CREATE FUNCTION public.bw_test_gig_confirmed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NEW.status::text IS DISTINCT FROM OLD.status::text AND NEW.status::text = 'confirmed'
     AND coalesce(OLD.status::text, 'draft') IN ('draft', 'pending', 'tentative') THEN
    INSERT INTO notifications (user_id, band_id, type, title, body, reference_id, reference_type)
    SELECT u, NEW.band_id, 'event_confirmed', 'Gig confirmed', '', NEW.id, 'event'
      FROM unnest(public.bw_event_recipient_ids(NEW.id, NEW.band_id, false)) u
     WHERE auth.uid() IS NULL OR u <> auth.uid();
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER bw_event_changed_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_test_gig_confirmed();
-- Supabase's default grants.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
`);
for (const [file, name] of [
  ['046_server_notifications_and_push.sql', 'bw_active_band_member_ids'],
  ['175_security_audit_access.sql', 'bw_event_recipient_ids'],
  ['088_deputy_push_i18n.sql', 'bw_i18n_short_date'],
  ['099_quote_client_link.sql', 'bw_quote_admin_band'],
  ['168_quote_balance.sql', 'bw_quote_gig_id'],
  ['178_date_on_hold.sql', 'bw_date_hold_today'],
  ['178_date_on_hold.sql', 'bw_date_hold_details'],
  ['178_date_on_hold.sql', 'bw_date_hold_people'],
  ['261_audit_1217_logic.sql', 'bw_quote_confirm_gig'],
]) await db.exec(fnFrom(file, name));

const later = (await db.query(`SELECT (public.bw_date_hold_today() + 20)::text AS d`)).rows[0].d;

await db.exec(`
INSERT INTO auth.users VALUES ('${ADA}'), ('${OTTO}'), ('${MARTA}'), ('${SAM}'), ('${STRANGER}');
INSERT INTO profiles VALUES ('${ADA}', 'Ada Admin', 'en'), ('${OTTO}', 'Otto Admin', 'en'), ('${MARTA}', 'Marta Keys', 'it'),
  ('${SAM}', 'Sam Drums', NULL), ('${STRANGER}', 'Stan Other', 'en');
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Horns');
INSERT INTO band_members (band_id, user_id, role, is_active) VALUES
  ('${BAND}', '${ADA}', 'admin', true), ('${BAND}', '${OTTO}', 'admin', true),
  ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${SAM}', 'member', true);
-- Each quote with its date on hold (the wizard's tentative event), sent with its client page.
INSERT INTO events (id, band_id, title, status, event_date, start_time, end_time, venue_name, venue_city, quote_id, fee) VALUES
  ('${EV1}', '${BAND}', 'Year-End Gala', 'tentative', '${later}', '19:00', '23:00', 'The Liberty House', 'Jersey City', '${Q1}', 4000),
  ('${EV3}', '${BAND}', 'Spring Gala', 'tentative', '${later}', '19:00', NULL, 'Hoboken Hall', 'Hoboken', '${Q3}', 3000),
  ('${EV4}', '${BAND}', 'Gallery Opening', 'cancelled', '${later}', '18:00', NULL, 'Chelsea Gallery', 'New York', '${Q4}', 1500),
  ('${EV5}', '${BAND}', 'Rooftop Party', 'confirmed', '${later}', '20:00', NULL, 'Westlight', 'Brooklyn', '${Q5}', 2500),
  ('${EV6}', '${BAND}', 'Charity Ball', 'confirmed', '${later}', '19:00', NULL, 'The Plaza', 'New York', '${Q6}', 6000),
  ('${EV7}', '${BAND}', 'Wedding at the Asbury', 'confirmed', '${later}', '17:00', NULL, 'The Asbury', 'Asbury Park', '${Q7}', 5200),
  ('${EV8}', '${BAND}', 'Summer Soiree', 'tentative', '${later}', '19:30', NULL, 'Battery Gardens', 'New York', '${Q8}', 3500);
-- The held dates' lineup: Sam is booked; Marta is a member who is not.
INSERT INTO event_members (event_id, user_id, status) VALUES
  ('${EV1}', '${SAM}', 'confirmed'), ('${EV3}', '${SAM}', 'confirmed'), ('${EV8}', '${SAM}', 'confirmed');
INSERT INTO quotes (id, band_id, status, client_name, event_name, event_date, event_time_start, venue_name, venue_city, total, currency, sent_at, viewed_at, converted_to_event_id) VALUES
  ('${Q1}', '${BAND}', 'viewed', 'Emma Parker', 'Year-End Gala', '${later}', '19:00', 'The Liberty House', 'Jersey City', 4700, 'USD', now(), now(), '${EV1}'),
  ('${Q2}', '${BAND}', 'viewed', 'Hudson Yards Events', 'Office Party', '${later}', '18:00', 'The Shed', 'New York', 2200, 'USD', now(), now(), NULL),
  ('${Q3}', '${BAND}', 'sent', 'Hoboken Hall', 'Spring Gala', '${later}', '19:00', 'Hoboken Hall', 'Hoboken', 3100, 'USD', now(), NULL, '${EV3}'),
  ('${Q4}', '${BAND}', 'sent', 'Chelsea Gallery', 'Gallery Opening', '${later}', '18:00', 'Chelsea Gallery', 'New York', 1500, 'USD', now(), NULL, '${EV4}'),
  ('${Q5}', '${BAND}', 'accepted', 'Westlight', 'Rooftop Party', '${later}', '20:00', 'Westlight', 'Brooklyn', 2500, 'USD', now(), now(), '${EV5}'),
  ('${Q6}', '${BAND}', 'accepted', 'Plaza Events', 'Charity Ball', '${later}', '19:00', 'The Plaza', 'New York', 6000, 'USD', now(), now(), '${EV6}'),
  ('${Q7}', '${BAND}', 'accepted', 'Jersey Wedding Co', 'Wedding at the Asbury', '${later}', '17:00', 'The Asbury', 'Asbury Park', 5200, 'USD', now(), now(), '${EV7}'),
  ('${Q8}', '${BAND}', 'viewed', 'Battery Events', 'Summer Soiree', '${later}', '19:30', 'Battery Gardens', 'New York', 3500, 'USD', now(), now(), '${EV8}');
INSERT INTO quote_links (quote_id, band_id, status, first_viewed_at) VALUES
  ('${Q1}', '${BAND}', 'viewed', now()), ('${Q2}', '${BAND}', 'discussing', now()), ('${Q3}', '${BAND}', 'sent', NULL),
  ('${Q5}', '${BAND}', 'accepted', now()), ('${Q6}', '${BAND}', 'accepted', now()), ('${Q8}', '${BAND}', 'viewed', now());
-- Q5: the band recorded the yes itself (105 writes the admin as actor). Q6: the client said yes on their page.
INSERT INTO quote_activity (quote_id, band_id, kind, body, version, actor_id) VALUES
  ('${Q5}', '${BAND}', 'accepted', 'Westlight', 1, '${ADA}'), ('${Q6}', '${BAND}', 'accepted', 'Plaza Events', 1, NULL);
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
const one = async (sql) => (await db.query(sql)).rows[0];
const toldConfirmed = async (uid, q) =>
  Number((await one(`SELECT count(*)::int AS n FROM notifications WHERE user_id = '${uid}' AND reference_id = '${q}' AND reference_type = 'quote_date'`)).n);
/** Every notice a person gets about the date: the quote's "Date confirmed" and the gig's own ones. */
const toldAboutDate = async (uid, q, ev) =>
  Number((await one(`SELECT count(*)::int AS n FROM notifications WHERE user_id = '${uid}'
    AND ((reference_id = '${q}' AND reference_type = 'quote_date') OR (reference_id = '${ev}' AND reference_type = 'event'))`)).n);
const card = async (uid, q) => (await as(uid, `SELECT * FROM bw_my_quote_reminders()`)).rows.some((x) => x.quote_id === q && x.kind === 'date_confirmed');
const mark = async (uid, q, outcome, reason = null) => {
  const r = await as(uid, `SELECT public.bw_quote_mark_outcome($1, $2, $3) AS r`, [q, outcome, reason]);
  return r.error ? { error: r.error } : r.rows[0].r;
};
const undo = async (uid, q, rec) => {
  const r = await as(uid, `SELECT public.bw_quote_outcome_undo($1, $2::jsonb) AS r`, [q, JSON.stringify(rec)]);
  return r.error ? { error: r.error } : r.rows[0].r;
};
const revert = async (uid, ev) => {
  const r = await as(uid, `SELECT public.bw_event_revert_to_quote($1) AS r`, [ev]);
  return r.error ? { error: r.error } : r.rows[0].r;
};

await db.exec(migration('246_quote_accept_member_notify.sql'));
await db.exec(migration('268_quote_gig_retired.sql'));
await db.exec(readFileSync(MIG, 'utf8'));

// ── 1. #142 (owner, option A): accepted while the gig is still on hold: nobody is told yet ──
// The client's own yes on their page. bw_quote_link_respond (266) can't load
// here (token lock, snapshots, versions, emails): its accept writes, as it
// makes them, in one transaction with nobody signed in: the link, the
// history, then the quote; the date on hold is not touched.
await db.exec(`BEGIN;
  UPDATE quote_links SET status = 'accepted', responded_at = now(), accepted_name = 'Battery Events', accepted_version = version, updated_at = now()
   WHERE quote_id = '${Q8}';
  INSERT INTO quote_activity (quote_id, band_id, kind, body, version) VALUES ('${Q8}', '${BAND}', 'accepted', 'Battery Events', 1);
  UPDATE quotes SET status = 'accepted', accepted_at = now(), responded_at = now(), response_type = 'accepted', updated_at = now()
   WHERE id = '${Q8}';
COMMIT;`);
ok((await toldConfirmed(MARTA, Q8)) === 0 && (await toldConfirmed(SAM, Q8)) === 0, '#142: the client says yes on their page: no member is told "Date confirmed"');
ok((await toldAboutDate(MARTA, Q8, EV8)) === 0 && (await toldAboutDate(SAM, Q8, EV8)) === 0, '#142: no notice about the date at all, for anyone in the band');
ok(!(await card(MARTA, Q8)) && !(await card(SAM, Q8)), '#142: and no "Date confirmed" card on Home');
// (the client page or an older app: a plain write of the quote's status)
await db.exec(`UPDATE quotes SET status = 'accepted', accepted_at = now(), responded_at = now() WHERE id = '${Q3}';`);
ok((await toldConfirmed(MARTA, Q3)) === 0, '#142: quote accepted, gig on hold: Marta is not told "Date confirmed"');
ok(!(await card(MARTA, Q3)), '#142: and has no "Date confirmed" card on Home');

// The hold confirmed later (the admin's Confirm as gig): one notice per person, never two.
const c3 = await as(ADA, `UPDATE events SET status = 'confirmed' WHERE id = '${EV3}'`);
ok(!c3.error && (await one(`SELECT status FROM events WHERE id = '${EV3}'`)).status === 'confirmed', `the admin confirms the held date (${c3.error ?? 'ok'})`);
ok((await toldAboutDate(SAM, Q3, EV3)) === 1, `#142: Sam, on the lineup, gets one notice (${await toldAboutDate(SAM, Q3, EV3)})`);
ok((await one(`SELECT type FROM notifications WHERE user_id = '${SAM}' AND reference_id IN ('${Q3}', '${EV3}')`)).type === 'event_confirmed',
  '#142: and it is the gig\'s own "Gig confirmed"');
ok(!(await card(SAM, Q3)), '#142: no "Date confirmed" card for Sam: the gig is in his calendar');
ok((await toldAboutDate(MARTA, Q3, EV3)) === 1 && (await toldConfirmed(MARTA, Q3)) === 1, '#142: Marta, not on the lineup, gets one: "Date confirmed"');
ok(await card(MARTA, Q3), '#142: and her card is on Home');
ok((await toldAboutDate(ADA, Q3, EV3)) === 0, 'the admin who confirmed it gets nothing');
await as(ADA, `UPDATE events SET status = 'confirmed' WHERE id = '${EV3}'`);
await as(ADA, `UPDATE events SET fee = 3150 WHERE id = '${EV3}'`);
await as(ADA, `UPDATE events SET status = 'confirmed', fee = 3200 WHERE id = '${EV3}'`);
ok((await toldAboutDate(SAM, Q3, EV3)) === 1 && (await toldAboutDate(MARTA, Q3, EV3)) === 1,
  '#142: confirmed written again, or a later update of the gig: still one notice each');

// The client's yes above, then the hold confirmed: the same, one each.
await as(OTTO, `UPDATE events SET status = 'confirmed' WHERE id = '${EV8}'`);
ok((await toldAboutDate(SAM, Q8, EV8)) === 1 && (await toldAboutDate(MARTA, Q8, EV8)) === 1,
  '#142: the client\'s yes, then the gig confirmed: Sam and Marta get one notice each');

// ── 2. #142: "Accepted" in the app: the quote, then its gig, each with its result ──
const r1 = await mark(ADA, Q1, 'accepted');
ok(!r1.error, `the admin marks Q1 accepted (${r1.error ?? 'ok'})`);
ok(r1.quote?.status === 'accepted', 'step 1: the quote is accepted');
ok(r1.gig?.event_id === EV1 && r1.gig?.confirmed === true, 'step 2: its gig is confirmed, and the result says so');
ok((await one(`SELECT status, fee::int AS fee FROM events WHERE id = '${EV1}'`)).fee === 4700, "the gig takes the accepted quote's total (261)");
ok((await toldConfirmed(MARTA, Q1)) === 1 && (await toldAboutDate(MARTA, Q1, EV1)) === 1, 'Marta hears it once the gig is confirmed: one "Date confirmed"');
ok((await toldAboutDate(SAM, Q1, EV1)) === 1 && (await toldConfirmed(SAM, Q1)) === 0, 'Sam, on the lineup: one notice, the gig\'s "Gig confirmed"');
ok((await toldConfirmed(ADA, Q1)) === 0, 'not the admin who marked it');
ok((await one(`SELECT status FROM quote_links WHERE quote_id = '${Q1}'`)).status === 'accepted', "the client's page shows the answer");
ok(Number((await one(`SELECT count(*)::int AS n FROM notifications WHERE user_id = '${OTTO}' AND type = 'quote_accepted' AND data ->> 'quote_id' = '${Q1}'`)).n) === 1,
  'the other admin is told the quote was accepted');

// A gig that can't be confirmed (cancelled meanwhile): the quote stays accepted, the gig's step says no.
const r4 = await mark(ADA, Q4, 'accepted');
ok(!r4.error && r4.quote?.status === 'accepted', `Q4 accepted (${r4.error ?? 'ok'})`);
ok(r4.gig?.event_id === EV4 && r4.gig?.confirmed === false, 'its gig could not be confirmed: the result says "not confirmed"');
ok((await toldConfirmed(MARTA, Q4)) === 0, 'and the musicians are not told "Date confirmed"');

// An answer that came in meanwhile is not overwritten.
const again = await mark(ADA, Q1, 'declined');
ok(!!again.error, `a quote already answered is refused (${again.error ?? 'written'})`);
ok(!!(await mark(MARTA, Q2, 'declined')).error, 'a member cannot record an answer');
ok(!!(await mark(STRANGER, Q2, 'accepted')).error, 'nor someone outside the band');

// ── 3. #144: Undo ───────────────────────────────────────────────────────────
// Declined by mistake: the quote and the client's page go back as they were.
const r2 = await mark(ADA, Q2, 'declined', 'Budget');
ok(!r2.error && r2.quote?.status === 'declined', `Q2 marked declined (${r2.error ?? 'ok'})`);
ok((await one(`SELECT status FROM quote_links WHERE quote_id = '${Q2}'`)).status === 'declined', "the client's page says declined");
const u2 = await undo(ADA, Q2, r2.undo);
ok(u2?.undone === true && u2.quote?.status === 'viewed', `Undo: the quote is open again (${JSON.stringify(u2).slice(0, 80)})`);
const l2 = await one(`SELECT status, responded_at, decline_reason FROM quote_links WHERE quote_id = '${Q2}'`);
ok(l2.status === 'discussing' && l2.responded_at === null && l2.decline_reason === null, "Undo: the client's page is back as it was (discussing)");
ok(Number((await one(`SELECT count(*)::int AS n FROM quote_activity WHERE quote_id = '${Q2}'`)).n) === 0, 'Undo: the recorded answer leaves the history');
ok((await undo(ADA, Q2, r2.undo))?.undone === false, 'Undo twice: nothing more to undo');

// Accepted by mistake: the gig goes back on hold at its old fee, the notices go too.
const u1 = await undo(ADA, Q1, r1.undo);
ok(u1?.undone === true && u1.quote?.status === 'viewed', 'Undo of Accepted: the quote is open again');
const g1 = await one(`SELECT status, fee::int AS fee FROM events WHERE id = '${EV1}'`);
ok(g1.status === 'tentative' && g1.fee === 4000, `Undo of Accepted: the gig is back on hold at its old fee (${g1.status}, ${g1.fee})`);
ok((await one(`SELECT status FROM quote_links WHERE quote_id = '${Q1}'`)).status === 'viewed', "Undo of Accepted: the client's page can be answered again");
ok((await toldConfirmed(MARTA, Q1)) === 0 && !(await card(MARTA, Q1)), "Undo of Accepted: Marta's notice and card are gone");
ok(Number((await one(`SELECT count(*)::int AS n FROM notifications WHERE reference_id = '${EV1}'`)).n) === 0, 'Undo of Accepted: the lineup\'s "Gig confirmed" is gone');
ok(Number((await one(`SELECT count(*)::int AS n FROM notifications WHERE type = 'quote_accepted' AND data ->> 'quote_id' = '${Q1}'`)).n) === 0,
  "Undo of Accepted: the admins' notice is gone");

// Changed since (the client answered on their page meanwhile): nothing is undone.
const r1b = await mark(ADA, Q1, 'declined');
await db.exec(`UPDATE quotes SET status = 'accepted', responded_at = now() + interval '1 minute' WHERE id = '${Q1}';`);
const u1b = await undo(ADA, Q1, r1b.undo);
ok(u1b?.undone === false && u1b.reason === 'changed', 'changed meanwhile: the Undo is refused, with its reason');
ok((await one(`SELECT status FROM quotes WHERE id = '${Q1}'`)).status === 'accepted', "the client's newer answer stays");
ok(!!(await undo(MARTA, Q2, r2.undo)).error, 'a member cannot undo');

// ── 4. #144 / #161: "Revert to quote" on the gig ─────────────────────────────
const v5 = await revert(ADA, EV5);
ok(v5?.undone === true && v5.quote_kept === false, `Revert: the gig goes back on hold (${JSON.stringify(v5)})`);
ok((await one(`SELECT status FROM quotes WHERE id = '${Q5}'`)).status === 'viewed', 'Revert: a yes the band recorded itself goes back too (the quote is open)');
ok((await one(`SELECT status FROM quote_links WHERE quote_id = '${Q5}'`)).status === 'viewed', "Revert: and the client's page can be answered again");
const v6 = await revert(ADA, EV6);
ok(v6?.undone === true && v6.quote_kept === true, "Revert: the client's own yes stays, and the result says so");
ok((await one(`SELECT status FROM quotes WHERE id = '${Q6}'`)).status === 'accepted', "Revert: the client's own yes is kept");

await db.exec(`UPDATE events SET deposit_paid = true, payment_status = 'partial' WHERE id = '${EV7}';`);
const v7 = await revert(ADA, EV7);
ok(v7?.undone === false && v7.reason === 'deposit_paid', `#161: a deposit already paid: refused, with the reason (${JSON.stringify(v7)})`);
ok((await one(`SELECT status FROM events WHERE id = '${EV7}'`)).status === 'confirmed', '#161: the gig stays confirmed');
await db.exec(`UPDATE events SET status = 'completed' WHERE id = '${EV7}';`);
ok((await revert(ADA, EV7))?.reason === 'played', '#161: a gig already played: refused, with the reason');
ok((await revert(ADA, EV5))?.reason === 'not_confirmed', '#161: already a quote again: refused, with the reason');
ok(!!(await revert(MARTA, EV6)).error, 'a member cannot revert a gig');

// Signed-in users only.
for (const fn of ['bw_quote_mark_outcome(uuid, text, text)', 'bw_quote_outcome_undo(uuid, jsonb)', 'bw_event_revert_to_quote(uuid)']) {
  const g = await one(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE') AS anon,
                              has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') AS auth`).catch(() => null);
  ok(g?.anon === false && g?.auth === true, `${fn}: signed-in users only`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
