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
// A sub with no account is emailed only the invitation, through 292's one gate
// (b45-H2-GATE.md): 291 keeps no queue, caps or dispatch of its own, so it
// is not a way to send mail to someone who never answered.
//
// PGlite with the real 086/088 deputy functions, 233's reply, 178's open, 253,
// 270 and 292, then the migration under test (the 291 file, or /dev/null to
// see the cases fail).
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
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid, role text, is_active boolean DEFAULT true, instrument text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, title text, event_type text,
  status text DEFAULT 'confirmed', event_date date, date date, start_time time, time time, end_time time, load_in_time time, soundcheck_time time,
  venue_name text, venue text, venue_city text, venue_address text, setlist_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb,
  currency text, quote_id uuid, updated_at timestamptz DEFAULT now());
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid, fee numeric, role text,
  status text DEFAULT 'pending', responded_at timestamptz);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int, set_number int);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text, instrument text, phone text, email text, user_id uuid);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  calendar_token text, gig_calendar_token text,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  deputy_id uuid REFERENCES public.band_deputies(id) ON DELETE SET NULL,
  deputy_name text NOT NULL, replaces_user_id uuid, role text, fee_offered numeric, currency text, status text NOT NULL DEFAULT 'pending',
  reply_note text, answer_snapshot jsonb, responded_at timestamptz, closed_reason text, created_by uuid,
  created_at timestamptz DEFAULT clock_timestamp(), updated_at timestamptz DEFAULT now());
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
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND public.bw_is_band_admin(e.band_id)); $f$;
CREATE FUNCTION public.bw_event_deputy_hidden(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id AND quote_id IS NOT NULL); $f$;
-- 117's deadline and 195's "may read this poll" (the real one in part 2).
CREATE FUNCTION public.bw_poll_voting_open(p_poll_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT true; $f$;
CREATE FUNCTION public.bw_can_see_rehearsal_poll(p_poll_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM rehearsal_polls p WHERE p.id = p_poll_id AND public.bw_is_band_member(p.band_id)); $f$;
CREATE FUNCTION public.bw_deputy_event_snapshot(p_event_id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $f$ SELECT '{}'::jsonb; $f$;
CREATE FUNCTION public.bw_display_name(p_user_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT full_name FROM public.profiles WHERE id = p_user_id; $f$;
CREATE TABLE public.account_deletions_pending (user_id uuid, committed_at timestamptz);
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('closed', r.status = 'cancelled', 'status', r.status, 'changes', '[]'::jsonb, 'fee', r.fee_offered)
    FROM public.deputy_requests r WHERE r.token = p_token; $f$;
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
// What 291's re-created sub's page reads.
for (const n of ['bw_event_status_cancelled', 'bw_event_date_deleted', 'bw_deputy_frozen_gig']) await db.exec(fnFrom('182_calendar_link_tokens.sql', n));
await db.exec(readFileSync(`${REPO}/supabase/migrations/253_subs_first_yes_booked.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/270_deleted_sub_frees_spot.sql`, 'utf8'));
await db.exec(`CREATE SCHEMA cron;
CREATE TABLE cron.job (jobid serial, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $f$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid::bigint $f$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = n; SELECT true $f$;`);

await db.exec(`
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Line'), ('${OTHER_BAND}', 'Jersey Shore Brass');
INSERT INTO profiles VALUES ('${ADMIN}', 'Ana Ortiz', 'en'), ('${MARTA}', 'Marta Diaz', 'en'), ('${LEO}', 'Leo Park', 'en'), ('${USER_NINA}', 'Nina Alvarez', 'it'), ('${OUTSIDER}', 'Olly', 'en');
INSERT INTO band_members (band_id, user_id, role) VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${LEO}', 'member');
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
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered) VALUES
  ('${BAND}', '${GIG}', '${NINA}', 'Nina Alvarez', '${MARTA}', 'Keys', 300),
  ('${BAND}', '${GIG}', '${SAM}', 'Sam Okafor', '${LEO}', 'Bass', 250),
  ('${BAND}', '${GIG}', '${KIM}', 'Kim Park', null, 'Drums', 200);
INSERT INTO songs VALUES ('${id(30)}', '${BAND}', 'Superstition', 'Stevie Wonder', 'Eb', 100), ('${id(31)}', '${BAND}', 'Valerie', 'Amy Winehouse', 'Eb', 120);
INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${SETLIST}', '${id(30)}', 0, 1), ('${SETLIST}', '${id(31)}', 1, 1);
`);

const MIG_292 = readdirSync(`${REPO}/supabase/migrations`).find((f) => f.startsWith('292_'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/${MIG_292}`, 'utf8'));
// The subs' own yes, the way they give it (the only writer of responded_at).
const yes = async (event, deputy) => {
  const [r] = (await db.query(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [event, deputy])).rows;
  await db.query(`SELECT bw_deputy_request_reply($1, 'available', null)`, [r.token]);
};
await yes(GIG, NINA);
await yes(GIG, SAM);

const migSql = readFileSync(MIG, 'utf8');
try {
  await db.exec(migSql);
  if (migSql.trim()) await db.exec(migSql); // safe to run more than once
} catch (e) {
  console.log('ERROR applying migration:', e.message);
  process.exit(2);
}
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications; DELETE FROM sub_email_outbox;`);
const col = async (table, column) => (await q(`SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`, [table, column])).length === 1;
const fn = async (name) => (await q(`SELECT 1 FROM pg_proc WHERE proname = $1`, [name])).length > 0;
const tryRpc = async (sql, args = []) => { try { return { rows: await q(sql, args) }; } catch (e) { return { error: e }; } };
// What 291 sends: the outbox rows it reserved (and each one's dispatch).
const emails = async () => q(`SELECT o.kind, o.request_id, o.email, o.payload AS data FROM test_emails t
  JOIN sub_email_outbox o ON o.id = (t.data ->> 'outboxId')::uuid WHERE t.type = 'sub_rehearsal' ORDER BY t.at`);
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
const samGigReq = (await q(`SELECT id FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [GIG, SAM]))[0].id;
ok(mail.length === 1 && mail[0].email === 'sam@example.com' && mail[0].kind === 'rehearsal' && mail[0].request_id === samGigReq
  && mail[0].data?.for_title === 'Rooftop Session' && /^[0-9a-f-]{36}$/.test(mail[0].data?.rehearsal_request_id ?? '') && !('token' in mail[0].data),
  `191: Sam (no account) gets the invite from 292's outbox, asked for the gig's request, with the rehearsal request the sender reads the link from (${JSON.stringify(mail)})`);
ok((await q(`SELECT to_regclass('public.deputy_request_emails') AS t`))[0].t === null, '291 keeps no email table of its own');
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
// Audit of the release, S2: a rehearsal of another band pointed at this set list (its id once seen) shows none of its songs.
await db.exec(`INSERT INTO events (id, band_id, title, event_type, event_date, date, setlist_id) VALUES ('${id(45)}', '${OTHER_BAND}', 'Reh', 'rehearsal', '2027-01-20', '2027-01-20', '${SETLIST}');
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, token) VALUES ('${OTHER_BAND}', '${id(45)}', '${OTHER_SUB}', 'Someone', 'available', '${'5'.repeat(64)}')`);
const elsewhere = (await tryRpc(`SELECT public.bw_deputy_request_rehearsal($1) AS v`, ['5'.repeat(64)])).rows?.[0]?.v;
ok(elsewhere?.songs?.length === 0, `S2: another band's rehearsal on this set list shows none of its songs (${JSON.stringify(elsewhere?.songs)})`);
await db.exec(`DELETE FROM events WHERE id = '${id(45)}'`);

// 284 · changes reach the subs on BandWith; change emails are 298's, not 291's.
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
await db.exec(`UPDATE events SET start_time = '20:00' WHERE id = '${REH}'`);
nina = await toNina();
ok(nina.length === 1 && nina[0].type === 'deputy_gig_changed' && nina[0].data?.kind === 'changed',
  `284: moved → Nina (asked, not answered yet) gets a push (${JSON.stringify(nina.map((n) => n.data?.kind))})`);
ok((await emails()).length === 0, '284: a move is 298’s email, not 291’s');
await db.exec(`DELETE FROM notifications;`);
await db.exec(`UPDATE events SET venue_name = 'Spin Studios', venue_city = 'Brooklyn' WHERE id = '${REH}'`);
ok((await toNina()).length === 1, '284: place changed → push');
await db.exec(`DELETE FROM notifications;`);
await db.exec(`UPDATE events SET setlist_id = '${SETLIST2}' WHERE id = '${REH}'`);
nina = await toNina();
ok(nina.some((n) => n.data?.kind === 'setlist'), `284: new setlist → push (${JSON.stringify(nina.map((n) => n.data?.kind))})`);
// A repeating rehearsal: one date skipped.
await db.exec(`UPDATE events SET is_recurring = true, recurrence_rule = '{"frequency":"weekly","interval":1}' WHERE id = '${REH}'`);
await db.exec(`DELETE FROM notifications; DELETE FROM sub_email_outbox;`);
await db.exec(`UPDATE events SET recurrence_rule = '{"frequency":"weekly","interval":1,"skip_dates":["2027-01-19"]}' WHERE id = '${REH}'`);
nina = await toNina();
ok(nina.some((n) => n.data?.kind === 'skipped'), '284: one date skipped → push');

// 284 · a date off, moved or back on. 291 emails none of it (298 does). The
// admin writes to a sub with no account only when no email waits and what the
// sub last heard is not the new state.
const rule = (days) => `'{"frequency":"weekly","interval":1,"skip_dates":${JSON.stringify(days)}}'`;
const skips = (days) => db.exec(`UPDATE events SET recurrence_rule = ${rule(days)} WHERE id = '${REH}'`);
// 195's own steps: a date put back, and "only this date" moved.
const restore = (days = []) => db.exec(`SET bw.restore_skip = 'on'; UPDATE events SET recurrence_rule = ${rule(days)} WHERE id = '${REH}'; SET bw.restore_skip = '';`);
const move = (days, to) => db.exec(`SET bw.skip_moved_to = '${to}'; ${`UPDATE events SET recurrence_rule = ${rule(days)} WHERE id = '${REH}'`}; SET bw.skip_moved_to = '';`);
const pushes = async (kind) => (await toNina()).filter((n) => n.data?.kind === kind);
const toTell = async (day) => (await tryRpc(`SELECT public.bw_rehearsal_date_to_tell($1, $2::date) AS v`, [REH, day])).rows?.[0]?.v ?? null;
const listed = async (day) => (await toTell(day))?.map((x) => `${x.name}:${x.off ? 'off' : 'on'}`).join() ?? null;
const samReq = (await q(`SELECT id FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2`, [REH, SAM]))[0].id;
// A 'changed' email naming the date, queued the way 298 does it.
const email298 = async (day, k) => (await q(`SELECT public.bw_sub_email_gate($1, 'changed', NULL, $2::date, now() + interval '2 minutes', '{}',
  jsonb_build_object('date', $2::text, 'dates', jsonb_build_object($2::text, jsonb_build_object('k', $3::text)))) AS r`, [samReq, day, k]))[0].r;
const sent = (id) => db.exec(`UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE id = '${id}';
  UPDATE sub_email_outbox SET sent_at = now() WHERE id = '${id}'`);
const dropped = (id) => db.exec(`UPDATE sub_email_outbox SET replaced_at = now() WHERE id = '${id}'`);
const own = async () => (await q(`SELECT count(*)::int AS n FROM sub_email_outbox`))[0].n;
// Each story starts with every date on, nothing heard and nothing queued.
const fresh = async () => {
  await restore();
  await db.exec(`DELETE FROM test_emails; DELETE FROM notifications; DELETE FROM sub_email_outbox;`);
  await db.exec(`DO $$ BEGIN IF to_regclass('public.rehearsal_sub_dates') IS NOT NULL THEN DELETE FROM public.rehearsal_sub_dates; END IF; END $$;`);
};
const words = (await tryRpc(`SELECT array_agg(public.bw_sub_rehearsal_text(k || '.title', l, '{"day":"D"}') || '|' || public.bw_sub_rehearsal_text(k || '.body', l, '{"band":"B","title":"T","to":"X"}')) AS v
  FROM unnest(ARRAY['en','it','es','fr','de','pt']) l CROSS JOIN unnest(ARRAY['restored','date_moved']) k`)).rows?.[0]?.v ?? [];
ok(words.length === 12 && words.every((t) => t && /D/.test(t) && /B · T/.test(t) && !/\{/.test(t)) && new Set(words).size === 12,
  `284: "back on" and "moved" are written in 6 languages (${JSON.stringify(words)})`);

await fresh();
await skips(['2027-02-02']);
let list = await toTell('2027-02-02');
ok((await own()) === 0, `284: 291 queues no email for a skipped date (${await own()})`);
ok(list?.length === 1 && list[0].name === 'Sam Okafor' && list[0].off === true && list[0].deputy_id === SAM && !!list[0].token && list[0].request_id === samReq,
  `284: no email waiting → the admin is offered the message for Sam (${JSON.stringify(list?.map((x) => x.name))})`);
await restore();
ok((await own()) === 0 && (await listed('2027-02-02')) === 'Sam Okafor:on' && (await pushes('restored')).length === 1,
  `284: put back after the admin was offered it → offered "on again"; Nina by push (${await listed('2027-02-02')})`);
ok((await pushes('restored'))[0]?.title === 'La prova mar 2 feb si fa' && (await pushes('restored'))[0]?.body === 'The Hudson Line · Rehearsal: è di nuovo in programma.',
  `284: the push is in Nina's language (${JSON.stringify((await pushes('restored')).map((n) => [n.title, n.body]))})`);

await fresh();
let w = await email298('2027-02-09', 'off');
await skips(['2027-02-09']);
ok((await listed('2027-02-09')) === '', `284: 298's email waiting with this date → nobody for the admin (${await listed('2027-02-09')})`);
ok((await own()) === 1, '284: and 291 adds no email of its own');
// Put back within two minutes: 298 drops the waiting row.
await dropped(w.id);
await restore();
ok((await listed('2027-02-09')) === '' && (await pushes('restored')).length === 1, `284: skip then put back before the email left → no email, no sheet (${await listed('2027-02-09')})`);

await fresh();
await email298('2027-03-02', 'off');
await skips(['2027-02-16']);
ok((await listed('2027-02-16')) === 'Sam Okafor:off', `284: a waiting email about another date does not count (${await listed('2027-02-16')})`);

await fresh();
w = await email298('2027-02-23', 'off');
await skips(['2027-02-23']);
await sent(w.id);
w = await email298('2027-02-23', 'back');
await restore();
ok((await listed('2027-02-23')) === '', `284: put back after the "off" email left, "back on" waiting → no sheet (${await listed('2027-02-23')})`);
await dropped(w.id);
await skips(['2027-02-23']);
ok((await listed('2027-02-23')) === '', `284: and skipped again within two minutes → they know it is off: no sheet (${await listed('2027-02-23')})`);
await restore();
ok((await listed('2027-02-23')) === 'Sam Okafor:on', `284: "off" email sent, put back and no email waiting → the sheet says on again (${await listed('2027-02-23')})`);

// 292's caps refuse both, and do not write the same refusal twice.
await fresh();
await db.exec(`INSERT INTO sub_email_outbox (request_id, kind, email, address_key, sent_at, answered) SELECT '${samReq}', 'changed', 'sam@example.com', 'sam@example.com', now(), true FROM generate_series(1, 3)`);
ok((await email298('2027-03-02', 'off')).reason === 'cap', '284: (292 refuses 298’s email)');
await skips(['2027-03-02']);
ok((await listed('2027-03-02')) === 'Sam Okafor:off', `284: a refusal → the sheet offers the message (${await listed('2027-03-02')})`);
await email298('2027-03-02', 'back');
await restore();
ok((await listed('2027-03-02')) === 'Sam Okafor:on', `284: put back, refused again → offered "on again" (${await listed('2027-03-02')})`);
await email298('2027-03-02', 'off');
await skips(['2027-03-02']);
ok((await q(`SELECT count(*)::int AS n FROM sub_email_outbox WHERE reason = 'cap'`))[0].n === 1 && (await listed('2027-03-02')) === 'Sam Okafor:off',
  `284: skipped again within 10 minutes, no second refusal row → the sheet still offers it (${await listed('2027-03-02')})`);

// A moved date says where it went.
const ONE = id(60);
await db.exec(`INSERT INTO events (id, band_id, title, event_type, event_date, date, start_time, end_time, venue_name, venue_city)
  VALUES ('${ONE}', '${BAND}', 'Rehearsal', 'rehearsal', '2027-03-11', '2027-03-11', '18:30', '20:30', 'Pier Sound', 'Hoboken')`);
await fresh();
await move(['2027-03-09'], ONE);
let movedPush = await pushes('date_moved');
ok(movedPush.length === 1 && movedPush[0].title === 'La prova mar 9 mar è spostata' && movedPush[0].body === 'The Hudson Line · Rehearsal: ora gio 11 mar · 18:30 · Pier Sound, Hoboken.' && (await pushes('skipped')).length === 0,
  `284: "only this date" moved → the push says where (${JSON.stringify(movedPush.map((n) => [n.title, n.body]))})`);
list = await toTell('2027-03-09');
ok(list?.[0]?.off === true && JSON.stringify(list[0].moved_to) === JSON.stringify({ day: '2027-03-11', time: '18:30', place: 'Pier Sound, Hoboken' }),
  `284: and the admin's list carries it (${JSON.stringify(list?.[0]?.moved_to)})`);
await db.exec(`UPDATE events SET venue_name = e.venue_name, venue_city = e.venue_city FROM events e WHERE events.id = '${ONE}' AND e.id = '${REH}'`);
await fresh();
await move(['2027-03-16'], ONE);
movedPush = await pushes('date_moved');
ok(movedPush[0]?.body === 'The Hudson Line · Rehearsal: ora gio 11 mar · 18:30.' && !('place' in ((await toTell('2027-03-16'))?.[0]?.moved_to ?? { place: 1 })),
  `284: same place → the place is not said (${movedPush[0]?.body})`);

// What 298 queues nothing for, 291 offers nothing for.
await fresh();
await skips(['2020-01-07']);
ok((await toNina()).length === 0 && (await listed('2020-01-07')) === '', `284: a date already gone by: tell nobody (${(await toNina()).length})`);
await restore();
ok((await toNina()).length === 0 && (await listed('2020-01-07')) === '', '284: nor when it is put back');
for (const status of ['completed', 'draft', 'cancelled']) {
  await fresh();
  await db.exec(`UPDATE events SET status = '${status}' WHERE id = '${REH}'`);
  await db.exec(`DELETE FROM notifications;`);
  await skips(['2027-04-06']);
  ok((await toNina()).length === 0 && (await listed('2027-04-06')) === '', `284: a ${status} rehearsal: no date message (${await listed('2027-04-06')})`);
  await db.exec(`UPDATE events SET status = 'confirmed', recurrence_rule = ${rule([])} WHERE id = '${REH}'`);
}
await fresh();
await db.exec(`UPDATE events SET event_date = '2027-01-13', date = '2027-01-13', recurrence_rule = ${rule(['2027-04-14'])} WHERE id = '${REH}'`);
ok((await pushes('skipped')).length === 0 && (await listed('2027-04-14')) === '', `284: a save that moves the series' own date is not a date off (${await listed('2027-04-14')})`);
await db.exec(`UPDATE events SET event_date = '2027-01-12', date = '2027-01-12' WHERE id = '${REH}'`);
await fresh();
await skips(['2027-04-20']);
await db.exec(`DELETE FROM notifications; UPDATE events SET is_recurring = false, recurrence_rule = null WHERE id = '${REH}'`);
ok((await pushes('restored')).length === 0, '284: a rehearsal that stops repeating puts no date back');
await db.exec(`UPDATE events SET is_recurring = true WHERE id = '${REH}'`);

// Nothing heard = the date is on: a sub asked after the skip is not told "on again".
await fresh();
await skips(['2027-05-04']);
const NOA = id(50);
await db.exec(`INSERT INTO band_deputies (id, band_id, name, instrument, phone) VALUES ('${NOA}', '${BAND}', 'Noa Brooks', 'Drums', '555-0134');
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, role, status) VALUES ('${BAND}', '${REH}', '${NOA}', 'Noa Brooks', 'Drums', 'available');`);
await restore();
ok((await listed('2027-05-04')) === 'Sam Okafor:on', `284: Noa was never told it was off (${await listed('2027-05-04')})`);
await as(MARTA);
ok(!!(await tryRpc(`SELECT public.bw_rehearsal_date_to_tell($1, '2027-05-04') AS v`, [REH])).error, '284: admins only (the list has reply links)');
await as(ADMIN);
ok((await q(`SELECT has_function_privilege('anon', oid, 'EXECUTE') AS a FROM pg_proc WHERE proname = 'bw_rehearsal_date_to_tell'`)).every((r) => !r.a), '284: not for anon');
await db.exec(`DELETE FROM deputy_requests WHERE deputy_id = '${NOA}'; DELETE FROM band_deputies WHERE id = '${NOA}';`);
await fresh();
await db.exec(`UPDATE events SET is_recurring = true, recurrence_rule = '{"frequency":"weekly","interval":1}' WHERE id = '${REH}'; DELETE FROM events WHERE id = '${ONE}';`);
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications; DELETE FROM sub_email_outbox;`);

// A queued rehearsal email to Sam, sent or waiting (a poll waits two minutes).
const queued = async () => q(`SELECT kind, request_id, dedupe, payload, reason, send_after > now() + interval '1 minute' AS waits
  FROM sub_email_outbox WHERE lower(email) = 'sam@example.com' AND payload ->> 'what' IS NOT NULL AND replaced_at IS NULL ORDER BY created_at`);
// An "off" email already on its way (claimed by the sender, or waiting for its
// retry) when the date changes again: the sub will read it.
const claimed = (id) => db.exec(`UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE id = '${id}'`);
const delivered = (id) => db.exec(`UPDATE sub_email_outbox SET sent_at = now() WHERE id = '${id}'`);
// 298's "back on" row refused (a cap, say): no waiting row, only its reason.
const refused = (day, k) => db.exec(`INSERT INTO sub_email_outbox (request_id, kind, reason, payload) VALUES ('${samReq}', 'changed', 'cap',
  jsonb_build_object('gigs', jsonb_build_array(jsonb_build_object('request_id', '${samReq}', 'dates', jsonb_build_object('${day}', jsonb_build_object('k', '${k}'))))))`);

await fresh();
w = await email298('2027-02-23', 'off');
await skips(['2027-02-23']);
await claimed(w.id);
await refused('2027-02-23', 'back');
await restore();
ok((await listed('2027-02-23')) === 'Sam Okafor:on', `284: "off" on its way, put back, "back on" refused → the sheet says on again (${await listed('2027-02-23')})`);
await delivered(w.id);
ok((await listed('2027-02-23')) === 'Sam Okafor:on', `284: and it stays so once "off" lands (${await listed('2027-02-23')})`);
await skips(['2027-02-23']);
ok((await listed('2027-02-23')) === 'Sam Okafor:off', `284: told "on again" by hand, then off again → offered again (${await listed('2027-02-23')})`);

await fresh();
w = await email298('2027-02-23', 'off');
await skips(['2027-02-23']);
// The send failed: released, to be tried again.
await db.exec(`UPDATE sub_email_outbox SET attempts = 1, claimed_at = NULL, next_try_at = now() + interval '2 minutes' WHERE id = '${w.id}'`);
await restore();
ok((await listed('2027-02-23')) === 'Sam Okafor:on', `284: "off" waiting for its retry counts as on its way (${await listed('2027-02-23')})`);

await fresh();
w = await email298('2027-02-23', 'off');
await skips(['2027-02-23']);
// Five failed sends: it will never leave.
await db.exec(`UPDATE sub_email_outbox SET attempts = 5, claimed_at = NULL WHERE id = '${w.id}'`);
await restore();
ok((await listed('2027-02-23')) === '', `284: an "off" email given up on is not counted (${await listed('2027-02-23')})`);

await fresh();
w = await email298('2027-02-23', 'off');
await skips(['2027-02-23']);
await sent(w.id);
w = await email298('2027-02-23', 'back');
await restore();
await claimed(w.id);
await skips(['2027-02-23']);
ok((await listed('2027-02-23')) === 'Sam Okafor:off', `284: "back on" on its way, off again and not emailed → the sheet says off (${await listed('2027-02-23')})`);

let rows;

// 285 · a poll for the gig's rehearsal asks its subs too.
await db.exec(`DELETE FROM test_emails; DELETE FROM notifications;`);
ok(await col('rehearsal_polls', 'for_event_id'), '285: rehearsal_polls.for_event_id links a poll to its gig');
await db.exec(`INSERT INTO rehearsal_polls (id, band_id, created_by, title, status) VALUES ('${POLL}', '${BAND}', '${ADMIN}', 'When can you play?', 'proposed');
INSERT INTO rehearsal_poll_options (id, poll_id, proposed_date, start_time) VALUES ('${OPT1}', '${POLL}', '2027-01-12', '19:00'), ('${OPT2}', '${POLL}', '2027-01-13', '19:00'), ('${OPT3}', '${POLL}', '2027-01-14', '19:00');`);
await db.exec(`UPDATE rehearsal_polls SET for_event_id = '${GIG}', status = 'polling' WHERE id = '${POLL}'`).catch((e) => console.log('  (', e.message, ')'));
nina = await toNina();
mail = await emails();
ok(nina.some((n) => n.data?.kind === 'poll'), `285: poll opened → Nina push (${JSON.stringify([nina.map((n) => n.data?.kind), mail.length])})`);
rows = await queued();
ok(rows.length === 1 && rows[0].payload.what === 'poll' && rows[0].payload.poll_id === POLL && rows[0].request_id === samGigReq && rows[0].reason === null && rows[0].waits
  && !('token' in rows[0].payload),
  `285: and Sam (no account) an email with their gig link, once the dates are in (${JSON.stringify(rows)})`);
await db.exec(`UPDATE rehearsal_polls SET status = 'proposed' WHERE id = '${POLL}'; UPDATE rehearsal_polls SET status = 'polling' WHERE id = '${POLL}'`);
ok((await queued()).length === 1, '285: the same poll opened again is one email');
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
// Audit of the release, S1: who runs another band moves a task of theirs into this band's gig, with people on it.
await db.exec(`INSERT INTO band_members (band_id, user_id, role) VALUES ('${OTHER_BAND}', '${LEO}', 'admin');
INSERT INTO events (id, band_id, title, event_type, event_date, date) VALUES ('${id(46)}', '${OTHER_BAND}', 'Reh', 'rehearsal', '2027-01-20', '2027-01-20');
INSERT INTO rehearsal_tasks (id, event_id, title) VALUES ('${id(47)}', '${id(46)}', 'Own task'); DELETE FROM notifications;`);
const leoMoves = await tryRpc(`UPDATE rehearsal_tasks SET event_id = '${GIG}', assignee_ids = '{${MARTA}}', required = true WHERE id = '${id(47)}' RETURNING id`);
ok(!!leoMoves.error && (await q(`SELECT 1 FROM notifications WHERE type = 'task_assigned'`)).length === 0,
  `S1: a member cannot bring in a task with people on it from a band they run, and nobody is told (${leoMoves.error ?? 'accepted'})`);
const leoOwn = await tryRpc(`UPDATE rehearsal_tasks SET assignee_ids = '{${LEO}}', required = true WHERE id = '${id(47)}' RETURNING id`);
ok(!leoOwn.error, 'S1: in the band they run it still works');
await db.exec(`DELETE FROM events WHERE id = '${id(46)}'; DELETE FROM band_members WHERE band_id = '${OTHER_BAND}' AND user_id = '${LEO}'`);

// The relay is closed (release blocker): a sub who never answered gets nothing,
// whatever the admin does, and the caps outlive the band.
await as(ADMIN);
const invite = async (event, deputy) => (await q(`SELECT public.bw_rehearsal_invite_subs($1, $2::uuid[]) AS v`, [event, `{${deputy}}`]))[0].v[0]?.channel;
const newRehearsal = async (rid, gig, band = BAND) => {
  await db.exec(`INSERT INTO events (id, band_id, title, event_type, event_date, date) VALUES ('${rid}', '${band}', 'Extra', 'rehearsal', '2027-01-20', '2027-01-20')`);
  await db.exec(`UPDATE events SET for_event_id = '${gig}' WHERE id = '${rid}'`);
  return rid;
};
const [VIC, DEP_V] = [id(60), id(61)];
await db.exec(`INSERT INTO band_deputies (id, band_id, name, email) VALUES ('${VIC}', '${BAND}', 'Vic Stranger', 'vic@example.com');
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status) VALUES ('${BAND}', '${GIG}', '${VIC}', 'Vic Stranger', 'available');
DELETE FROM test_emails; DELETE FROM sub_email_outbox;`);
const never = await invite(await newRehearsal(id(70), GIG), VIC);
// A sub we can't email about a poll or a skipped date is never missed in silence: the admin's app reads why.
// (292 writes the same refusal once in 10 minutes, and the invite just had it: cleared first.)
await db.exec(`DELETE FROM sub_email_outbox`);
await db.exec(`INSERT INTO rehearsal_polls (id, band_id, created_by, title, status, for_event_id) VALUES ('${id(90)}', '${BAND}', '${ADMIN}', 'Another one', 'polling', '${GIG}')`);
const vicPoll = await q(`SELECT reason FROM sub_email_outbox WHERE deputy_id = $1 AND payload ->> 'what' = 'poll'`, [VIC]);
ok(vicPoll.length === 1 && vicPoll[0].reason === 'not_answered', `285: a sub not emailed leaves the reason for the admin (${JSON.stringify(vicPoll)})`);
await db.exec(`DELETE FROM sub_email_outbox`);
ok(never === 'link' && (await emails()).length === 0, `relay: "available" set by an admin is not an answer: nothing sent (${never})`);
const forged = await tryRpc(`UPDATE deputy_requests SET responded_at = now() WHERE deputy_id = $1 RETURNING id`, [VIC]);
ok(!!forged.error, 'relay: and the admin cannot write the answer');
await db.exec(`UPDATE band_deputies SET email = 'someone.else@example.com' WHERE id = '${SAM}'`);
const moved = await invite(await newRehearsal(id(71), GIG), SAM);
ok(moved === 'link' && (await emails()).length === 0, `relay: an address changed after the answer gets nothing (${moved})`);
await db.exec(`UPDATE band_deputies SET email = 'sam@example.com' WHERE id = '${SAM}'`);
const channels = [];
for (const n of [72, 73, 74, 75, 76]) channels.push(await invite(await newRehearsal(id(n), GIG), SAM));
ok(channels.filter((c) => c === 'email').length === 3 && (await emails()).length === 3,
  `relay: 3 an hour to one address, then "send them the link" (${channels.join()})`);
await db.exec(`DELETE FROM bands WHERE id = '${BAND}'`);
const kept = (await q(`SELECT count(*)::int AS n FROM sub_email_outbox WHERE lower(email) = 'sam@example.com'`))[0].n;
ok(kept >= 3, `relay: the count stays when the band is deleted (${kept})`);
// The same admin, a new band, the same address: still capped.
const [B3, G3, D3] = [id(80), id(81), id(82)];
await db.exec(`INSERT INTO bands VALUES ('${B3}', 'Second Try'); INSERT INTO band_members (band_id, user_id, role) VALUES ('${B3}', '${ADMIN}', 'admin');
INSERT INTO events (id, band_id, title, event_type, event_date, date) VALUES ('${G3}', '${B3}', 'New gig', 'gig', '2027-03-01', '2027-03-01');
INSERT INTO band_deputies (id, band_id, name, email) VALUES ('${D3}', '${B3}', 'Sam', 'Sam+again@Example.com');
INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name) VALUES ('${B3}', '${G3}', '${D3}', 'Sam');`);
await yes(G3, D3);
await db.exec(`DELETE FROM test_emails;`);
const again = await invite(await newRehearsal(id(83), G3, B3), D3);
ok(again === 'link' && (await emails()).length === 0, `relay: a new band does not reset the caps (${again})`);

// ── Part 2 · the whole stack ────────────────────────────────────────────────
// The same migration with the real notice code around it, applied in the
// release order 292, 291, 298, 301, 290: what a sub with an account (Nina) and
// one without (Sam) actually get, counted (pushes, and emails that leave).
console.log('\n── with 292, 291, 298, 301, 290 ──');
{
const db = new PGlite();
const [BAND, EMMA, LEO, MARTA, JONAH, NINA_U, NINA_D, SAM_D, OLLIE_U, OLLIE_D, KIM_U, KIM_D, BOB, CARA] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 22, 23].map(id);
const fnFrom = (file, name) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const start = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`${name} not found in ${file}`);
  const at = sql.slice(start).match(/\bAS\s+(\$[A-Za-z_]*\$)/);
  const open = start + at.index + at[0].length;
  return sql.slice(start, sql.indexOf(`${at[1]};`, open) + at[1].length + 1);
};
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text, notification_preferences jsonb);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, time_zone text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, load_in_time time, soundcheck_time time,
  venue text, venue_name text, venue_address text, venue_city text, notes text, created_by uuid,
  quote_id uuid, series_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb, parent_event_id uuid, setlist_id uuid, currency text, updated_at timestamptz DEFAULT now());
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, status varchar(20) DEFAULT 'pending', responded_at timestamptz, UNIQUE (event_id, user_id));
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text,
  data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, priority varchar(20) DEFAULT 'normal',
  primary_action varchar(50), secondary_action varchar(50), reference_id uuid, reference_type varchar(50),
  created_at timestamptz DEFAULT now());
CREATE TABLE public.gig_series_bulk_marks (txid bigint, series_id uuid, PRIMARY KEY (txid, series_id));
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, band_id uuid, announced_at timestamptz, released_at timestamptz,
  release_reason text, confirmed_once_at timestamptz);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, converted_to_event_id uuid, status text);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text, email text, user_id uuid, instrument text, phone text);
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  deputy_id uuid REFERENCES public.band_deputies(id) ON DELETE SET NULL, deputy_name text, replaces_user_id uuid, role text, fee_offered numeric, currency text, answer_snapshot jsonb, status text NOT NULL DEFAULT 'pending',
  reply_note text, created_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), closed_reason text, responded_at timestamptz);
CREATE TABLE public.setlists (id uuid PRIMARY KEY, band_id uuid, name text);
CREATE TABLE public.songs (id uuid PRIMARY KEY, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (setlist_id uuid, song_id uuid, position int, set_number int);
-- 182's sub view, cut to what 253's extras reader reads: the status, open.
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb LANGUAGE sql STABLE AS $f$
  SELECT jsonb_build_object('status', status, 'closed', status = 'cancelled') FROM public.deputy_requests WHERE token = p_token $f$;

-- Stand-ins (073, 178's quote / hold helpers, 250).
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND coalesce(is_active, true)) $f$;
CREATE FUNCTION public.bw_event_is_quote(p_status text, p_type text, p_quote uuid) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
  SELECT p_quote IS NOT NULL AND lower(coalesce(p_status, '')) NOT IN ('confirmed', 'completed') $f$;
CREATE FUNCTION public.bw_date_hold_sync(uuid, boolean) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_date_hold_gone(uuid, uuid, date, time, time, text, text) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_quote_private_period(uuid, uuid, boolean, boolean DEFAULT false) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_quote_chat_prune(uuid) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_quote_event_confirmed(uuid) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
-- 182's next date, for a weekly rule only (what these cases use).

CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions;
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://x.supabase.co'), ('bw_push_dispatch_secret', 's');
CREATE TABLE public.test_pushes (n serial, body jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $f$
  INSERT INTO public.test_pushes(body) VALUES (body) RETURNING 1::bigint $f$;
CREATE TABLE public.rehearsal_tasks (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  title text NOT NULL, assigned_to uuid, is_completed boolean DEFAULT false);
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, created_by uuid, title text, status text, created_at timestamptz default now());
CREATE TABLE public.rehearsal_poll_options (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), poll_id uuid REFERENCES public.rehearsal_polls(id) ON DELETE CASCADE, proposed_date date, start_time text, end_time text);
CREATE TABLE public.rehearsal_poll_votes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), poll_id uuid REFERENCES public.rehearsal_polls(id) ON DELETE CASCADE, option_id uuid, user_id uuid);
CREATE TABLE public.band_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, name text, ref text, uploaded_by uuid, created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM events e JOIN band_members m ON m.band_id = e.band_id WHERE e.id = p_event_id AND m.user_id = p_user_id AND m.role = 'admin') $f$;
CREATE FUNCTION public.bw_display_name(p_user_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT full_name FROM public.profiles WHERE id = p_user_id $f$;
`);

await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
for (const n of ['bw_calendar_monthly_date','bw_calendar_next_occurrence','bw_calendar_is_occurrence']) await db.exec(fnFrom('182_calendar_link_tokens.sql', n));
await db.exec(fnFrom('089_server_notifications_i18n.sql', 'bw_deputy_text'));
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_trg_deputy_notification_text'));
await db.exec(`CREATE TRIGGER bw_notifications_deputy_text BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN (NEW.type IN ('deputy_request', 'deputy_gig_changed', 'deputy_joined', 'deputy_reply')) EXECUTE FUNCTION public.bw_trg_deputy_notification_text();`);
for (const n of ['bw_setlist_text','bw_setlist_summary','bw_notify_setlist_saved']) await db.exec(fnFrom('107_setlist_saved_summary_push.sql', n));
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_trg_dispatch_push'));
await db.exec(`CREATE TRIGGER bw_notifications_dispatch_push AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_dispatch_push();`);
await db.exec(fnFrom('216_plans_bandleader_band_tz.sql', 'bw_is_time_zone'));
await db.exec(fnFrom('216_plans_bandleader_band_tz.sql', 'bw_band_time_zone'));
await db.exec(fnFrom('250_gig_residency.sql', 'bw_series_lang'));
await db.exec(fnFrom('250_gig_residency.sql', 'bw_series_date'));
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_event_status_cancelled')); // 290
await db.exec(fnFrom('046_server_notifications_and_push.sql', 'bw_notify'));
await db.exec(fnFrom('046_server_notifications_and_push.sql', 'bw_active_band_member_ids'));
await db.exec(fnFrom('175_security_audit_access.sql', 'bw_event_recipient_ids'));
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_event_quote_private'));
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_event_deputy_hidden'));
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_trg_event_changed'));
await db.exec(`
CREATE TRIGGER bw_event_changed_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_changed();
CREATE TRIGGER bw_event_deleted_notify BEFORE DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_changed();`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/258_date_change_reask.sql`, 'utf8'));
// 259's two re-ask functions ("today" where the band is), the live ones since 12-19.
await db.exec(fnFrom('259_band_today_former_members.sql', 'bw_trg_event_reask'));
await db.exec(fnFrom('259_band_today_former_members.sql', 'bw_trg_event_reask_moved'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_deputy_notify'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_trg_deputy_gig_changed'));
await db.exec(fnFrom('253_subs_first_yes_booked.sql', 'bw_deputy_request_extras'));
await db.exec(`
CREATE TRIGGER bw_event_deputy_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();
CREATE TRIGGER bw_event_deputy_deleted_notify BEFORE DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();

INSERT INTO auth.users VALUES ('${EMMA}'), ('${LEO}'), ('${MARTA}'), ('${JONAH}'), ('${NINA_U}'), ('${OLLIE_U}'), ('${KIM_U}');
INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${EMMA}', 'Emma Admin', 'en'), ('${LEO}', 'Leo Drums', 'en'), ('${MARTA}', 'Marta Keys', 'it'),
  ('${JONAH}', 'Jonah Guitar', 'en'), ('${NINA_U}', 'Nina Sub', 'en'), ('${OLLIE_U}', 'Ollie Sub', 'en'), ('${KIM_U}', 'Kim Sub', 'en');
INSERT INTO bands VALUES ('${BAND}', 'Velvet Static');
INSERT INTO band_members VALUES ('${BAND}', '${EMMA}', 'admin', true), ('${BAND}', '${JONAH}', 'admin', true),
  ('${BAND}', '${LEO}', 'member', true), ('${BAND}', '${MARTA}', 'member', true);
INSERT INTO band_deputies (id, band_id, name, email, user_id) VALUES ('${NINA_D}', '${BAND}', 'Nina', 'nina@example.com', '${NINA_U}'),
  ('${SAM_D}', '${BAND}', 'Sam', 'sam@example.com', NULL), ('${OLLIE_D}', '${BAND}', 'Ollie', NULL, '${OLLIE_U}'),
  ('${KIM_D}', '${BAND}', 'Kim', NULL, '${KIM_U}');
`);

await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/before_292.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/292_lineup_spots.sql`, 'utf8'));

await db.exec(`
ALTER TABLE public.rehearsal_polls ADD COLUMN invited_user_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];
ALTER TABLE public.rehearsal_polls ADD COLUMN voting_deadline timestamptz;
CREATE FUNCTION public.bw_poll_voting_open(p_poll_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT coalesce(now() <= voting_deadline, true) FROM public.rehearsal_polls WHERE id = p_poll_id $f$;
`);
await db.exec(fnFrom('195_rehearsal_poll_privacy_publish.sql', 'bw_can_see_rehearsal_poll'));
// 270's two triggers (292 redefines the function behind the first one).
await db.exec(fnFrom('270_deleted_sub_frees_spot.sql', 'bw_trg_deputy_request_cancelled'));
await db.exec(`
CREATE TRIGGER bw_band_deputy_delete_free_spots BEFORE DELETE ON public.band_deputies
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_deleted_free_spots();
CREATE TRIGGER bw_deputy_request_cancelled_notify AFTER UPDATE OF status ON public.deputy_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_request_cancelled();`);
const read = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
await db.exec(migSql);
for (const n of ['298_every_change_told_once.sql', '301_reminders_polls_files_told.sql', '290_cancel_gig_quiet_archive.sql']) await db.exec(read(n));
await db.exec(`INSERT INTO auth.users VALUES ('${BOB}'),('${CARA}'); INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${BOB}','Bob','en'),('${CARA}','Cara','en');
INSERT INTO band_members VALUES ('${BAND}','${BOB}','member',true),('${BAND}','${CARA}','member',true);`);

// The setlist save path as live, nothing of it stubbed: 046's triggers on the
// setlist and its songs, 188's one-transaction save, then 107's summary.
await db.exec(`ALTER TABLE public.setlists ADD COLUMN song_count int DEFAULT 0, ADD COLUMN description text, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE public.songs ADD COLUMN band_id uuid DEFAULT '${BAND}';
ALTER TABLE public.setlist_songs ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ADD COLUMN notes text, ADD COLUMN vocal_parts jsonb;`);
await db.exec(fnFrom('046_server_notifications_and_push.sql', 'bw_notify_setlist'));
await db.exec(fnFrom('046_server_notifications_and_push.sql', 'bw_trg_setlist_changed'));
const setlistTriggers = read('046_server_notifications_and_push.sql').match(/CREATE TRIGGER bw_setlist_(songs_)?changed_notify[^;]+;/g);
if (setlistTriggers?.length !== 2) throw new Error('046 setlist triggers not found');
for (const sql of setlistTriggers) await db.exec(sql);
await db.exec(read('188_setlist_save_transaction.sql'));

const q = async (sql, params) => (await db.query(sql, params)).rows;
const as = async (uid, sql, params, gucs = {}) => {
  try {
    await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: uid, role: 'authenticated' })}', true);`);
    for (const [k, v] of Object.entries(gucs)) await db.query(`SELECT set_config($1, $2, true)`, [k, v]);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, code: e.code, rows: [] };
  }
};
const act = async (sql, p, gucs) => { const r = await as(JONAH, sql, p, gucs); if (r.error) console.log('  (', r.error, ')'); return r; };
const samSaid = (ev, status) => db.exec(`BEGIN; SELECT set_config('bw.deputy_reply', '1', true);
  UPDATE deputy_requests SET status = '${status}', responded_at = now(), answered_email = 'sam@example.com' WHERE event_id = '${ev}' AND deputy_id = '${SAM_D}'; COMMIT;`);
const age = (min) => db.exec(`UPDATE notifications SET created_at = created_at - interval '${min} minutes';
  UPDATE sub_email_outbox SET created_at = created_at - interval '${min} minutes', send_after = send_after - interval '${min} minutes', dispatched_at = dispatched_at - interval '${min} minutes', claimed_at = claimed_at - interval '${min} minutes', next_try_at = next_try_at - interval '${min} minutes', sent_at = sent_at - interval '${min} minutes';`);
const week = () => db.exec(`UPDATE sub_email_outbox SET created_at = created_at - interval '8 days', send_after = send_after - interval '8 days', sent_at = sent_at - interval '8 days'`);
let sent = [];
const deliver = async () => {
  for (const d of await q(`SELECT id FROM sub_email_outbox WHERE reason IS NULL AND replaced_at IS NULL AND sent_at IS NULL AND send_after <= now()`)) {
    const [c] = await q(`SELECT * FROM bw_sub_email_claim($1)`, [d.id]);
    if (c) { await q(`SELECT bw_sub_email_sent($1)`, [d.id]); sent.push(c); }
  }
};
const reset = async () => { sent = []; await db.exec(`DELETE FROM test_pushes; DELETE FROM notifications; DELETE FROM test_emails;`); };
/** Two minutes later: what reached each sub since the last reset. */
const heard = async () => {
  await age(3); await deliver();
  const push = async (u) => (await q(`SELECT body FROM test_pushes WHERE body ->> 'user_id' = $1 ORDER BY n`, [u])).map((x) => x.body);
  const out = { nina: await push(NINA_U), sam: sent };
  await reset();
  return out;
};
const told = (h) => `Nina ${h.nina.length} push ${JSON.stringify(h.nina.map((b) => b.title))}, Sam ${h.sam.length} email ${JSON.stringify(h.sam.map((m) => m.kind))}`;

const [LIST, LIST2] = [id(30), id(31)];
await db.exec(`INSERT INTO setlists VALUES ('${LIST}','${BAND}','Set A'),('${LIST2}','${BAND}','Set B');
INSERT INTO songs (id, title) VALUES ('${id(40)}','Valerie'),('${id(41)}','September'),('${id(42)}','Superstition'),('${id(43)}','Respect'),('${id(44)}','Crazy');`);
let seq = 100;
/** A gig with Nina and Sam booked, and its rehearsal with both asked. */
const story = async ({ recurring = false, ask = true, lineup = true } = {}) => {
  const gig = id(seq++), reh = id(seq++), list = id(seq++);
  await db.query(`INSERT INTO setlists VALUES ($1, $2, 'Set')`, [list, BAND]);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, venue_city, created_by) VALUES
   ($1,$2,'Rooftop Session','gig','confirmed','2099-01-22','20:00','23:00','The Roof','Brooklyn','${JONAH}')`, [gig, BAND]);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, venue_city, created_by, for_event_id, setlist_id, is_recurring, recurrence_rule) VALUES
   ($1,$2,'Rehearsal','rehearsal','confirmed','2099-01-06','19:00','21:00','Blackbox','Queens','${JONAH}',$3,$4,$5,$6)`, [reh, BAND, gig, list, recurring, recurring ? { frequency: 'weekly', interval: 1 } : null]);
  if (lineup) await db.query(`INSERT INTO event_members (event_id, user_id, status) SELECT $1, u, 'confirmed' FROM unnest(ARRAY['${JONAH}','${LEO}','${MARTA}','${BOB}','${CARA}']::uuid[]) u`, [reh]);
  else await db.query(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, '${JONAH}', 'confirmed')`, [reh]);
  await db.query(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, role, fee_offered, replaces_user_id, status, created_by) VALUES
   ($1,$2,'${NINA_D}','Nina','Keys',300,'${MARTA}','available','${JONAH}'),($1,$2,'${SAM_D}','Sam','Bass',250,'${LEO}','available','${JONAH}')`, [BAND, gig]);
  await samSaid(gig, 'available'); await week(); await reset();
  if (ask) {
    await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${NINA_D}','${SAM_D}']::uuid[]) AS v`, [reh]);
    await samSaid(reh, 'available'); await db.exec(`UPDATE deputy_requests SET status='available' WHERE event_id='${reh}' AND deputy_id='${NINA_D}'`);
    await age(3); await deliver(); await week(); await reset();
  }
  return { gig, reh, list };
};
const addSongs = (list, songs, from = 0) => db.exec(`INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ${songs.map((s, i) => `('${list}','${id(s)}',${from + i},1)`).join(',')}`);
const summary = (list, ev, moved, added) => act(`SELECT bw_notify_setlist_saved($1,$2,$3,$4,0)`, [list, ev, moved, added]);
const songsPush = (h) => h.nina.filter((b) => b.data?.kind === 'setlist').length;
let s, h;

// H1 · one "New songs" per sub and rehearsal, whichever path.
s = await story();
await act(`INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${s.list}','${id(40)}',0,1),('${s.list}','${id(41)}',1,1)`);
await summary(s.list, s.reh, 0, 2);
h = await heard();
ok(songsPush(h) === 1, `H1: 2 songs added, 5 in the lineup: one "New songs" push (${told(h)})`);
s = await story();
await act(`UPDATE events SET setlist_id = $2 WHERE id = $1`, [s.reh, LIST2]);
await act(`INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${LIST2}','${id(42)}',0,1)`);
await summary(LIST2, s.reh, 0, 1);
h = await heard();
ok(songsPush(h) === 1, `H1: another setlist and its songs in one go: one push (${told(h)})`);

// M6 · told from the save itself.
s = await story({ lineup: false });
await act(`INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${s.list}','${id(40)}',0,1)`);
await summary(s.list, s.reh, 0, 1);
h = await heard();
ok(songsPush(h) === 1 && h.sam.length === 0, `M6: only the saver in the lineup: Nina still hears, Sam reads the link (${told(h)})`);
s = await story();
await addSongs(s.list, [40, 41]); await age(3); await reset();
await act(`UPDATE setlist_songs SET position = 1 - position WHERE setlist_id = $1`, [s.list]);
await summary(s.list, s.reh, 2, 0);
h = await heard();
ok(songsPush(h) === 0, `M6: a reorder is not "New songs" (${told(h)})`);

// H1 · a save as the app makes it (188, then 107), a lineup of five: what each sub gets.
const save = async (s, songs, change) => {
  const r = await act(`SELECT bw_save_setlist_songs($1, $2::jsonb) AS v`, [s.list, JSON.stringify(songs.map((n) => ({ song_id: id(n), set_number: 1 })))]);
  const n = await act(`SELECT bw_notify_setlist_saved($1,$2,$3,$4,$5) AS v`, [s.list, s.reh, change.moved ?? 0, change.added ?? 0, change.removed ?? 0]);
  return r.rows[0]?.v?.saved === true && n.rows[0]?.v === 4; // 107 told the four others in the lineup
};
for (const [what, songs, change, pushes] of [
  ['2 new songs', [40, 41, 42, 43], { added: 2 }, 1],
  ['a reorder only', [41, 40], { moved: 1 }, 0],
  ['a removal only', [40], { removed: 1 }, 0],
]) {
  s = await story();
  await save(s, [40, 41], { added: 2 }); await age(15); await reset();
  const saved = await save(s, songs, change);
  h = await heard();
  const kinds = h.nina.map((b) => b.data?.kind);
  ok(saved && h.nina.length === pushes && kinds.every((k) => k === 'setlist') && h.sam.length === 0,
    `H1: saved as the app saves it, ${what}: Nina (app) ${h.nina.length} push ${JSON.stringify(kinds)}, Sam (no account) ${h.sam.length} email`);
}

// H2 · "only this date": the one-off takes over the open requests.
const moveDate = async (s) => {
  const one = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, venue_city, created_by, for_event_id) VALUES
   ($1,$2,'Rehearsal','rehearsal','confirmed','2099-01-15','18:30','20:30','Pier Sound','Hoboken','${JONAH}',$3)`, [one, BAND, s.gig]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, '${JONAH}', 'confirmed')`, [one]);
  await act(`UPDATE events SET recurrence_rule = $2::jsonb WHERE id = $1`, [s.reh, { frequency: 'weekly', interval: 1, skip_dates: ['2099-01-13'] }], { 'bw.skip_moved_to': one });
  return one;
};
const copies = (ev) => q(`SELECT deputy_id, status, role, fee_offered::int AS fee, replaces_user_id, responded_at IS NOT NULL AS answered, answered_email, token FROM deputy_requests WHERE event_id = $1 AND status <> 'cancelled' ORDER BY deputy_name`, [ev]);
s = await story({ recurring: true });
let one = await moveDate(s);
h = await heard();
let took = await copies(one);
const before = await copies(s.reh);
ok(took.length === 2 && took.every((c, i) => c.status === before[i].status && c.role === before[i].role && c.fee === before[i].fee && c.replaces_user_id === before[i].replaces_user_id && c.token !== before[i].token)
  && took[1]?.answered && took[1]?.answered_email === 'sam@example.com',
  `H2: the one-off has both requests, same answer, fee, part and spot (${JSON.stringify(took.map((c) => [c.status, c.role, c.fee, c.answered]))})`);
ok(h.nina.length === 1 && h.sam.length === 1, `H2: the move is one push and one email, none from the copy (${told(h)})`);
await week();
await act(`UPDATE events SET start_time = '20:00' WHERE id = $1`, [one]);
h = await heard();
ok(h.nina.length === 1 && h.sam.length === 1 && h.nina[0].title === 'Rehearsal moved' && /20:00/.test(h.nina[0].body),
  `H2/M5: the one-off's new time reaches both, and says it (${told(h)} ${h.nina[0]?.body})`);
await week();
await act(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [one]);
h = await heard();
ok(h.nina.length === 1 && h.sam.length === 1, `H2: cancelling the one-off reaches both (${told(h)})`);
await week();
await act(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [one]);
h = await heard();
ok(h.nina.length === 1 && /back on/i.test(h.nina[0].title) && h.sam.length === 1, `Low 1: put back, the push says "back on" (${told(h)})`);
s = await story({ recurring: true });
one = await moveDate(s); await heard(); await week();
await act(`DELETE FROM events WHERE id = $1`, [one]);
h = await heard();
ok(h.nina.length === 1 && h.sam.length === 1, `H2: deleting the one-off reaches both (${told(h)})`);

// M2 · asked again.
s = await story({ ask: false });
const ask = async () => (await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${SAM_D}']::uuid[]) AS v`, [s.reh])).rows[0]?.v?.[0]?.channel;
const first = await ask(), second = await ask();
ok(first === 'email' && second === 'email', `M2: asking again still says Sam was emailed (${first}, ${second})`);
h = await heard();
ok(h.sam.length === 1, `M2: and emails once (${told(h)})`);

// M1 · a gig that is a private quote is shown to no sub.
s = await story({ ask: false });
// Asked while the gig was on: the request outlives the quote.
await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${NINA_D}']::uuid[]) AS v`, [s.reh]);
await db.exec(`INSERT INTO quotes (id, converted_to_event_id, status) VALUES ('${id(90)}', null, 'sent'); UPDATE events SET quote_id = '${id(90)}', status = 'tentative' WHERE id = '${s.gig}'`);
await reset(); await db.exec(`DELETE FROM sub_email_outbox`);
const gigTok = (await q(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = '${SAM_D}'`, [s.gig]))[0].token;
const quotePoll = id(seq++);
await act(`INSERT INTO rehearsal_polls (id, band_id, created_by, title, status, for_event_id) VALUES ($1,$2,'${JONAH}','When?','polling',$3)`, [quotePoll, BAND, s.gig]);
const opt = id(seq++);
await db.query(`INSERT INTO rehearsal_poll_options (id, poll_id, proposed_date, start_time) VALUES ($1,$2,'2099-01-05','19:00')`, [opt, quotePoll]);
h = await heard();
const hidden = (await as(null, `SELECT bw_deputy_polls($1) AS v`, [gigTok])).rows[0]?.v;
const voted = await as(null, `SELECT bw_deputy_poll_answer($1, $2, $3::uuid[]) AS v`, [gigTok, quotePoll, `{${opt}}`]);
ok(h.nina.length === 0 && h.sam.length === 0 && Array.isArray(hidden) && hidden.length === 0 && !!voted.error,
  `M1: quote gig: the poll asks no sub, the link lists none, a vote is refused (${told(h)} ${JSON.stringify(hidden)} ${voted.error})`);
await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${SAM_D}']::uuid[]) AS v`, [s.reh]);
ok((await q(`SELECT 1 FROM deputy_requests WHERE event_id = $1 AND deputy_id = '${SAM_D}'`, [s.reh])).length === 0, 'M1: and its rehearsal asks nobody new');
const nTok = (await q(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = '${NINA_D}'`, [s.reh]))[0].token;
const view = (await as(null, `SELECT bw_deputy_request_rehearsal($1) AS v`, [nTok])).rows[0]?.v;
await act(`UPDATE events SET start_time = '18:15', time = '18:15' WHERE id = $1`, [s.reh]);
h = await heard();
ok(view && view.for_title == null && view.for_date == null && h.nina.length === 1 && h.nina.every((b) => !/Rooftop/.test(`${b.title} ${b.body}`)),
  `M1: nor does the rehearsal name it (${JSON.stringify([view?.for_title, view?.for_date])} ${JSON.stringify(h.nina.map((b) => b.body))})`);

// M3 · the rehearsal follows who covers the gig.
const open = async (ev, dep) => (await q(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1 AND deputy_id IS NOT DISTINCT FROM $2 AND status IN ('pending','maybe','available')`, [ev, dep]))[0].n;
s = await story();
await act(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = $1 AND deputy_id = '${NINA_D}'`, [s.gig]);
await act(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = $1 AND deputy_id = '${SAM_D}'`, [s.gig]);
h = await heard();
ok((await open(s.reh, NINA_D)) === 0 && (await open(s.reh, SAM_D)) === 0 && h.nina.length === 1 && h.sam.length === 1,
  `M3: gig request withdrawn: rehearsal requests closed, one message each (open ${await open(s.reh, NINA_D)}, ${told(h)})`);
s = await story({ ask: false });
await act(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by) VALUES ($1,$2,'${OLLIE_D}','Ollie','available','${JONAH}')`, [BAND, s.gig]);
await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${OLLIE_D}']::uuid[]) AS v`, [s.reh]);
await heard();
await act(`DELETE FROM band_deputies WHERE id = '${OLLIE_D}'`);
await age(3);
const gone = (await q(`SELECT body FROM test_pushes WHERE body ->> 'user_id' = $1`, [OLLIE_U])).map((x) => x.body);
await reset();
const left = (await q(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1 AND deputy_name = 'Ollie' AND status <> 'cancelled'`, [s.reh]))[0].n;
ok(left === 0 && gone.length === 1 && !/2 gigs/.test(gone[0]?.body ?? ''), `M3: sub deleted: closed, one message about the gig (open ${left}, ${gone.length}: ${gone[0]?.body})`);

// Low 3 · two polls within two minutes: each is told, to both.
s = await story({ ask: false });
const poll = async (title) => {
  const pid = id(seq++);
  await act(`INSERT INTO rehearsal_polls (id, band_id, created_by, title, status, for_event_id) VALUES ($1,$2,'${JONAH}',$3,'polling',$4)`, [pid, BAND, title, s.gig]);
  return pid;
};
await poll('When?'); const p2 = await poll('When 2?');
h = await heard();
ok(h.nina.length === 2 && h.sam.length === 2, `Low 3: two polls: two each (${told(h)})`);
// Low 4 · a poll cancelled: the account is told, the old line goes, a waiting email is dropped.
await week();
const p3 = await poll('When 3?');
await act(`UPDATE rehearsal_polls SET status = 'cancelled' WHERE id = $1`, [p3]);
const stale = (await q(`SELECT count(*)::int AS n FROM notifications WHERE user_id = '${NINA_U}' AND data ->> 'poll_id' = $1 AND data ->> 'kind' = 'poll'`, [p3]))[0].n;
h = await heard();
ok(stale === 0 && h.nina.some((b) => b.data?.kind === 'poll_gone') && h.sam.length === 0, `Low 4: poll cancelled (${stale} old line, ${told(h)})`);
// Low 5, 7, 6, 8.
await db.query(`INSERT INTO rehearsal_poll_options (id, poll_id, proposed_date, start_time) VALUES ($1,$2,'2099-01-05','19:00')`, [id(seq), p2]);
await db.exec(`UPDATE rehearsal_polls SET invited_user_ids = '{${LEO}}' WHERE id = '${p2}'`);
ok(!!(await as(MARTA, `SELECT bw_poll_sub_answers($1) AS v`, [p2])).error && !(await as(LEO, `SELECT bw_poll_sub_answers($1) AS v`, [p2])).error,
  'Low 5: only who may see the poll reads the subs answers');
await db.exec(`UPDATE rehearsal_polls SET voting_deadline = now() - interval '1 minute' WHERE id = '${p2}'`);
const tok = (await q(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = '${SAM_D}'`, [s.gig]))[0].token;
const late = await as(null, `SELECT bw_deputy_poll_answer($1, $2, $3::uuid[]) AS v`, [tok, p2, `{${id(seq++)}}`]);
const listed = (await as(null, `SELECT bw_deputy_polls($1) AS v`, [tok])).rows[0]?.v ?? [];
ok(!!late.error && !listed.some((p) => p.poll_id === p2), `Low 7: no vote after the deadline (${late.error}, listed ${listed.length})`);
s = await story();
await addSongs(s.list, [40, 41]);
const songsFor = async () => {
  const t = (await q(`SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = '${NINA_D}'`, [s.reh]))[0].token;
  return (await as(null, `SELECT bw_deputy_request_rehearsal($1) AS v`, [t])).rows[0]?.v?.songs?.length ?? 0;
};
const yesSongs = await songsFor();
await db.exec(`UPDATE deputy_requests SET status = 'unavailable' WHERE event_id = '${s.reh}' AND deputy_id = '${NINA_D}'`);
const noSongs = await songsFor();
await db.exec(`UPDATE deputy_requests SET status = 'available' WHERE event_id = '${s.reh}' AND deputy_id = '${NINA_D}'`);
await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${s.reh}'`);
const offSongs = await songsFor();
await db.exec(`UPDATE events SET status = 'confirmed', event_date = '2020-01-01' WHERE id = '${s.reh}'`);
const pastSongs = await songsFor();
ok(yesSongs === 2 && noSongs === 0 && offSongs === 0 && pastSongs === 0, `Low 6: songs only while asked and on (${[yesSongs, noSongs, offSongs, pastSongs]})`);
const anon = (await q(`SELECT has_function_privilege('anon', oid, 'EXECUTE') AS a, proconfig::text AS c FROM pg_proc WHERE proname = 'bw_sub_rehearsal_text'`))[0];
ok(anon && !anon.a && /search_path/.test(anon.c ?? ''), `Low 8: the texts function is closed and pins search_path (${JSON.stringify(anon)})`);

// R2-3 · a "no" to the gig closes the rehearsals too, quietly; a yes does not reopen them.
s = await story();
await act(`UPDATE deputy_requests SET status = 'unavailable' WHERE event_id = $1 AND deputy_id = '${NINA_D}'`, [s.gig]);
await samSaid(s.gig, 'unavailable');
h = await heard();
let stillOpen = [await open(s.reh, NINA_D), await open(s.reh, SAM_D)];
ok(stillOpen.join() === '0,0' && h.nina.length === 0 && h.sam.length === 0, `R2-3: "unavailable" to the gig closes the rehearsal requests, quietly (${stillOpen}, ${told(h)})`);
await samSaid(s.gig, 'available');
ok((await open(s.reh, SAM_D)) === 0, 'R2-3: available again does not reopen them');
// R3-1 · yes again, and the admin asks again from the rehearsal: the email goes (292 took it for the first one).
await age(3); await reset();
const askedAgain = (await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${SAM_D}']::uuid[]) AS v`, [s.reh]));
h = await heard();
const samReq = (await q(`SELECT id FROM deputy_requests WHERE event_id = $1 AND deputy_id = '${SAM_D}' AND status = 'pending'`, [s.reh]))[0]?.id;
ok(h.sam.length === 1 && h.sam[0].payload.rehearsal_request_id === samReq, `R3-1: no, then yes, asked again: one email with the new link (${told(h)} ${JSON.stringify(askedAgain?.rows?.[0]?.v ?? null)})`);
await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${SAM_D}']::uuid[]) AS v`, [s.reh]);
h = await heard();
ok(h.sam.length === 0, `R3-1: asked twice in a row: nothing more (${told(h)})`);
// R4-1, R5-1 · two admins at the same instant wait for each other (one connection here: the lock is read), and
// not on the event's row, which deleting the gig writes while it holds the emails' queue.
const lockOf = async () => (await q(`SELECT xmax::text AS x FROM events WHERE id = $1`, [s.reh]))[0].x;
await db.exec(`CREATE TABLE public.ask_lock (held boolean);
CREATE FUNCTION public.test_ask_lock() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.ask_lock SELECT EXISTS (SELECT 1 FROM pg_locks l,
    (SELECT hashtextextended('bw_rehearsal_invite:' || NEW.event_id::text, 0) AS k) h
    WHERE l.locktype = 'advisory' AND l.pid = pg_backend_pid() AND l.objsubid = 1
      AND ((l.classid::bigint << 32) | l.objid::bigint) = h.k);
  RETURN NEW;
END $f$;
CREATE TRIGGER test_ask_lock BEFORE INSERT ON public.deputy_requests FOR EACH ROW EXECUTE FUNCTION public.test_ask_lock();`);
await act(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = $1 AND deputy_id = '${SAM_D}'`, [s.reh]);
await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${SAM_D}']::uuid[]) AS v`, [s.reh]);
const askLocks = (await q(`SELECT held FROM public.ask_lock`)).map((x) => x.held);
await db.exec(`DROP TRIGGER test_ask_lock ON public.deputy_requests; DROP FUNCTION public.test_ask_lock(); DROP TABLE public.ask_lock;`);
ok(askLocks.join() === 'true', `R4-1: an ask holds the rehearsal's own lock, so two at once make one request (${askLocks})`);
// (An ask that adds a request takes the foreign key's share lock, which that write does not wait for.)
const lockBefore = await lockOf();
await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${SAM_D}']::uuid[]) AS v`, [s.reh]);
ok((await lockOf()) === lockBefore, 'R5-1: and leaves the event row free');
await reset(); await db.exec(`DELETE FROM sub_email_outbox`);

// R2-7 · the gig's one message says its rehearsals are off too, only when there were some.
const offLine = /Its rehearsals are off for you too\./;
for (const ask of [true, false]) {
  s = await story({ ask });
  await act(`UPDATE deputy_requests SET status = 'cancelled' WHERE event_id = $1`, [s.gig]);
  h = await heard();
  ok(h.nina.length === 1 && offLine.test(h.nina[0].body) === ask && h.sam.length === 1 && !!h.sam[0].payload.gigs[0].rehearsals === ask,
    `R2-7: withdrawn ${ask ? 'with' : 'without'} rehearsals (${told(h)} ${h.nina[0]?.body} ${JSON.stringify(h.sam[0]?.payload?.gigs)})`);
}
const [TED_U, TED_D] = [id(24), id(25)];
await db.exec(`INSERT INTO auth.users VALUES ('${TED_U}'); INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${TED_U}','Ted','en');`);
for (const gigsAsked of [1, 2]) {
  await db.exec(`INSERT INTO band_deputies (id, band_id, name, user_id) VALUES ('${TED_D}', '${BAND}', 'Ted', '${TED_U}')`);
  for (let i = 0; i < gigsAsked; i++) {
    s = await story({ ask: false });
    await act(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by) VALUES ($1,$2,'${TED_D}','Ted','available','${JONAH}')`, [BAND, s.gig]);
    await act(`SELECT bw_rehearsal_invite_subs($1, ARRAY['${TED_D}']::uuid[]) AS v`, [s.reh]);
  }
  await age(3); await reset();
  // R2-6 · the spot locks come before any row of theirs.
  await db.exec(`CREATE TABLE public.locks_first (held boolean);
CREATE FUNCTION public.test_locks_first() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.locks_first SELECT count(*) > 0 FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid();
  RETURN NEW;
END $f$;
CREATE TRIGGER test_locks_first BEFORE UPDATE ON public.deputy_requests FOR EACH ROW EXECUTE FUNCTION public.test_locks_first();`);
  await act(`DELETE FROM band_deputies WHERE id = '${TED_D}'`);
  const order = await q(`SELECT held FROM public.locks_first`);
  ok(order.length > 0 && order.every((r) => r.held), `R2-6: deleting a sub locks the spots before their rows (${order.map((r) => r.held)})`);
  await db.exec(`DROP TRIGGER test_locks_first ON public.deputy_requests; DROP FUNCTION public.test_locks_first(); DROP TABLE public.locks_first;`);
  await age(3);
  const bodies = (await q(`SELECT body FROM test_pushes WHERE body ->> 'user_id' = $1`, [TED_U])).map((x) => x.body.body);
  await reset();
  ok(bodies.length === 1 && (gigsAsked === 1 ? offLine : /Their rehearsals are off for you too\./).test(bodies[0]),
    `R2-7: sub deleted with ${gigsAsked} gig(s): one message, rehearsals too (${JSON.stringify(bodies)})`);
}

// R2-4 · a poll called off: whom the admin writes to.
s = await story({ ask: false });
const gonePoll = id(seq++);
await act(`INSERT INTO rehearsal_polls (id, band_id, created_by, title, status, for_event_id) VALUES ($1,$2,'${JONAH}','When?','polling',$3)`, [gonePoll, BAND, s.gig]);
const toWrite = async (who = JONAH) => (await as(who, `SELECT bw_poll_subs_to_tell($1) AS v`, [gonePoll])).rows[0]?.v;
const waiting = await toWrite();
ok(waiting && waiting.subs.length === 0, `R2-4: a poll email still waiting: nobody to write to (${JSON.stringify(waiting)})`);
await age(3); await deliver();
const emailedSubs = await toWrite();
ok(emailedSubs?.subs.length === 1 && emailedSubs.subs[0].name === 'Sam' && !!emailedSubs.subs[0].token && emailedSubs.gig_id === s.gig,
  `R2-4: emailed about it: Sam, not Nina (${JSON.stringify(emailedSubs?.subs.map((x) => x.name))})`);
ok((await toWrite(LEO)) == null, 'R2-4: a member gets no list');
// R3-2 · Sam has only a phone: our email was refused, the admin wrote to them, so the admin says it is off too.
await db.exec(`UPDATE sub_email_outbox SET reason = 'no_address', sent_at = NULL, claimed_at = NULL WHERE payload ->> 'poll_id' = '${gonePoll}'`);
const wroteTo = await toWrite();
ok(wroteTo?.subs.length === 1 && wroteTo.subs[0].name === 'Sam', `R3-2: email refused, the admin wrote to them: listed (${JSON.stringify(wroteTo?.subs.map((x) => x.name))})`);
// R4-2 · an email that no longer made sense: nobody wrote to Sam. One that failed five times: the admin was told to.
const mail = (set) => db.exec(`UPDATE sub_email_outbox SET ${set} WHERE payload ->> 'poll_id' = '${gonePoll}'`);
await mail(`reason = 'obsolete'`);
const obsolete = await toWrite();
await mail(`reason = NULL, attempts = 5, told_at = now()`);
const failed5 = await toWrite();
ok(obsolete?.subs.length === 0 && failed5?.subs.length === 1, `R4-2: obsolete not listed, failed for good listed (${obsolete?.subs.length}, ${failed5?.subs.length})`);
await act(`DELETE FROM rehearsal_polls WHERE id = $1`, [gonePoll]);
await reset(); await week();

// R2-10 · the admin's sheet knows a private quote gig.
const hiddenNow = async (who) => (await as(who, `SELECT bw_gig_hidden_from_subs($1) AS v`, [s.gig]));
const before10 = (await hiddenNow(JONAH)).rows[0]?.v;
await db.exec(`INSERT INTO quotes (id, converted_to_event_id, status) VALUES ('${id(91)}', null, 'sent'); UPDATE events SET quote_id = '${id(91)}', status = 'tentative' WHERE id = '${s.gig}'`);
ok(before10 === false && (await hiddenNow(JONAH)).rows[0]?.v === true && !!(await hiddenNow(LEO)).error, 'R2-10: hidden gig said to an admin only');
await reset(); await db.exec(`DELETE FROM sub_email_outbox`);

// R2-6 · a deadlock in the "heard" note is not swallowed.
s = await story({ recurring: true });
await act(`UPDATE events SET recurrence_rule = $2::jsonb WHERE id = $1`, [s.reh, { frequency: 'weekly', interval: 1, skip_dates: ['2099-01-13'] }]);
await age(3);
await db.exec(`CREATE FUNCTION public.test_heard_deadlock() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01'; END $f$;
CREATE TRIGGER test_heard_deadlock BEFORE INSERT OR UPDATE ON public.rehearsal_sub_dates FOR EACH ROW EXECUTE FUNCTION public.test_heard_deadlock();`);
let heardCode = null;
try { await deliver(); } catch (e) { heardCode = e.code; }
ok(heardCode === '40P01', `R2-6: 40P01 comes out of the "heard" trigger (${heardCode})`);
await db.exec(`DROP TRIGGER test_heard_deadlock ON public.rehearsal_sub_dates; DROP FUNCTION public.test_heard_deadlock();`);
await reset(); await db.exec(`DELETE FROM sub_email_outbox`);

// M7 · requests are locked before anything else; a deadlock is never swallowed.
s = await story({ recurring: true });
await db.exec(`CREATE TABLE public.lock_seen (held boolean);
CREATE FUNCTION public.test_lock_probe() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.lock_seen SELECT bool_and(r.xmax = pg_current_xact_id()::xid) FROM public.deputy_requests r WHERE r.event_id = '${s.reh}';
  RETURN NEW;
END $f$;
CREATE TRIGGER test_lock_probe BEFORE INSERT ON public.sub_email_outbox FOR EACH ROW EXECUTE FUNCTION public.test_lock_probe();`);
await act(`UPDATE events SET recurrence_rule = $2::jsonb WHERE id = $1`, [s.reh, { frequency: 'weekly', interval: 1, skip_dates: ['2099-01-13'] }]);
const seen = await q(`SELECT held FROM public.lock_seen`);
ok(seen.length > 0 && seen.every((r) => r.held), `M7: a skipped date holds its requests before 292's queue (${JSON.stringify(seen)})`);
await db.exec(`DROP TRIGGER test_lock_probe ON public.sub_email_outbox;
CREATE FUNCTION public.test_deadlock() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'deadlock detected' USING ERRCODE = '40P01'; END $f$;
CREATE TRIGGER test_deadlock BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN (NEW.data ->> 'kind' IN ('setlist', 'poll')) EXECUTE FUNCTION public.test_deadlock();`);
const d1 = await as(JONAH, `UPDATE events SET setlist_id = $2 WHERE id = $1`, [s.reh, LIST]);
const d2 = await as(JONAH, `INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ($1, '${id(43)}', 9, 1)`, [s.list]);
const d3 = await as(JONAH, `INSERT INTO rehearsal_polls (band_id, created_by, title, status, for_event_id) VALUES ($1,'${JONAH}','x','polling',$2)`, [BAND, s.gig]);
ok(d1.code === '40P01' && d2.code === '40P01' && d3.code === '40P01', `M7: 40P01 reaches the app from the change, songs and poll triggers (${[d1.code, d2.code, d3.code]})`);
await db.close();
}

if (fails) { console.log(`\n${fails} FAIL`); process.exit(1); }
console.log('\nall ok');
