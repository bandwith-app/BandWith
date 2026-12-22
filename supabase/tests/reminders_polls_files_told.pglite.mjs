// Migration 301 (block 8, 12-20 plan: cases 283, 286, 287, 255 / 292): the
// day before, a poll's end, new band files.
//
// PGlite with 298 (its texts and the subs' email queue) on top of the real
// 046 / 086 / 175 / 178 pieces it needs, 182's real repeating dates, 178's
// real push dispatch (vault and pg_net stand-ins record what would be sent),
// then the migration under test. Failing first: with /dev/null as the
// migration every case FAILs.
//
//   cd <dir with @electric-sql/pglite> && node reminders_polls_files_told.pglite.mjs <repo> [301-file] [298-file]
//   node reminders_polls_files_told.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/301_reminders_polls_files_told.sql`;
const MIG298 = process.argv[4] ?? `${REPO}/supabase/migrations/298_every_change_told_once.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, JONAH, LEO, MARTA, DAN, NINA_U, NINA_D, SAM_D, OLLIE_U, OLLIE_D, POLL, POLL2, OPT, OPT2] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(id);

const fnFrom = (file, name) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const start = sql.lastIndexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`${name} not found in ${file}`);
  const as = sql.slice(start).match(/\bAS\s+(\$[A-Za-z_]*\$)/);
  const open = start + as.index + as[0].length;
  const end = sql.indexOf(`${as[1]};`, open) + as[1].length + 1;
  return sql.slice(start, end);
};

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
-- 048's secrets and pg_net, recorded.
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://x.supabase.co'), ('bw_push_dispatch_secret', 's');
CREATE TABLE public.test_pushes (body jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $f$
  INSERT INTO public.test_pushes VALUES (body) RETURNING 1::bigint $f$;
CREATE TABLE public.test_emails (type text, data jsonb);
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.test_emails VALUES (p_type, p_data) $f$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text, notification_preferences jsonb);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, time_zone text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, load_in_time time, soundcheck_time time,
  venue text, venue_name text, venue_address text, venue_city text, notes text, created_by uuid,
  quote_id uuid, series_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb, parent_event_id uuid);
CREATE TABLE public.event_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid, status varchar(20) DEFAULT 'pending', responded_at timestamptz);
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text,
  data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, priority varchar(20) DEFAULT 'normal',
  primary_action varchar(50), secondary_action varchar(50), reference_id uuid, reference_type varchar(50),
  created_at timestamptz DEFAULT now());
CREATE TABLE public.gig_series_bulk_marks (txid bigint, series_id uuid);
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, release_reason text, confirmed_once_at timestamptz);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, converted_to_event_id uuid, status text);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid, name text, email text, user_id uuid);
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  band_id uuid, event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, deputy_id uuid, deputy_name text,
  status text DEFAULT 'pending', created_by uuid, created_at timestamptz DEFAULT now(), closed_reason text, responded_at timestamptz);
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, status text);
CREATE TABLE public.rehearsal_poll_options (id uuid PRIMARY KEY, poll_id uuid REFERENCES public.rehearsal_polls(id) ON DELETE CASCADE);
CREATE TABLE public.rehearsal_poll_votes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid REFERENCES public.rehearsal_polls(id) ON DELETE CASCADE,
  option_id uuid REFERENCES public.rehearsal_poll_options(id) ON DELETE CASCADE, user_id uuid);
CREATE TABLE public.band_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, name text, ref text,
  uploaded_by uuid DEFAULT auth.uid(), created_at timestamptz DEFAULT now());

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND coalesce(is_active, true)) $f$;
CREATE FUNCTION public.bw_event_is_quote(p_status text, p_type text, p_quote uuid) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
  SELECT p_quote IS NOT NULL AND lower(coalesce(p_status, '')) NOT IN ('confirmed', 'completed') $f$;
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT to_char(p_date, 'DD/MM') $f$;
CREATE FUNCTION public.bw_is_time_zone(text) RETURNS boolean LANGUAGE sql AS $f$ SELECT $1 IS NOT NULL $f$;
CREATE FUNCTION public.bw_deputy_notify(uuid, text, text[] DEFAULT NULL) RETURNS integer LANGUAGE sql AS $f$ SELECT 0 $f$;
`);
for (const [file, name] of [
  ['250_gig_residency.sql', 'bw_series_lang'], ['250_gig_residency.sql', 'bw_series_date'],
  ['046_server_notifications_and_push.sql', 'bw_notify'], ['046_server_notifications_and_push.sql', 'bw_active_band_member_ids'],
  ['175_security_audit_access.sql', 'bw_event_recipient_ids'], ['178_date_on_hold.sql', 'bw_event_quote_private'],
  ['178_date_on_hold.sql', 'bw_trg_dispatch_push'], ['216_plans_bandleader_band_tz.sql', 'bw_band_time_zone'],
  ['182_calendar_link_tokens.sql', 'bw_calendar_monthly_date'], ['182_calendar_link_tokens.sql', 'bw_calendar_next_occurrence'],
  ['182_calendar_link_tokens.sql', 'bw_calendar_is_occurrence'], ['178_date_on_hold.sql', 'bw_event_deputy_hidden'],
]) await db.exec(fnFrom(file, name));
await db.exec(`CREATE TRIGGER bw_notifications_dispatch_push AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_dispatch_push();`);
// What 298's guard asks for and this suite doesn't use: 253's extras reader
// (298 re-creates it) and 258's question texts.
await db.exec(`
CREATE FUNCTION public.bw_deputy_request_extras(p_token text) RETURNS jsonb LANGUAGE sql AS $f$ SELECT NULL::jsonb $f$;
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb LANGUAGE sql AS $f$ SELECT NULL::jsonb $f$;
CREATE FUNCTION public.bw_reask_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb) RETURNS text LANGUAGE sql AS $f$ SELECT p_key $f$;`);
await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/before_292.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/292_lineup_spots.sql`, 'utf8'));
await db.exec(readFileSync(MIG298, 'utf8').replace(/DO \$c\$[\s\S]*?\$c\$;/, ''));
await db.exec(`
INSERT INTO auth.users VALUES ('${JONAH}'), ('${LEO}'), ('${MARTA}'), ('${DAN}'), ('${NINA_U}'), ('${OLLIE_U}');
INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${JONAH}', 'Jonah Guitar', 'en'), ('${LEO}', 'Leo Drums', 'en'),
  ('${MARTA}', 'Marta Keys', 'it'), ('${DAN}', 'Dan Bass', 'en'), ('${NINA_U}', 'Nina Sub', 'en'), ('${OLLIE_U}', 'Ollie Sub', 'en');
INSERT INTO bands VALUES ('${BAND}', 'Velvet Static', 'America/New_York');
INSERT INTO band_members VALUES ('${BAND}', '${JONAH}', 'admin', true), ('${BAND}', '${LEO}', 'member', true),
  ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${DAN}', 'member', true);
INSERT INTO band_deputies VALUES ('${NINA_D}', '${BAND}', 'Nina', NULL, '${NINA_U}'), ('${SAM_D}', '${BAND}', 'Sam', 'sam@example.com', NULL),
  ('${OLLIE_D}', '${BAND}', 'Ollie', NULL, '${OLLIE_U}');
`);
const q = async (sql, params) => {
  try { return (await db.query(sql, params)).rows; } catch (e) { return [{ error: e.message }]; }
};
const as = async (uid, sql, params) => {
  try {
    await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '${JSON.stringify({ sub: uid })}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) { await db.exec('ROLLBACK'); return { error: e.message, rows: [] }; }
};
const pushes = async (type) => q(`SELECT body FROM test_pushes WHERE body -> 'data' ->> 'type' = $1`, [type]);

await db.exec(readFileSync(MIG, 'utf8').replace(/DO \$c\$[\s\S]*?\$c\$;/, ''));

// 283: the day before.
{
  const GIG = id(100), REH = id(101);
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, load_in_time, venue_name, venue_city)
           VALUES ('${GIG}', '${BAND}', 'Rooftop Session', 'gig', 'confirmed', '2099-01-22', '20:00', '18:00', 'The Roof', 'Brooklyn')`);
  await q(`INSERT INTO event_members (event_id, user_id, status) VALUES ('${GIG}', '${LEO}', 'confirmed'), ('${GIG}', '${MARTA}', 'pending'),
           ('${GIG}', '${DAN}', 'declined')`);
  await q(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by) VALUES
           ('${BAND}', '${GIG}', '${NINA_D}', 'Nina', 'available', '${JONAH}'), ('${BAND}', '${GIG}', '${SAM_D}', 'Sam', 'available', '${JONAH}'),
           ('${BAND}', '${GIG}', '${OLLIE_D}', 'Ollie', 'pending', '${JONAH}')`);
  // A weekly rehearsal on Thursdays since Jan 1 2099 (Jan 22 is one).
  await q(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, venue_name, is_recurring, recurrence_rule)
           VALUES ('${REH}', '${BAND}', 'Thursday rehearsal', 'rehearsal', 'confirmed', '2099-01-01', '19:00', 'Studio B', true,
                   '{"freq":"weekly"}')`);
  // Subs on the series (182: a request sits on the series row).
  await q(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by) VALUES
           ('${BAND}', '${REH}', '${NINA_D}', 'Nina', 'available', '${JONAH}'), ('${BAND}', '${REH}', '${SAM_D}', 'Sam', 'available', '${JONAH}')`);

  // Sam's yes came through the link, from this address.
  await db.exec(`BEGIN; SELECT set_config('bw.deputy_reply', '1', true);
    UPDATE deputy_requests SET responded_at = now(), answered_email = 'sam@example.com' WHERE deputy_id = '${SAM_D}'; COMMIT;`);

  const early = await q(`SELECT public.bw_event_reminder_sweep('2099-01-21 14:00+00') AS n`);
  ok(early[0]?.n === 0, `at 9 AM in New York nothing yet (${early[0]?.n ?? early[0]?.error})`);
  const run = await q(`SELECT public.bw_event_reminder_sweep('2099-01-21 15:30+00') AS n`);
  ok(run[0]?.n > 0, `after 10 AM the reminders go (${run[0]?.n ?? run[0]?.error})`);
  const leo = await q(`SELECT * FROM notifications WHERE user_id = '${LEO}' AND reference_id = '${GIG}' AND type = 'event_reminder'`);
  ok(leo.length === 1 && leo[0]?.title === 'Tomorrow: Rooftop Session', `Leo: "${leo[0]?.title}"`);
  ok(leo[0]?.body === 'Load-in 6 PM · Start 8 PM · The Roof, Brooklyn', `with time, load-in and place: "${leo[0]?.body}"`);
  const marta = await q(`SELECT * FROM notifications WHERE user_id = '${MARTA}' AND reference_id = '${GIG}' AND type = 'event_reminder'`);
  ok(marta[0]?.title === 'Domani: Rooftop Session' && marta[0]?.body === 'Carico 18:00 · Inizio 20:00 · The Roof, Brooklyn',
     `Marta (not answered yet) in her language: "${marta[0]?.title}" / "${marta[0]?.body}"`);
  ok((await q(`SELECT 1 FROM notifications WHERE user_id = '${DAN}' AND reference_id = '${GIG}'`)).length === 0, 'Dan said no: nothing');
  const reqOf = async (ev, dep) => (await q(`SELECT id FROM deputy_requests WHERE event_id = '${ev}' AND deputy_id = '${dep}'`))[0]?.id;
  const nina = await q(`SELECT * FROM notifications WHERE user_id = '${NINA_U}' AND type = 'deputy_gig_changed' AND data ->> 'kind' = 'reminder'
                         AND reference_id = '${await reqOf(GIG, NINA_D)}'`);
  ok(nina.length === 1 && nina[0]?.title === 'Tomorrow: Rooftop Session', `Nina (sub, yes) gets it too: "${nina[0]?.title}"`);
  ok((await q(`SELECT 1 FROM notifications WHERE user_id = '${OLLIE_U}'`)).length === 0, 'Ollie (sub, not answered) does not');
  const sam = await q(`SELECT * FROM sub_email_outbox WHERE kind = 'reminder' AND request_id = '${await reqOf(GIG, SAM_D)}'`);
  ok(sam.length === 1 && sam[0]?.email === 'sam@example.com' && sam[0]?.payload?.subject === 'Reminder for tomorrow' && sam[0]?.payload?.gigs?.[0]?.headline === 'Rooftop Session',
     `Sam (no account) gets an email: "${sam[0]?.payload?.subject ?? sam[0]?.error}"`);
  ok(/Load-in 6 PM · Start 8 PM · The Roof, Brooklyn/.test(sam[0]?.payload?.gigs?.[0]?.intro ?? ''), `… with the details: "${sam[0]?.payload?.gigs?.[0]?.intro}"`);
  const reh = await q(`SELECT * FROM notifications WHERE user_id = '${LEO}' AND reference_id = '${REH}' AND type = 'rehearsal_reminder'`);
  ok(reh.length === 1 && reh[0]?.title === 'Rehearsal tomorrow: Thursday rehearsal' && reh[0]?.data?.event_date === '2099-01-22',
     `a weekly rehearsal, for its next date: "${reh[0]?.title}" ${reh[0]?.data?.event_date}`);
  ok((await pushes('event_reminder')).length >= 2 && (await pushes('rehearsal_reminder')).length >= 1, 'the reminders are pushed');
  await q(`SELECT public.bw_event_reminder_sweep('2099-01-21 16:30+00')`);
  ok((await q(`SELECT 1 FROM notifications WHERE user_id = '${LEO}' AND reference_id = '${GIG}' AND type = 'event_reminder'`)).length === 1,
     'once: the next hour sends nothing again');
  ok((await q(`SELECT 1 FROM sub_email_outbox WHERE kind = 'reminder' AND request_id = '${await reqOf(GIG, SAM_D)}'`)).length === 1, 'and Sam’s email is not queued twice');

  // Review 12-21 r2 (M3): subs on a weekly rehearsal, each date.
  const ninaReh = await q(`SELECT * FROM notifications WHERE reference_id = '${await reqOf(REH, NINA_D)}' AND data ->> 'kind' = 'reminder'`);
  ok(ninaReh.length === 1 && ninaReh[0]?.title === 'Rehearsal tomorrow: Thursday rehearsal' && ninaReh[0]?.data?.event_date === '2099-01-22',
     `Nina (sub on the series): "${ninaReh[0]?.title}" ${ninaReh[0]?.data?.event_date}`);
  const samReh = async () => q(`SELECT * FROM sub_email_outbox WHERE kind = 'reminder' AND request_id = '${await reqOf(REH, SAM_D)}' ORDER BY created_at`);
  const s1 = await samReh();
  ok(s1.length === 1 && s1[0]?.payload?.gigs?.[0]?.date === '2099-01-22' && /Jan 22/.test(s1[0]?.payload?.gigs?.[0]?.when ?? ''),
     `Sam's email names that date, not the series' first (${s1[0]?.payload?.gigs?.[0]?.date} ${s1[0]?.payload?.gigs?.[0]?.when})`);
  await q(`SELECT public.bw_event_reminder_sweep('2099-01-28 15:30+00')`);
  const s2 = await samReh();
  ok(s2.length === 2 && s2[1]?.payload?.gigs?.[0]?.date === '2099-01-29', `and again the week after (${s2.map((x) => x.payload?.gigs?.[0]?.date).join(', ')})`);
}

// 287: an open poll deleted.
{
  await q(`INSERT INTO rehearsal_polls VALUES ('${POLL}', '${BAND}', '${JONAH}', 'Extra rehearsal', 'polling')`);
  await q(`INSERT INTO rehearsal_poll_options VALUES ('${OPT}', '${POLL}')`);
  await q(`INSERT INTO rehearsal_poll_votes (poll_id, option_id, user_id) VALUES ('${POLL}', '${OPT}', '${LEO}'), ('${POLL}', '${OPT}', '${MARTA}')`);
  await q(`INSERT INTO notifications (user_id, band_id, type, title, data) VALUES
           ('${LEO}', '${BAND}', 'rehearsal_poll', 'Vote', '{"poll_id":"${POLL}"}'),
           ('${DAN}', '${BAND}', 'rehearsal_poll', 'Vote', '{"poll_id":"${POLL}"}'),
           ('${JONAH}', '${BAND}', 'rehearsal_proposal', 'Proposal', '{"poll_id":"${POLL}"}')`);
  const r = await as(JONAH, `DELETE FROM rehearsal_polls WHERE id = $1`, [POLL]);
  ok(!r.error, `Jonah deletes the open poll (${r.error ?? 'ok'})`);
  for (const [who, u] of [['Leo (voted)', LEO], ['Marta (voted)', MARTA], ['Dan (was asked)', DAN]]) {
    const n = await q(`SELECT * FROM notifications WHERE user_id = '${u}' AND type = 'rehearsal_poll_cancelled'`);
    ok(n.length === 1, `${who} is told the poll is cancelled (${n.length})`);
  }
  const leo = (await q(`SELECT * FROM notifications WHERE user_id = '${LEO}' AND type = 'rehearsal_poll_cancelled'`))[0];
  ok(leo?.title === 'Poll cancelled: Extra rehearsal' && leo?.body === 'Jonah Guitar cancelled this poll. Nothing to vote on.', `"${leo?.title}" / "${leo?.body}"`);
  ok((await q(`SELECT 1 FROM notifications WHERE type IN ('rehearsal_poll', 'rehearsal_proposal') AND data ->> 'poll_id' = '${POLL}'`)).length === 0,
     'its old notices are gone, the one who cancelled it included (they opened a page that is no longer there)');
  ok((await pushes('rehearsal_poll_cancelled')).length === 3, 'pushed');
  ok((await q(`SELECT 1 FROM notifications WHERE user_id = '${JONAH}' AND type = 'rehearsal_poll_cancelled'`)).length === 0, 'not to who deleted it');

  // Review 12-21 r2: a proposal declined (proposed → cancelled) is not "Poll cancelled".
  const PROP = '00000000-0000-0000-0000-0000000000fe';
  await q(`INSERT INTO rehearsal_polls VALUES ('${PROP}', '${BAND}', '${LEO}', 'Leo’s idea', 'proposed')`);
  await q(`INSERT INTO notifications (user_id, band_id, type, title, data) VALUES ('${DAN}', '${BAND}', 'rehearsal_proposal', 'Proposal', '{"poll_id":"${PROP}"}')`);
  await as(JONAH, `UPDATE rehearsal_polls SET status = 'cancelled' WHERE id = $1`, [PROP]);
  ok((await q(`SELECT 1 FROM notifications WHERE type = 'rehearsal_poll_cancelled' AND reference_id = '${PROP}'`)).length === 0,
     'a declined proposal sends no "Poll cancelled"');

  // Audit 12-21 (4): who made it is told too, when somebody else deletes it.
  const gone = async (p, u) => q(`SELECT * FROM notifications WHERE user_id = '${u}' AND type = 'rehearsal_poll_cancelled' AND reference_id = '${p}'`);
  const MINE = id(61), IDEA = id(62), LEFT = id(63);
  await q(`INSERT INTO rehearsal_polls VALUES ('${MINE}', '${BAND}', '${MARTA}', 'Marta’s poll', 'polling')`);
  await as(JONAH, `DELETE FROM rehearsal_polls WHERE id = $1`, [MINE]);
  ok((await gone(MINE, MARTA)).length === 1, 'Marta made the poll, voted nothing: told when Jonah deletes it');
  await q(`INSERT INTO rehearsal_polls VALUES ('${IDEA}', '${BAND}', '${LEO}', 'Leo’s idea', 'proposed')`);
  await as(JONAH, `DELETE FROM rehearsal_polls WHERE id = $1`, [IDEA]);
  const idea = await gone(IDEA, LEO);
  ok(idea.length === 1 && idea[0]?.title === 'Proposal removed: Leo’s idea' && idea[0]?.body === 'Jonah Guitar removed this rehearsal proposal.',
     `Leo’s proposal deleted, not declined: he is told (${idea[0]?.title} / ${idea[0]?.body})`);
  // An account deleted (180, no signed-in user) clears polls: its maker is not told "a bandmate cancelled".
  const SOLO = id(64);
  await q(`INSERT INTO rehearsal_polls VALUES ('${SOLO}', '${BAND}', '${MARTA}', 'Just us', 'polling')`);
  await q(`UPDATE rehearsal_polls SET status = 'cancelled' WHERE id = '${SOLO}'`);
  await q(`DELETE FROM rehearsal_polls WHERE id = '${SOLO}'`);
  ok((await gone(SOLO, MARTA)).length === 0, 'cleared by the server when an account goes: nobody is told');
  await q(`INSERT INTO rehearsal_polls VALUES ('${LEFT}', '${BAND}', '${JONAH}', 'His own', 'polling')`);
  await as(JONAH, `UPDATE rehearsal_polls SET status = 'cancelled' WHERE id = $1`, [LEFT]);
  ok((await gone(LEFT, JONAH)).length === 0, 'who cancels their own poll is not told');

  // A poll already locked in, deleted later: nobody is told it is cancelled.
  await q(`INSERT INTO rehearsal_polls VALUES ('${POLL2}', '${BAND}', '${JONAH}', 'Locked', 'confirmed')`);
  await q(`INSERT INTO rehearsal_poll_options VALUES ('${OPT2}', '${POLL2}')`);
  await q(`INSERT INTO rehearsal_poll_votes (poll_id, option_id, user_id) VALUES ('${POLL2}', '${OPT2}', '${LEO}')`);
  await as(JONAH, `DELETE FROM rehearsal_polls WHERE id = $1`, [POLL2]);
  ok((await q(`SELECT 1 FROM notifications WHERE type = 'rehearsal_poll_cancelled' AND data ->> 'poll_id' = '${POLL2}'`)).length === 0,
     'a locked-in poll deleted later: no "cancelled"');
}

// 286: a poll locked in is pushed.
{
  await q(`INSERT INTO notifications (user_id, band_id, type, title, data) VALUES ('${MARTA}', '${BAND}', 'rehearsal_poll_finalized', 'Rehearsal Confirmed!', '{}')`);
  ok((await pushes('rehearsal_poll_finalized')).length === 1, 'the "Rehearsal confirmed" notice is pushed, not only an inbox line');
}

// 255 / 292: two new band files, one line.
{
  const r1 = await as(JONAH, `INSERT INTO band_files (band_id, name, ref) VALUES ($1, 'Rider 2027.pdf', 'sb://band-files/x')`, [BAND]);
  const r2 = await as(JONAH, `INSERT INTO band_files (band_id, name, ref) VALUES ($1, 'Stage plan.pdf', 'sb://band-files/y')`, [BAND]);
  ok(!r1.error && !r2.error, `Jonah adds two files (${r1.error ?? r2.error ?? 'ok'})`);
  const leo = await q(`SELECT * FROM notifications WHERE user_id = '${LEO}' AND type = 'band_files_added'`);
  ok(leo.length === 1 && leo[0]?.title === '2 new band files' && leo[0]?.body === 'Rider 2027.pdf, Stage plan.pdf',
     `Leo has one line: "${leo[0]?.title}" / "${leo[0]?.body}" (${leo.length})`);
  ok(Array.isArray(leo[0]?.data?.replaces) && leo[0].data.replaces.length === 1, 'it names the line it replaced');
  const marta = (await q(`SELECT * FROM notifications WHERE user_id = '${MARTA}' AND type = 'band_files_added'`))[0];
  ok(marta?.title === '2 nuovi file della band', `in her language (${marta?.title})`);
  ok((await q(`SELECT 1 FROM notifications WHERE user_id = '${JONAH}' AND type = 'band_files_added'`)).length === 0, 'not to who added them');
  ok((await pushes('band_files_added')).length === 0, 'inbox only, no push');
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
