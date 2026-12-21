// Migration 292 (Dec 20 feedback, block 5 H2): lineup spots.
//
//   197  a sub's yes keeps the agreed fee (bw_deputy_request_open no longer
//        writes the usual fee over an accepted request);
//   196  moving a sub's request to another spot is all or nothing
//        (bw_deputy_request_move);
//   192  / 289  someone who leaves the band no longer counts on the band's
//        gigs still to come, and the other admins get a push naming them;
//   282  / 193  a sub with no account gets an email when a request of theirs
//        is withdrawn (sub_email_outbox + bw_dispatch_email 'sub_notice'),
//        deleted from Subs (270) included.
// Review of #736: H1 only a sub who answered is emailed, with a cap per band
// a day and per address an hour; L6 one email per sub (every gig in it); M2
// a gig deleted or called off emails its booked subs; L1 one notice per
// admin per departure; L7 the instrument in the admin's language; L10 old
// outbox rows go.
//
// PGlite with 233's reply, 253, 270 and 178's open (the state before), then
// the migration under test (292 file, or /dev/null: FAILs expected).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node lineup_spots.pglite.mjs <repo> <292-file>
//   node lineup_spots.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/292_lineup_spots.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, GIG, NINA, SAM, USER_NINA, GIG2, KIM, IVO, PAST_GIG, REH, CANCELLED_GIG, JONAH, ADMIN2, ADMIN3, LEO, NOA, QUOTE_GIG] =
  [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 16, 20, 21, 22, 23, 24, 25, 26, 27].map(id);
const [GALA, PIER, BAND2, GIG_B2, DEP_B2] = [30, 31, 32, 33, 34].map(id);
const fnFrom = (file, name, last = false) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const head = `CREATE OR REPLACE FUNCTION public.${name}(`;
  const start = last ? sql.lastIndexOf(head) : sql.indexOf(head);
  const end = sql.indexOf('$$;', sql.indexOf('AS $$', start)) + 3;
  if (start < 0 || end < 3) throw new Error(`${name} not found in ${file}`);
  return sql.slice(start, end);
};
const as = (uid) => db.exec(`SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: uid })}', false)`);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text, full_name text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid, role text, is_active boolean DEFAULT true, instrument text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, title text, event_date date, date date,
  setlist_id uuid, venue_name text, venue text, venue_city text, currency text, status text DEFAULT 'confirmed', event_type text DEFAULT 'gig');
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid, fee numeric, role text,
  status text DEFAULT 'pending', responded_at timestamptz);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int, set_number int);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text, instrument text, user_id uuid, email text, phone text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  calendar_token text, gig_calendar_token text,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  deputy_id uuid REFERENCES public.band_deputies(id) ON DELETE SET NULL,
  deputy_name text, replaces_user_id uuid, role text, fee_offered numeric, currency text, status text DEFAULT 'pending',
  reply_note text, answer_snapshot jsonb, responded_at timestamptz, created_by uuid, created_at timestamptz DEFAULT clock_timestamp(), updated_at timestamptz);
-- What bw_dispatch_email (063) would send after commit.
CREATE TABLE public.test_dispatch (type text, data jsonb);
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.test_dispatch VALUES (p_type, p_data); $f$;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
-- 178: a gig still a quote takes no sub request.
CREATE FUNCTION public.bw_event_deputy_hidden(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id AND status = 'quote'); $f$;
CREATE FUNCTION public.bw_deputy_event_snapshot(p_event_id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $f$ SELECT '{}'::jsonb; $f$;
CREATE FUNCTION public.bw_display_name(p_user_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT full_name FROM public.profiles WHERE id = p_user_id; $f$;
CREATE FUNCTION public.bw_notify(p_user_ids uuid[], p_band_id uuid, p_type text, p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb,
  p_reference_id uuid DEFAULT NULL, p_reference_type text DEFAULT NULL, p_throttle interval DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v integer;
BEGIN
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
  SELECT u, p_band_id, p_type, left(p_title, 255), p_body, coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', true), p_reference_id, p_reference_type
    FROM unnest(p_user_ids) u WHERE u IS NOT NULL;
  GET DIAGNOSTICS v = ROW_COUNT; RETURN v;
END; $f$;
-- 180's member_left notice (bw_trg_band_member_changed) needs these.
CREATE TABLE public.account_deletions_pending (user_id uuid, committed_at timestamptz);
CREATE FUNCTION public.bw_active_band_member_ids(p_band_id uuid, p_admins_only boolean DEFAULT false) RETURNS uuid[] LANGUAGE sql STABLE AS $f$
  SELECT coalesce(array_agg(user_id), '{}'::uuid[]) FROM public.band_members
   WHERE band_id = p_band_id AND coalesce(is_active, true) AND (NOT p_admins_only OR role = 'admin'); $f$;
CREATE FUNCTION public.bw_former_member_label(p_lang text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT 'Former member'::text; $f$;
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('closed', r.status = 'cancelled', 'status', r.status, 'changes', '[]'::jsonb, 'fee', r.fee_offered)
    FROM public.deputy_requests r WHERE r.token = p_token; $f$;
`);
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_deputy_text'));
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_trg_deputy_notification_text'));
await db.exec(`CREATE TRIGGER bw_notifications_deputy_text BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN (NEW.type IN ('deputy_request', 'deputy_gig_changed', 'deputy_joined', 'deputy_reply'))
  EXECUTE FUNCTION public.bw_trg_deputy_notification_text();`);
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_deputy_notify'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_trg_deputy_request_cancelled'));
await db.exec(`CREATE TRIGGER bw_deputy_request_cancelled_notify AFTER UPDATE OF status ON public.deputy_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_request_cancelled();`);
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_trg_band_deputy_delete_rotate'));
await db.exec(`CREATE TRIGGER bw_band_deputy_delete_rotate BEFORE DELETE ON public.band_deputies
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_deputy_delete_rotate();`);
await db.exec(fnFrom('233_privacy_small_guards.sql', 'bw_deputy_request_reply'));
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_deputy_request_open'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/253_subs_first_yes_booked.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/270_deleted_sub_frees_spot.sql`, 'utf8'));

await db.exec(`
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Line');
INSERT INTO profiles VALUES ('${ADMIN}', 'en', 'Emma Parker'), ('${MARTA}', 'en', 'Marta C.'), ('${USER_NINA}', 'en', 'Nina Alvarez'),
  ('${JONAH}', 'en', 'Jonah R.'), ('${ADMIN2}', 'en', 'Lena P.'), ('${ADMIN3}', 'it', 'Giulia V.'), ('${LEO}', 'en', 'Leo M.');
INSERT INTO band_members (band_id, user_id, role, instrument) VALUES ('${BAND}', '${ADMIN}', 'admin', 'Vocals'), ('${BAND}', '${MARTA}', 'member', 'Bass'),
  ('${BAND}', '${JONAH}', 'member', 'Bass'), ('${BAND}', '${ADMIN2}', 'admin', 'Keys'), ('${BAND}', '${ADMIN3}', 'admin', 'Drums'),
  ('${BAND}', '${LEO}', 'member', 'Guitar');
INSERT INTO events (id, band_id, title, event_date, date, venue_name, venue_city, currency, status, event_type) VALUES
  ('${GIG}', '${BAND}', 'Club night', '2027-01-15', '2027-01-15', 'Mercury Lounge', 'New York', 'USD', 'confirmed', 'gig'),
  ('${GIG2}', '${BAND}', 'Rooftop Session', '2027-01-23', '2027-01-23', 'Westlight', 'Brooklyn', 'USD', 'confirmed', 'gig'),
  ('${REH}', '${BAND}', 'Weekly rehearsal', '2027-01-12', '2027-01-12', 'Blackbox Studios', 'Queens', 'USD', 'confirmed', 'rehearsal'),
  ('${PAST_GIG}', '${BAND}', 'Summer Fest', '2025-07-10', '2025-07-10', 'Pier 17', 'New York', 'USD', 'completed', 'gig'),
  ('${CANCELLED_GIG}', '${BAND}', 'Block party', '2027-02-02', '2027-02-02', 'Prospect Park', 'Brooklyn', 'USD', 'cancelled', 'gig'),
  ('${QUOTE_GIG}', '${BAND}', 'Hoboken wedding', '2027-03-05', '2027-03-05', 'Pier A', 'Hoboken', 'USD', 'quote', 'gig'),
  ('${GALA}', '${BAND}', 'Harbor Gala', '2027-02-10', '2027-02-10', 'Liberty House', 'Jersey City', 'USD', 'confirmed', 'gig'),
  ('${PIER}', '${BAND}', 'Pier party', '2027-02-20', '2027-02-20', 'Pier 46', 'New York', 'USD', 'confirmed', 'gig');
INSERT INTO event_members (event_id, user_id, fee, role, status) VALUES
  ('${GIG}', '${JONAH}', 250, 'Bass', 'confirmed'), ('${GIG2}', '${JONAH}', 250, 'Bass', 'confirmed'),
  ('${REH}', '${JONAH}', 0, 'Bass', 'confirmed'), ('${PAST_GIG}', '${JONAH}', 250, 'Bass', 'confirmed'),
  ('${CANCELLED_GIG}', '${JONAH}', 250, 'Bass', 'confirmed'),
  ('${GIG}', '${MARTA}', 250, 'Bass', 'confirmed'), ('${GIG}', '${LEO}', 250, 'Guitar', 'confirmed'), ('${GIG2}', '${LEO}', 250, 'Guitar', 'pending');
INSERT INTO band_deputies (id, band_id, name, instrument, user_id, email, phone) VALUES
  ('${NINA}', '${BAND}', 'Nina Alvarez', 'Keys', '${USER_NINA}', 'nina@example.com', null),
  ('${SAM}', '${BAND}', 'Sam Okafor', 'Bass', null, 'sam@example.com', '+12015550123'),
  ('${KIM}', '${BAND}', 'Kim Park', 'Bass', null, null, '+12015550124'),
  ('${IVO}', '${BAND}', 'Ivo M.', 'Keys', null, 'ivo@example.com', null),
  ('${NOA}', '${BAND}', 'Noa B.', 'Drums', null, 'noa@example.com', null);
INSERT INTO bands VALUES ('${BAND2}', 'Ferry Lights');
INSERT INTO events (id, band_id, title, event_date, date, status, event_type) VALUES ('${GIG_B2}', '${BAND2}', 'Harbor dance', '2027-02-12', '2027-02-12', 'confirmed', 'gig');
INSERT INTO band_deputies (id, band_id, name, instrument, user_id, email, phone) VALUES ('${DEP_B2}', '${BAND2}', 'Rae T.', 'Sax', null, 'rae@example.com', null);
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, responded_at) VALUES ('${BAND2}', '${GIG_B2}', '${DEP_B2}', 'Rae T.', 'available', now());
`);
// 046/180: everyone else in the band is told who left (member_left, inbox only).
await db.exec(fnFrom('180_account_deletion_safety.sql', 'bw_trg_band_member_changed', true));
await db.exec(`CREATE TRIGGER bw_band_member_changed_notify AFTER INSERT OR UPDATE OF is_active OR DELETE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_member_changed();`);

const migSql = readFileSync(MIG, 'utf8');
try {
  await db.exec(migSql);
  if (migSql.trim()) await db.exec(migSql); // twice: safe to run more than once
} catch (e) {
  console.log('ERROR applying migration:', e.message);
  process.exit(2);
}

const one = async (q, p = []) => (await db.query(q, p)).rows[0];
const req = (rid) => one(`SELECT id, status, fee_offered, replaces_user_id, role, closed_reason, responded_at, token FROM deputy_requests WHERE id = $1`, [rid]);
const open = async (gig, deputy, replaces, role, fee) =>
  one(`SELECT * FROM bw_deputy_request_open($1, $2, $3, $4, $5)`, [gig, deputy, replaces, role, fee]);
await as(ADMIN);

// A sub's answer, written the way the reply function writes it: only that
// path may set responded_at (the 292 guard reads this flag).
const answer = (rid, st) => db.exec(`SELECT set_config('bw.deputy_reply', '1', true); UPDATE deputy_requests SET status = '${st}', responded_at = now() WHERE id = '${rid}'`);

// ── 197: the agreed fee stays ────────────────────────────────────────────────
const nina = await open(GIG, NINA, MARTA, 'Bass', 300);
await db.exec(`UPDATE deputy_requests SET status = 'available' WHERE id = '${nina.id}'`);
const again = await open(GIG, NINA, MARTA, 'Bass', 200);
const ninaRow = await req(nina.id);
ok(again?.id === nina.id && Number(ninaRow.fee_offered) === 300 && ninaRow.status === 'available',
  `197: asking again a sub who said yes for $300 keeps $300 (${JSON.stringify(ninaRow)})`);
const asked = await open(GIG2, NOA, JONAH, 'Drums', 150);
await open(GIG2, NOA, JONAH, 'Drums', 180);
ok(Number((await req(asked.id)).fee_offered) === 180, '197: a request not yet answered still takes the new fee');

// ── 196: a move is all or nothing ────────────────────────────────────────────
let moveFn = true;
try { await db.query(`SELECT 'public.bw_deputy_request_move(uuid, uuid, text, numeric)'::regprocedure`); } catch { moveFn = false; }
ok(moveFn, '196: bw_deputy_request_move exists');
if (moveFn) {
  const ivo = await open(GIG, IVO, MARTA, 'Bass', 120);
  const before = (await one(`SELECT count(*)::int AS n FROM notifications`)).n;
  const moved = await one(`SELECT * FROM bw_deputy_request_move($1, $2, $3, $4)`, [ivo.id, LEO, 'Guitar', 140]);
  const old = await req(ivo.id);
  const fresh = await req(moved.id);
  ok(old.status === 'cancelled' && fresh.status === 'pending' && fresh.replaces_user_id === LEO && Number(fresh.fee_offered) === 140 && fresh.role === 'Guitar',
    `196: moved to Leo's spot with its own fee and part (${JSON.stringify({ old: old.status, fresh })})`);
  const mail = (await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n;
  ok(mail === 0, `196: a move emails nobody (${mail})`);
  ok((await one(`SELECT count(*)::int AS n FROM notifications`)).n === before, '196: a sub with no account gets no notice either');

  // Nina (on BandWith) asked for Marta's spot on GIG2, moved to Leo's: one notice, the new request.
  const n2 = await open(GIG2, NINA, MARTA, 'Bass', 100);
  const nBefore = (await one(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1`, [USER_NINA])).n;
  await one(`SELECT * FROM bw_deputy_request_move($1, $2, $3, $4)`, [n2.id, LEO, 'Guitar', 100]);
  const toNina = (await db.query(`SELECT type FROM notifications WHERE user_id = $1 ORDER BY created_at`, [USER_NINA])).rows.slice(nBefore);
  ok(toNina.length === 1 && toNina[0].type === 'deputy_request', `196: the sub on BandWith hears of the new request only (${JSON.stringify(toNina)})`);

  // The new request can't be made (the gig went back to a quote): the first one stays.
  const kim = await open(GIG2, KIM, MARTA, 'Bass', 90);
  await db.exec(`UPDATE events SET status = 'quote' WHERE id = '${GIG2}'`);
  let err = null;
  try { await one(`SELECT * FROM bw_deputy_request_move($1, $2, $3, $4)`, [kim.id, LEO, 'Guitar', 90]); } catch (e) { err = e.message; }
  await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${GIG2}'`);
  const kimRow = await req(kim.id);
  ok(!!err && kimRow.status === 'pending' && kimRow.replaces_user_id === MARTA,
    `196: a move that fails leaves the first request as it was (${JSON.stringify({ err, kimRow })})`);

  // A booking is not moved by this.
  let err2 = null;
  try { await one(`SELECT * FROM bw_deputy_request_move($1, $2, $3, $4)`, [nina.id, LEO, 'Guitar', 90]); } catch (e) { err2 = e.message; }
  ok(!!err2 && (await req(nina.id)).status === 'available', `196: a booked request is not moved (${err2})`);
}

// ── 282 / 193: a sub with no account gets an email ───────────────────────────
await db.exec(`DELETE FROM test_dispatch`);
const sam = await open(GIG, SAM, JONAH, 'Bass', 200);
await answer(sam.id, 'available');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled', updated_at = now() WHERE id = '${sam.id}'`);
let outbox = [];
try { outbox = (await db.query(`SELECT * FROM sub_email_outbox WHERE request_id = $1`, [sam.id])).rows; } catch (e) { console.log('     (no outbox:', e.message, ')'); }
const sent = (await db.query(`SELECT type, data FROM test_dispatch`)).rows;
ok(outbox.length === 1 && outbox[0].email === 'sam@example.com' && outbox[0].event_title === 'Club night' && outbox[0].band_name === 'The Hudson Line'
  && outbox[0].kind === 'withdrawn' && outbox[0].deputy_name === 'Sam Okafor',
  `282: Sam (no account) taken off: an email waits for him (${JSON.stringify(outbox.map((o) => [o.email, o.event_title]))})`);
ok(sent.length === 1 && sent[0].type === 'sub_notice' && sent[0].data?.outboxId === outbox[0]?.id, `282: and send-email is called once (${JSON.stringify(sent)})`);
await answer(sam.id, 'available');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${sam.id}'`);
ok((await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n === 1, '282: the same request emails once');

// Nina (on BandWith): 086's push, no email. Kim (no address): nothing to send.
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${nina.id}'`);
const kim2 = await open(GIG, KIM, JONAH, 'Bass', 90);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${kim2.id}'`);
ok((await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n === 0, '282: a sub on BandWith (push) or with no address gets no email');

// "Already covered" is on the sub's page: no email.
const ivo2 = await open(GIG, IVO, JONAH, 'Bass', 90);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled', closed_reason = 'covered' WHERE id = '${ivo2.id}'`);
ok((await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n === 0, '282: a request closed as covered emails nobody');

// A gig already played: nothing to call off.
await db.exec(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status) VALUES ('${BAND}', '${PAST_GIG}', '${SAM}', 'Sam Okafor', 'available')`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = '${PAST_GIG}'`);
ok((await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n === 0, '282: a past gig emails nobody');

const dispatched = async () => (await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n;
const rowsFor = async (email) => {
  try { return (await db.query(`SELECT * FROM sub_email_outbox WHERE lower(email) = $1 ORDER BY created_at`, [email])).rows; } catch { return null; }
};

// H1: a request the sub never answered (pending, no answer) was only ever
// sent by the admin's own message: our email would be the first they hear.
await db.exec(`DELETE FROM test_dispatch`);
const samAsked = await open(GIG2, SAM, JONAH, 'Bass', 200);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${samAsked.id}'`);
ok((await dispatched()) === 0 && (await rowsFor('sam@example.com'))?.length === 1,
  `H1: a request never answered emails nobody (${await dispatched()})`);
// "Will confirm later" is an answer: that sub is told.
const samMaybe = await open(PIER, SAM, JONAH, 'Bass', 200);
await answer(samMaybe.id, 'maybe');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${samMaybe.id}'`);
ok((await dispatched()) === 1 && (await rowsFor('sam@example.com'))?.length === 2, '282: a "will confirm later" taken off is emailed');

// H1: no more than 3 emails to one address in an hour (earlier ones here: 2 + 1 made up).
await db.exec(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, created_at) VALUES (gen_random_uuid(), '${BAND}', 'withdrawn', 'sam@example.com', now() - interval '20 minutes')`).catch(() => {});
const samGala = await open(GALA, SAM, JONAH, 'Bass', 200);
await answer(samGala.id, 'available');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${samGala.id}'`);
ok((await dispatched()) === 0, `H1: a 4th email to the same address within the hour is not sent (${await dispatched()})`);
await db.exec(`DELETE FROM sub_email_outbox WHERE email = 'sam@example.com' AND request_id NOT IN (SELECT id FROM deputy_requests)`).catch(() => {});

// H1: no more than 20 emails a day for one band (made-up earlier rows).
await db.exec(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, created_at)
  SELECT gen_random_uuid(), '${BAND}', 'withdrawn', 'fan' || g || '@example.com', now() - interval '3 hours' FROM generate_series(1, 20) g`).catch(() => {});
const ivoPier = await open(PIER, IVO, LEO, 'Guitar', 120);
await answer(ivoPier.id, 'available');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${ivoPier.id}'`);
ok((await dispatched()) === 0, `H1: past 20 emails in a day the band sends no more (${await dispatched()})`);
await db.exec(`DELETE FROM sub_email_outbox WHERE email LIKE 'fan%@example.com'`).catch(() => {});

// L10: rows older than 30 days are cleared when the next one is queued.
await db.exec(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, created_at, sent_at)
  VALUES (gen_random_uuid(), '${BAND}', 'withdrawn', 'old@example.com', now() - interval '40 days', now() - interval '40 days')`).catch(() => {});

// M2: a gig deleted with Ivo booked (no account, email): he is emailed; Kim
// (phone only) is the admin's to tell; Nina (on BandWith) gets 086's push;
// a sub who never answered gets nothing.
const ivoGala = await open(GALA, IVO, LEO, 'Guitar', 120);
await answer(ivoGala.id, 'available');
const ninaGala = await open(GALA, NINA, MARTA, 'Bass', 200);
await answer(ninaGala.id, 'available');
const noaGala = await open(GALA, NOA, ADMIN3, 'Drums', 150);
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`DELETE FROM events WHERE id = '${GALA}'`);
const ivoMail = await rowsFor('ivo@example.com');
ok(ivoMail?.length === 1 && ivoMail[0].event_title === 'Harbor Gala' && (await dispatched()) === 1,
  `M2: a gig deleted emails the booked sub with no account (${JSON.stringify(ivoMail?.map((r) => r.event_title))})`);
ok(!(await rowsFor('noa@example.com'))?.length, 'M2: a sub who never answered is not emailed for a deleted gig');
ok((await one(`SELECT count(*)::int AS n FROM sub_email_outbox WHERE email = 'old@example.com'`).catch(() => ({ n: -1 }))).n === 0,
  'L10: outbox rows older than 30 days are cleared');

// M2: the gig called off (cancelled) too.
await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, venue_name, venue_city, currency, status, event_type)
  VALUES ('${GALA}', '${BAND}', 'Harbor Gala', '2027-02-10', '2027-02-10', 'Liberty House', 'Jersey City', 'USD', 'confirmed', 'gig')`);
const ivoGala2 = await open(GALA, IVO, LEO, 'Guitar', 120);
await answer(ivoGala2.id, 'maybe');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${GALA}'`);
ok((await rowsFor('ivo@example.com'))?.length === 2 && (await dispatched()) === 1, 'M2: a gig called off emails the booked sub with no account');
await db.exec(`DELETE FROM events WHERE id = '${GALA}'`);
ok((await dispatched()) === 1, 'M2: deleting it after calling it off emails nobody again');

// 193 + L6: Noa (no account, email), booked on one gig and "will confirm
// later" on another, deleted from Subs: one email naming both gigs.
const noa1 = await open(GIG, NOA, MARTA, 'Drums', 150);
await answer(noa1.id, 'available');
await answer(asked.id, 'maybe');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`DELETE FROM band_deputies WHERE id = '${NOA}'`);
const noaMail = (await rowsFor('noa@example.com')) ?? [];
const noaGigs = noaMail.flatMap((m) => [m.event_title, ...((m.more_gigs ?? []).map((g) => g.title))]).sort().join();
ok(noaMail.length === 1 && noaGigs === 'Club night,Rooftop Session' && (await dispatched()) === 1,
  `193 / L6: a sub with no account deleted from Subs gets one email naming every gig (${JSON.stringify(noaMail.map((m) => [m.event_title, m.more_gigs]))})`);

// A band deleted with a booked sub: nothing blocks it, nothing is queued.
let bandErr = null;
try { await db.exec(`DELETE FROM bands WHERE id = '${BAND2}'`); } catch (e) { bandErr = e.message; }
ok(!bandErr && !(await rowsFor('rae@example.com'))?.length, `M2: deleting a whole band still works and emails nobody (${bandErr})`);


// ── Re-review of #736, N1: the limits cannot be bypassed by a band admin ─────
// (an admin can set status and cancel; only the sub's reply path sets an answer)
const BAND3 = id(40);
await db.exec(`INSERT INTO bands VALUES ('${BAND3}', 'Pop-up Band')`);
const setupErr = (e) => console.log('     (setup:', e.message, ')');
const mails = async (email) => (await rowsFor(email))?.length ?? 0;
const trySql = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return e.message; } };

// An admin who marks a request 'maybe' himself, then cancels: not an answer.
await as(ADMIN);
const fake = await open(PIER, IVO, LEO, 'Guitar', 120);
const before = await mails('ivo@example.com');
await db.exec(`UPDATE deputy_requests SET status = 'maybe' WHERE id = '${fake.id}'`);
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${fake.id}'`);
ok((await dispatched()) === 0 && (await mails('ivo@example.com')) === before,
  `N1: an admin sets 'maybe' himself, then cancels: no email (${await dispatched()})`);
// The answer date cannot be set by anyone but the reply.
const fake2 = await open(GIG2, IVO, JONAH, 'Bass', 120);
const err1 = await trySql(`UPDATE deputy_requests SET responded_at = now() WHERE id = '${fake2.id}'`);
ok(!!err1 && !(await req(fake2.id)).responded_at, `N1: responded_at cannot be set outside the reply (${err1})`);
const err2 = await trySql(`UPDATE deputy_requests SET status = 'maybe', responded_at = now() WHERE id = '${fake2.id}'`);
ok(!!err2, `N1: nor together with a status (${err2})`);
// The real reply (the sub's link) still counts.
const fake2Tok = (await req(fake2.id)).token;
const real = await one(`SELECT * FROM bw_deputy_request_reply($1, 'maybe', null)`, [fake2Tok]).catch((e) => ({ err: e.message }));
const fake2Row = await req(fake2.id);
ok(fake2Row.status === 'maybe' && !!fake2Row.responded_at, `N1: the sub's own reply sets the answer (${JSON.stringify([real?.err, fake2Row.status, fake2Row.responded_at])})`);
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${fake2.id}'`);
ok((await dispatched()) === 1, 'N1: a reply through the link, then cancelled: emailed');

// Rate history survives the band: deleting the band does not reset the caps.
await db.exec(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, created_at, queued_by)
  SELECT gen_random_uuid(), '${BAND3}', 'withdrawn', 'cap@example.com', now() - interval '10 minutes', '${MARTA}' FROM generate_series(1, 3)`).catch(setupErr);
await db.exec(`DELETE FROM bands WHERE id = '${BAND3}'`);
ok((await mails('cap@example.com')) === 3, `N1: deleting the band keeps its outbox rows (${await mails('cap@example.com')})`);
await db.exec(`UPDATE band_deputies SET email = 'cap@example.com' WHERE id = '${KIM}'`);
const capGig = await open(PIER, KIM, LEO, 'Guitar', 100);
await answer(capGig.id, 'available');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${capGig.id}'`);
ok((await dispatched()) === 0 && (await mails('cap@example.com')) === 3,
  `N1: with the band gone the address is still capped: the 4th within the hour is not queued (${await dispatched()})`);
// Per address a day: 5 across all bands (spread over the day, not the hour).
await db.exec(`DELETE FROM sub_email_outbox WHERE email = 'cap@example.com'`);
await db.exec(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, created_at, queued_by)
  SELECT gen_random_uuid(), CASE WHEN g % 2 = 0 THEN '${BAND}'::uuid ELSE NULL END, 'withdrawn', 'cap@example.com', now() - (g * 3 || ' hours')::interval, '${MARTA}' FROM generate_series(1, 5) g`).catch(setupErr);
const capGig2 = await open(GALA, KIM, LEO, 'Guitar', 100).catch(() => null);
const capReq = capGig2 ?? (await open(GIG2, KIM, JONAH, 'Bass', 100));
await answer(capReq.id, 'available');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${capReq.id}'`);
ok((await dispatched()) === 0, `N1: a 6th email to one address in a day, across bands, is not queued (${await dispatched()})`);
await db.exec(`DELETE FROM sub_email_outbox WHERE email = 'cap@example.com'`);
await db.exec(`UPDATE band_deputies SET email = null WHERE id = '${KIM}'`);

// Per acting admin: 20 a day, whatever the band.
await db.exec(`INSERT INTO sub_email_outbox (request_id, band_id, kind, email, created_at, queued_by)
  SELECT gen_random_uuid(), NULL, 'withdrawn', 'actor' || g || '@example.com', now() - interval '5 hours', '${ADMIN}' FROM generate_series(1, 20) g`).catch(setupErr);
const actorReq = await open(PIER, IVO, LEO, 'Guitar', 120);
await answer(actorReq.id, 'available');
await db.exec(`DELETE FROM test_dispatch`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${actorReq.id}'`);
ok((await dispatched()) === 0, `N1: an admin whose 20 emails today are queued gets no more (${await dispatched()})`);
await db.exec(`DELETE FROM sub_email_outbox WHERE email LIKE 'actor%@example.com'`);
const q1 = (await db.query(`SELECT queued_by FROM sub_email_outbox WHERE request_id = $1`, [fake2.id]).catch(() => ({ rows: [] }))).rows[0];
ok(q1?.queued_by === ADMIN, `N1: the row keeps who queued it (${q1?.queued_by})`);

// The claim: one send per row.
let claims = [];
try {
  const oid = outbox[0]?.id;
  claims = [(await db.query(`SELECT id FROM bw_sub_email_claim($1)`, [oid])).rows.length, (await db.query(`SELECT id FROM bw_sub_email_claim($1)`, [oid])).rows.length];
} catch (e) { claims = [e.message]; }
ok(claims[0] === 1 && claims[1] === 0, `282: send-email claims a row once (${JSON.stringify(claims)})`);
const grants = await one(`SELECT has_table_privilege('authenticated', 'public.sub_email_outbox', 'SELECT') AS a,
  has_table_privilege('anon', 'public.sub_email_outbox', 'SELECT') AS b`).catch(() => ({ a: null, b: null }));
ok(grants.a === false && grants.b === false, `282: the outbox is server only (${JSON.stringify(grants)})`);

// ── 192 / 289: who leaves no longer counts, admins are told ──────────────────
const lineup = async (uid) => Object.fromEntries((await db.query(`SELECT e.title, em.status FROM event_members em JOIN events e ON e.id = em.event_id WHERE em.user_id = $1`, [uid])).rows.map((r) => [r.title, r.status]));
await db.exec(`DELETE FROM band_members WHERE user_id = '${JONAH}'`); // Emma (admin) removes Jonah
const j = await lineup(JONAH);
ok(j['Club night'] === 'declined' && j['Rooftop Session'] === 'declined' && j['Weekly rehearsal'] === 'declined',
  `192: Jonah removed: his gigs still to come no longer count him (${JSON.stringify(j)})`);
ok(j['Summer Fest'] === 'confirmed' && j['Block party'] === 'confirmed', `192: a gig played or cancelled keeps its lineup (${JSON.stringify(j)})`);
const m = await lineup(MARTA);
ok(m['Club night'] === 'confirmed', '192: the others on the gig are untouched');
const toAdmins = (await db.query(`SELECT user_id, type, title, body, data, reference_id FROM notifications WHERE type = 'member_dropped_out' ORDER BY user_id`)).rows;
const lena = toAdmins.find((n) => n.user_id === ADMIN2);
ok(!!lena && lena.title === 'Jonah R. is no longer in the band' && lena.body === '2 gigs need bass: Club night (Jan 15), Rooftop Session (Jan 23).'
  && lena.data?.count === 2 && lena.data?.kind === 'left_band' && lena.reference_id === GIG,
  `289: another admin gets a push with the gigs that need bass (${JSON.stringify(lena && [lena.title, lena.body, lena.data?.count])})`);
const giulia = toAdmins.find((n) => n.user_id === ADMIN3);
ok(!!giulia && giulia.title === 'Jonah R. non è più nella band' && /^2 gig da coprire \(Basso\): Club night/.test(giulia.body),
  `289: in the admin's language (${JSON.stringify(giulia && [giulia.title, giulia.body])})`);
ok(!toAdmins.some((n) => n.user_id === ADMIN), '289: the admin who removed him saw the gigs in the app: no push');
ok(!toAdmins.some((n) => n.user_id === MARTA || n.user_id === LEO), '289: members get no push (046 tells them he left)');
const leftFor = async (uid, who) => (await one(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'member_left' AND data ->> 'member_user_id' = $2`, [uid, who])).n;
ok((await leftFor(ADMIN2, JONAH)) === 0 && (await leftFor(ADMIN3, JONAH)) === 0,
  `L1: an admin told of the gigs gets that one notice, not also "left" (${await leftFor(ADMIN2, JONAH)}, ${await leftFor(ADMIN3, JONAH)})`);
ok((await leftFor(MARTA, JONAH)) === 1 && (await leftFor(ADMIN, JONAH)) === 1, 'L1: the members (and the admin who removed him) still get "left the band"');
const instr = async (i, l) => (await one(`SELECT bw_instrument_text($1, $2) AS t`, [i, l]).catch(() => ({ t: 'missing' }))).t;
ok((await instr('Bass', 'it')) === 'Basso' && (await instr('DJ', 'en')) === 'DJ' && (await instr('Keys', 'en')) === 'keys'
  && (await instr('Harp', 'fr')) === 'Harp' && (await instr('drums', 'de')) === 'Schlagzeug' && (await instr(null, 'it')) === null,
  `L7: the instrument in the reader's language (${await instr('Bass', 'it')}, ${await instr('DJ', 'en')}, ${await instr('drums', 'de')})`);

// Leo leaves by himself: every admin is told "left the band"; 1 gig.
await as(LEO);
await db.exec(`UPDATE band_members SET is_active = false WHERE user_id = '${LEO}'`);
const leoTold = (await db.query(`SELECT user_id, title, body FROM notifications WHERE type = 'member_dropped_out' AND data ->> 'member_name' = 'Leo M.'`)).rows;
ok(leoTold.length === 3 && leoTold.every((n) => /^Leo M\. (left the band|ha lasciato la band)$/.test(n.title)) &&
  leoTold.some((n) => n.body === '2 gigs need guitar: Club night (Jan 15), Rooftop Session (Jan 23).'),
  `289: Leo left by himself: all three admins hear it (${JSON.stringify(leoTold.map((n) => [n.title, n.body]))})`);
ok((await lineup(LEO))['Rooftop Session'] === 'declined', '192: a pending answer is freed too');

if (fails) { console.log(`${fails} FAIL`); process.exit(1); }
console.log('all ok');
