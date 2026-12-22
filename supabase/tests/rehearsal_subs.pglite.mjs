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
  currency text, updated_at timestamptz DEFAULT now());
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
CREATE FUNCTION public.bw_event_deputy_hidden(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT false; $f$;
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

if (fails) { console.log(`\n${fails} FAIL`); process.exit(1); }
console.log('\nall ok');
