// Migration 298 (block 8, 12-20 plan: cases 278, 279, 280, 281, 299, 300):
// every change of a gig reaches who must know, once.
//
// PGlite with the real notice code: bw_notify and bw_active_band_member_ids
// (046), bw_event_recipient_ids (175), bw_trg_event_changed and
// bw_event_quote_private (178), the whole of 258 (asked again), bw_deputy_notify
// and bw_trg_deputy_gig_changed (086), then the migration under test. Stand-ins
// only for the quote / hold helpers 178 calls (no-ops: these gigs are no quotes),
// the member check (073), 250's language and date helpers and 063's email
// dispatch (recorded in a table).
// Failing first: with /dev/null as the migration every case FAILs.
//
//   cd <dir with @electric-sql/pglite> && node every_change_told_once.pglite.mjs <repo> [298-file]
//   node every_change_told_once.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/298_every_change_told_once.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, EMMA, LEO, MARTA, JONAH, NINA_U, NINA_D, SAM_D, OLLIE_U, OLLIE_D, KIM_U, KIM_D] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id);
// Emma: admin, not in the lineup. Jonah: admin, plays (makes the changes).
// Leo: going. Marta: not answered (Italian). Nina: sub with an account, said yes.
// Sam: sub with no account, an email. Ollie: sub with an account, not answered.
// Kim: sub with an account, said maybe.

/** A function's whole CREATE statement from a migration file, whatever its dollar tag. */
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
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, time_zone text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, load_in_time time, soundcheck_time time,
  venue text, venue_name text, venue_address text, venue_city text, notes text, created_by uuid,
  quote_id uuid, series_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb, parent_event_id uuid, setlist_id uuid);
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
  name text, email text, user_id uuid);
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  deputy_id uuid REFERENCES public.band_deputies(id) ON DELETE SET NULL, deputy_name text, status text NOT NULL DEFAULT 'pending',
  reply_note text, created_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), closed_reason text);
CREATE TABLE public.songs (id uuid PRIMARY KEY, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (setlist_id uuid, song_id uuid, position int, set_number int);
-- 182's sub view, cut to what 253's extras reader reads: the status, open.
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb LANGUAGE sql STABLE AS $f$
  SELECT jsonb_build_object('status', status, 'closed', status = 'cancelled') FROM public.deputy_requests WHERE token = p_token $f$;
-- 063's dispatch, recorded.
CREATE TABLE public.test_emails (type text, data jsonb, at timestamptz DEFAULT clock_timestamp());
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO public.test_emails (type, data) VALUES (p_type, p_data) $f$;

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
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT to_char(p_date, 'DD/MM') $f$;
-- 182's next date, for a weekly rule only (what these cases use).
CREATE FUNCTION public.bw_calendar_next_occurrence(p_rule jsonb, p_start date, p_from date) RETURNS date LANGUAGE sql AS $f$
  SELECT CASE WHEN p_from <= p_start THEN p_start ELSE p_start + (((p_from - p_start) + 6) / 7) * 7 END $f$;
`);
await db.exec(fnFrom('216_plans_bandleader_band_tz.sql', 'bw_is_time_zone'));
await db.exec(fnFrom('216_plans_bandleader_band_tz.sql', 'bw_band_time_zone'));
await db.exec(fnFrom('250_gig_residency.sql', 'bw_series_lang'));
await db.exec(fnFrom('250_gig_residency.sql', 'bw_series_date'));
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
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_deputy_notify'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_trg_deputy_gig_changed'));
await db.exec(fnFrom('253_subs_first_yes_booked.sql', 'bw_deputy_request_extras'));
await db.exec(`
CREATE TRIGGER bw_event_deputy_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();
CREATE TRIGGER bw_event_deputy_deleted_notify BEFORE DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();

INSERT INTO auth.users VALUES ('${EMMA}'), ('${LEO}'), ('${MARTA}'), ('${JONAH}'), ('${NINA_U}'), ('${OLLIE_U}'), ('${KIM_U}');
INSERT INTO profiles VALUES ('${EMMA}', 'Emma Admin', 'en'), ('${LEO}', 'Leo Drums', 'en'), ('${MARTA}', 'Marta Keys', 'it'),
  ('${JONAH}', 'Jonah Guitar', 'en'), ('${NINA_U}', 'Nina Sub', 'en'), ('${OLLIE_U}', 'Ollie Sub', 'en'), ('${KIM_U}', 'Kim Sub', 'en');
INSERT INTO bands VALUES ('${BAND}', 'Velvet Static');
INSERT INTO band_members VALUES ('${BAND}', '${EMMA}', 'admin', true), ('${BAND}', '${JONAH}', 'admin', true),
  ('${BAND}', '${LEO}', 'member', true), ('${BAND}', '${MARTA}', 'member', true);
INSERT INTO band_deputies VALUES ('${NINA_D}', '${BAND}', 'Nina', 'nina@example.com', '${NINA_U}'),
  ('${SAM_D}', '${BAND}', 'Sam', 'sam@example.com', NULL), ('${OLLIE_D}', '${BAND}', 'Ollie', NULL, '${OLLIE_U}'),
  ('${KIM_D}', '${BAND}', 'Kim', NULL, '${KIM_U}');
`);

const as = async (uid, sql, params) => {
  try {
    const claims = JSON.stringify({ sub: uid, role: 'authenticated' });
    await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};
const q = async (sql, params) => {
  try { return (await db.query(sql, params)).rows; } catch (e) { return [{ error: e.message }]; }
};

let seq = 100;
const FUTURE = '2099-01-22';
/** Rooftop Session, Fri Jan 22 2099 at 8 PM: Jonah (admin) and Leo going, Marta not answered; subs Nina (yes),
 *  Sam (no account, yes), Ollie (not answered), Kim (maybe). Emma (admin) doesn't play. */
async function gig() {
  const ev = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, venue_city, notes, created_by)
                  VALUES ($1, $2, 'Rooftop Session', 'gig', 'confirmed', $3, '20:00', '23:00', 'The Roof', 'Brooklyn', 'Bring the long cable', $4)`,
    [ev, BAND, FUTURE, JONAH]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES
    ($1, '${JONAH}', 'confirmed', now()), ($1, '${LEO}', 'confirmed', now()), ($1, '${MARTA}', 'pending', NULL)`, [ev]);
  await db.query(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by) VALUES
    ($1, $2, '${NINA_D}', 'Nina', 'available', '${JONAH}'), ($1, $2, '${SAM_D}', 'Sam', 'available', '${JONAH}'),
    ($1, $2, '${OLLIE_D}', 'Ollie', 'pending', '${JONAH}'), ($1, $2, '${KIM_D}', 'Kim', 'maybe', '${JONAH}')`, [BAND, ev]);
  return ev;
}
const req = async (ev, dep) => (await q('SELECT id FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2', [ev, dep]))[0]?.id;
const notices = async (u, ref, type) => q(
  'SELECT * FROM notifications WHERE user_id = $1 AND reference_id = $2 AND ($3::text IS NULL OR type = $3) ORDER BY created_at, id', [u, ref, type ?? null]);
const queue = async (reqId) => q('SELECT * FROM bw_sub_email_queue WHERE request_id = $1 ORDER BY created_at', [reqId]);
const changesOf = (n) => JSON.stringify(n?.data?.changes ?? null);

await db.exec(readFileSync(MIG, 'utf8'));

// 300 + 278 + 279: the time moves, then the place a minute later.
{
  const ev = await gig();
  const r1 = await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev]);
  ok(!r1.error, `Jonah moves the start time (${r1.error ?? 'ok'})`);
  const r2 = await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev]);
  ok(!r2.error, `then the place (${r2.error ?? 'ok'})`);

  // Leo (going): asked again, ONE question that says both.
  const leo = await notices(LEO, ev);
  ok(leo.length === 1 && leo[0].type === 'event_invite', `Leo (going) has one notice, the question asked again (${leo.map((n) => n.type).join(', ')})`);
  ok(/Also new: venue\./.test(leo[0]?.body ?? ''), `… which says the place changed too (${leo[0]?.body})`);
  ok(Array.isArray(leo[0]?.data?.replaces), 'the new copy names the one it replaces (the app drops it)');

  // Marta (not answered): one "updated" with both changes.
  const marta = await notices(MARTA, ev, 'event_update');
  ok(marta.length === 1 && changesOf(marta[0]) === '["time","venue"]', `Marta (not answered) has one "updated" with time and venue (${marta.map(changesOf).join(' | ')})`);

  // 300: Emma, admin who doesn't play, is told too, once.
  const emma = await notices(EMMA, ev, 'event_update');
  ok(emma.length === 1 && changesOf(emma[0]) === '["time","venue"]', `Emma (admin, not playing) is told, once, both changes (${emma.map(changesOf).join(' | ')})`);
  ok((await notices(JONAH, ev)).length === 0, 'the editor is not told of his own change');

  // Subs with an account.
  const nina = await notices(NINA_U, await req(ev, NINA_D), 'deputy_gig_changed');
  ok(nina.length === 1 && changesOf(nina[0]) === '["time","venue"]', `Nina (sub, yes) has one notice with both (${nina.map(changesOf).join(' | ')})`);
  ok(/new time, venue\. Still OK\?/.test(nina[0]?.body ?? ''), `… and its text says both (${nina[0]?.body})`);
  const ollie = await notices(OLLIE_U, await req(ev, OLLIE_D), 'deputy_gig_changed');
  ok(ollie.length === 1 && changesOf(ollie[0]) === '["time","venue"]', `278: Ollie (sub, not answered) is told too, once (${ollie.map(changesOf).join(' | ')})`);
  const kim = await notices(KIM_U, await req(ev, KIM_D), 'deputy_gig_changed');
  ok(kim.length === 1, `Kim (sub, maybe) is told once (${kim.length})`);

  // Sam: no account, one email with both, after two minutes.
  const sam = await queue(await req(ev, SAM_D));
  ok(sam.length === 1 && sam[0]?.kind === 'changed' && JSON.stringify(sam[0]?.changes) === '["time","venue"]',
     `278/279: Sam (no account) gets one email with both changes (${JSON.stringify(sam.map((s) => s.changes ?? s.error))})`);
  ok(sam[0]?.to_email === 'sam@example.com' && /Rooftop Session has changed/.test(sam[0]?.content?.subject ?? ''),
     `… to his address, "${sam[0]?.content?.subject}"`);
  ok(new Date(sam[0]?.send_after) > new Date(Date.now() + 60_000), 'the email waits (a second change joins it)');
  await q(`UPDATE bw_sub_email_queue SET send_after = now() - interval '1 second'`);
  const flushed = await q('SELECT public.bw_sub_email_flush() AS n');
  const sent = await q(`SELECT * FROM test_emails WHERE type = 'sub_notice'`);
  ok(flushed[0]?.n === 1 && sent.length === 1 && sent[0]?.data?.queueId === sam[0]?.id, `flushed once to send-email (${flushed[0]?.n ?? flushed[0]?.error})`);
  await q('SELECT public.bw_sub_email_flush()');
  ok((await q(`SELECT * FROM test_emails WHERE type = 'sub_notice'`)).length === 1, 'never sent twice');
}

// 299: only the start time moves, same day.
{
  const ev = await gig();
  const r = await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev]);
  ok(!r.error, `the start time moves from 8 PM to 9 PM (${r.error ?? 'ok'})`);
  const emma = (await notices(EMMA, ev, 'event_update'))[0];
  ok(emma?.title === 'New time: Rooftop Session', `title says time, not date (${emma?.title})`);
  ok(/^Was 8 PM · now 9 PM · Thu, Jan 22$/.test(emma?.body ?? ''), `body says the old and new time (${emma?.body})`);
  const leo = (await notices(LEO, ev, 'event_invite'))[0];
  ok(leo?.title === 'New time: Rooftop Session' && /from 8 PM to 9 PM on Thu, Jan 22\. Your answer was for the old time/.test(leo?.body ?? ''),
     `the question asked again says the old time (${leo?.title} / ${leo?.body})`);
  ok(!/old date/.test(leo?.body ?? ''), 'and never "the old date"');
}

// 280: title or notes only: a quiet inbox line.
{
  const ev = await gig();
  const r = await as(JONAH, `UPDATE events SET notes = 'Wear all black' WHERE id = $1`, [ev]);
  ok(!r.error, `new notes (${r.error ?? 'ok'})`);
  for (const [who, u] of [['Leo', LEO], ['Marta', MARTA], ['Emma', EMMA]]) {
    const n = await notices(u, ev, 'event_update');
    ok(n.length === 1 && n[0]?.data?.kind === 'details' && n[0]?.data?.skip_push === 'true',
       `${who} gets one inbox line, no push (${n.length} ${n[0]?.data?.kind} ${n[0]?.data?.skip_push})`);
  }
  const leo = (await notices(LEO, ev, 'event_update'))[0];
  ok(leo?.title === 'New notes: Rooftop Session' && leo?.body === 'Wear all black', `"${leo?.title}" / "${leo?.body}"`);
  const marta = (await notices(MARTA, ev, 'event_update'))[0];
  ok(marta?.title === 'Nuove note: Rooftop Session', `in her language (${marta?.title})`);
  const nina = await notices(NINA_U, await req(ev, NINA_D), 'deputy_gig_changed');
  ok(nina.length === 1 && nina[0]?.data?.skip_push === 'true' && nina[0]?.body === 'Wear all black', `Nina (sub, yes) gets it quietly too (${nina[0]?.body})`);
  ok((await notices(OLLIE_U, await req(ev, OLLIE_D))).length === 0, 'a sub who hasn’t answered is not bothered by notes');
  await as(JONAH, `UPDATE events SET notes = 'Wear all black, no logos' WHERE id = $1`, [ev]);
  const again = await notices(LEO, ev, 'event_update');
  ok(again.length === 1 && again[0]?.body === 'Wear all black, no logos', `a second edit replaces the unread line (${again.length})`);
  // Sam has no account: the notes are on their link (/deputy.html reads 253's extras).
  const tok = async (dep) => (await q('SELECT token FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2', [ev, dep]))[0]?.token;
  const sam = await q('SELECT public.bw_deputy_request_extras($1) AS x', [await tok(SAM_D)]);
  ok(sam[0]?.x?.notes === 'Wear all black, no logos', `Sam (no account) reads them on their link (${JSON.stringify(sam[0]?.x ?? sam[0]?.error)})`);
  const kim = await q('SELECT public.bw_deputy_request_extras($1) AS x', [await tok(KIM_D)]);
  ok(kim[0]?.x?.notes === 'Wear all black, no logos', 'a sub who said maybe too');
  const ollie = await q('SELECT public.bw_deputy_request_extras($1) AS x', [await tok(OLLIE_D)]);
  ok(ollie[0]?.x && !('notes' in ollie[0].x), 'not a sub who hasn’t answered');
}

// 281 + 300: cancelled, then a deleted one.
{
  const ev = await gig();
  const samReq = await req(ev, SAM_D);
  const r = await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  ok(!r.error, `the gig is cancelled (${r.error ?? 'ok'})`);
  ok((await notices(EMMA, ev, 'event_cancelled')).length === 1, '300: Emma (admin, not playing) is told');
  const sam = await queue(samReq);
  ok(sam.length === 1 && sam[0]?.kind === 'cancelled' && new Date(sam[0]?.send_after) <= new Date(Date.now() + 1000),
     `281: Sam (no account) gets a cancel email at once (${JSON.stringify(sam.map((s) => s.kind ?? s.error))})`);
  ok(/Rooftop Session is cancelled/.test(sam[0]?.content?.subject ?? ''), `"${sam[0]?.content?.subject}"`);

  const ev2 = await gig();
  const sam2 = await req(ev2, SAM_D);
  const d = await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev2]);
  ok(!d.error, `a gig deleted (${d.error ?? 'ok'})`);
  const mail = await q(`SELECT * FROM bw_sub_email_queue WHERE event_id = $1`, [ev2]);
  ok(mail.length === 1 && mail[0]?.kind === 'cancelled' && !mail[0]?.content?.token,
     `281: Sam is emailed for a deleted gig too, with no dead link (${JSON.stringify(mail.map((m) => m.kind ?? m.error))})`);
  ok(!!sam2, 'request existed');
  ok((await notices(EMMA, ev2, 'event_cancelled')).length === 1, '300: Emma is told of the delete');
}

// Unchanged: a burst of two changes for an unanswered member stays ONE row after a third.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET load_in_time = '18:00' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET venue_city = 'Queens' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET end_time = '23:30' WHERE id = $1`, [ev]);
  const marta = await notices(MARTA, ev, 'event_update');
  ok(marta.length === 1 && changesOf(marta[0]) === '["time","load-in / soundcheck","venue"]',
     `three changes, one row, in a fixed order (${marta.map(changesOf).join(' | ')})`);
}

// Review 12-21 (1): an admin who said no hears of a new date once (258), not
// twice; outside a change of the gig itself the admins who don't play are not
// added (a setlist saved goes to who plays).
{
  const ev = await gig();
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES ($1, '${EMMA}', 'declined', now())`, [ev]);
  const r = await as(JONAH, `UPDATE events SET event_date = '2099-01-23' WHERE id = $1`, [ev]);
  ok(!r.error, `the gig moves a day (${r.error ?? 'ok'})`);
  const emma = await notices(EMMA, ev);
  ok(emma.length === 1 && emma[0]?.data?.kind === 'date_changed_declined',
     `Emma (admin, said no) gets 258's notice only (${emma.map((n) => `${n.type}/${n.data?.kind}`).join(', ')})`);
  const ev2 = await gig();
  const ids = (await q('SELECT public.bw_event_recipient_ids($1, $2, false) AS ids', [ev2, BAND]))[0]?.ids ?? [];
  ok(!ids.includes(EMMA) && ids.includes(LEO), `outside a change of the gig, only who plays (${ids.length})`);
}

// Review 12-21 (2): a weekly rehearsal's time moves: the question names its next date, not its first.
{
  const ev = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, is_recurring, recurrence_rule, created_by)
                  VALUES ($1, $2, 'Monday Rehearsal', 'rehearsal', 'confirmed', '2020-01-06', '19:00', '22:00', true, '{"freq":"weekly"}', $3)`,
    [ev, BAND, JONAH]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES
    ($1, '${JONAH}', 'confirmed', now()), ($1, '${LEO}', 'confirmed', now()), ($1, '${MARTA}', 'pending', NULL)`, [ev]);
  const r = await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev]);
  ok(!r.error, `the rehearsal starts an hour later (${r.error ?? 'ok'})`);
  const next = (await q(`SELECT public.bw_series_date(public.bw_calendar_next_occurrence('{}'::jsonb, '2020-01-06',
                           (now() AT TIME ZONE 'America/New_York')::date), 'en') AS d`))[0]?.d;
  const first = (await q(`SELECT public.bw_series_date('2020-01-06', 'en') AS d`))[0]?.d;
  const leo = await notices(LEO, ev);
  ok(leo.length === 1 && (leo[0]?.body ?? '').includes(next) && !(leo[0]?.body ?? '').includes(first),
     `"${next}", not "${first}" (${leo.map((n) => n.body).join(' | ')})`);
  const marta = await notices(MARTA, ev);
  ok(marta.length === 1 && !(marta[0]?.body ?? '').includes('06/01'), `in Italian too (${marta[0]?.body})`);
}

// Review 12-21 (3): "past" is where the band is, not the server's UTC date.
{
  await db.query(`UPDATE bands SET time_zone = 'Etc/GMT+12' WHERE id = $1`, [BAND]);
  const ev = await gig();
  await db.query(`UPDATE events SET event_date = (now() AT TIME ZONE 'Etc/GMT+12')::date WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET notes = 'Park in the back' WHERE id = $1`, [ev]);
  const leo = await notices(LEO, ev, 'event_update');
  ok(leo.length === 1 && leo[0]?.body === 'Park in the back', `tonight's gig, band time: the new notes are told (${leo.length})`);
  await db.query(`UPDATE bands SET time_zone = NULL WHERE id = $1`, [BAND]);
  // Notes taken away: nothing to tell.
  await as(JONAH, `UPDATE events SET notes = NULL WHERE id = $1`, [ev]);
  const again = await notices(LEO, ev, 'event_update');
  ok(again.length === 1 && again[0]?.body === 'Park in the back', `notes cleared: no new line (${again.length})`);
}

// Review 12-21 (4): a newer notes line names the one it replaces (the app drops it).
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET notes = 'Wear all black' WHERE id = $1`, [ev]);
  const first = (await notices(LEO, ev, 'event_update'))[0]?.id;
  await as(JONAH, `UPDATE events SET notes = 'Wear all black, no logos' WHERE id = $1`, [ev]);
  const now = await notices(LEO, ev, 'event_update');
  ok(now.length === 1 && JSON.stringify(now[0]?.data?.replaces) === JSON.stringify([first]), `data.replaces = [${first}] (${JSON.stringify(now[0]?.data?.replaces)})`);
}

// Review 12-21 (5): a quote confirmed and renamed in one save: its old name stays its admins'.
{
  const ev = await gig();
  await db.query(`UPDATE events SET status = 'quote', quote_id = gen_random_uuid(), title = 'Smith Wedding (quote, $4k)' WHERE id = $1`, [ev]);
  await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET status = 'confirmed', title = 'Smith Wedding' WHERE id = $1`, [ev]);
  const leo = await notices(LEO, ev, 'event_update');
  ok(!leo.some((n) => n.data?.kind === 'details'), `no "New name … Was 'Smith Wedding (quote, $4k)'" (${leo.map((n) => n.body).join(' | ')})`);
  // Review 12-21 r4 (M1): nor Nina's, the sub who said yes.
  const nina = await notices(NINA_U, await req(ev, NINA_D), 'deputy_gig_changed');
  ok(!nina.some((n) => n.data?.kind === 'details'), `Nina neither (${nina.map((n) => `${n.title} / ${n.data?.b8_body ?? n.body}`).join(' | ')})`);
}

// Review 12-21 (L2): a row an app inserts is not merged into a bandmate's notice.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev]);
  const before = await notices(MARTA, ev, 'event_update');
  const r = await as(LEO, `INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
                           VALUES ($1, $2, 'event_update', 'Gig updated', 'fake', jsonb_build_object('event_id', $3::text, 'changes', '["time"]'::jsonb), $3::uuid, 'event')`,
                    [MARTA, BAND, ev]);
  const after = await notices(MARTA, ev, 'event_update');
  ok(!r.error && before.length === 1 && after.length === 2 && after.some((n) => n.id === before[0]?.id),
     `Marta's own notice stays (${r.error ?? after.length})`);
}

// Review 12-21 r2 (H1): moved twice within two minutes, a member asked again
// reads where the gig is now, not where it was in between.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET event_date = '2099-01-23' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET event_date = '2099-01-24' WHERE id = $1`, [ev]);
  const leo = await notices(LEO, ev);
  ok(leo.length === 1 && leo[0]?.type === 'event_invite' && /Jan 24/.test(leo[0]?.body ?? '') && !/Jan 23/.test(leo[0]?.body ?? '')
     && leo[0]?.data?.event_date === '2099-01-24',
     `one question, for Jan 24 (${leo.map((n) => `${n.type}: ${n.body} [${n.data?.event_date}]`).join(' | ')})`);
  const ev2 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev2]);
  await as(JONAH, `UPDATE events SET start_time = '22:00' WHERE id = $1`, [ev2]);
  const leo2 = await notices(LEO, ev2);
  ok(leo2.length === 1 && leo2[0]?.title === 'New time: Rooftop Session' && /from 8 PM to 10 PM/.test(leo2[0]?.body ?? ''),
     `the time twice: from 8 PM to 10 PM (${leo2.map((n) => `${n.title} / ${n.body}`).join(' | ')})`);
  const ev3 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev3]);
  await as(JONAH, `UPDATE events SET event_date = '2099-01-24' WHERE id = $1`, [ev3]);
  const leo3 = await notices(LEO, ev3);
  ok(leo3.length === 1 && leo3[0]?.title === 'New date: Rooftop Session' && /Jan 24 at 9:00 PM/.test(leo3[0]?.body ?? ''),
     `the time, then the day: "New date", Jan 24 at 9 PM (${leo3.map((n) => `${n.title} / ${n.body}`).join(' | ')})`);
}

// Review 12-21 r2 (H2): a private quote's subs are not told its notes, changes or cancel.
{
  const ev = await gig();
  await db.query(`UPDATE events SET status = 'pending', quote_id = gen_random_uuid() WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET notes = 'Client pays $4k, door code 1234' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  for (const [who, u, dep] of [['Nina', NINA_U, NINA_D], ['Ollie', OLLIE_U, OLLIE_D], ['Kim', KIM_U, KIM_D]]) {
    const n = await notices(u, await req(ev, dep));
    ok(n.length === 0, `${who} (sub) hears nothing of a private quote (${n.map((x) => x.title).join(' | ')})`);
  }
  const sam = await queue(await req(ev, SAM_D));
  ok(sam.length === 0, `Sam (no account) gets no email (${sam.map((x) => x.kind).join(', ')})`);
}

// Review 12-21 r2 (M1): a sub pinged twice from the app (an RPC, not a trigger) gets one notice.
{
  const ev = await gig();
  const r = await req(ev, NINA_D);
  const call = () => q(`SELECT public.bw_notify(ARRAY['${NINA_U}']::uuid[], NULL, 'deputy_gig_changed', 'Changed', 'x',
                         jsonb_build_object('kind', 'changed', 'deputy_request_id', $1::text, 'changes', '["time"]'::jsonb),
                         $1::uuid, 'deputy_request', interval '2 minutes') AS n`, [r]);
  const a = (await call())[0]?.n;
  const b = (await call())[0]?.n;
  ok(a === 1 && b === 0 && (await notices(NINA_U, r)).length === 1, `the second is throttled (${a}, ${b})`);
}

// Review 12-21 r2 (M2): a member asked again keeps the other changes when no event row
// changed in this transaction (195's "only this date" inserts the one-off).
{
  const ev = await gig();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS test_fire (ev uuid, u uuid);
    CREATE OR REPLACE FUNCTION test_fire_fn() RETURNS trigger LANGUAGE plpgsql AS $f$
    BEGIN
      PERFORM public.bw_notify(ARRAY[NEW.u], '${BAND}', 'event_update', 'Gig updated', 'new date, venue',
        jsonb_build_object('event_id', NEW.ev::text, 'changes', '["date","venue"]'::jsonb), NEW.ev, 'event');
      RETURN NULL;
    END $f$;
    DROP TRIGGER IF EXISTS test_fire_t ON test_fire;
    CREATE TRIGGER test_fire_t AFTER INSERT ON test_fire FOR EACH ROW EXECUTE FUNCTION test_fire_fn();`);
  await db.exec(`BEGIN; SELECT set_config('bw.reask', '${ev}:${LEO}', true); INSERT INTO test_fire VALUES ('${ev}', '${LEO}'); COMMIT;`);
  const leo = await notices(LEO, ev, 'event_update');
  ok(leo.length === 1, `the venue change is not dropped (${leo.length})`);
}

// Review 12-21 r3 (M1): the question a save asks and that save's own "updated"
// (195's "only this date": no event row changes) stay one notice, one push.
{
  const ev = await gig();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS test_fire2 (ev uuid, u uuid);
    CREATE OR REPLACE FUNCTION test_fire2_fn() RETURNS trigger LANGUAGE plpgsql AS $f$
    BEGIN
      PERFORM set_config('bw.reask', NEW.ev::text || ':' || NEW.u::text, true);
      INSERT INTO public.notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
      VALUES (NEW.u, '${BAND}', 'event_invite', 'Rehearsal moved: Weekly', 'are you still in?',
              jsonb_build_object('server', 'true', 'reask', true, 'event_id', NEW.ev::text), NEW.ev, 'event');
      PERFORM public.bw_notify(ARRAY[NEW.u], '${BAND}', 'event_update', 'Gig updated', 'new date',
        jsonb_build_object('event_id', NEW.ev::text, 'changes', '["date"]'::jsonb), NEW.ev, 'event');
      RETURN NULL;
    END $f$;
    DROP TRIGGER IF EXISTS test_fire2_t ON test_fire2;
    CREATE TRIGGER test_fire2_t AFTER INSERT ON test_fire2 FOR EACH ROW EXECUTE FUNCTION test_fire2_fn();`);
  await db.query(`UPDATE event_members SET status = 'pending' WHERE event_id = $1 AND user_id = $2`, [ev, LEO]);
  await db.exec(`INSERT INTO test_fire2 VALUES ('${ev}', '${LEO}')`);
  const leo = await notices(LEO, ev);
  ok(leo.length === 1 && leo[0]?.type === 'event_invite' && !leo[0]?.data?.replaces,
     `one question, not sent twice (${leo.map((n) => `${n.type}${n.data?.replaces ? ' replaces' : ''}`).join(', ')})`);
}

// Review 12-21 r3 (L1): a change queued for Sam, then the gig turns back into a private quote: no email.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev]);
  ok((await queue(await req(ev, SAM_D))).length === 1, 'a change is queued for Sam');
  await as(JONAH, `UPDATE events SET status = 'pending', quote_id = gen_random_uuid() WHERE id = $1`, [ev]);
  ok((await queue(await req(ev, SAM_D))).length === 0, 'and dropped when the gig turns private');
}

// Review 12-21 r4 (M2): the time and the street address in one save: Sam (said
// yes, no account) hears of both; Ollie (not answered) only of the time.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00', venue_address = '212 Water St' WHERE id = $1`, [ev]);
  const sam = await queue(await req(ev, SAM_D));
  ok(sam.length === 1 && JSON.stringify(sam[0]?.changes) === '["time","address"]', `Sam: ${JSON.stringify(sam[0]?.changes)}`);
}

// Review 12-21 r4 (L4): a sub without an account on a weekly rehearsal: the email names its next date.
{
  const ev = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, is_recurring, recurrence_rule, created_by)
                  VALUES ($1, $2, 'Monday Rehearsal', 'rehearsal', 'confirmed', '2020-01-06', '19:00', '22:00', true, '{"freq":"weekly"}', $3)`,
    [ev, BAND, JONAH]);
  await db.query(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by)
                  VALUES ($1, $2, '${SAM_D}', 'Sam', 'available', '${JONAH}')`, [BAND, ev]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev]);
  const next = (await q(`SELECT public.bw_calendar_next_occurrence('{}'::jsonb, '2020-01-06', (now() AT TIME ZONE public.bw_band_time_zone('${BAND}'))::date)::text AS d`))[0]?.d;
  const sam = await queue(await req(ev, SAM_D));
  ok(sam.length === 1 && sam[0]?.content?.day === next, `Sam's email: ${sam[0]?.content?.day}, not 2020-01-06 (next ${next})`);
}

// Review 12-21 r5 (M1): a gig already played, deleted or cancelled later: Sam
// (no account, said yes) gets no "cancelled" email; Emma (admin) nothing.
{
  for (const [how, over] of [['delete', 'past'], ['cancel', 'past'], ['delete', 'completed'], ['cancel', 'completed']]) {
    const ev = await gig();
    await db.query(over === 'past' ? `UPDATE events SET event_date = '2020-01-10' WHERE id = $1`
                                   : `UPDATE events SET status = 'completed' WHERE id = $1`, [ev]);
    const ninaReq = await req(ev, NINA_D);
    await db.query(`DELETE FROM notifications WHERE reference_id IN ($1, $2)`, [ev, ninaReq]);
    await db.query(`DELETE FROM bw_sub_email_queue WHERE event_id = $1`, [ev]);
    const r = how === 'delete' ? await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev])
                               : await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
    ok(!r.error, `a gig ${over}, ${how} (${r.error ?? 'ok'})`);
    const mail = await q(`SELECT * FROM bw_sub_email_queue WHERE event_id = $1`, [ev]);
    ok(mail.length === 0, `${over}, ${how}: no email to Sam (${JSON.stringify(mail.map((m) => m.kind ?? m.error))})`);
    ok((await notices(EMMA, ev)).length === 0, `${over}, ${how}: nothing to Emma`);
    ok((await q(`SELECT 1 FROM notifications WHERE reference_id = $1`, [ninaReq])).length === 0, `${over}, ${how}: no push to Nina (sub)`);
  }
}

// Review 12-21 r5 (L3): a sub email sent a month ago is not kept.
{
  await q(`INSERT INTO bw_sub_email_queue (band_id, kind, to_email, lang, sent_at, send_after) VALUES
           ('${BAND}', 'changed', 'old@example.com', 'en', now() - interval '31 days', now() - interval '31 days'),
           ('${BAND}', 'changed', 'recent@example.com', 'en', now() - interval '29 days', now() - interval '29 days'),
           ('${BAND}', 'changed', 'waiting@example.com', 'en', NULL, now() + interval '2 minutes')`);
  await q('SELECT public.bw_sub_email_flush()');
  const left = (await q(`SELECT to_email FROM bw_sub_email_queue WHERE to_email LIKE '%@example.com' AND band_id = '${BAND}'`)).map((x) => x.to_email);
  ok(!left.includes('old@example.com'), 'an email sent 31 days ago is gone');
  ok(left.includes('recent@example.com') && left.includes('waiting@example.com'), `one sent 29 days ago and one still waiting stay (${left.join(', ')})`);
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
