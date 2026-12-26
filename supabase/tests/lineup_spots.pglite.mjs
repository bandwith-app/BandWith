// Migration 292 (Dec 20 feedback, block 5 H2): lineup spots.
//
//   197  a sub's yes keeps the agreed fee (bw_deputy_request_open no longer
//        writes the usual fee over an accepted request);
//   196  moving a sub's request to another spot is all or nothing
//        (bw_deputy_request_move);
//   192  / 289  someone who leaves the band no longer counts on the band's
//        gigs still to come, and the other admins get a push naming them;
//   282  / 193  a sub with no account gets an email when a request of theirs
//        is withdrawn (sub_email_outbox + bw_dispatch_email 'sub_withdrawn'),
//        deleted from Subs (270) included;
//   the gate every email to such a sub goes through (291 and 298 too):
//        reserve / update / drop / flush / claim / sent / release / results /
//        stop, its caps, and what an email may say.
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
  setlist_id uuid, venue_name text, venue text, venue_city text, currency text, status text DEFAULT 'confirmed', event_type text DEFAULT 'gig',
  is_recurring boolean DEFAULT false, recurrence_rule jsonb);
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid, fee numeric, role text,
  status text DEFAULT 'pending', responded_at timestamptz);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int, set_number int);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text, instrument text, user_id uuid, email text, phone text);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, priority text, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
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
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_calendar_monthly_date'));
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_calendar_next_occurrence'));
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

// pg_cron, as much of it as the migration uses.
await db.exec(`CREATE SCHEMA cron;
CREATE TABLE cron.job (jobid serial, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $f$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid::bigint $f$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = n; SELECT true $f$;`);
// Answered before 292: one with an address, one without (given one afterwards).
const [OLD_DEP, LATE_DEP, OLD_YES, LATE_ADDR] = [90, 91, 92, 93].map(id);
await db.exec(`INSERT INTO band_deputies (id, band_id, name, email) VALUES ('${OLD_DEP}', '${BAND}', 'Old Yes', ' OldYes@Example.com '), ('${LATE_DEP}', '${BAND}', 'Late Address', null);
INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, status, responded_at) VALUES
  ('${OLD_YES}', '${BAND}', '${GIG}', '${OLD_DEP}', 'Old Yes', 'unavailable', now()),
  ('${LATE_ADDR}', '${BAND}', '${GIG}', '${LATE_DEP}', 'Late Address', 'unavailable', now());`);

const migSql = readFileSync(MIG, 'utf8');
try {
  await db.exec(migSql);
  await db.exec(`UPDATE band_deputies SET email = 'late@example.com' WHERE id = '${LATE_DEP}'`);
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
// Asked, the app closed before the answer, asked again: one request, one notice.
ok((await one(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [GIG2, NOA])).n === 1, 'asked twice: one request');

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

// ── The gate: one outbox for every email to a sub with no account ───────────
// (b45-H2-GATE.md; 298 and 291 build on it)
const tryOne = async (q, p = []) => { try { return { row: await one(q, p) }; } catch (e) { return { err: e.message }; } };
const trySql = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return e.message; } };
const rows = async (q, p = []) => { try { return (await db.query(q, p)).rows; } catch (e) { console.log('     (read:', e.message, ')'); return []; } };
const reserve = async (rid, kind, o = {}) => {
  const r = await tryOne(`SELECT bw_sub_email_reserve($1, $2, $3, $4::date, coalesce($5::timestamptz, now()), $6::jsonb) AS r`,
    [rid, kind, o.dedupe ?? null, o.day ?? null, o.sendAfter ?? null, JSON.stringify(o.payload ?? {})]);
  return r.err ? { id: null, reason: `ERROR ${r.err}` } : r.row.r;
};
const why = async (rid, kind, o) => { const r = await reserve(rid, kind, o); return r.reason ?? (r.id ? 'ok' : 'no id'); };
const clearMail = () => trySql(`DELETE FROM sub_email_outbox; DELETE FROM test_dispatch`);
const clearStops = () => trySql(`DELETE FROM sub_email_stops`);
const age = (interval, where = 'true') => trySql(`UPDATE sub_email_outbox SET created_at = created_at - interval '${interval}' WHERE ${where}`);
const dispatched = async () => (await one(`SELECT count(*)::int AS n FROM test_dispatch`)).n;
const outboxOf = (rid) => rows(`SELECT * FROM sub_email_outbox WHERE request_id = $1 ORDER BY created_at, id`, [rid]);
const sentFor = async (rid, kind = 'withdrawn') => (await outboxOf(rid)).filter((r) => r.kind === kind && !r.reason && !r.replaced_at);
const emailsTo = (email) => rows(`SELECT * FROM sub_email_outbox WHERE lower(email) = $1 AND reason IS NULL AND replaced_at IS NULL`, [email]);
const results = async (ids, since) => rows(`SELECT request_id, kind, emailed, created_at FROM bw_sub_email_results($1::uuid[], coalesce($2::timestamptz, now() - interval '1 day'))`,
  [`{${ids.join(',')}}`, since ?? null]);
const claim = (oid) => rows(`SELECT * FROM bw_sub_email_claim($1)`, [oid]);

const [GB, GB2, GADMIN, GADMIN2, GMEMBER, GADMIN3] = [60, 61, 62, 63, 64, 65].map(id);
const [GE1, GE2, GPAST, GQUOTE, GE_B2, GE3] = [70, 71, 72, 73, 74, 75].map(id);
await db.exec(`
INSERT INTO bands VALUES ('${GB}', 'Gate Band'), ('${GB2}', 'Second Band');
INSERT INTO band_members (band_id, user_id, role) VALUES ('${GB}', '${GADMIN}', 'admin'), ('${GB}', '${GADMIN2}', 'admin'), ('${GB}', '${GMEMBER}', 'member'),
  ('${GB2}', '${GADMIN}', 'admin'), ('${GB2}', '${GADMIN3}', 'admin');
INSERT INTO events (id, band_id, title, event_date, date, venue_name, status) VALUES
  ('${GE1}', '${GB}', 'Gate night', '2027-04-01', '2027-04-01', 'Hall', 'confirmed'),
  ('${GE2}', '${GB}', 'Gate day', '2027-04-02', '2027-04-02', 'Hall', 'confirmed'),
  ('${GE3}', '${GB}', 'Gate eve', '2027-04-03', '2027-04-03', 'Hall', 'confirmed'),
  ('${GPAST}', '${GB}', 'Gone', '2025-04-01', '2025-04-01', 'Hall', 'confirmed'),
  ('${GQUOTE}', '${GB}', 'Private quote', '2027-05-01', '2027-05-01', 'Hall', 'quote'),
  ('${GE_B2}', '${GB2}', 'Other night', '2027-04-05', '2027-04-05', 'Hall', 'confirmed');
`);
let depSeq = 100;
const dep = async (email, { band = GB, user = null } = {}) => {
  const d = id(depSeq++);
  await db.query(`INSERT INTO band_deputies (id, band_id, name, instrument, user_id, email) VALUES ($1, $2, 'Gate Sub', 'Bass', $3, $4)`, [d, band, user, email]);
  return d;
};
// A request, answered through the reply's own path or not.
const mkReq = async (deputy, { event = GE1, band = GB, answered = true, status } = {}) => {
  const r = await one(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name) VALUES ($1, $2, $3, 'Gate Sub') RETURNING id`, [band, event, deputy]);
  if (answered) await answer(r.id, status ?? 'available');
  else if (status) await db.exec(`UPDATE deputy_requests SET status = '${status}' WHERE id = '${r.id}'`);
  return r.id;
};
const sub = async (email, o = {}) => { const d = await dep(email, o); return { dep: d, req: await mkReq(d, o) }; };
await as(GADMIN);

// ── who may be written to ──
await clearMail();
const known = await sub('known@example.com');
const quiet = await sub('quiet@example.com', { answered: false });
const outcomes = [];
for (const k of ['changed', 'cancelled', 'reminder', 'rehearsal', 'withdrawn']) outcomes.push(`${k}:${await why(quiet.req, k)}`);
ok(outcomes.join() === 'changed:ok,cancelled:ok,reminder:not_answered,rehearsal:not_answered,withdrawn:not_answered',
  `gate: a sub who has not answered gets 'changed' and 'cancelled' only (${outcomes.join()})`);
await clearMail();
const closed = await sub('closed@example.com', { answered: false, status: 'cancelled' });
ok((await why(closed.req, 'changed')) === 'not_answered', "gate: unanswered and not open: no 'changed'");
ok((await why(id(999), 'changed')) === 'no_request', 'gate: no_request');
const onApp = await sub('app@example.com', { user: USER_NINA });
ok((await why(onApp.req, 'changed')) === 'has_account', 'gate: has_account');
const noAddr = await sub(null);
ok((await why(noAddr.req, 'changed')) === 'no_address', 'gate: no_address');
const bad = [];
for (const e of ['x<y@example.com', 'x@example.com>', 'a,b@example.com', 'a"b@example.com']) bad.push(await why((await sub(e)).req, 'changed'));
ok(bad.every((r) => r === 'no_address'), `gate: an address with <, >, a comma or a quote is no address (${bad})`);
ok((await why((await sub('late@example.com', { event: GPAST })).req, 'changed')) === 'past', 'gate: a gig already played: past');
ok((await why(known.req, 'reminder', { day: '2025-01-01' })) === 'past', 'gate: p_day wins over the event date: past');
ok((await why((await sub('hid@example.com', { event: GQUOTE })).req, 'changed')) === 'hidden', 'gate: a private quote: hidden');
await clearMail();
const moved = await sub('before@example.com');
await db.exec(`UPDATE band_deputies SET email = 'after@example.com' WHERE id = '${moved.dep}'`);
ok((await why(moved.req, 'reminder')) === 'address_changed' && (await why(moved.req, 'withdrawn')) === 'address_changed'
  && (await why(moved.req, 'changed')) === 'address_changed' && (await emailsTo('after@example.com')).length === 0,
  'gate (M1): the address changed after the answer: nothing to the new one');
const recorded = (await outboxOf(moved.req)).map((r) => r.reason);
ok(recorded.length === 3 && recorded.every((r) => r === 'address_changed'), `gate: refusals are recorded (${recorded})`);
await clearMail();
await why(onApp.req, 'changed'); await why(id(999), 'changed');
ok((await rows(`SELECT 1 FROM sub_email_outbox`)).length === 0, "gate: 'no_request' and 'has_account' are not recorded");
const payloadRow = await reserve(known.req, 'changed', { payload: { hello: 'there' } });
const stored = (await outboxOf(known.req))[0];
ok(!!payloadRow.id && stored?.id === payloadRow.id && stored.payload?.hello === 'there' && !!stored.stop_token && stored.email === 'known@example.com'
  && (await dispatched()) === 1, `gate: reserved, dispatched at once, with its payload and stop token (${JSON.stringify(payloadRow)})`);

// ── dedupe; cancelled + withdrawn within 10 minutes ──
await clearMail();
const d1 = await sub('dedupe@example.com');
const dd = [await why(d1.req, 'reminder', { dedupe: 'a' }), await why(d1.req, 'reminder', { dedupe: 'a' }), await why(d1.req, 'reminder'), await why(d1.req, 'rehearsal', { dedupe: 'a' })];
ok(dd.join() === 'ok,duplicate,ok,ok', `gate: same request + kind + dedupe is one email; no dedupe is a new one (${dd})`);
await clearMail();
const d2 = await sub('pair@example.com');
const pair = [await why(d2.req, 'cancelled'), await why(d2.req, 'withdrawn')];
await age('11 minutes');
pair.push(await why(d2.req, 'withdrawn'));
ok(pair.join() === 'ok,duplicate,ok', `gate: cancelled + withdrawn within 10 minutes are one email (${pair})`);

// ── caps ──
await clearMail();
const c1 = await sub('cap3@example.com');
const c1b = await sub('cap3+tag@example.com', { event: GE2 });
const hour = [await why(c1.req, 'withdrawn'), await why(c1.req, 'reminder'), await why(c1b.req, 'rehearsal'), await why(c1.req, 'changed'), await why(c1b.req, 'reminder')];
ok(hour.join() === 'ok,ok,ok,cap,cap', `cap: 3 an hour per address, every kind, "+tag" removed (${hour})`);
await age('2 hours');
const day = [await why(c1.req, 'reminder'), await why(c1.req, 'reminder'), await why(c1.req, 'reminder')];
ok(day.join() === 'ok,ok,cap', `cap: 5 a day per address; refused ones don't count (${day})`);
// admin 20 a day (across bands), band 20 a day (across admins)
await clearMail();
const many = [];
for (let i = 0; i < 22; i++) many.push((await sub(`many${i}@example.com`)).req);
const twenty = [];
for (let i = 0; i < 20; i++) twenty.push(await why(many[i], 'reminder'));
const other = await sub('other@example.com', { band: GB2, event: GE_B2 });
const adminCap = await why(other.req, 'reminder');
await as(GADMIN2);
const bandCap = await why(many[20], 'reminder');
await as(GADMIN3);
const freeElsewhere = await why(other.req, 'reminder');
ok(twenty.every((r) => r === 'ok') && adminCap === 'cap', `cap: 20 a day per admin, across bands (${adminCap})`);
ok(bandCap === 'cap' && freeElsewhere === 'ok', `cap: 20 a day per band, across admins (${bandCap}, ${freeElsewhere})`);
// to someone who has not answered
await as(GADMIN);
await clearMail();
const u = await sub('unans@example.com', { answered: false });
const un = [await why(u.req, 'changed'), await why(u.req, 'changed'), await why(u.req, 'changed')];
ok(un.join() === 'ok,ok,cap', `cap (unanswered): 2 a day per address (${un})`);
const u2 = await mkReq(u.dep, { event: GE2, answered: false });
await age('2 days');
const week = [await why(u2, 'changed'), await why(u2, 'cancelled')];
await age('2 days');
week.push(await why(u2, 'changed'));
ok(week.join() === 'ok,ok,cap', `cap (unanswered): 4 in 7 days per address (${week})`);
await age('10 days');
const perReq = [await why(u.req, 'changed'), await why(u.req, 'changed')];
ok(perReq.join() === 'ok,cap', `cap (unanswered): 3 per request in all (${perReq})`);
await clearMail();
const uMany = [];
for (let i = 0; i < 12; i++) uMany.push((await sub(`u${i}@example.com`, { answered: false })).req);
const ten = [];
for (let i = 0; i < 10; i++) ten.push(await why(uMany[i], 'changed'));
const uOther = await sub('uother@example.com', { band: GB2, event: GE_B2, answered: false });
const uAdmin = await why(uOther.req, 'changed');
await as(GADMIN2);
const uBand = await why(uMany[10], 'changed');
const answeredStill = await why(many[0], 'reminder');
await as(GADMIN);
ok(ten.every((r) => r === 'ok') && uAdmin === 'cap', `cap (unanswered): 10 a day per admin (${uAdmin})`);
ok(uBand === 'cap' && answeredStill === 'ok', `cap (unanswered): 10 a day per band; answered subs still have room (${uBand}, ${answeredStill})`);
// deletes never reset a cap
await clearMail();
const [GB3, GE9] = [id(80), id(81)];
await db.exec(`INSERT INTO bands VALUES ('${GB3}', 'Pop-up'); INSERT INTO band_members (band_id, user_id, role) VALUES ('${GB3}', '${GADMIN}', 'admin');
  INSERT INTO events (id, band_id, title, event_date, date, status) VALUES ('${GE9}', '${GB3}', 'Once', '2027-04-09', '2027-04-09', 'confirmed');`);
const del = await sub('gone@example.com', { band: GB3, event: GE9 });
for (let i = 0; i < 3; i++) await why(del.req, 'reminder');
await db.exec(`DELETE FROM deputy_requests WHERE id = '${del.req}'; DELETE FROM events WHERE id = '${GE9}'; DELETE FROM bands WHERE id = '${GB3}'`);
const again1 = await sub('gone@example.com');
ok((await why(again1.req, 'reminder')) === 'cap' && (await emailsTo('gone@example.com')).length === 3, 'cap: deleting the request, gig and band resets nothing');

// ── stop ──
await clearMail(); await clearStops();
const s1 = await sub('stop@example.com');
const s1b = await sub('Stop+x@example.com', { band: GB2, event: GE_B2, answered: false });
await reserve(s1.req, 'reminder');
const tok = (await outboxOf(s1.req))[0]?.stop_token;
const state = async (t) => (await tryOne(`SELECT bw_sub_email_stop_state($1) AS s`, [t])).row?.s;
const stop = async (t, v = true) => (await tryOne(`SELECT bw_sub_email_stop($1, $2) AS s`, [t, v])).row?.s;
const st0 = await state(tok);
const st1 = await stop(tok);
ok(st0?.found === true && st0?.stopped === false && st1?.stopped === true && (await state(tok))?.stopped === true, `stop: looking changes nothing, the button stops (${JSON.stringify([st0, st1])})`);
const nf = await stop('11111111-2222-4333-8444-555555555555');
ok(nf?.found === false && nf?.stopped === false, `stop: an unknown token stops nothing (${JSON.stringify(nf)})`);
const stopped = [];
for (const k of ['withdrawn', 'changed', 'cancelled', 'reminder', 'rehearsal']) stopped.push(await why(s1.req, k));
stopped.push(await why(s1b.req, 'changed'));
ok(stopped.every((r) => r === 'stopped'), `stop: every kind, every band, "+tag" too (${stopped})`);
const onDisk = await rows(`SELECT * FROM sub_email_stops`);
ok(onDisk.length === 1 && !JSON.stringify(onDisk).includes('stop@example'), 'stop: one token per address, the address kept only as a hash');
ok((await stop(tok, false))?.stopped === false && (await why(s1.req, 'reminder')) === 'ok', 'stop: it can be turned back on');
await clearMail();
const s2 = await reserve(s1.req, 'reminder');
await stop((await outboxOf(s1.req))[0]?.stop_token);
ok((await claim(s2.id)).length === 0 && (await results([s1.req]))[0]?.emailed === false, 'stop: between queueing and claiming: not sent, shown as not emailed');
await clearStops();

// ── update / drop; claim, sent, release ──
await clearMail();
const q1 = await sub('queue@example.com');
const later = await reserve(q1.req, 'changed', { sendAfter: new Date(Date.now() + 3600e3).toISOString(), payload: { n: 1 } });
ok((await dispatched()) === 0 && (await claim(later.id)).length === 0, 'send: a row for later is neither dispatched nor claimable yet');
const upd = (await tryOne(`SELECT bw_sub_email_update($1, '{"n": 2}') AS v`, [later.id])).row?.v;
ok(upd === true && (await outboxOf(q1.req))[0]?.payload?.n === 2, 'update: a waiting row takes the new payload');
const dropped = (await tryOne(`SELECT bw_sub_email_drop($1) AS v`, [later.id])).row?.v;
ok(dropped === true && (await emailsTo('queue@example.com')).length === 0 && (await results([q1.req])).length === 0, 'drop: replaced: not sent, not counted, not listed');
const now1 = await reserve(q1.req, 'reminder');
const got = await claim(now1.id);
ok(got.length === 1 && got[0].email === 'queue@example.com' && got[0].kind === 'reminder' && (await claim(now1.id)).length === 0, 'claim: one row, one claimer');
const refused = [(await tryOne(`SELECT bw_sub_email_update($1, '{}') AS v`, [now1.id])).row?.v, (await tryOne(`SELECT bw_sub_email_drop($1) AS v`, [now1.id])).row?.v];
ok(refused.join() === 'false,false', `update / drop refused once claimed (${refused})`);
await tryOne(`SELECT bw_sub_email_release($1)`, [now1.id]);
let attempts = 1;
for (let i = 0; i < 6; i++) { await trySql(`UPDATE sub_email_outbox SET next_try_at = now() - interval '1 second'`); if ((await claim(now1.id)).length) { attempts++; await tryOne(`SELECT bw_sub_email_release($1)`, [now1.id]); } }
ok(attempts === 5 && (await results([q1.req]))[0]?.emailed === false, `release: retried, given up after 5 attempts, then not emailed (${attempts})`);
const now2 = await reserve(q1.req, 'reminder');
await claim(now2.id);
await trySql(`UPDATE sub_email_outbox SET claimed_at = now() - interval '11 minutes' WHERE id = '${now2.id}'`);
ok((await claim(now2.id)).length === 1, 'claim: one older than 10 minutes with no result is claimable again');
await tryOne(`SELECT bw_sub_email_sent($1)`, [now2.id]);
await trySql(`UPDATE sub_email_outbox SET claimed_at = now() - interval '11 minutes' WHERE id = '${now2.id}'`);
ok((await claim(now2.id)).length === 0, 'sent: never again');
await clearMail();
const gate2 = await sub('change@example.com');
const c2 = await reserve(gate2.req, 'reminder');
await db.exec(`UPDATE band_deputies SET email = 'else@example.com' WHERE id = '${gate2.dep}'`);
ok((await claim(c2.id)).length === 0, 'claim: the address changed since queueing: not sent');

// ── the flush: what is due goes by type; queued before the sender knows the type ──
await clearMail();
const kinds = ['withdrawn', 'changed', 'cancelled', 'reminder', 'rehearsal'];
const queued = [];
for (const [i, k] of kinds.entries()) {
  const s = await sub(`flush${i}@example.com`);
  queued.push({ k, req: s.req, id: (await reserve(s.req, k)).id });
}
await db.exec(`DELETE FROM test_dispatch`);
const flush = () => tryOne(`SELECT bw_sub_email_flush()`);
const rest = () => trySql(`UPDATE sub_email_outbox SET dispatched_at = dispatched_at - interval '3 minutes'`);
await flush();
ok((await dispatched()) === 0, 'flush: not again within 2 minutes of the last dispatch');
for (let i = 0; i < 4; i++) { await rest(); await flush(); }
const byType = await rows(`SELECT type, count(*)::int AS n, bool_and(data ? 'outboxId') AS has FROM test_dispatch GROUP BY type ORDER BY type`);
ok(JSON.stringify(byType.map((r) => [r.type, r.n, r.has])) === JSON.stringify([['sub_notice', 12, true], ['sub_rehearsal', 4, true], ['sub_withdrawn', 4, true]]),
  `flush: keeps dispatching by type while nobody claims (${JSON.stringify(byType)})`);
const claimed = [];
for (const q of queued) claimed.push(...(await claim(q.id)));
ok(claimed.length === 5 && claimed.every((r) => r.attempts === 1), `flush: then each goes out once, attempts = 1 (${claimed.map((r) => r.attempts)})`);
for (const q of queued) await claim(q.id);
await clearMail();
const stale = await sub('stale@example.com');
const staleRow = await reserve(stale.req, 'reminder');
await db.exec(`DELETE FROM test_dispatch`);
await trySql(`UPDATE sub_email_outbox SET created_at = now() - interval '25 hours', send_after = now() - interval '25 hours', dispatched_at = now() - interval '25 hours'`);
await flush();
ok((await dispatched()) === 0 && (await claim(staleRow.id)).length === 0 && (await results([stale.req], '2000-01-01'))[0]?.emailed === false,
  'flush: nobody claims for 24 hours: given up, shown as not emailed');
await clearMail();
const yday = await sub('yday@example.com');
const ydayRow = await reserve(yday.req, 'reminder');
await trySql(`UPDATE sub_email_outbox SET event_day = current_date - 1`);
ok((await claim(ydayRow.id)).length === 0 && (await outboxOf(yday.req))[0]?.reason === 'obsolete' && (await results([yday.req])).length === 0,
  'claim: a gig day already past is not sent, and nobody missed anything');
await trySql(`UPDATE sub_email_outbox SET created_at = now() - interval '31 days', send_after = now() - interval '31 days'`);
await flush();
ok((await rows(`SELECT 1 FROM sub_email_outbox`)).length === 0, 'L5: the flush prunes rows older than 30 days, with nothing new queued');
const cron = await rows(`SELECT schedule, command FROM cron.job WHERE jobname = 'bw-sub-email-flush'`);
ok(cron.length === 1 && cron[0].schedule === '* * * * *' && /bw_sub_email_flush\(\)/.test(cron[0].command), `flush: one cron job, every minute (${JSON.stringify(cron)})`);

// ── at claim the email must still make sense (gate, 8) ──
await clearMail();
const v = async (email, kind) => { const s = await sub(email); const r = await reserve(s.req, kind); return { ...s, id: r.id }; };
const set = (rid, status) => db.exec(`UPDATE deputy_requests SET status = '${status}' WHERE id = '${rid}'`);
const settled = [
  [await v('v1@example.com', 'changed'), 'cancelled'],
  [await v('v2@example.com', 'changed'), 'unavailable'],
  [await v('v3@example.com', 'reminder'), 'maybe'],
  [await v('v4@example.com', 'rehearsal'), 'unavailable'],
];
for (const [s, status] of settled) await set(s.req, status);
const refusedAt = [];
for (const [s] of settled) refusedAt.push((await claim(s.id)).length);
const after = await rows(`SELECT reason, attempts FROM sub_email_outbox WHERE id = ANY($1::uuid[])`, [`{${settled.map(([s]) => s.id).join(',')}}`]);
ok(refusedAt.join() === '0,0,0,0' && after.length === 4 && after.every((r) => r.reason === 'obsolete' && r.attempts === 0),
  `claim: a 'changed' taken off or refused, a 'reminder' no longer booked, a 'rehearsal' refused: obsolete (${JSON.stringify(after)})`);
await db.exec(`DELETE FROM test_dispatch`);
await rest(); await flush();
// (v1, taken off, has its own 'withdrawn' from the trigger: that one is sent.)
const offered = await rows(`SELECT 1 FROM test_dispatch WHERE type <> 'sub_withdrawn'`);
const listed = (await results(settled.map(([s]) => s.req))).filter((r) => r.kind !== 'withdrawn');
ok(offered.length === 0 && listed.length === 0, `obsolete: never offered again, not in the results (${offered.length}; ${JSON.stringify(listed)})`);
const still = [await v('v5@example.com', 'rehearsal'), await v('v6@example.com', 'changed'), await v('v7@example.com', 'withdrawn'), await v('v8@example.com', 'cancelled')];
await set(still[0].req, 'maybe'); await set(still[1].req, 'maybe'); await set(still[2].req, 'cancelled'); await set(still[3].req, 'unavailable');
const sends = [];
for (const s of still) sends.push((await claim(s.id)).length);
ok(sends.join() === '1,1,1,1', `claim: still booked or asked, or 'withdrawn' / 'cancelled' whatever the request says: sent (${sends})`);

// reserve from a BEFORE DELETE on events (298): the row survives, claimable after.
await clearMail();
const GE11 = id(83);
await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, status) VALUES ('${GE11}', '${GB}', 'Deleted', '2027-04-11', '2027-04-11', 'confirmed')`);
const bd = await sub('bd@example.com', { event: GE11, answered: false });
await trySql(`CREATE FUNCTION bw_test_cancel() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
  PERFORM bw_sub_email_reserve(q.id, 'cancelled') FROM deputy_requests q WHERE q.event_id = OLD.id; RETURN OLD; END $f$;
  CREATE TRIGGER bw_test_cancel BEFORE DELETE ON events FOR EACH ROW EXECUTE FUNCTION bw_test_cancel();`);
await db.exec(`DELETE FROM events WHERE id = '${GE11}'`);
await trySql(`DROP TRIGGER bw_test_cancel ON events`);
const bdRow = (await sentFor(bd.req, 'cancelled'))[0];
ok(!!bdRow && (await claim(bdRow.id)).length === 1, "reserve in BEFORE DELETE: the 'cancelled' survives the gig and is claimable");

// update / drop: only a row still waiting.
await clearMail();
const st = {};
for (const [i, k] of ['claimed', 'sent', 'released', 'refused', 'replaced', 'obsolete', 'failed'].entries()) st[k] = await v(`state${i}@example.com`, 'changed');
await claim(st.claimed.id);
await claim(st.sent.id); await tryOne(`SELECT bw_sub_email_sent($1)`, [st.sent.id]);
await claim(st.released.id); await tryOne(`SELECT bw_sub_email_release($1)`, [st.released.id]);
await trySql(`UPDATE sub_email_outbox SET reason = 'stopped' WHERE id = '${st.refused.id}'`);
await tryOne(`SELECT bw_sub_email_drop($1)`, [st.replaced.id]);
await set(st.obsolete.req, 'cancelled'); await claim(st.obsolete.id);
await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours' WHERE id = '${st.failed.id}'`);
const notWaiting = [];
for (const [k, s] of [...Object.entries(st), ['unknown', { id: id(998) }]]) {
  const u = (await tryOne(`SELECT bw_sub_email_update($1, '{}') AS v`, [s.id])).row?.v;
  const d = (await tryOne(`SELECT bw_sub_email_drop($1) AS v`, [s.id])).row?.v;
  if (u !== false || d !== false) notWaiting.push(`${k}:${u}/${d}`);
}
ok(notWaiting.length === 0, `update / drop: false unless still waiting (${notWaiting})`);

// ── what the admin sees ──
await clearMail();
const [GE10] = [id(82)];
await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, status) VALUES ('${GE10}', '${GB}', 'Brief', '2027-04-10', '2027-04-10', 'confirmed')`);
const r1 = await sub('res@example.com', { event: GE10 });
const r2 = await sub('res2@example.com', { event: GE10, answered: false });
await reserve(r1.req, 'reminder'); await reserve(r2.req, 'reminder');
await db.exec(`DELETE FROM events WHERE id = '${GE10}'`);
const seen = async (who) => { await as(who); const r = await results([r1.req, r2.req]); await as(GADMIN); return r; };
const mine = await seen(GADMIN);
ok(mine.some((r) => r.request_id === r1.req && r.emailed === true) && mine.some((r) => r.request_id === r2.req && r.emailed === false),
  `results: yes or no, also after the gig is gone (${JSON.stringify(mine.map((r) => [r.kind, r.emailed]))})`);
ok((await seen(GMEMBER)).length === 0 && (await seen(GADMIN3)).length === 0 && (await seen(MARTA)).length === 0, 'results: only the admins of that band');
ok((await results([r1.req], new Date(Date.now() + 60e3).toISOString())).length === 0, 'results: p_since');

{
// ── security review of #736 (GATE section 9) ──
const fresh = async () => { await clearMail(); await clearStops(); await db.exec(`DELETE FROM notifications`); };
const notices = () => rows(`SELECT user_id, type, title, body, data FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' ORDER BY user_id`);
const retryDue = () => trySql(`UPDATE sub_email_outbox SET next_try_at = now() - interval '1 second', dispatched_at = dispatched_at - interval '3 minutes'`);
const [GE20, GE21, GE22] = [id(90), id(91), id(92)];
await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, venue_name, status) VALUES
  ('${GE20}', '${GB}', 'Sec night', '2027-06-01', '2027-06-01', 'Hall', 'confirmed'),
  ('${GE21}', '${GB}', 'Sec two', '2027-06-02', '2027-06-02', 'Hall', 'confirmed'),
  ('${GE22}', '${GB}', 'Sec three', '2027-06-03', '2027-06-03', 'Hall', 'confirmed')`);

// H1: one inbox, however it is spelled.
await fresh();
const vic = await sub('victim@gmail.com', { event: GE20 });
const vicRow = await reserve(vic.req, 'reminder');
const token = (await outboxOf(vic.req))[0]?.stop_token;
await tryOne(`SELECT bw_sub_email_stop($1)`, [token]);
const spelled = [];
for (const e of ['v.ictim@gmail.com', 'victim@googlemail.com', 'V.I.C.T.I.M+x@GoogleMail.com']) spelled.push(await why((await sub(e, { event: GE20 })).req, 'reminder'));
ok(vicRow.id && spelled.join() === 'stopped,stopped,stopped', `H1: a stop holds for gmail dots and googlemail.com (${spelled})`);
const odd = [];
for (const e of ['victim(a)@gmail.com', 'victim@gmail.com.', 'victim@\uff47mail.com', 'victim@gm\u200bail.com', '\uff56ictim@gmail.com', 'vic\u00adtim@gmail.com', '\u212aim@example.com', 'x@[127.0.0.1]'])
  odd.push(await why((await sub(e, { event: GE20 })).req, 'reminder'));
ok(odd.every((r) => r === 'no_address'), `H1: only plain ASCII addresses are written to (${odd})`);
const fine = [];
for (const e of ["o'neil@example.com", 'sam.o+x@mail.example.co.uk', 'v@xn--bcher-kva.de']) fine.push(await why((await sub(e, { event: GE20 })).req, 'reminder'));
ok(fine.join() === 'ok,ok,ok', `H1: ordinary addresses still are (${fine})`);
await fresh();
const dots = [];
for (const e of ['dot.cap@gmail.com', 'dotcap@gmail.com', 'd.otcap@googlemail.com']) dots.push(await why((await sub(e, { event: GE20, answered: false })).req, 'changed'));
ok(dots.join() === 'ok,ok,cap', `H1: the caps count respellings as one inbox (${dots})`);

// Editing the address into another spelling of the same inbox lifts no stop and resets no cap.
await fresh();
const ed = await sub('dot.ed@gmail.com', { event: GE20, answered: false });
await reserve(ed.req, 'changed'); await reserve(ed.req, 'changed');
await db.exec(`UPDATE band_deputies SET email = 'DotEd@googlemail.com' WHERE id = '${ed.dep}'`);
ok((await why(ed.req, 'changed')) === 'cap', 'H1: a respelled address keeps the count');
await tryOne(`SELECT bw_sub_email_stop($1)`, [(await outboxOf(ed.req))[0].stop_token]);
await db.exec(`UPDATE band_deputies SET email = 'd.o.t.e.d+new@gmail.com' WHERE id = '${ed.dep}'`);
ok((await why(ed.req, 'changed')) === 'stopped', 'H1: and the stop');

// M1: 10 a week to one address, answered or not.
await fresh();
const tenth = [];
for (let i = 0; i < 11; i++) {
  tenth.push(await why((await sub('weekly@example.com', { event: GE20 })).req, 'reminder'));
  await age('26 hours');
  if (i % 5 === 4) await trySql(`UPDATE sub_email_outbox SET created_at = now() - interval '2 days'`);
}
ok(tenth.slice(0, 10).every((r) => r === 'ok') && tenth[10] === 'cap', `M1: the 11th email to one address in 7 days is refused (${tenth})`);

// M2: a row that ends unsent tells the admins, once.
await fresh();
const f = await sub('fails@example.com', { event: GE20 });
const fr = await reserve(f.req, 'cancelled');
const waits = [];
for (let i = 0; i < 5; i++) {
  await claim(fr.id); await tryOne(`SELECT bw_sub_email_release($1)`, [fr.id]);
  const n = (await outboxOf(f.req))[0];
  waits.push(Math.round((new Date(n.next_try_at) - Date.now()) / 60000));
  if (i === 0) ok((await claim(fr.id)).length === 0, 'M2: a retry waits its turn');
  await retryDue();
}
ok(waits.slice(0, 4).join() === '2,10,60,240', `M2: retries after 2, 10, 60 and 240 minutes (${waits})`);
let told = await notices();
const admins = (await one(`SELECT count(*)::int AS n FROM band_members WHERE band_id = $1 AND role = 'admin'`, [GB])).n;
ok(told.length === admins && told.every((n) => n.type === 'system' && n.data.request_id === f.req && n.data.event_id === GE20 && n.data.email === 'fails@example.com' && n.data.event_title === 'Sec night'),
  `M2: the 5th failure writes one notification to each admin (${told.length}: ${JSON.stringify(told[0]?.data)})`);
ok(told[0]?.title === 'We couldn’t email Gate Sub' && told[0]?.body.includes('Sec night'), `M2: it says who and which gig (${told[0]?.title} / ${told[0]?.body})`);
await flush(); await flush();
ok((await notices()).length === admins, 'M2: and only once');
await fresh();
const ex = await sub('expired@example.com', { event: GE20 });
await reserve(ex.req, 'cancelled');
await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
await flush(); await flush();
ok((await notices()).length === admins, 'M2: 24 hours with nobody claiming: told once');
for (const [label, spoil] of [
  ['stopped', async (s) => { await tryOne(`SELECT bw_sub_email_stop($1)`, [(await outboxOf(s.req))[0].stop_token]); }],
  ['address_changed', async (s) => { await trySql(`UPDATE band_deputies SET email = 'elsewhere@example.com' WHERE id = '${s.dep}'`); }],
]) {
  await fresh();
  const s1 = await sub(`${label.slice(0, 4)}@example.com`, { event: GE20 });
  const row = await reserve(s1.req, 'cancelled');
  await spoil(s1); await claim(row.id);
  ok((await notices()).length === admins, `M2: ${label} at claim: the admins are told`);
}
await fresh();
const ob = await sub('obs@example.com', { event: GE20 });
const obRow = await reserve(ob.req, 'reminder');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${ob.req}'`);
await db.exec(`DELETE FROM notifications`);
await claim(obRow.id); await flush();
ok((await notices()).length === 0, "M2: 'obsolete' tells nobody");
await db.exec(`INSERT INTO profiles (id, preferred_language) VALUES ('${GADMIN}', 'it') ON CONFLICT (id) DO UPDATE SET preferred_language = 'it'`);
await fresh();
const itf = await sub('it@example.com', { event: GE20 });
await reserve(itf.req, 'cancelled');
await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
await flush();
ok((await notices()).some((n) => n.user_id === GADMIN && n.title === 'Non siamo riusciti a scrivere a Gate Sub'), 'M2: in the admin’s language');
await db.exec(`UPDATE profiles SET preferred_language = NULL WHERE id = '${GADMIN}'`);

// M4: what typed text can't carry.
const text = async (v) => (await tryOne(`SELECT bw_sub_email_text($1) AS v`, [v])).row?.v ?? '';
const phones = [];
for (const v of ['212\u2013555\u20130199', '212/555/0199', '212\u00b7555\u00b70199', '212\u2011555\u20110199', '\uff12\uff11\uff12 555 0199', '2\u200b1\u200b2 555 0199', '212 | 555 | 0199']) phones.push(await text(`Call ${v}`));
ok(phones.every((v) => v === 'Call'), `M4: no phone number, however it is written (${JSON.stringify(phones)})`);
const links = [];
for (const v of ['evil\u2024com', 'evil\ufe52com', 'evil.\u00adcom']) links.push(await text(v));
ok(links.every((v) => v === 'evil. com'), `M4: no look-alike dot makes a link (${JSON.stringify(links)})`);
ok((await text('Sam\u202e moc.live')) === 'Sam moc. live' && (await text('J.J. Trio, 2027 tour')) === 'J.J. Trio, 2027 tour', 'M4: direction characters go; names stay');

// L1: called off, restored, then deleted: the deletion emails too.
await fresh();
const again = await sub('again@example.com', { event: GE21 });
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${GE21}'`);
await age('3 hours');
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${GE21}'`);
await db.exec(`DELETE FROM events WHERE id = '${GE21}'`);
ok((await sentFor(again.req)).length === 2, `L1: a second call-off 3 hours later is emailed (${(await sentFor(again.req)).length})`);

// L2 (the deadlock itself by reading): two gigs deleted in one statement queue every email.
await fresh();
const [GE23, GE24] = [id(93), id(94)];
await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, status) VALUES
  ('${GE23}', '${GB}', 'Series one', '2027-06-04', '2027-06-04', 'confirmed'), ('${GE24}', '${GB}', 'Series two', '2027-06-05', '2027-06-05', 'confirmed')`);
const s23 = await sub('s23@example.com', { event: GE23 });
const s24 = await sub('s24@example.com', { event: GE24 });
await db.exec(`DELETE FROM events WHERE id IN ('${GE23}', '${GE24}')`);
ok((await emailsTo('s23@example.com')).length === 1 && (await emailsTo('s24@example.com')).length === 1, 'L2: both gigs’ subs are queued');
const trig = (await one(`SELECT prosrc FROM pg_proc WHERE proname = 'bw_trg_event_off_sub_email'`)).prosrc;
ok(/event_id = OLD\.id\s+OR \(band_id = OLD\.band_id[\s\S]*ORDER BY id\s+FOR UPDATE/.test(trig), 'L2: the gig’s requests and the band’s open ones are locked before the queue (by reading)');

// L4: one refusal per 10 minutes; results bounded.
await fresh();
const rf = await sub(null, { event: GE22 });
for (let i = 0; i < 5; i++) await why(rf.req, 'cancelled');
ok((await outboxOf(rf.req)).length === 1, `L4: the same refusal is recorded once (${(await outboxOf(rf.req)).length})`);
await age('11 minutes'); await why(rf.req, 'cancelled');
ok((await outboxOf(rf.req)).length === 2, 'L4: again after 10 minutes');
await age('31 days');
ok((await results([rf.req], '2000-01-01')).length === 0, 'L4: results looks back 30 days at most');
}

// ── GATE section 10: several gigs in one email, and room for a cancel ──
{
const fresh = () => trySql(`DELETE FROM sub_email_outbox; DELETE FROM sub_email_stops; DELETE FROM test_dispatch; DELETE FROM notifications`);
let evSeq = 200;
const gig = async (day, status = 'confirmed') => {
  const e = id(evSeq++);
  await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, venue_name, status) VALUES ('${e}', '${GB}', 'Night ${day}', '${day}', '${day}', 'Hall', '${status}')`);
  return e;
};
const reserveGig = async (rid, kind, g = {}, payload = {}) => {
  const r = await tryOne(`SELECT bw_sub_email_reserve_gig($1, $2, $3::jsonb, $4::jsonb) AS r`, [rid, kind, JSON.stringify(g), JSON.stringify(payload)]);
  return r.err ? { id: null, reason: `ERROR ${r.err}` } : r.row.r;
};
const waiting = async (rid, kind) => (await rows(`SELECT * FROM bw_sub_email_waiting($1, $2)`, [rid, kind]))[0];
const dropGig = async (rid, kind) => (await tryOne(`SELECT bw_sub_email_drop_gig($1, $2) AS v`, [rid, kind])).row?.v;
const day = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const all = () => rows(`SELECT * FROM sub_email_outbox ORDER BY created_at, id`);
const live = async () => (await all()).filter((r) => !r.reason && !r.replaced_at);

// 8 nights cancelled in one transaction.
await fresh();
const eight = await dep('eight@example.com');
const nights = [];
for (let i = 1; i <= 8; i++) { const e = await gig(`2027-07-0${i}`); nights.push({ e, req: await mkReq(eight, { event: e }) }); }
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id IN (${nights.map((n) => `'${n.e}'`).join(',')})`);
let g = await live();
ok(g.length === 1 && g[0].payload.gigs?.length === 8 && new Set(g[0].payload.gigs.map((x) => x.request_id)).size === 8 && day(g[0].event_day) === '2027-07-08',
  `10: 8 nights in one transaction are one row with 8 gigs, one email counted (${g.length}, ${g[0]?.payload.gigs?.length})`);
ok((await results(nights.map((n) => n.req))).filter((r) => r.emailed).length === 8, '10: each of the 8 reads as emailed');

// Joining: the same transaction, and every check but the caps.
await fresh();
const jn = await dep('join@example.com');
const e1 = await gig('2027-07-10'); const e2 = await gig('2027-07-11'); const ePast = await gig('2025-07-11'); const eHid = await gig('2027-07-12', 'quote');
const a = await mkReq(jn, { event: e1 }); const b = await mkReq(jn, { event: e2 }); const past = await mkReq(jn, { event: ePast }); const hid = await mkReq(jn, { event: eHid });
await db.exec('BEGIN');
const first = await reserveGig(a, 'changed', { title: 'One', date: '2027-07-10', changes: ['time'] }, { deputy_name: 'Sam' });
const second = await reserveGig(b, 'changed', { title: 'Two', date: '2027-07-11' }, { deputy_name: 'ignored' });
const pastR = await reserveGig(past, 'changed', { title: 'Past', date: '2025-07-11' });
const hidR = await reserveGig(hid, 'changed', { title: 'Hidden' });
const tok = (await outboxOf(a))[0]?.stop_token;
await db.exec('COMMIT');
g = await live();
ok(first.id && first.joined === false && second.id === first.id && second.joined === true && g.length === 1
  && g[0].payload.deputy_name === 'Sam' && g[0].payload.gigs.length === 2 && g[0].payload.gigs[0].changes?.[0] === 'time' && g[0].payload.gigs[1].request_id === b,
  `10: the next gig of the transaction joins; the first payload and extra keys stay (${JSON.stringify([first, second, g[0]?.payload])})`);
ok(pastR.reason === 'past' && hidR.reason === 'hidden' && !pastR.joined, `10: a past gig and a hidden gig don't join (${pastR.reason}, ${hidR.reason})`);
await tryOne(`SELECT bw_sub_email_stop($1)`, [tok]);
const later = await mkReq(jn, { event: e1 });
ok((await reserveGig(later, 'changed', { title: 'Stopped' })).reason === 'stopped', "10: a stopped address doesn't join");
await tryOne(`SELECT bw_sub_email_stop($1, false)`, [tok]);
const other = await reserveGig(later, 'changed', { title: 'Later' });
ok(other.id && other.joined === false && other.id !== first.id, '10: another transaction is another email');

// A repeating gig whose first date has passed: its next date counts (b8, 12-21).
{
  await fresh();
  const iso = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const weekly = async (from, rule = {}) => {
    const e = await gig(iso(from));
    await db.exec(`UPDATE events SET is_recurring = true, recurrence_rule = '${JSON.stringify({ freq: 'weekly', ...rule })}' WHERE id = '${e}'`);
    return e;
  };
  const rep = await dep('weekly@example.com');
  const on = await weekly(-18); const next = iso(3);
  const onReq = await mkReq(rep, { event: on });
  const ch = await reserveGig(onReq, 'changed', { title: 'Weekly', date: next });
  ok(ch.id && day((await outboxOf(onReq))[0]?.event_day) === next, `10: a repeating gig is not past by its first date (${ch.reason})`);
  await fresh();
  const bare = await reserveGig(onReq, 'changed', { title: 'Weekly' });
  ok(bare.id && day((await outboxOf(onReq))[0]?.event_day) === next, `10: with no date given, its next date counts (${bare.reason})`);
  await fresh();
  const plain = await reserve(onReq, 'changed', {});
  ok(plain.id && day((await outboxOf(onReq))[0]?.event_day) === next, `10: reserve too (${plain.reason})`);
  await fresh();
  await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${onReq}'`);
  let wd = (await outboxOf(onReq))[0];
  ok(wd && !wd.reason && wd.kind === 'withdrawn' && wd.payload.gigs[0].date === next && day(wd.event_day) === next,
    `10: withdrawn from a repeating gig: told, with its next date (${wd?.reason}, ${wd?.payload.gigs?.[0]?.date})`);
  await fresh();
  const over = await mkReq(rep, { event: await weekly(-30, { until: iso(-5) }) });
  ok((await reserveGig(over, 'changed', { title: 'Ended' })).reason === 'past', '10: a repeating gig that has ended is past');
  const stale = await mkReq(rep, { event: await gig(iso(-6)) });
  ok((await reserveGig(stale, 'changed', { title: 'Once', date: next })).reason === 'past', "10: a date sent for a gig that doesn't repeat never makes a past one good");
  await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${over}'`);
  ok(!(await outboxOf(over)).some((q) => !q.reason), '10: withdrawn from one that has ended: nothing sent');
}

// waiting, update, drop_gig.
await fresh();
await db.exec('BEGIN');
const r = await reserveGig(a, 'changed', { title: 'One', date: '2027-07-10' }, { deputy_name: 'Sam' });
await reserveGig(b, 'changed', { title: 'Two', date: '2027-07-11' });
await db.exec('COMMIT');
const w = await waiting(b, 'changed');
ok(w?.id === r.id && w.payload.gigs.length === 2, '10: waiting finds the row by a grouped request');
ok((await reserve(b, 'changed', { dedupe: 'x' })).id !== null && (await waiting(a, 'reminder')) === undefined, '10: waiting is per kind');
await tryOne(`SELECT bw_sub_email_update($1, $2::jsonb)`, [r.id, JSON.stringify({ ...w.payload, gigs: [w.payload.gigs[0], { ...w.payload.gigs[1], date: '2027-08-20' }] })]);
ok(day((await one(`SELECT event_day FROM sub_email_outbox WHERE id = $1`, [r.id])).event_day) === '2027-08-20', '10: update moves event_day to the latest gig');
await trySql(`DELETE FROM sub_email_outbox WHERE id <> '${r.id}'`);
ok((await dropGig(a, 'changed')) === true, "10: drop_gig on the row's own request");
let row = await one(`SELECT * FROM sub_email_outbox WHERE id = $1`, [r.id]);
ok(row.request_id === b && row.event_id === e2 && row.event_title === 'Night 2027-07-11' && !row.replaced_at && row.payload.gigs.length === 1,
  `10: the row passes to the next gig (${JSON.stringify([row.request_id, row.event_title, row.payload.gigs.length])})`);
ok((await dropGig(a, 'changed')) === false && (await dropGig(b, 'changed')) === true, '10: nothing left to drop for a gig taken out');
row = await one(`SELECT * FROM sub_email_outbox WHERE id = $1`, [r.id]);
ok(!!row.replaced_at, '10: the last gig drops the row');

// claim: a grouped 'changed' lives while one of its gigs does.
for (const [label, cancelled, want] of [['one withdrawn', 1, 1], ['none live', 2, 0]]) {
  await fresh();
  const c = await mkReq(jn, { event: e1 }); const d = await mkReq(jn, { event: e2 });
  await db.exec('BEGIN');
  const rc = await reserveGig(c, 'changed', { title: 'C' }); await reserveGig(d, 'changed', { title: 'D' });
  await db.exec('COMMIT');
  await db.exec(`UPDATE deputy_requests SET status = 'unavailable' WHERE id IN (${[c, d].slice(0, cancelled).map((x) => `'${x}'`).join(',')})`);
  const n = (await claim(rc.id)).length;
  const reason = (await one(`SELECT reason FROM sub_email_outbox WHERE id = $1`, [rc.id])).reason;
  ok(n === want && reason === (want ? null : 'obsolete'), `10: a grouped 'changed', ${label}: ${want ? 'claimed' : 'obsolete'} (${n}, ${reason})`);
}

// The notice of a group.
await fresh();
await db.exec('BEGIN');
const n1 = await reserveGig(a, 'cancelled', { title: 'One' }); await reserveGig(b, 'cancelled', { title: 'Two' });
await db.exec('COMMIT');
await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
await flush();
const told = await rows(`SELECT body, data FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' LIMIT 1`);
ok(n1.id && told[0]?.data.gigs?.length === 2 && told[0].body.includes('and 1 more'), `10: a group's notice lists the gigs (${told[0]?.body})`);

// One more place for 'cancelled' and 'withdrawn'.
for (const answered of [true, false]) {
  await fresh();
  const d = await dep(`room${answered ? 'y' : 'n'}@example.com`);
  const reqs = [];
  for (let i = 0; i < 8; i++) reqs.push(await mkReq(d, { event: await gig('2027-09-01'), answered }));
  const base = answered ? 3 : 2;
  const filled = [];
  for (let i = 0; i < base; i++) filled.push(await why(reqs[i], answered ? 'reminder' : 'changed'));
  const out = [await why(reqs[5], 'changed'), await why(reqs[6], 'cancelled'), await why(reqs[7], 'cancelled')];
  ok(filled.every((x) => x === 'ok') && out.join() === 'cap,ok,cap',
    `10: ${answered ? 'answered, 3 in the hour' : 'unanswered, 2 in the day'}: 'cancelled' goes, a second one and 'changed' don't (${filled} / ${out})`);
}
await fresh();
const ten = await dep('tenfull@example.com');
const tenReqs = [];
for (let i = 0; i < 11; i++) tenReqs.push(await mkReq(ten, { event: await gig('2027-09-02') }));
for (let i = 0; i < 10; i++) { await why(tenReqs[i], 'reminder'); await age('26 hours'); if (i % 4 === 3) await trySql(`UPDATE sub_email_outbox SET created_at = now() - interval '3 days'`); }
ok((await why(tenReqs[10], 'cancelled')) === 'cap', "10: 10 in 7 days: 'cancelled' is refused too");

// Told once: called off, then withdrawn.
for (const refused of [false, true]) {
  await fresh();
  const s1 = await sub(`once${refused ? 2 : 1}@example.com`, { event: await gig('2027-09-03') });
  const ev = (await one(`SELECT event_id FROM deputy_requests WHERE id = $1`, [s1.req])).event_id;
  await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${ev}'`);
  if (refused) await trySql(`UPDATE sub_email_outbox SET reason = 'cap'`);
  await age('11 minutes');
  await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${s1.req}'`);
  const n = (await outboxOf(s1.req)).length;
  ok(n === (refused ? 2 : 1), `10: the call-off ${refused ? 'refused: the withdrawal goes' : 'told them: the withdrawal says nothing'} (${n})`);
}
await fresh();
const twice = await sub('twice@example.com', { event: await gig('2027-09-04') });
const tev = (await one(`SELECT event_id FROM deputy_requests WHERE id = $1`, [twice.req])).event_id;
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${tev}'`);
await age('11 minutes');
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${tev}'`);
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${tev}'`);
ok((await sentFor(twice.req)).length === 2, `10: restored and called off again 11 minutes later: a second email (${(await sentFor(twice.req)).length})`);

// ── re-review of #736 (b45-H2-SECREVIEW2) ──
{
  const isoDay = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const weeklyGig = async (from) => {
    const e = await gig(isoDay(from));
    await db.exec(`UPDATE events SET is_recurring = true, recurrence_rule = '{"freq":"weekly"}' WHERE id = '${e}'`);
    return e;
  };
  const status = async (rid) => (await one(`SELECT status FROM deputy_requests WHERE id = $1`, [rid])).status;

  // M2: a sub deleted from Subs while booked on a gig that repeats.
  await fresh();
  const delRep = await sub('delrep@example.com', { event: await weeklyGig(-18) });
  const delPast = await mkReq(delRep.dep, { event: await gig(isoDay(-18)) });
  await db.exec(`DELETE FROM band_deputies WHERE id = '${delRep.dep}'`);
  ok((await status(delRep.req)) === 'cancelled' && (await sentFor(delRep.req)).length === 1,
    `M2: deleted from Subs while on a repeating gig: withdrawn and told (${await status(delRep.req)}, ${(await sentFor(delRep.req)).length})`);
  ok((await status(delPast)) === 'available', 'M2: a gig already played keeps its booking');

  // M3: the notice is read only while the reader is an admin of that band.
  await fresh();
  const priv3 = await sub('private@example.com', { event: await gig('2027-10-01') });
  await reserve(priv3.req, 'cancelled');
  await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
  await flush();
  await db.exec(`INSERT INTO notifications (user_id, band_id, type, title, data) VALUES
    ('${GADMIN2}', '${GB}', 'system', 'Joined', '{"kind":"join_request"}'), ('${GADMIN2}', '${GB}', 'system', 'Declined', '{"kind":"invite_declined"}'),
    ('${GADMIN2}', '${GB}', 'event_update', 'Moved', '{}')`);
  await db.exec(`ALTER TABLE notifications ENABLE ROW LEVEL SECURITY; GRANT SELECT ON notifications TO authenticated`);
  const kinds = async (uid) => {
    await as(uid); await db.exec(`SET ROLE authenticated`);
    const r = await rows(`SELECT coalesce(data ->> 'kind', type) AS k FROM notifications ORDER BY 1`);
    await db.exec(`RESET ROLE`); await as(GADMIN);
    return r.map((x) => x.k).join();
  };
  const asAdmin = await kinds(GADMIN2);
  await db.exec(`UPDATE band_members SET role = 'member' WHERE user_id = '${GADMIN2}' AND band_id = '${GB}'`);
  const asMember = await kinds(GADMIN2);
  await db.exec(`UPDATE band_members SET role = 'admin' WHERE user_id = '${GADMIN2}' AND band_id = '${GB}'`);
  await db.exec(`ALTER TABLE notifications DISABLE ROW LEVEL SECURITY`);
  ok(asAdmin === 'event_update,invite_declined,join_request,sub_not_emailed' && asMember === 'event_update',
    `M3: a former admin no longer reads the admins' private notices (${asAdmin} / ${asMember})`);

  // L1: the push names the notice, it does not carry the sub's address or phone.
  await fresh();
  await db.exec(`CREATE TABLE test_push (d jsonb); CREATE FUNCTION bw_invite_role_push(u uuid, t text, b text, d jsonb) RETURNS void LANGUAGE sql AS $f$ INSERT INTO test_push VALUES (d) $f$`);
  const push = await sub('pushed@example.com', { event: await gig('2027-10-02') });
  await db.exec(`UPDATE band_deputies SET phone = '+12015550199' WHERE id = '${push.dep}'`);
  await reserve(push.req, 'cancelled');
  await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
  // An admin who left the band is not told (L6).
  await db.exec(`UPDATE band_members SET is_active = false WHERE user_id = '${GADMIN2}' AND band_id = '${GB}'`);
  await flush();
  await db.exec(`UPDATE band_members SET is_active = true WHERE user_id = '${GADMIN2}' AND band_id = '${GB}'`);
  const pushes = await rows(`SELECT d FROM test_push`);
  ok(pushes.length > 0 && pushes.every((p) => Object.keys(p.d).sort().join() === 'band_id,event_id,kind,notification_id,request_id,server,type'),
    `L1: the push carries ids only (${Object.keys(pushes[0]?.d ?? {})})`);
  const toldNow = await rows(`SELECT user_id, data FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
  ok(toldNow.length > 0 && toldNow.every((n) => n.data.phone === '+12015550199') && !toldNow.some((n) => n.user_id === GADMIN2),
    'L1 / L6: the notice itself does, and only for admins still in the band');
  await db.exec(`DROP FUNCTION bw_invite_role_push(uuid, text, text, jsonb); DROP TABLE test_push`);

  // L2: off, back on with news, off again within 10 minutes.
  await fresh();
  const flip = await sub('flip@example.com', { event: await gig('2027-10-03') });
  const off1 = await why(flip.req, 'cancelled');
  const on = await why(flip.req, 'changed');
  await db.exec(`UPDATE sub_email_outbox SET created_at = created_at - interval '3 minutes' WHERE request_id = '${flip.req}' AND kind = 'cancelled'`);
  const off2 = await why(flip.req, 'cancelled');
  const off3 = await why(flip.req, 'cancelled');
  ok([off1, on, off2, off3].join() === 'ok,ok,ok,duplicate', `L2: off, changed, off again: told each time, a repeat is not (${[off1, on, off2, off3]})`);

  // L3: the call-off went to an address that was then corrected.
  await fresh();
  const fixed = await sub('wrong@example.com', { event: await gig('2027-10-04') });
  const fev = (await one(`SELECT event_id FROM deputy_requests WHERE id = $1`, [fixed.req])).event_id;
  await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${fev}'`);
  await db.exec(`UPDATE band_deputies SET email = 'right@example.com' WHERE id = '${fixed.dep}'`);
  await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${fixed.req}'`);
  const fres = await results([fixed.req]);
  ok(fres[0]?.kind === 'withdrawn' && fres[0]?.emailed === false, `L3: the call-off went to the old address: the admin reads "not emailed" (${JSON.stringify(fres.map((r) => [r.kind, r.emailed]))})`);

  // L5: a day with no sending says nothing about emails that no longer matter.
  await fresh();
  const moot = await sub('moot@example.com', { event: await gig('2027-10-05') });
  await reserve(moot.req, 'reminder');
  await db.exec(`UPDATE deputy_requests SET closed_reason = 'covered', status = 'cancelled' WHERE id = '${moot.req}'`);
  await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
  await flush();
  const mootRow = (await outboxOf(moot.req)).find((r) => r.kind === 'reminder');
  ok((await rows(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`)).length === 0 && mootRow?.reason === 'obsolete',
    `L5: an expired reminder for a withdrawn request tells nobody (${mootRow?.reason})`);

  // Third review (b45-H2-SECREVIEW3), L-c: an account made meanwhile hears in the app...
  await fresh();
  const joined = await sub('joined@example.com', { event: await gig('2027-10-06') });
  await reserve(joined.req, 'reminder');
  await db.exec(`UPDATE band_deputies SET user_id = '${GMEMBER}' WHERE id = '${joined.dep}'`);
  await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
  await flush();
  ok((await rows(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`)).length === 0 && (await outboxOf(joined.req))[0].reason === 'obsolete',
    'L-c: a reminder given up for a sub now on BandWith tells nobody');
  // ...but a call-off or a withdrawal that never went is never closed in silence (L-a).
  for (const kind of ['cancelled', 'withdrawn']) {
    await fresh();
    const off = await sub(`off-${kind}@example.com`, { event: await gig('2027-10-07') });
    await reserve(off.req, kind);
    await db.exec(`UPDATE band_deputies SET user_id = '${GMEMBER}' WHERE id = '${off.dep}'`);
    await trySql(`UPDATE sub_email_outbox SET send_after = now() - interval '25 hours'`);
    await flush();
    ok((await rows(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`)).length > 0,
      `L-a: a "${kind}" that never went is told to the admins, though the sub has an account now`);
  }
  // Fourth check of L-a: the same when send-email takes it first (waiting, or tried and failed).
  for (const kind of ['cancelled', 'withdrawn']) {
    for (const tries of [0, 2]) {
      await fresh();
      const off = await sub(`claim-${kind}-${tries}@example.com`, { event: await gig('2027-10-07') });
      await reserve(off.req, kind);
      await db.exec(`UPDATE band_deputies SET user_id = '${GMEMBER}' WHERE id = '${off.dep}'`);
      await trySql(`UPDATE sub_email_outbox SET attempts = ${tries}, send_after = now() - interval '5 minutes'`);
      const row = (await outboxOf(off.req)).find((r) => r.kind === kind);
      const taken = await rows(`SELECT * FROM bw_sub_email_claim('${row.id}')`);
      ok(taken.length === 1, `L-a: a "${kind}" still goes out after ${tries} tries, though the sub has an account now`);
    }
    // The gig day came first: too late to email, so the admins are told.
    await fresh();
    const late = await sub(`late-${kind}@example.com`, { event: await gig('2027-10-07') });
    await reserve(late.req, kind);
    await trySql(`UPDATE sub_email_outbox SET event_day = '2020-01-01', send_after = now() - interval '5 minutes'`);
    const lateRow = (await outboxOf(late.req)).find((r) => r.kind === kind);
    const none = await rows(`SELECT * FROM bw_sub_email_claim('${lateRow.id}')`);
    ok(none.length === 0 && (await rows(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`)).length > 0,
      `L-a: a "${kind}" not sent by the gig day is told to the admins`);
  }
  // L-c: the 10-minute rule looks at the address, and a change counts as heard only if it went out.
  await fresh();
  const respelled = await sub('typo@example.com', { event: await gig('2027-10-08'), answered: false });
  const typo1 = await why(respelled.req, 'cancelled');
  await db.exec(`UPDATE band_deputies SET email = 'right.one@example.com' WHERE id = '${respelled.dep}'`);
  const typo2 = await why(respelled.req, 'cancelled');
  ok(typo1 === 'ok' && typo2 === 'ok', `L-c: called off again after the address was corrected: the right one gets it (${[typo1, typo2]})`);
  for (const [name, set] of [['dropped', 'replaced_at = now()'], ['refused', `reason = 'cap'`]]) {
    await fresh();
    const unheard = await sub(`unheard-${name}@example.com`, { event: await gig('2027-10-09') });
    await why(unheard.req, 'cancelled');
    await why(unheard.req, 'changed');
    await db.exec(`UPDATE sub_email_outbox SET ${set} WHERE request_id = '${unheard.req}' AND kind = 'changed'`);
    await db.exec(`UPDATE sub_email_outbox SET created_at = created_at - interval '3 minutes' WHERE request_id = '${unheard.req}' AND kind = 'cancelled'`);
    const again = await why(unheard.req, 'cancelled');
    ok(again === 'duplicate', `L-c: a ${name} change was not heard: off again is a duplicate (${again})`);
  }

  // L6: what a group takes in.
  await fresh();
  const grp = await dep('group@example.com');
  const gr = [];
  for (let i = 0; i < 3; i++) gr.push(await mkReq(grp, { event: await gig(`2027-10-1${i}`) }));
  await db.exec(`INSERT INTO band_deputies (id, band_id, name, email) VALUES ('${id(595)}', '${GB2}', 'Same Inbox', 'group@example.com');
    INSERT INTO events (id, band_id, title, event_date, date, status) VALUES ('${id(596)}', '${GB2}', 'Other band', '2027-10-20', '2027-10-20', 'confirmed');
    INSERT INTO deputy_requests (id, band_id, event_id, deputy_id, deputy_name, status) VALUES ('${id(597)}', '${GB2}', '${id(596)}', '${id(595)}', 'Same Inbox', 'pending')`);
  await db.exec('BEGIN');
  const m1 = await reserveGig(gr[0], 'changed', { title: 'One' });
  const m2 = await reserveGig(gr[1], 'changed', { title: 'Two' });
  const kindR = await reserveGig(gr[2], 'cancelled', { title: 'Three' });
  const bandR = await reserveGig(id(597), 'changed', { title: 'Theirs' });
  await db.exec('COMMIT');
  ok(m2.joined === true && kindR.id && kindR.joined === false && kindR.id !== m1.id, 'L6: another kind never joins a group');
  ok(bandR.joined !== true && bandR.id !== m1.id, `L6: another band's gig never joins a group (${JSON.stringify(bandR)})`);
  await fresh();
  await db.exec('BEGIN');
  await reserveGig(gr[0], 'cancelled', { title: 'One' }); await reserveGig(gr[1], 'cancelled', { title: 'Two' });
  await db.exec('COMMIT');
  ok((await reserveGig(gr[1], 'cancelled', { title: 'Two' })).reason === 'duplicate', 'L6: called off again, a gig inside a group is a duplicate');
  // A call-off that was given up lets the withdrawal through.
  await fresh();
  const given = await sub('givenup@example.com', { event: await gig('2027-10-21') });
  const gev = (await one(`SELECT event_id FROM deputy_requests WHERE id = $1`, [given.req])).event_id;
  await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${gev}'`);
  await trySql(`UPDATE sub_email_outbox SET attempts = 5, created_at = created_at - interval '11 minutes'`);
  await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${given.req}'`);
  ok((await outboxOf(given.req)).length === 2, `L6: a call-off that was given up lets the withdrawal go (${(await outboxOf(given.req)).length})`);
}
}

// ── no client role reaches the internals or the tables ──
const INTERNAL = ['bw_sub_email_reserve(uuid, text, text, date, timestamptz, jsonb)', 'bw_sub_email_update(uuid, jsonb)', 'bw_sub_email_drop(uuid)',
  'bw_sub_email_flush()', 'bw_sub_email_unsent(uuid)', 'bw_sub_email_moot(public.sub_email_outbox)', 'bw_sub_email_last_day(jsonb)', 'bw_sub_email_reserve_gig(uuid, text, jsonb, jsonb, timestamptz, text)', 'bw_sub_email_waiting(uuid, text)', 'bw_sub_email_drop_gig(uuid, text)', 'bw_sub_email_gate(uuid, text, text, date, timestamptz, jsonb, jsonb)', 'bw_sub_email_text(text, integer)', 'bw_sub_email_claim(uuid)', 'bw_sub_email_sent(uuid)', 'bw_sub_email_release(uuid)'];
const priv = async (role, fn) => (await tryOne(`SELECT has_function_privilege($1, $2, 'EXECUTE') AS v`, [role, `public.${fn}`])).row?.v;
const open2 = [];
for (const fn of INTERNAL) for (const role of ['anon', 'authenticated']) if ((await priv(role, fn)) !== false) open2.push(`${role}:${fn}`);
ok(open2.length === 0, `privileges: no client role can call the internal functions (${open2})`);
const svc = [await priv('service_role', 'bw_sub_email_claim(uuid)'), await priv('service_role', 'bw_sub_email_sent(uuid)'), await priv('service_role', 'bw_sub_email_release(uuid)'), await priv('service_role', 'bw_sub_email_stop(uuid, boolean)')];
ok(svc.every((v) => v === true), `privileges: send-email (service role) claims, marks and stops (${svc})`);
const pub = [await priv('anon', 'bw_sub_email_stop(uuid, boolean)'), await priv('anon', 'bw_sub_email_stop_state(uuid)'), await priv('authenticated', 'bw_sub_email_stop(uuid, boolean)'),
  await priv('authenticated', 'bw_sub_email_results(uuid[], timestamptz)'), await priv('anon', 'bw_sub_email_results(uuid[], timestamptz)')];
ok(pub.join() === 'true,true,true,true,false', `privileges: stop for anyone with the link, results for signed-in admins (${pub})`);
const tables = [];
for (const t of ['sub_email_outbox', 'sub_email_stops']) for (const role of ['anon', 'authenticated']) {
  tables.push((await tryOne(`SELECT has_table_privilege($1, $2, 'SELECT, INSERT, UPDATE, DELETE') AS v`, [role, `public.${t}`])).row?.v);
}
ok(tables.every((v) => v === false), `privileges: no client reads or writes either table (${tables})`);
ok((await tryOne(`SELECT has_column_privilege('authenticated', 'public.deputy_requests', 'answered_email', 'UPDATE') AS v`)).row?.v === false,
  'privileges: clients cannot write answered_email');

// ── what an email may say ──
const txt = async (v, max) => (await tryOne(max ? `SELECT bw_sub_email_text($1, ${max}) AS t` : `SELECT bw_sub_email_text($1) AS t`, [v])).row?.t;
const plain = [];
for (const v of ["St. Mark's", 'J.J. Trio', 'R&B Crew', 'Mercury Lounge, New York', 'Sat 2.5 hours', 'Club 2027']) if ((await txt(v)) !== v) plain.push(`${v} -> ${await txt(v)}`);
ok(plain.length === 0, `text: ordinary names are left alone (${plain})`);
const linky = [];
for (const v of ['Win at http://evil.example/x now', 'www.evil.com', 'go to evil.com', 'EVIL.COM/login', 'mail me@evil.com', 'mailto:me@evil.com', 'bit.ly/abc', 'call +1 (201) 555-0142', '192.168.10.20', 'evil。com']) {
  const out = String(await txt(v));
  if (out === 'undefined' || /:\/\/|www\.|@|[a-z0-9-][.。][a-z]{2,}|mailto:|\d{3}[\s().-]*\d{4}|\d+\.\d+\.\d+\.\d+/i.test(out)) linky.push(`${v} -> ${out}`);
}
ok(linky.length === 0, `text: no URLs, addresses, phone numbers or bare domains a mail app would link (${linky})`);
const lines = await txt('One\r\nTwo\u2028Three\u0007Four\u0085Five');
ok(lines === 'One Two Three Four Five', `text: no line breaks or control characters (${JSON.stringify(lines)})`);
const long = await txt('a'.repeat(200));
ok(long?.length === 80 && (await txt('abcdefghij', 4)) === 'abcd', `text: cut to 80 or p_max (${long?.length})`);

// ── 292's own sends: 'withdrawn' ──
await clearMail(); await clearStops();
await as(ADMIN);

// ── 282 / 193: a sub with no account gets an email ──
const gigsOf = (r) => (r?.payload?.gigs ?? []).map((g) => g.title);
const sam = await open(GIG, SAM, JONAH, 'Bass', 200);
await answer(sam.id, 'available');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled', updated_at = now() WHERE id = '${sam.id}'`);
const samRow = (await sentFor(sam.id))[0];
const sent = (await db.query(`SELECT type, data FROM test_dispatch`)).rows;
ok(samRow?.email === 'sam@example.com' && samRow.payload?.band_name === 'The Hudson Line' && samRow.payload?.deputy_name === 'Sam Okafor'
  && gigsOf(samRow).join() === 'Club night' && samRow.payload.gigs[0].date === '2027-01-15' && samRow.payload.gigs[0].venue === 'Mercury Lounge, New York',
  `282: Sam (no account) taken off: an email waits for him (${JSON.stringify(samRow?.payload)})`);
ok(sent.length === 1 && sent[0].type === 'sub_withdrawn' && sent[0].data?.outboxId === samRow?.id, `282: and send-email is called once (${JSON.stringify(sent)})`);
await answer(sam.id, 'available');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${sam.id}'`);
ok((await dispatched()) === 1, '282: the same request emails once');

await clearMail();
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${nina.id}'`);
const kim2 = await open(GIG, KIM, JONAH, 'Bass', 90);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${kim2.id}'`);
ok((await dispatched()) === 0, '282: a sub on BandWith (push) or with no address gets no email');
const ivo2 = await open(GIG, IVO, JONAH, 'Bass', 90);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled', closed_reason = 'covered' WHERE id = '${ivo2.id}'`);
ok((await dispatched()) === 0 && (await outboxOf(ivo2.id)).length === 0, '282: a request closed as covered emails nobody');

// Never answered: our email would be the first they hear from us.
await clearMail();
const samAsked = await open(GIG2, SAM, JONAH, 'Bass', 200);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${samAsked.id}'`);
ok((await dispatched()) === 0 && (await outboxOf(samAsked.id))[0]?.reason === 'not_answered', 'H1: a request never answered emails nobody, and says so');

// N1: an admin cannot make an answer.
await clearMail();
const fake = await open(PIER, IVO, LEO, 'Guitar', 120);
await db.exec(`UPDATE deputy_requests SET status = 'maybe' WHERE id = '${fake.id}'`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${fake.id}'`);
ok((await dispatched()) === 0, "N1: an admin sets 'maybe' himself, then cancels: no email");
const fake2 = await open(GIG2, IVO, JONAH, 'Bass', 120);
const err1 = await trySql(`UPDATE deputy_requests SET responded_at = now() WHERE id = '${fake2.id}'`);
const err2 = await trySql(`UPDATE deputy_requests SET answered_email = 'ivo@example.com' WHERE id = '${fake2.id}'`);
ok(!!err1 && !!err2 && !(await req(fake2.id)).responded_at, `N1 / M1: neither the answer nor its address can be written outside the reply (${err1}; ${err2})`);

// M1: the reply records the address it was answered from.
const fake2Tok = (await req(fake2.id)).token;
await tryOne(`SELECT * FROM bw_deputy_request_reply($1, 'maybe', null)`, [fake2Tok]);
const answeredFrom = async (rid) => (await tryOne(`SELECT answered_email AS e FROM deputy_requests WHERE id = $1`, [rid])).row?.e;
ok((await answeredFrom(fake2.id)) === 'ivo@example.com', `M1: the reply records the sub's address (${await answeredFrom(fake2.id)})`);

// L3: "will confirm later", then moved to another spot, then cancelled.
await clearMail();
const movedIvo = (await tryOne(`SELECT * FROM bw_deputy_request_move($1, $2, $3, $4)`, [fake2.id, LEO, 'Guitar', 130])).row;
ok((await dispatched()) === 0, '196: the move itself emails nobody');
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${movedIvo?.id}'`);
ok((await sentFor(movedIvo?.id)).length === 1, 'L3: a sub who said "will confirm later", then moved, still counts as answered');

// M1: the address changed after the yes: nothing to the new one.
await clearMail();
const gala = await open(GALA, SAM, JONAH, 'Bass', 200);
await tryOne(`SELECT * FROM bw_deputy_request_reply($1, 'available', null)`, [(await req(gala.id)).token]);
// The same answer again (the app closed before it heard the first was saved): the admins are told once.
const saidYes = async () => (await one(`SELECT count(*)::int AS n FROM notifications WHERE type = 'deputy_reply' AND data ->> 'deputy_request_id' = $1`, [gala.id])).n;
const yesOnce = await saidYes();
await tryOne(`SELECT * FROM bw_deputy_request_reply($1, 'available', null)`, [(await req(gala.id)).token]);
ok(yesOnce > 0 && (await saidYes()) === yesOnce && (await req(gala.id)).status === 'available', `the same yes twice: told once (${yesOnce}, ${await saidYes()})`);
await db.exec(`UPDATE band_deputies SET email = 'stranger@example.com' WHERE id = '${SAM}'`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE id = '${gala.id}'`);
ok((await dispatched()) === 0 && (await results([gala.id]))[0]?.emailed === false, 'M1: a changed address: no email, and the admin is told');
await db.exec(`UPDATE band_deputies SET email = 'sam@example.com' WHERE id = '${SAM}'`);

// Answered before 292: the migration recorded the address once.
ok((await answeredFrom(OLD_YES)) === 'oldyes@example.com', `backfill: a yes given before 292 keeps its email (${await answeredFrom(OLD_YES)})`);
ok(!(await answeredFrom(LATE_ADDR)), 'backfill: run once: an answer given with no address stays without one');

// M2 (case 194): a gig deleted or called off.
await clearMail();
const ivoGala = await open(PIER, IVO, LEO, 'Guitar', 120);
await answer(ivoGala.id, 'available');
const ninaGala = await open(PIER, NINA, MARTA, 'Bass', 200);
await answer(ninaGala.id, 'available');
const noaGala = await open(PIER, NOA, ADMIN3, 'Drums', 150);
await db.exec(`DELETE FROM events WHERE id = '${PIER}'`);
ok((await sentFor(ivoGala.id)).length === 1 && (await dispatched()) === 1, 'M2: a gig deleted emails the booked sub with no account');
ok((await sentFor(noaGala.id)).length === 0 && (await results([noaGala.id]))[0]?.emailed === false, 'M2: a sub who never answered is not emailed, and the admin is told');

// L4: one gig's failure for one sub doesn't drop the others.
await clearMail();
const bad1 = await open(GALA, IVO, LEO, 'Guitar', 120);
await answer(bad1.id, 'available');
const good1 = await open(GALA, NOA, ADMIN3, 'Drums', 150);
await answer(good1.id, 'maybe');
await trySql(`CREATE FUNCTION bw_test_boom() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
  IF NEW.request_id = '${bad1.id}' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $f$;
  CREATE TRIGGER bw_test_boom BEFORE INSERT ON sub_email_outbox FOR EACH ROW EXECUTE FUNCTION bw_test_boom();`);
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${GALA}'`);
ok((await sentFor(good1.id)).length === 1, 'L4: one failing email leaves the others');
await trySql(`DROP TRIGGER bw_test_boom ON sub_email_outbox`);
await db.exec(`UPDATE events SET status = 'confirmed' WHERE id = '${GALA}'`);
await db.exec(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = '${GALA}'`);

// 193 + L6: a sub with no account deleted from Subs: one email naming every gig.
await clearMail();
const noa1 = await open(GIG, NOA, MARTA, 'Drums', 150);
await answer(noa1.id, 'available');
await answer(asked.id, 'maybe');
await db.exec(`DELETE FROM band_deputies WHERE id = '${NOA}'`);
const noaMail = await emailsTo('noa@example.com');
ok(noaMail.length === 1 && gigsOf(noaMail[0]).sort().join() === 'Club night,Rooftop Session' && (await dispatched()) === 1,
  `193 / L6: one email naming every gig (${JSON.stringify(noaMail.map(gigsOf))})`);
const noaRes = await results([noa1.id, asked.id]);
ok(noaRes.filter((r) => r.emailed).map((r) => r.request_id).sort().join() === [noa1.id, asked.id].sort().join(), 'L6: results name both gigs as emailed');
ok((await claim(noaMail[0]?.id)).length === 1, '193: and it can still be claimed with the sub gone');

// A band deleted with a booked sub: nothing blocks it, nothing is queued.
await clearMail();
let bandErr = null;
try { await db.exec(`DELETE FROM bands WHERE id = '${BAND2}'`); } catch (e) { bandErr = e.message; }
ok(!bandErr && !(await emailsTo('rae@example.com')).length, `M2: deleting a whole band still works and emails nobody (${bandErr})`);

// ── 192 / 289: who leaves no longer counts, admins are told ──────────────────
const lineup = async (uid) => Object.fromEntries((await db.query(`SELECT e.title, em.status FROM event_members em JOIN events e ON e.id = em.event_id WHERE em.user_id = $1`, [uid])).rows.map((r) => [r.title, r.status]));
// A weekly rehearsal that began last month is still to come; one that ended is not.
await db.exec(`INSERT INTO events (id, band_id, title, event_date, date, event_type, is_recurring, recurrence_rule) VALUES
  ('${id(190)}', '${BAND}', 'Weekly, still on', current_date - 30, current_date - 30, 'rehearsal', true, '{"freq":"weekly"}'),
  ('${id(191)}', '${BAND}', 'Weekly, ended', current_date - 30, current_date - 30, 'rehearsal', true, jsonb_build_object('freq', 'weekly', 'until', (current_date - 5)::text))`);
await db.exec(`INSERT INTO event_members (event_id, user_id, fee, role, status) VALUES ('${id(190)}', '${JONAH}', 0, 'Bass', 'confirmed'), ('${id(191)}', '${JONAH}', 0, 'Bass', 'confirmed')`);
await db.exec(`DELETE FROM band_members WHERE user_id = '${JONAH}'`); // Emma (admin) removes Jonah
const j = await lineup(JONAH);
ok(j['Club night'] === 'declined' && j['Rooftop Session'] === 'declined' && j['Weekly rehearsal'] === 'declined',
  `192: Jonah removed: his gigs still to come no longer count him (${JSON.stringify(j)})`);
ok(j['Summer Fest'] === 'confirmed' && j['Block party'] === 'confirmed', `192: a gig played or cancelled keeps its lineup (${JSON.stringify(j)})`);
ok(j['Weekly, still on'] === 'declined' && j['Weekly, ended'] === 'confirmed', `192: a repeating one counts by its next date (${JSON.stringify(j)})`);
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
