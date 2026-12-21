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
const [Q1, Q2, Q3, Q4, Q5, Q6, Q7, Q8, Q9, Q10, Q11, Q12, Q13, Q14, Q15] = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115].map(id);
const [EV1, EV3, EV4, EV5, EV6, EV7, EV8, EV9, EV10, EV12, EV14, EV15] = [201, 203, 204, 205, 206, 207, 208, 209, 210, 212, 214, 215].map(id);

// 178's own lines, as its trigger has them: a quote event back from a gig
// ("Revert to quote": a private period starts, 'confirmed' becomes 'reverted')
// and a quote event leaving privacy (the period ends).
const src178 = migration('178_date_on_hold.sql');
const slice178 = (from, to) => {
  const a = src178.indexOf(from);
  const b = src178.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`178 has no "${from}"`);
  return src178.slice(a, b);
};
const REVERT_BLOCK = slice178('  IF v_is_quote AND NOT v_was_quote THEN', '  -- UPDATE\n');
if (!REVERT_BLOCK.includes("release_reason = 'reverted'") || !REVERT_BLOCK.includes('bw_quote_private_period')) throw new Error('178 revert block changed');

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
  viewed_at timestamptz, converted_to_event_id uuid, updated_at timestamptz, valid_until date);
CREATE TABLE public.quote_musicians (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid);
CREATE FUNCTION public.bw_test_touch_quote() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $f$;
CREATE TRIGGER update_quotes_updated_at BEFORE UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.bw_test_touch_quote();
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid UNIQUE, band_id uuid, status text DEFAULT 'sent',
  snapshot jsonb, version int NOT NULL DEFAULT 1, pdf_url text, pdf_version int, first_viewed_at timestamptz, responded_at timestamptz,
  accepted_name text, accepted_version int, accepted_snapshot jsonb, accepted_pdf_url text, decline_reason text, updated_at timestamptz,
  accepted_client_name text);
CREATE TABLE public.event_hold_answers (event_id uuid NOT NULL, user_id uuid NOT NULL, answer text NOT NULL, answered_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (event_id, user_id));
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, band_id uuid NOT NULL, announced_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz, release_reason text, answers_carried_at timestamptz, confirmed_once_at timestamptz, history_cutoff_at timestamptz,
  private_periods tstzmultirange);
-- Chats are not modelled: only what 178's bw_quote_event_confirmed touches.
CREATE TABLE public.chats (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), type text, event_id uuid);
CREATE TABLE public.chat_participants (chat_id uuid, user_id uuid, joined_at timestamptz, cleared_at timestamptz);
CREATE TABLE public.chat_participants_quote_178 (chat_id uuid, user_id uuid);
-- 178's chat pruning is chats' business, not under test here.
CREATE FUNCTION public.bw_quote_chat_prune(p_event_id uuid DEFAULT NULL) RETURNS int LANGUAGE sql AS $f$ SELECT 0 $f$;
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
-- 178's bw_trg_event_changed, as far as 294 touches it: the private period
-- in and out and the 'reverted' line (read from 178's file below, as the real
-- function has them), its "Gig confirmed" part (draft, pending or tentative ->
-- confirmed: the gig's recipients, bw_notify skipping the actor), then, as the
-- real one does for a quote, the hold's sync (178's own bw_date_hold_sync) and
-- bw_quote_event_confirmed. Under the real trigger's name: the order of the
-- AFTER triggers is part of 294.
CREATE FUNCTION public.bw_test_gig_confirmed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
DECLARE v_was_quote boolean; v_is_quote boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(178, hashtext(NEW.id::text));
  v_was_quote := OLD.band_id IS NOT NULL AND public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id);
  v_is_quote := NEW.band_id IS NOT NULL AND public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id);
${REVERT_BLOCK}
  IF NEW.status::text IS DISTINCT FROM OLD.status::text AND NEW.status::text = 'confirmed'
     AND coalesce(OLD.status::text, 'draft') IN ('draft', 'pending', 'tentative') THEN
    PERFORM public.bw_notify(public.bw_event_recipient_ids(NEW.id, NEW.band_id, v_is_quote), NEW.band_id, 'event_confirmed',
      'Gig confirmed', '', jsonb_build_object('gig_confirmed', true), NEW.id, 'event');
    IF v_was_quote THEN
      PERFORM public.bw_date_hold_sync(NEW.id, false);
      PERFORM public.bw_quote_event_confirmed(NEW.id);
    END IF;
    RETURN NEW;
  END IF;
  IF v_was_quote OR v_is_quote THEN PERFORM public.bw_date_hold_sync(NEW.id, false); END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER bw_event_changed_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_test_gig_confirmed();
CREATE FUNCTION public.bw_test_link_accepted_name() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
    SELECT q.client_name INTO NEW.accepted_client_name FROM public.quotes q WHERE q.id = NEW.quote_id;
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER bw_quote_link_accepted_name BEFORE UPDATE OF status ON public.quote_links FOR EACH ROW EXECUTE FUNCTION public.bw_test_link_accepted_name();
-- Supabase's default grants.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
`);
for (const [file, name] of [
  ['046_server_notifications_and_push.sql', 'bw_active_band_member_ids'],
  ['175_security_audit_access.sql', 'bw_event_recipient_ids'],
  ['088_deputy_push_i18n.sql', 'bw_i18n_short_date'],
  ['046_server_notifications_and_push.sql', 'bw_notify'],
  ['111_quote_events_private.sql', 'bw_event_is_quote'],
  ['099_quote_client_link.sql', 'bw_quote_admin_band'],
  ['168_quote_balance.sql', 'bw_quote_gig_id'],
  ['178_date_on_hold.sql', 'bw_event_quote_private'],
  ['178_date_on_hold.sql', 'bw_quote_private_period'],
  ['178_date_on_hold.sql', 'bw_quote_event_confirmed'],
  ['178_date_on_hold.sql', 'bw_quote_privacy_events'],
  ['178_date_on_hold.sql', 'bw_trg_quote_privacy'],
  ['178_date_on_hold.sql', 'bw_date_hold_today'],
  ['178_date_on_hold.sql', 'bw_date_hold_details'],
  ['178_date_on_hold.sql', 'bw_date_hold_people'],
  ['178_date_on_hold.sql', 'bw_date_hold_text'],
  ['178_date_on_hold.sql', 'bw_date_hold_live'],
  ['178_date_on_hold.sql', 'bw_date_hold_ready'],
  ['178_date_on_hold.sql', 'bw_date_hold_notify'],
  ['178_date_on_hold.sql', 'bw_date_hold_sync'],
  ['178_date_on_hold.sql', 'bw_trg_date_hold_quote_changed'],
  ['261_audit_1217_logic.sql', 'bw_quote_confirm_gig'],
]) await db.exec(fnFrom(file, name));

// 178's quote triggers: a quote's or its page's answer settles the date's hold,
// and (read from the file) the privacy triggers that open and close a private period.
await db.exec(slice178('DROP TRIGGER IF EXISTS bw_quote_privacy_before ON public.quotes;', '-- Expiry has no write of its own'));
await db.exec(`
CREATE TRIGGER bw_date_hold_quote_changed AFTER UPDATE OF status, valid_until, converted_to_event_id ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_date_hold_quote_changed();
CREATE TRIGGER bw_date_hold_quote_link_changed AFTER UPDATE OF status ON public.quote_links
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_date_hold_quote_changed();`);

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
/** Review 4: the step's before-state lives on the server (a table the app can't read). */
const srv = async (r) => (await one(`SELECT record, created_at::text AS created_at FROM quote_outcome_undo WHERE activity_id = '${r.undo?.activity_id}'`).catch(() => null));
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

// ── 5. Review fixes: the date's hold, a forged or stale Undo, one notice per member ──
const addQuote = async (q, ev, o = {}) => {
  const { status = 'viewed', link = 'viewed', evStatus = 'tentative', hold = false, currency = 'USD', noRef = false, evAge = '1 hour' } = o;
  await db.exec(`INSERT INTO quotes (id, band_id, status, client_name, event_name, event_date, event_time_start, venue_name, venue_city, total, currency, sent_at, viewed_at, converted_to_event_id)
    VALUES ('${q}', '${BAND}', '${status}', 'Client ${q.slice(-3)}', 'Event ${q.slice(-3)}', '${later}', '19:00', 'Hall ${q.slice(-3)}', 'New York', 2000, 'USD', now(), now(), ${ev ? `'${ev}'` : 'NULL'});`);
  if (link) await db.exec(`INSERT INTO quote_links (quote_id, band_id, status, first_viewed_at) VALUES ('${q}', '${BAND}', '${link}', now());`);
  if (!ev) return;
  await db.exec(`INSERT INTO events (id, band_id, title, status, event_date, start_time, venue_name, venue_city, quote_id, fee, currency, created_at)
    VALUES ('${ev}', '${BAND}', 'Event ${q.slice(-3)}', '${evStatus}', '${later}', '19:00', 'Hall ${q.slice(-3)}', 'New York', ${noRef ? 'NULL' : `'${q}'`}, 1800, ${currency ? `'${currency}'` : 'NULL'}, now() - interval '${evAge}');
    INSERT INTO event_members (event_id, user_id, status) VALUES ('${ev}', '${SAM}', 'confirmed');`);
  if (hold) {
    // The hold was announced to the band, and Marta answered "free".
    await db.exec(`INSERT INTO event_date_holds (event_id, band_id, announced_at) VALUES ('${ev}', '${BAND}', now() - interval '1 hour');
      INSERT INTO event_hold_answers (event_id, user_id, answer) VALUES ('${ev}', '${MARTA}', 'free');`);
  }
};
const count = async (sql) => Number((await one(`SELECT count(*)::int AS n FROM ${sql}`)).n);
const noticesOf = (uid, ev, type) => count(`notifications WHERE user_id = '${uid}' AND reference_id = '${ev}' AND type = '${type}'`);
const holdOf = (ev) => one(`SELECT released_at, release_reason FROM event_date_holds WHERE event_id = '${ev}'`);
const answersOf = (ev) => count(`event_hold_answers WHERE event_id = '${ev}'`);

// H4: the trigger's name sorts after 046/178's, and says why.
const trgs = (await db.query(`SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.events'::regclass AND NOT tgisinternal
  AND (tgtype & 2) = 0 AND (tgtype & 1) = 1 ORDER BY tgname`)).rows.map((x) => x.tgname);
ok(trgs.at(-1) === 'bw_event_zz_quote_gig_confirmed_notify' && trgs.includes('bw_event_changed_notify') && !trgs.includes('bw_quote_gig_confirmed_notify'),
  `H4: the "Date confirmed" trigger fires after the gig's own (${trgs.join(', ')})`);

// H4 + H3 + L2: a date whose hold was announced. Marta is not on the lineup, Sam is.
await addQuote(Q9, EV9, { hold: true, currency: null });
const r9 = await mark(ADA, Q9, 'accepted');
ok(!r9.error && r9.gig?.confirmed === true, `H4: the announced hold's quote accepted, its gig confirmed (${r9.error ?? 'ok'})`);
ok((await noticesOf(MARTA, EV9, 'date_hold_released')) === 1, 'H4: Marta, not playing, is told "the date is free again"');
ok((await toldConfirmed(MARTA, Q9)) === 0 && !(await card(MARTA, Q9)), 'H4: and gets no "Date confirmed" on top of it, nor a card');
ok((await noticesOf(SAM, EV9, 'event_confirmed')) === 1 && (await noticesOf(SAM, EV9, 'date_hold_released')) === 0 && (await toldConfirmed(SAM, Q9)) === 0,
  'H4: Sam, on the lineup, gets "Gig confirmed" only');
ok((await one(`SELECT accepted_client_name FROM quote_links WHERE quote_id = '${Q9}'`)).accepted_client_name === `Client ${Q9.slice(-3)}`, 'L2: the page keeps the name it was accepted under (183)');
const u9 = await undo(ADA, Q9, r9.undo);
ok(u9?.undone === true, `H3: the Undo of Accepted on an announced hold goes through (${JSON.stringify(u9).slice(0, 60)})`);
const h9 = await holdOf(EV9);
ok(h9.released_at === null && h9.release_reason === null, 'H3: the date\'s hold is announced again, not released');
ok((await answersOf(EV9)) === 1, 'H3: Marta\'s answer is kept (178 would clear it on a reopened hold)');
ok((await count(`notifications WHERE reference_id = '${EV9}' AND type IN ('date_hold', 'date_hold_released', 'event_confirmed')`)) === 0,
  'H3: no "on hold" notice again, and the "free again" / "Gig confirmed" of the step are gone');
const e9 = await one(`SELECT status, currency FROM events WHERE id = '${EV9}'`);
ok(e9.status === 'tentative' && e9.currency === null, `L2: the gig is back on hold with its NULL currency (${e9.status}, ${e9.currency})`);
ok((await one(`SELECT accepted_client_name FROM quote_links WHERE quote_id = '${Q9}'`)).accepted_client_name === null, 'L2: the page\'s accepted name is gone');

// H3 for a decline: "free again" went to the band, and the Undo takes it back.
await addQuote(Q10, EV10, { hold: true });
const r10 = await mark(ADA, Q10, 'declined', 'Budget');
ok(!r10.error && (await noticesOf(MARTA, EV10, 'date_hold_released')) === 1, 'H3: a decline releases the date: Marta is told it is free again');
const u10 = await undo(ADA, Q10, r10.undo);
ok(u10?.undone === true, 'H3: the Undo of Declined goes through');
ok((await holdOf(EV10)).released_at === null && (await answersOf(EV10)) === 1, 'H3: the hold is back as announced, Marta\'s answer kept');
ok((await count(`notifications WHERE reference_id = '${EV10}' AND type IN ('date_hold', 'date_hold_released')`)) === 0, 'H3: the "free again" is gone, no "on hold" again');

// H1: the Undo record comes from the client: it cannot erase the client's own answer.
await db.exec(`BEGIN; UPDATE quotes SET responded_at = now() WHERE id = '${Q6}'; UPDATE quote_links SET responded_at = now() WHERE quote_id = '${Q6}';
  UPDATE quote_activity SET created_at = now() WHERE quote_id = '${Q6}'; COMMIT;`);
const at6 = (await one(`SELECT responded_at::text AS t FROM quotes WHERE id = '${Q6}'`)).t;
const act6 = (await one(`SELECT id FROM quote_activity WHERE quote_id = '${Q6}'`)).id;
const forged6 = await undo(ADA, Q6, { outcome: 'accepted', at: at6, activity_id: act6,
  quote: { status: 'viewed', responded_at: null, response_type: null, accepted_at: null, rejection_reason: null },
  link: { status: 'viewed', responded_at: null, decline_reason: null } });
ok(forged6?.undone === false && forged6.reason === 'changed', `H1: a forged record cannot take back the client's own yes (${JSON.stringify(forged6).slice(0, 70)})`);
const k6 = await one(`SELECT (SELECT status FROM quotes WHERE id = '${Q6}') AS q, (SELECT status FROM quote_links WHERE quote_id = '${Q6}') AS l`);
ok(k6.q === 'accepted' && k6.l === 'accepted' && (await count(`quote_activity WHERE quote_id = '${Q6}'`)) === 1, "H1: the client's yes, its page and its history row stay");
// A page that already says yes, which the step did not write: the record says "no link".
await addQuote(Q11, null, { status: 'accepted', link: 'accepted' });
await db.exec(`BEGIN; UPDATE quotes SET responded_at = now(), accepted_at = now() WHERE id = '${Q11}'; UPDATE quote_links SET responded_at = now() WHERE quote_id = '${Q11}';
  INSERT INTO quote_activity (quote_id, band_id, kind, actor_id) VALUES ('${Q11}', '${BAND}', 'accepted', '${ADA}'); COMMIT;`);
const at11 = (await one(`SELECT responded_at::text AS t FROM quotes WHERE id = '${Q11}'`)).t;
const act11 = (await one(`SELECT id FROM quote_activity WHERE quote_id = '${Q11}'`)).id;
const forged11 = await undo(ADA, Q11, { outcome: 'accepted', at: at11, activity_id: act11, quote: { status: 'viewed', responded_at: null }, link: null });
ok(forged11?.undone === false && (await one(`SELECT status FROM quotes WHERE id = '${Q11}'`)).status === 'accepted', 'H1: a record that leaves out a page that already says yes is refused');
// Another admin's record, or a replay by someone else: the history row is the step's own (this admin).
await addQuote(Q12, EV12);
const r12 = await mark(ADA, Q12, 'accepted');
ok(!r12.error && !!r12.undo, 'an answer by Ada, with its record');
const other = await undo(OTTO, Q12, r12.undo);
ok(other?.undone === false && other.reason === 'changed' && (await one(`SELECT status FROM quotes WHERE id = '${Q12}'`)).status === 'accepted',
  'H1: Otto cannot replay Ada\'s record');
ok((await undo(ADA, Q12, r12.undo))?.undone === true, 'H1: Ada\'s own Undo still works');

// H2: not after the gig moved on, nor after the quote was written again.
const gigBack = await as(ADA, `UPDATE events SET status = 'tentative' WHERE id = '${EV4}'`);
const tryAgain = await as(ADA, `SELECT public.bw_quote_confirm_gig('${Q4}') AS r`);
ok(!gigBack.error && tryAgain.rows[0]?.r?.confirmed === true, 'the cancelled gig is reopened and "Try again" confirms it');
const late4 = await undo(ADA, Q4, r4.undo);
ok(late4?.undone === false && late4.reason === 'changed', `H2: Undo after "Try again" confirmed the gig is refused (${JSON.stringify(late4).slice(0, 60)})`);
ok((await one(`SELECT status FROM quotes WHERE id = '${Q4}'`)).status === 'accepted' && (await one(`SELECT status FROM events WHERE id = '${EV4}'`)).status === 'confirmed',
  'H2: the quote stays accepted and the gig confirmed');
await addQuote(Q13, null);
const r13 = await mark(ADA, Q13, 'accepted');
await as(ADA, `UPDATE quotes SET total = 2500 WHERE id = '${Q13}'`);
ok((await undo(ADA, Q13, r13.undo))?.undone === false, 'H2: Undo after the quote was edited is refused');
await addQuote(Q14, null);
const r14 = await mark(ADA, Q14, 'accepted');
ok(r14.gig === null, 'Q14 accepted with no gig yet');
await db.exec(`INSERT INTO events (id, band_id, title, status, event_date, quote_id) VALUES ('${EV14}', '${BAND}', 'Made from the quote', 'confirmed', '${later}', '${Q14}')`);
ok((await undo(ADA, Q14, r14.undo))?.undone === false, 'H2: Undo after "Create gig" is refused');

// M3: why a gig cannot be confirmed.
ok(r4.gig?.reason === 'cancelled', `M3: a cancelled gig says why (${r4.gig?.reason})`);
await addQuote(Q15, EV15, { evStatus: 'draft' });
const r15 = await mark(ADA, Q15, 'accepted');
ok(r15.gig?.confirmed === false && r15.gig?.reason === 'not_on_hold', `M3: a gig not on hold says so (${r15.gig?.reason})`);
ok(r1.gig?.reason == null, 'M3: no reason when it was confirmed');

// ── 6. Review 3: M1 (the hold row), L2, L3, L4 ─────────────────────────────
const [Q16, Q17, Q18, Q19, Q20, Q21, Q22, Q23, Q24] = [116, 117, 118, 119, 120, 121, 122, 123, 124].map(id);
const [EV16, EV17, EV18, EV19, EV20, EV21, EV22, EV24] = [216, 217, 218, 219, 220, 221, 222, 224].map(id);
const holdRow = (ev) => one(`SELECT released_at, release_reason, confirmed_once_at, history_cutoff_at, private_periods::text AS pp FROM event_date_holds WHERE event_id = '${ev}'`);
const stillPrivate = async (ev) => (await one(`SELECT public.bw_event_quote_private(e.id, e.status::text, e.event_type::text, e.quote_id) AS p FROM events e WHERE e.id = '${ev}'`)).p;

// M1 (privacy): a wizard hold (the gig's own row has no quote_id) accepted by mistake and undone, then cancelled.
await addQuote(Q16, EV16, { hold: true, noRef: true });
const r16 = await mark(ADA, Q16, 'accepted');
const h16 = await holdRow(EV16);
ok(r16.gig?.confirmed === true && h16.confirmed_once_at !== null && h16.history_cutoff_at !== null && h16.pp !== null,
  "M1: the step's confirmation sets the hold row's confirmed_once_at, history cut-off and private periods (178's own)");
ok((await srv(r16))?.record?.hold?.existed === true && r16.undo?.hold === undefined, 'M1: the server keeps the hold row as it was; the app\'s record has none');
const u16 = await undo(ADA, Q16, r16.undo);
ok(u16?.undone === true, `M1: the Undo of Accepted goes through (${JSON.stringify(u16).slice(0, 60)})`);
const k16 = await holdRow(EV16);
ok(k16.confirmed_once_at === null && k16.history_cutoff_at === null && k16.pp === null && k16.released_at === null && k16.release_reason === null,
  `M1: the hold row is as before the step: no confirmed_once_at, cut-off or private periods, still announced (${JSON.stringify(k16)})`);
const c16 = await as(ADA, `UPDATE events SET status = 'cancelled' WHERE id = '${EV16}'`);
ok(!c16.error && (await stillPrivate(EV16)) === true, `M1: cancelled after the Undo, the event is still a quote's: members do not see it (${c16.error ?? 'ok'})`);

// M1: the step itself announced the hold (the sweep had not): its notices go with the Undo, and the hold is announced as it would have been.
await addQuote(Q17, EV17, { noRef: true });
ok((await count(`event_date_holds WHERE event_id = '${EV17}'`)) === 0, 'M1: a ready date on hold nobody announced yet (no hold row)');
const r17 = await mark(ADA, Q17, 'accepted');
ok(!r17.error && (await srv(r17))?.record?.hold?.existed === false, `M1: the server\'s record says there was no hold row (${r17.error ?? 'ok'})`);
const u17 = await undo(ADA, Q17, r17.undo);
ok(u17?.undone === true, 'M1: the Undo goes through');
const k17 = await holdRow(EV17);
ok(k17 && k17.released_at === null && k17.confirmed_once_at === null && k17.history_cutoff_at === null && k17.pp === null,
  `M1: its hold is announced with no gig history (${JSON.stringify(k17)})`);
ok((await noticesOf(MARTA, EV17, 'date_hold')) === 1,
  `M1: and the band is told "on hold" once, not left with an announced hold nobody heard of (${await noticesOf(MARTA, EV17, 'date_hold')})`);
ok((await noticesOf(MARTA, EV17, 'date_hold_released')) === 0 && (await noticesOf(SAM, EV17, 'event_confirmed')) === 0, "M1: the step's own notices are gone");

// M1: a hold that could not be announced yet (nothing to announce): the row the step made goes.
await addQuote(Q24, EV24, { noRef: true, evAge: '0 seconds' });
const r24 = await mark(ADA, Q24, 'accepted');
ok(!r24.error && (await count(`event_date_holds WHERE event_id = '${EV24}'`)) === 1, 'M1: the step made a hold row (the gig confirmed)');
ok((await undo(ADA, Q24, r24.undo))?.undone === true && (await count(`event_date_holds WHERE event_id = '${EV24}'`)) === 0,
  'M1: the Undo takes that row away: the date is a plain quote event again');
ok((await count(`notifications WHERE reference_id = '${EV24}' AND type IN ('date_hold', 'date_hold_released')`)) === 0, 'M1: and no hold notice is left');

// L2: told "free again" by an earlier write, then the quote is accepted in a later one: no "Date confirmed" on top.
await addQuote(Q18, EV18, { hold: true });
await as(ADA, `UPDATE events SET status = 'confirmed' WHERE id = '${EV18}'`);
ok((await noticesOf(MARTA, EV18, 'date_hold_released')) === 1 && (await noticesOf(SAM, EV18, 'event_confirmed')) === 1,
  'L2: the gig confirmed first: Marta is told "free again", Sam "Gig confirmed"');
await db.exec(`UPDATE quotes SET status = 'accepted', accepted_at = now(), responded_at = now() WHERE id = '${Q18}';`);
ok((await toldConfirmed(MARTA, Q18)) === 0 && !(await card(MARTA, Q18)), 'L2: the client\'s yes in a later write: Marta gets no "Date confirmed" on top, nor a card');
ok((await toldConfirmed(SAM, Q18)) === 0, 'L2: nor Sam');
// ... while a member who was never told anything about the date still is.
await db.exec(`DELETE FROM notifications WHERE reference_id = '${EV18}' AND user_id = '${MARTA}'; UPDATE quotes SET status = 'viewed' WHERE id = '${Q18}';`);
await db.exec(`UPDATE quotes SET status = 'accepted', accepted_at = now(), responded_at = now() WHERE id = '${Q18}';`);
ok((await toldConfirmed(MARTA, Q18)) === 1, 'L2: someone told nothing before still hears "Date confirmed" once');

// L3: confirmed_here and the fee are the server's to decide.
await addQuote(Q19, EV19, { evStatus: 'confirmed' });
const r19 = await mark(ADA, Q19, 'accepted');
ok(r19.gig?.confirmed === true && (await srv(r19))?.record?.event?.confirmed_here === false && r19.undo?.event?.confirmed_here === undefined,
  'L3: the gig was already confirmed: the step did not confirm it (the server says so; the app\'s record has no such field)');
const forged19 = structuredClone(r19.undo);
forged19.event.confirmed_here = true;
forged19.event.fee = '1';
forged19.hold = { existed: false };
const f19 = await undo(ADA, Q19, forged19);
const g19 = await one(`SELECT status, fee::int AS fee FROM events WHERE id = '${EV19}'`);
ok(f19?.undone === true && g19.status === 'confirmed' && g19.fee === 1800,
  `L3: a record that claims the step confirmed the gig has no effect: the quote goes back, the gig stays as it was (${JSON.stringify(f19).slice(0, 50)}, ${g19.status}, ${g19.fee})`);
await addQuote(Q20, EV20, {});
const r20 = await mark(ADA, Q20, 'accepted');
ok((await srv(r20))?.record?.event?.confirmed_here === true, 'L3: a real step confirms the gig itself (the server\'s record)');
// L2: the app's flag says "not confirmed here", the fee is nonsense: the server knows the step confirmed it.
const bad20 = structuredClone(r20.undo);
bad20.event.confirmed_here = false;
bad20.event.fee = '-5';
const f20 = await undo(ADA, Q20, bad20);
const g20 = await one(`SELECT status, fee::int AS fee FROM events WHERE id = '${EV20}'`);
ok(f20?.undone === true && g20.status === 'tentative' && g20.fee === 1800,
  `L2: confirmed_here = false in the app's record, but the step really confirmed the gig: it is undone, fee as it was (${JSON.stringify(f20).slice(0, 60)}, ${g20.status}, ${g20.fee})`);
ok(!(await srv(r20)), 'the server\'s row goes with a successful Undo');

// L4: an Undo is for a tap made by mistake: not 10 minutes later.
const shiftTs = async (t, mins) => (await one(`SELECT ('${t}'::timestamptz - interval '${mins} minutes')::text AS t`)).t;
const age = async (q, ev, mins, rec) => {
  await db.exec(`BEGIN; ALTER TABLE quotes DISABLE TRIGGER update_quotes_updated_at; ALTER TABLE events DISABLE TRIGGER update_events_updated_at;
    UPDATE quotes SET responded_at = responded_at - interval '${mins} minutes', updated_at = updated_at - interval '${mins} minutes',
      accepted_at = accepted_at - interval '${mins} minutes' WHERE id = '${q}';
    UPDATE quote_links SET responded_at = responded_at - interval '${mins} minutes' WHERE quote_id = '${q}';
    UPDATE quote_activity SET created_at = created_at - interval '${mins} minutes' WHERE quote_id = '${q}' AND kind = 'accepted';
    UPDATE events SET updated_at = updated_at - interval '${mins} minutes' WHERE id = '${ev}';
    UPDATE event_date_holds SET released_at = released_at - interval '${mins} minutes', announced_at = announced_at - interval '${mins} minutes' WHERE event_id = '${ev}' AND released_at IS NOT NULL;
    ALTER TABLE quotes ENABLE TRIGGER update_quotes_updated_at; ALTER TABLE events ENABLE TRIGGER update_events_updated_at; COMMIT;`);
  // The server's own row ages with it (its record's times, and its created_at).
  const row = await srv({ undo: rec });
  const sr = structuredClone(row ? row.record : rec);
  sr.at = await shiftTs(sr.at, mins);
  if (sr.event) sr.event.at = await shiftTs(sr.event.at, mins);
  if (row) await db.exec(`UPDATE quote_outcome_undo SET created_at = created_at - interval '${mins} minutes', record = '${JSON.stringify(sr)}'::jsonb WHERE activity_id = '${rec.activity_id}'`);
  return rec;
};
await addQuote(Q21, EV21, { hold: true });
const r21 = await mark(ADA, Q21, 'accepted');
const s21 = await age(Q21, EV21, 9, r21.undo);
ok((await undo(ADA, Q21, s21))?.undone === true, 'L4: 9 minutes after the tap the Undo still works');
await addQuote(Q22, EV22, { hold: true });
const r22 = await mark(ADA, Q22, 'accepted');
const s22 = await age(Q22, EV22, 11, r22.undo);
const late22 = await undo(ADA, Q22, s22);
ok(late22?.undone === false && late22.reason === 'too_late' && (await one(`SELECT status FROM quotes WHERE id = '${Q22}'`)).status === 'accepted'
   && (await one(`SELECT status FROM events WHERE id = '${EV22}'`)).status === 'confirmed',
  `L4: 11 minutes after it, the Undo is refused as too late and nothing moves (${JSON.stringify(late22).slice(0, 60)})`);
// L4: no client page: the history row still says which admin wrote the answer.
await addQuote(Q23, null, { link: null });
const r23 = await mark(ADA, Q23, 'accepted');
ok(!r23.error && !!r23.undo?.activity_id && (await count(`quote_activity WHERE quote_id = '${Q23}' AND actor_id = '${ADA}'`)) === 1,
  'L4: with no page the step still writes its history row, by this admin');
const o23 = await undo(OTTO, Q23, r23.undo);
ok(o23?.undone === false && (await one(`SELECT status FROM quotes WHERE id = '${Q23}'`)).status === 'accepted', `L4: another admin cannot replay the record of an answer with no page (${JSON.stringify(o23).slice(0, 50)})`);
const a23 = await undo(ADA, Q23, r23.undo);
ok(a23?.undone === true && (await count(`quote_activity WHERE quote_id = '${Q23}'`)) === 0, 'L4: the admin who wrote it can undo it, and the history row goes');

// ── 7. Review 4: M1 (a forged hold), L3 (a released hold stays released, no stray notices), the table's grants ──
const [Q25, Q26, Q27] = [125, 126, 127].map(id);
const [EV25, EV26, EV27] = [225, 226, 227].map(id);
// M1: the app's record claims a hold row as it never was: nothing of it is used.
await addQuote(Q25, EV25, { hold: true, noRef: true });
const r25 = await mark(ADA, Q25, 'accepted');
const forged25 = { ...r25.undo, hold: { existed: true, confirmed_once_at: null, history_cutoff_at: '2000-01-01T00:00:00Z', private_periods: '{(,2000-01-01 00:00:00+00]}' } };
const u25 = await undo(ADA, Q25, forged25);
const k25 = await holdRow(EV25);
ok(u25?.undone === true && k25.confirmed_once_at === null && k25.history_cutoff_at === null && k25.pp === null,
  `M1: a forged hold in the app's record changes nothing: the hold row is as the server found it (${JSON.stringify(k25)})`);
const c25 = await as(ADA, `UPDATE events SET status = 'cancelled' WHERE id = '${EV25}'`);
ok(!c25.error && (await stillPrivate(EV25)) === true, 'M1: and a cancel after it still hides the event from the members');
// ... the table is the server's: the app can't read or write it.
for (const who of [ADA, null]) {
  const rd = await as(who, `SELECT * FROM quote_outcome_undo`);
  const wr = await as(who, `INSERT INTO quote_outcome_undo (activity_id, quote_id, band_id, actor_id, created_at, record) VALUES (gen_random_uuid(), '${Q1}', '${BAND}', '${ADA}', now(), '{}')`);
  ok(!!rd.error && !!wr.error, `the Undo's table is closed to ${who ? 'signed-in users' : 'anon'} (${(rd.error ?? '').slice(0, 40)})`);
}
const rls = await one(`SELECT relrowsecurity AS rls FROM pg_class WHERE oid = 'public.quote_outcome_undo'::regclass`).catch(() => ({ rls: false }));
ok(rls.rls === true, 'quote_outcome_undo: row level security is on');

// L3: a hold released before the step stays released after the Undo, and the Undo itself says nothing.
await addQuote(Q26, EV26, { hold: true });
await db.exec(`UPDATE event_date_holds SET released_at = now() - interval '30 minutes', release_reason = 'quote_closed' WHERE event_id = '${EV26}'`);
const before26 = await one(`SELECT released_at::text AS r, release_reason, announced_at::text AS a FROM event_date_holds WHERE event_id = '${EV26}'`);
const r26 = await mark(ADA, Q26, 'accepted');
const told26 = await count(`notifications WHERE reference_id = '${EV26}' AND type IN ('date_hold', 'date_hold_released')`);
const u26 = await undo(ADA, Q26, r26.undo);
const after26 = await one(`SELECT released_at::text AS r, release_reason, announced_at::text AS a FROM event_date_holds WHERE event_id = '${EV26}'`);
ok(!r26.error && u26?.undone === true && after26.r === before26.r && after26.release_reason === before26.release_reason && after26.a === before26.a,
  `L3: a hold already released before the step is released the same way after the Undo (${JSON.stringify(before26)} / ${JSON.stringify(after26)})`);
// The step itself writes three (178's sync opens the released hold again on the quote write: "on hold" to Sam
// and Marta, then "free again" to Marta as the gig is confirmed); the Undo takes all of them away.
const left26 = await count(`notifications WHERE reference_id = '${EV26}' AND type IN ('date_hold', 'date_hold_released')`);
ok(told26 === 3 && left26 === 0,
  `L3: the step's three hold notices for it are gone after the Undo, which adds none (${told26} at the step, ${left26} left)`);

// L3: the quote is past its valid_until (its hold was released as expired): Accepted and then Undo sends no new notice.
await addQuote(Q27, EV27, { hold: true });
await db.exec(`UPDATE quotes SET valid_until = public.bw_date_hold_today() - 2 WHERE id = '${Q27}'`);
const hold27 = await holdOf(EV27);
const pre27 = await count(`notifications WHERE reference_id = '${EV27}' AND type IN ('date_hold', 'date_hold_released')`);
const r27 = await mark(ADA, Q27, 'accepted');
const n27 = await count(`notifications WHERE reference_id = '${EV27}' AND type IN ('date_hold', 'date_hold_released')`);
const u27 = await undo(ADA, Q27, r27.undo);
const h27 = await holdOf(EV27);
ok(!r27.error && u27?.undone === true && (await count(`notifications WHERE reference_id = '${EV27}' AND type IN ('date_hold', 'date_hold_released')`)) === pre27
   && h27.release_reason === hold27.release_reason && (h27.released_at === null) === (hold27.released_at === null),
  `L3: past valid_until, Accepted then Undo: no new "on hold" / "free again" and the hold as it was (${JSON.stringify(hold27)} / ${JSON.stringify(h27)}, ${n27} at the step)`);

// Review 5 L3: the step's row answers to its own band and quote, once.
const [BAND2, Q28, Q29] = [7, 128, 129].map(id);
const [EV29] = [229].map(id);
await db.exec(`INSERT INTO bands VALUES ('${BAND2}', 'The Brooklyn Brass');
  INSERT INTO band_members (band_id, user_id, role, is_active) VALUES ('${BAND2}', '${STRANGER}', 'admin', true);
  INSERT INTO quotes (id, band_id, status, client_name, event_name, total, currency, sent_at)
    VALUES ('${Q28}', '${BAND2}', 'sent', 'Park Slope Events', 'Block Party', 900, 'USD', now());`);
await addQuote(Q29, EV29, { hold: true });
const r29 = await mark(ADA, Q29, 'accepted');
const x29 = await undo(STRANGER, Q28, r29.undo);
ok(x29?.undone === false && x29.reason === 'changed' && !!(await srv(r29))
   && (await one(`SELECT status FROM quotes WHERE id = '${Q29}'`)).status === 'accepted',
  `L3: an admin of another band sending a real activity id gets "changed", and nothing moves (${JSON.stringify(x29).slice(0, 60)})`);
const first29 = await undo(ADA, Q29, r29.undo);
const second29 = await undo(ADA, Q29, r29.undo);
ok(first29?.undone === true && second29?.undone === false && second29.reason === 'changed',
  `L3: two Undos: the first undoes, the second gets "changed" (${JSON.stringify(second29).slice(0, 60)})`);

// Review 5 L1: a step cleans up only its own band's old rows.
const [OLD_OWN, OLD_OTHER] = [901, 902].map(id);
await db.exec(`INSERT INTO quote_outcome_undo (activity_id, quote_id, band_id, actor_id, created_at, record) VALUES
  ('${OLD_OWN}', '${Q29}', '${BAND}', '${ADA}', now() - interval '2 hours', '{}'),
  ('${OLD_OTHER}', '${Q28}', '${BAND2}', '${STRANGER}', now() - interval '2 hours', '{}');`);
await mark(ADA, Q29, 'accepted');
ok((await count(`quote_outcome_undo WHERE activity_id = '${OLD_OWN}'`)) === 0, 'L1: a step removes its band\'s rows older than an hour');
ok((await count(`quote_outcome_undo WHERE activity_id = '${OLD_OTHER}'`)) === 1, 'L1: and leaves another band\'s rows alone');

// Signed-in users only.
for (const fn of ['bw_quote_mark_outcome(uuid, text, text)', 'bw_quote_outcome_undo(uuid, jsonb)', 'bw_event_revert_to_quote(uuid)']) {
  const g = await one(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE') AS anon,
                              has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') AS auth`).catch(() => null);
  ok(g?.anon === false && g?.auth === true, `${fn}: signed-in users only`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
