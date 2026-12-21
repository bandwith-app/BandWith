// Migration 291 (block 5, piece H1, cases 189 191 235 284 285): the sub
// who covers a gig joins that gig's rehearsals and hears about every change;
// a task names who does it.
//
// Before: a rehearsal had no link to its gig, a sub could not be asked to a
// rehearsal from the app, the gig's subs heard nothing when a rehearsal moved,
// changed place, was skipped or cancelled or got new songs (a sub with no
// account heard nothing at all: no email), a rehearsal poll never reached
// them and a sub's vote was refused (42501). A task had no list of people.
//
// PGlite with the real 086/088 deputy functions and triggers, then the
// migration under test (the 291 file, or /dev/null to see the cases fail).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node rehearsal_subs.pglite.mjs <repo>
//   (reads supabase/migrations/291_*.sql of <repo>; a checkout without it fails)
//   node rehearsal_subs.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

const REPO = process.argv[2];
const MIG_291 = readdirSync(`${REPO}/supabase/migrations`).find((f) => f.startsWith('291_'));
const MIG = process.argv[3] ?? (MIG_291 ? `${REPO}/supabase/migrations/${MIG_291}` : null);
if (!MIG) { console.log('FAIL migration 291 is not on this checkout'); process.exit(1); }
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, LEO, GIG, REH, NINA, SAM, USER_NINA, OTHER_BAND, OTHER_SUB, KIM, POLL, OPT1, OPT2, OPT3, SETLIST, SETLIST2, TASK, OUTSIDER, REH2] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(id);
const fnFrom = (file, name) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const end = sql.indexOf('$$;', sql.indexOf('AS $$', start)) + 3;
  if (start < 0 || end < 3) throw new Error(`${name} not found in ${file}`);
  return sql.slice(start, end);
};
const as = (uid) => db.exec(`SET request.jwt.claims = '${JSON.stringify({ sub: uid })}'`);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, title text, event_type text,
  status text DEFAULT 'confirmed', event_date date, date date, start_time time, time time, end_time time, load_in_time time, soundcheck_time time,
  venue_name text, venue text, venue_city text, venue_address text, setlist_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb,
  currency text, updated_at timestamptz DEFAULT now());
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int, set_number int);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text, instrument text, phone text, email text, user_id uuid);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  deputy_id uuid REFERENCES public.band_deputies(id) ON DELETE SET NULL,
  deputy_name text NOT NULL, replaces_user_id uuid, role text, fee_offered numeric, currency text, status text NOT NULL DEFAULT 'pending',
  reply_note text, answer_snapshot jsonb, responded_at timestamptz, closed_reason text, created_by uuid,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.rehearsal_tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  title text NOT NULL, assigned_to uuid, is_completed boolean DEFAULT false, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rehearsal_tasks TO authenticated;
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  created_by uuid, title text NOT NULL DEFAULT 'Rehearsal', status text NOT NULL DEFAULT 'proposed', created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.rehearsal_poll_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), poll_id uuid NOT NULL REFERENCES public.rehearsal_polls(id) ON DELETE CASCADE,
  proposed_date date NOT NULL, start_time text NOT NULL, end_time text);
GRANT SELECT, INSERT, UPDATE ON public.rehearsal_polls, public.rehearsal_poll_options TO authenticated;
-- What the email trigger would send (063/070: pg_net to send-email).
CREATE TABLE public.test_emails (type text, data jsonb, at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.test_emails (type, data) VALUES (p_type, p_data); $f$;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND public.bw_is_band_admin(e.band_id)); $f$;
CREATE FUNCTION public.bw_event_deputy_hidden(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT false; $f$;
CREATE FUNCTION public.bw_notify(p_user_ids uuid[], p_band_id uuid, p_type text, p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb,
  p_reference_id uuid DEFAULT NULL, p_reference_type text DEFAULT NULL, p_throttle interval DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v integer;
BEGIN
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
  SELECT u, p_band_id, p_type, left(p_title, 255), p_body, coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', true), p_reference_id, p_reference_type
    FROM unnest(p_user_ids) u WHERE u IS NOT NULL
     AND (p_throttle IS NULL OR NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = u AND n.type = p_type
          AND n.reference_id IS NOT DISTINCT FROM p_reference_id AND coalesce(n.data->>'kind', '') = coalesce(p_data->>'kind', '')
          AND n.created_at > now() - p_throttle));
  GET DIAGNOSTICS v = ROW_COUNT; RETURN v;
END; $f$;
`);
// 086/088: the push to a sub on BandWith, in their language, and the gig-change trigger.
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
await db.exec(fnFrom('089_server_notifications_i18n.sql', 'bw_deputy_text'));
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_trg_deputy_notification_text'));
await db.exec(`CREATE TRIGGER bw_notifications_deputy_text BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN (NEW.type IN ('deputy_request', 'deputy_gig_changed', 'deputy_joined', 'deputy_reply'))
  EXECUTE FUNCTION public.bw_trg_deputy_notification_text();`);
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_deputy_notify'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_trg_deputy_gig_changed'));
await db.exec(`CREATE TRIGGER bw_event_deputy_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();`);

await db.exec(`
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Line'), ('${OTHER_BAND}', 'Jersey Shore Brass');
INSERT INTO profiles VALUES ('${ADMIN}', 'Ana Ortiz', 'en'), ('${MARTA}', 'Marta Diaz', 'en'), ('${LEO}', 'Leo Park', 'en'), ('${USER_NINA}', 'Nina Alvarez', 'it'), ('${OUTSIDER}', 'Olly', 'en');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${LEO}', 'member');
INSERT INTO events (id, band_id, title, event_type, event_date, date, start_time, end_time, venue_name, venue_city) VALUES
  ('${GIG}', '${BAND}', 'Rooftop Session', 'gig', '2027-01-23', '2027-01-23', '21:00', '23:30', 'Westlight', 'Brooklyn'),
  ('${REH}', '${BAND}', 'Rehearsal', 'rehearsal', '2027-01-12', '2027-01-12', '19:00', '21:00', 'Blackbox Studios', 'Queens'),
  ('${REH2}', '${BAND}', 'Band night', 'rehearsal', '2027-01-14', '2027-01-14', '19:00', '21:00', 'Blackbox Studios', 'Queens');
-- Nina (on BandWith, Italian) and Sam (no account, email on file) cover the gig; Kim was asked and has not answered.
INSERT INTO band_deputies (id, band_id, name, instrument, email, user_id) VALUES
  ('${NINA}', '${BAND}', 'Nina Alvarez', 'Keys', 'nina@example.com', '${USER_NINA}'),
  ('${SAM}', '${BAND}', 'Sam Okafor', 'Bass', 'sam@example.com', null),
  ('${KIM}', '${BAND}', 'Kim Park', 'Drums', null, null),
  ('${OTHER_SUB}', '${OTHER_BAND}', 'Omar Diaz', 'Bass', 'omar@example.com', null);
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered, status) VALUES
  ('${BAND}', '${GIG}', '${NINA}', 'Nina Alvarez', '${MARTA}', 'Keys', 300, 'available'),
  ('${BAND}', '${GIG}', '${SAM}', 'Sam Okafor', '${LEO}', 'Bass', 250, 'available'),
  ('${BAND}', '${GIG}', '${KIM}', 'Kim Park', null, 'Drums', 200, 'pending');
INSERT INTO songs VALUES ('${id(30)}', '${BAND}', 'Superstition', 'Stevie Wonder', 'Eb', 100), ('${id(31)}', '${BAND}', 'Valerie', 'Amy Winehouse', 'Eb', 120);
INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${SETLIST}', '${id(30)}', 0, 1), ('${SETLIST}', '${id(31)}', 1, 1);
`);

const migSql = readFileSync(MIG, 'utf8');
try {
  await db.exec(migSql);
  if (migSql.trim()) await db.exec(migSql); // safe to run more than once
} catch (e) {
  console.log('ERROR applying migration:', e.message);
  process.exit(2);
}
const col = async (table, column) => (await q(`SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`, [table, column])).length === 1;
const fn = async (name) => (await q(`SELECT 1 FROM pg_proc WHERE proname = $1`, [name])).length > 0;
const tryRpc = async (sql, args = []) => { try { return { rows: await q(sql, args) }; } catch (e) { return { error: e }; } };
const emails = async () => q(`SELECT type, data FROM test_emails ORDER BY at`);
const toNina = async () => q(`SELECT type, title, body, data FROM notifications WHERE user_id = $1 ORDER BY created_at, title`, [USER_NINA]);

// 190 · a rehearsal knows its gig.
ok(await col('events', 'for_event_id'), '190: events.for_event_id links a rehearsal to its gig');
await db.exec(`UPDATE events SET for_event_id = '${GIG}' WHERE id = '${REH}'`).catch((e) => console.log('  (', e.message, ')'));
const selfLink = await tryRpc(`UPDATE events SET for_event_id = '${REH2}' WHERE id = '${REH2}' RETURNING id`);
ok(!!selfLink.error, '190: a rehearsal is never linked to itself');
await db.exec(`INSERT INTO events (id, band_id, title, event_type) VALUES ('${id(40)}', '${OTHER_BAND}', 'Pier gig', 'gig')`);
const otherBand = await tryRpc(`UPDATE events SET for_event_id = '${id(40)}' WHERE id = '${REH2}' RETURNING id`);
ok(!!otherBand.error, "190: nor linked to another band's gig");

// 189 · the subs booked for the gig, to tick in New rehearsal.
ok(await fn('bw_gig_subs_for_rehearsal'), '189: bw_gig_subs_for_rehearsal exists');
await as(ADMIN);
const booked = (await tryRpc(`SELECT public.bw_gig_subs_for_rehearsal($1) AS v`, [GIG])).rows?.[0]?.v ?? [];
ok(Array.isArray(booked) && booked.length === 2 && booked.map((b) => b.name).sort().join() === 'Nina Alvarez,Sam Okafor',
  `189: the gig's booked subs, not the one who has not answered (${JSON.stringify(booked)})`);
ok(booked.find((b) => b.name === 'Nina Alvarez')?.account === true && booked.find((b) => b.name === 'Sam Okafor')?.account === false,
  '189: says who is on BandWith (push) and who is not (email)');
ok(!JSON.stringify(booked).includes('300') && !JSON.stringify(booked).includes('@'), '189: no fee, no contact in the list');
await as(MARTA);
const memberAsk = await tryRpc(`SELECT public.bw_gig_subs_for_rehearsal($1) AS v`, [GIG]);
ok(!!memberAsk.error || memberAsk.rows?.[0]?.v == null, '189: admins only');

// 189 / 191 · ask them to the rehearsal: Nina gets a push in Italian, Sam an email.
await as(ADMIN);
const inv = await tryRpc(`SELECT public.bw_rehearsal_invite_subs($1, $2::uuid[]) AS v`, [REH, `{${NINA},${SAM}}`]);
const invited = inv.rows?.[0]?.v ?? [];
ok(!inv.error && invited.length === 2, `189: two subs asked to the rehearsal (${inv.error?.message ?? JSON.stringify(invited.map((i) => i.channel))})`);
ok(invited.find((i) => i.name === 'Nina Alvarez')?.channel === 'push' && invited.find((i) => i.name === 'Sam Okafor')?.channel === 'email',
  '189: Nina by push, Sam by email');
const reqs = await q(`SELECT deputy_id, role, replaces_user_id, status, fee_offered FROM deputy_requests WHERE event_id = $1 ORDER BY deputy_name`, [REH]);
ok(reqs.length === 2 && reqs[0].role === 'Keys' && reqs[0].replaces_user_id === MARTA && reqs[0].status === 'pending' && reqs[0].fee_offered == null,
  `189: the rehearsal request keeps the part and the member covered, no fee (${JSON.stringify(reqs[0])})`);
let nina = await toNina();
ok(nina.length === 1 && nina[0].type === 'deputy_request' && nina[0].data?.kind === 'rehearsal' && /prova/i.test(nina[0].title) && /Rooftop Session/.test(nina[0].body),
  `191: Nina's push says "new rehearsal" for Rooftop Session, in Italian (${JSON.stringify(nina.map((n) => [n.title, n.body]))})`);
let mail = await emails();
ok(mail.length === 1 && mail[0].type === 'sub_rehearsal' && mail[0].data?.to === 'sam@example.com' && mail[0].data?.kind === 'rehearsal'
  && mail[0].data?.for_title === 'Rooftop Session' && /^[0-9a-f]{64}$/.test(mail[0].data?.token ?? ''),
  `191: Sam (no account) gets the invite by email, with his reply link (${JSON.stringify(mail.map((m) => m.data))})`);
await tryRpc(`SELECT public.bw_rehearsal_invite_subs($1, $2::uuid[]) AS v`, [REH, `{${NINA},${SAM}}`]);
ok((await q(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1`, [REH]))[0].n === 2 && (await emails()).length === 1,
  'asking again reuses the requests and sends nothing twice');
const foreign = await tryRpc(`SELECT public.bw_rehearsal_invite_subs($1, $2::uuid[]) AS v`, [REH, `{${OTHER_SUB}}`]);
ok(!!foreign.error || (foreign.rows?.[0]?.v ?? []).length === 0, "another band's sub can't be asked");
await as(LEO);
const byMember = await tryRpc(`SELECT public.bw_rehearsal_invite_subs($1, $2::uuid[]) AS v`, [REH, `{${KIM}}`]);
ok(!!byMember.error, 'a member cannot ask subs');
await as(ADMIN);

// 191 · what the sub's page/app shows for a rehearsal: the gig it is for and its songs.
await db.exec(`UPDATE events SET setlist_id = '${SETLIST}' WHERE id = '${REH}'`);
const samTok = (await q(`SELECT r.token FROM deputy_requests r WHERE r.event_id = $1 AND r.deputy_id = $2`, [REH, SAM]))[0]?.token ?? null;
const extra = (await tryRpc(`SELECT public.bw_deputy_request_rehearsal($1) AS v`, [samTok])).rows?.[0]?.v;
ok(extra?.for_title === 'Rooftop Session' && extra?.songs?.length === 2 && extra.songs[0].title === 'Superstition' && extra.songs[0].key === 'Eb',
  `191: the rehearsal page shows "For Rooftop Session" and its songs with key (${JSON.stringify(extra)})`);
const bad = (await tryRpc(`SELECT public.bw_deputy_request_rehearsal($1) AS v`, ['f'.repeat(64)])).rows?.[0]?.v;
ok(bad == null, 'an unknown link shows nothing');

// 284 · every change reaches the subs: moved, place, setlist, skipped, cancelled.
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET start_time = '20:00' WHERE id = '${REH}'`);
nina = await toNina();
ok(nina.length === 1 && nina[0].type === 'deputy_gig_changed' && nina[0].data?.kind === 'changed',
  `284: moved → Nina (asked, not answered yet) gets a push (${JSON.stringify(nina.map((n) => n.data?.kind))})`);
mail = await emails();
ok(mail.length === 1 && mail[0].data?.to === 'sam@example.com' && mail[0].data?.kind === 'changed' && (mail[0].data?.changes ?? []).includes('time'),
  `284: moved → Sam gets an email saying the time changed (${JSON.stringify(mail.map((m) => m.data?.changes))})`);
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET venue_name = 'Spin Studios', venue_city = 'Brooklyn' WHERE id = '${REH}'`);
ok((await toNina()).length === 1 && (await emails()).some((m) => (m.data?.changes ?? []).includes('venue')), '284: place changed → push and email');
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET setlist_id = '${SETLIST2}' WHERE id = '${REH}'`);
nina = await toNina();
ok(nina.some((n) => n.data?.kind === 'setlist') && (await emails()).some((m) => m.data?.kind === 'setlist'),
  `284: new setlist → push and email (${JSON.stringify(nina.map((n) => n.data?.kind))})`);
// A repeating rehearsal: one date skipped.
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET is_recurring = true, recurrence_rule = '{"frequency":"weekly","interval":1}' WHERE id = '${REH}'`);
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET recurrence_rule = '{"frequency":"weekly","interval":1,"skip_dates":["2027-01-19"]}' WHERE id = '${REH}'`);
nina = await toNina();
mail = await emails();
ok(nina.some((n) => n.data?.kind === 'skipped') && mail.some((m) => m.data?.kind === 'skipped' && m.data?.skipped_date === '2027-01-19'),
  `284: one date skipped → "no rehearsal on Tue, Jan 19" by push and email (${JSON.stringify(mail.map((m) => m.data))})`);
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${REH}'`);
nina = await toNina();
mail = await emails();
ok(nina.some((n) => n.data?.kind === 'cancelled') && mail.some((m) => m.data?.kind === 'cancelled' && m.data?.to === 'sam@example.com'),
  `284: cancelled → push and email (${JSON.stringify([nina.map((n) => n.data?.kind), mail.map((m) => m.data?.kind)])})`);
ok(!mail.some((m) => m.data?.to === 'omar@example.com'), "284: never another band's sub");
// A gig change keeps its own path (086): no email to a gig sub from this piece.
await db.exec(`DELETE FROM test_emails;`);
await db.exec(`UPDATE events SET venue_name = 'Elsewhere' WHERE id = '${GIG}'`);
ok((await emails()).length === 0, 'a change to the gig itself sends no rehearsal email');

// 285 · a poll for the gig's rehearsal asks its subs too.
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
ok(await col('rehearsal_polls', 'for_event_id'), '285: rehearsal_polls.for_event_id links a poll to its gig');
await db.exec(`INSERT INTO rehearsal_polls (id, band_id, created_by, title, status) VALUES ('${POLL}', '${BAND}', '${ADMIN}', 'When can you play?', 'proposed');
INSERT INTO rehearsal_poll_options (id, poll_id, proposed_date, start_time) VALUES ('${OPT1}', '${POLL}', '2027-01-12', '19:00'), ('${OPT2}', '${POLL}', '2027-01-13', '19:00'), ('${OPT3}', '${POLL}', '2027-01-14', '19:00');`);
await db.exec(`UPDATE rehearsal_polls SET for_event_id = '${GIG}', status = 'polling' WHERE id = '${POLL}'`).catch((e) => console.log('  (', e.message, ')'));
nina = await toNina();
mail = await emails();
ok(nina.some((n) => n.data?.kind === 'poll') && mail.some((m) => m.data?.kind === 'poll' && m.data?.to === 'sam@example.com'),
  `285: poll opened → Nina push, Sam email (${JSON.stringify([nina.map((n) => n.data?.kind), mail.map((m) => m.data?.kind)])})`);
ok(!mail.some((m) => m.data?.to == null) && !nina.some((n) => n.data?.kind === 'poll' && n.user_id === null), '285: Kim (not booked) is not asked');
const samGigTok = (await q(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [GIG, SAM]))[0].token;
await as(null);
const polls = (await tryRpc(`SELECT public.bw_deputy_polls($1) AS v`, [samGigTok])).rows?.[0]?.v ?? [];
ok(polls.length === 1 && polls[0].options?.length === 3, `285: Sam's link lists the poll with its 3 dates (${JSON.stringify(polls)})`);
const vote = await tryRpc(`SELECT public.bw_deputy_poll_answer($1, $2, $3::uuid[]) AS v`, [samGigTok, POLL, `{${OPT1},${OPT3}}`]);
ok(!vote.error, `285: Sam votes from the link, no account (${vote.error?.message})`);
const kimTok = (await q(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [GIG, KIM]))[0].token;
const kimVote = await tryRpc(`SELECT public.bw_deputy_poll_answer($1, $2, $3::uuid[]) AS v`, [kimTok, POLL, `{${OPT1}}`]);
ok(!!kimVote.error, '285: a sub not booked for the gig cannot vote');
const wrongOpt = await tryRpc(`SELECT public.bw_deputy_poll_answer($1, $2, $3::uuid[]) AS v`, [samGigTok, POLL, `{${id(99)}}`]);
ok(!!wrongOpt.error, '285: only the poll\'s own dates');
await as(ADMIN);
const answers = (await tryRpc(`SELECT public.bw_poll_sub_answers($1) AS v`, [POLL])).rows?.[0]?.v ?? [];
ok(answers.length === 2 && answers.find((a) => a.name === 'Sam Okafor')?.option_ids?.length === 2
  && answers.find((a) => a.name === 'Nina Alvarez')?.answered === false,
  `285: the band sees Sam's 2 dates and that Nina has not answered (${JSON.stringify(answers)})`);
await as(OUTSIDER);
const peek = await tryRpc(`SELECT public.bw_poll_sub_answers($1) AS v`, [POLL]);
ok(!!peek.error || (peek.rows?.[0]?.v ?? []).length === 0, '285: someone outside the band sees nothing');
await as(ADMIN);

// 235 · a task names who does it; they hear about it once.
ok(await col('rehearsal_tasks', 'assignee_ids') && await col('rehearsal_tasks', 'required'), '235/239: rehearsal_tasks.assignee_ids and required');
await db.exec(`DELETE FROM notifications;`);
await db.exec(`INSERT INTO rehearsal_tasks (id, event_id, title, assignee_ids, assigned_to, required) VALUES ('${TASK}', '${GIG}', 'Bring the PA', '{${MARTA},${LEO}}', '${MARTA}', true)`)
  .catch((e) => console.log('  (', e.message, ')'));
const told = await q(`SELECT user_id, type FROM notifications WHERE type = 'task_assigned' ORDER BY user_id`);
ok(told.length === 2 && told.every((n) => [MARTA, LEO].includes(n.user_id)), `235: Marta and Leo are told (${JSON.stringify(told)})`);
await db.exec(`UPDATE rehearsal_tasks SET assignee_ids = '{${MARTA},${LEO}}' WHERE id = '${TASK}'`).catch(() => {});
await db.exec(`UPDATE rehearsal_tasks SET assignee_ids = '{${MARTA},${LEO},${ADMIN}}' WHERE id = '${TASK}'`).catch(() => {});
const told2 = await q(`SELECT user_id FROM notifications WHERE type = 'task_assigned'`);
ok(told2.length === 2, `235: a save with the same people tells nobody again, and not the admin who assigns themselves (${told2.length})`);
await as(LEO);
const leoAssign = await tryRpc(`UPDATE rehearsal_tasks SET assignee_ids = '{${LEO}}' WHERE id = '${TASK}' RETURNING id`);
ok(!!leoAssign.error, '235: a member cannot change who does a task');
const leoDone = await tryRpc(`UPDATE rehearsal_tasks SET is_completed = true WHERE id = '${TASK}' RETURNING id`);
ok(!leoDone.error, '235: a member can still mark it done');

if (fails) { console.log(`\n${fails} FAIL`); process.exit(1); }
console.log('\nall ok');
