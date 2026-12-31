// Migration 298 (block 8, 12-20 plan: cases 278, 279, 280, 281, 299, 300):
// every change of a gig reaches who must know, once.
//
// PGlite with the real notice code: bw_notify and bw_active_band_member_ids
// (046), bw_event_recipient_ids (175), bw_trg_event_changed and
// bw_event_quote_private (178), the whole of 258 (asked again), bw_deputy_notify
// and bw_trg_deputy_gig_changed (086), then the migration under test. Stand-ins
// only for the quote / hold helpers 178 calls (no-ops: these gigs are no quotes)
// and the member check (073). The subs' emails go through the whole of 292, as
// it is: its limits, its "answered" rule and its claim.
// Failing first: with /dev/null as the migration every case FAILs.
//
// Then 290 (#731), which goes after 298 and re-creates two of its triggers' functions:
// every case holds with 290's bodies live (a third argument, /dev/null: 298 alone).
//
// Then 305 (final audit A1), last: the Dec 19 app's edit never puts a cancelled gig back on
// (a fourth argument, /dev/null: without 305 its cases FAIL).
//
//   cd <dir with @electric-sql/pglite> && node every_change_told_once.pglite.mjs <repo> [298-file] [290-file] [305-file]
//   node every_change_told_once.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/298_every_change_told_once.sql`;
const M290 = process.argv[4] ?? (process.argv[3] === '/dev/null' ? '/dev/null' : `${REPO}/supabase/migrations/290_cancel_gig_quiet_archive.sql`);
const M305 = process.argv[5] ?? (M290 === '/dev/null' ? '/dev/null' : `${REPO}/supabase/migrations/305_old_app_edit_keeps_cancelled.sql`);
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
  reply_note text, created_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), closed_reason text, responded_at timestamptz);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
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
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT to_char(p_date, 'DD/MM') $f$;
-- 182's next date, for a weekly rule only (what these cases use).
CREATE FUNCTION public.bw_calendar_next_occurrence(p_rule jsonb, p_start date, p_from date) RETURNS date LANGUAGE sql AS $f$
  SELECT CASE WHEN p_from <= p_start THEN p_start ELSE p_start + (((p_from - p_start) + 6) / 7) * 7 END $f$;
`);
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_event_status_cancelled'));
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
  // PGlite's clock counts whole milliseconds: two saves are never at the same instant.
  await new Promise((r) => setTimeout(r, 2));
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

/** Sam's answer, as 292's reply link writes it with the address; 'pending': not answered. */
const samSaid = (ev, status) => db.exec(`BEGIN; SELECT set_config('bw.deputy_reply', '1', true);
  UPDATE deputy_requests SET status = '${status}', responded_at = ${status === 'pending' ? 'NULL' : 'now()'},
    answered_email = ${status === 'pending' ? 'NULL' : "'sam@example.com'"} WHERE event_id = '${ev}' AND deputy_id = '${SAM_D}'; COMMIT;`);

let seq = 100;
const FUTURE = '2099-01-22';
/** Rooftop Session, Fri Jan 22 2099 at 8 PM: Jonah (admin) and Leo going, Marta not answered; subs Nina (yes),
 *  Sam (no account, yes), Ollie (not answered), Kim (maybe). Emma (admin) doesn't play. */
async function gig() {
  const ev = id(seq++);
  // Another week: 292's limits count each case on its own.
  await db.query(`UPDATE sub_email_outbox SET created_at = created_at - interval '8 days', send_after = send_after - interval '8 days'`);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, venue_city, notes, created_by)
                  VALUES ($1, $2, 'Rooftop Session', 'gig', 'confirmed', $3, '20:00', '23:00', 'The Roof', 'Brooklyn', 'Bring the long cable', $4)`,
    [ev, BAND, FUTURE, JONAH]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES
    ($1, '${JONAH}', 'confirmed', now()), ($1, '${LEO}', 'confirmed', now()), ($1, '${MARTA}', 'pending', NULL)`, [ev]);
  await db.query(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by) VALUES
    ($1, $2, '${NINA_D}', 'Nina', 'available', '${JONAH}'), ($1, $2, '${SAM_D}', 'Sam', 'available', '${JONAH}'),
    ($1, $2, '${OLLIE_D}', 'Ollie', 'pending', '${JONAH}'), ($1, $2, '${KIM_D}', 'Kim', 'maybe', '${JONAH}')`, [BAND, ev]);
  // Sam said yes through the link, from this address (292 writes it with the answer).
  await samSaid(ev, 'available');
  return ev;
}
const req = async (ev, dep) => (await q('SELECT id FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2', [ev, dep]))[0]?.id;
const notices = async (u, ref, type) => q(
  'SELECT * FROM notifications WHERE user_id = $1 AND reference_id = $2 AND ($3::text IS NULL OR type = $3) ORDER BY created_at, id', [u, ref, type ?? null]);
const queue = async (reqId) => q(`SELECT * FROM sub_email_outbox WHERE request_id = $1 AND reason IS NULL AND replaced_at IS NULL ORDER BY created_at`, [reqId]);
const changesOf = (n) => JSON.stringify(n?.data?.changes ?? null);

// 292 as it is (its guard wants 270's trigger function; the emails it would send are recorded).
await db.exec(readFileSync(`${REPO}/supabase/tests/fixtures/before_292.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/292_lineup_spots.sql`, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(M290, 'utf8'));
await db.exec(readFileSync(M305, 'utf8'));
const with290 = M290 !== '/dev/null';

// First thing in a session (nothing planned yet): a cancel reaches Sam.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  ok((await queue(await req(ev, SAM_D))).map((s) => s.kind).join() === 'cancelled', 'the first email of a session can be a cancel');
}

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
  const samReq = await req(ev, SAM_D);
  const sam = await queue(samReq);
  ok(sam.length === 1 && sam[0]?.kind === 'changed' && JSON.stringify(sam[0]?.payload?.gigs?.[0]?.changes) === '["time","venue"]',
     `278/279: Sam (no account) gets one email with both changes (${JSON.stringify(sam.map((s) => s.payload?.gigs?.[0]?.changes ?? s.error))})`);
  ok(sam[0]?.payload?.subject === 'A gig you were asked to play has changed', `… with a fixed subject, "${sam[0]?.payload?.subject}"`);
  ok(/Velvet Static changed Rooftop Session/.test(sam[0]?.payload?.gigs?.[0]?.intro ?? ''), `… "${sam[0]?.payload?.gigs?.[0]?.intro}"`);
  ok(!/token/.test(JSON.stringify(sam[0]?.payload ?? 'token')), 'the link to their page is not in the outbox');
  ok(new Date(sam[0]?.send_after) > new Date(Date.now() + 60_000), 'the email waits (a second change joins it)');

  // It is going out right now: the next change gets its own email. It names the first
  // ones too: the send may still fail, and it is not tried again (Opus re-check 12-21).
  await q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE id = $1', [sam[0]?.id]);
  await as(JONAH, `UPDATE events SET load_in_time = '17:00' WHERE id = $1`, [ev]);
  const later = await queue(samReq);
  ok(later.length === 2 && JSON.stringify(later[1]?.payload?.gigs?.[0]?.changes) === '["time","load-in / soundcheck","venue"]' && JSON.stringify(later[0]?.payload?.gigs?.[0]?.changes) === '["time","venue"]',
     `a change while the first is being sent: a second email (${JSON.stringify(later.map((s) => s.payload?.gigs?.[0]?.changes))})`);
  // The gig is called off: the change still waiting is not sent, the cancel is.
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  const off = await queue(samReq);
  ok(off.length === 2 && off[1]?.kind === 'cancelled', `then cancelled: the waiting change is dropped (${off.map((s) => s.kind).join(', ')})`);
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
  // Audit of the release, S2: only the band's own songs are on its subs' links, whatever set list the gig names.
  const [list, own, theirs] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await db.exec(`INSERT INTO songs (id, band_id, title) SELECT '${own}', band_id, 'Valerie' FROM events WHERE id = '${ev}';
    INSERT INTO songs (id, band_id, title) VALUES ('${theirs}', '${crypto.randomUUID()}', 'Another band''s song');
    INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${list}', '${own}', 0, 1), ('${list}', '${theirs}', 1, 1);
    UPDATE events SET setlist_id = '${list}' WHERE id = '${ev}'`);
  const songs = (await q('SELECT public.bw_deputy_request_extras($1) AS x', [await tok(SAM_D)]))[0]?.x?.setlist?.map((s) => s.title);
  ok(JSON.stringify(songs) === '["Valerie"]', `S2: a sub's link shows the band's songs only (${JSON.stringify(songs)})`);
}

// 281 + 300: cancelled, then a deleted one.
{
  const ev = await gig();
  const samReq = await req(ev, SAM_D);
  const r = await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  ok(!r.error, `the gig is cancelled (${r.error ?? 'ok'})`);
  ok((await notices(EMMA, ev, 'event_cancelled')).length === 1, '300: Emma (admin, not playing) is told');
  const sam = await queue(samReq);
  ok(sam.length === 1 && sam[0]?.kind === 'cancelled' && sam[0]?.send_after,
     `281: Sam (no account) gets a cancel email (${JSON.stringify(sam.map((s) => s.kind ?? s.error))})`);
  ok(sam[0]?.payload?.subject === 'A gig you were asked to play is cancelled' && /cancelled Rooftop Session/.test(sam[0]?.payload?.gigs?.[0]?.intro ?? ''),
     `"${sam[0]?.payload?.subject}" / "${sam[0]?.payload?.gigs?.[0]?.intro}"`);

  const ev2 = await gig();
  const sam2 = await req(ev2, SAM_D);
  const d = await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev2]);
  ok(!d.error, `a gig deleted (${d.error ?? 'ok'})`);
  const mail = await queue(sam2);
  ok(mail.length === 1 && mail[0]?.kind === 'cancelled' && mail[0]?.payload?.gigs?.[0]?.date === FUTURE,
     `281: Sam is emailed for a deleted gig too, once (${JSON.stringify(mail.map((m) => m.kind ?? m.error))})`);
  ok(!!sam2, 'request existed');

  // A sub with no account who has not answered yet (278, 281).
  const ev3 = await gig();
  await samSaid(ev3, 'pending');
  ok((await q('SELECT responded_at FROM deputy_requests WHERE event_id = $1 AND deputy_id = $2', [ev3, SAM_D]))[0]?.responded_at === null, 'Sam has not answered');
  const sam3 = await req(ev3, SAM_D);
  await as(JONAH, `UPDATE events SET event_date = '2099-01-23' WHERE id = $1`, [ev3]);
  ok((await queue(sam3)).map((s) => s.kind).join() === 'changed', '278: Sam, not answered, hears of the new date');
  await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev3]);
  ok((await queue(sam3)).map((s) => s.kind).join() === 'cancelled', '281: and of the delete, instead of the change');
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

// Audit 12-21 (2): moved by mistake and put back within two minutes: it says it is back
// as it was, never "moved from 8 PM to 8 PM" or "new time".
{
  const said = (l) => l.map((n) => `${n.type}: ${n.title} / ${n.body} ${changesOf(n)}`).join(' | ');
  const YES = '2026-12-01 10:00:00+00';
  const rsvp = async (e, u) => (await q(`SELECT status::text AS status, responded_at = '${YES}' AS same FROM event_members WHERE event_id = $1 AND user_id = $2`, [e, u]))[0];
  const ev = await gig();
  await db.query(`UPDATE event_members SET responded_at = '${YES}' WHERE event_id = $1 AND user_id = '${LEO}'`, [ev]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev]);
  const asked = (await notices(LEO, ev))[0];
  ok((await rsvp(ev, LEO)).status === 'pending' && asked?.type === 'event_invite', 'the time moves: Leo is asked again');
  // Seen in the inbox, not answered yet.
  await db.query(`UPDATE notifications SET read = true WHERE id = $1`, [asked?.id]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev]);
  const leo = await notices(LEO, ev);
  ok(leo.length === 1 && leo[0]?.type === 'event_update' && leo[0]?.title === 'Back as planned: Rooftop Session'
     && /Jan 22 · 8 PM, as before\. Your answer still counts\.$/.test(leo[0]?.body ?? '') && !leo[0]?.read && leo[0]?.primary_action == null,
     `the time put back, Leo (was going) (${said(leo)})`);
  ok(leo[0]?.data?.was_question === true && JSON.stringify(leo[0]?.data?.replaces) === JSON.stringify([asked?.id]), 'it takes the place of the question, on the phone too');
  ok((await rsvp(ev, LEO)).status === 'confirmed' && (await rsvp(ev, LEO)).same, `his yes is a yes again, as he gave it (${JSON.stringify(await rsvp(ev, LEO))})`);
  ok((await rsvp(ev, MARTA)).status === 'pending', 'Marta had not answered: still to answer');
  const emma = await notices(EMMA, ev);
  ok(emma.length === 1 && emma[0]?.title === 'Back as planned: Rooftop Session' && /Jan 22 · 8 PM, as before\.$/.test(emma[0]?.body ?? '') && changesOf(emma[0]) === '[]',
     `Emma (admin, not asked) (${said(emma)})`);
  const marta = await notices(MARTA, ev);
  ok(marta.length === 1 && marta[0]?.title === 'Come previsto: Rooftop Session' && / · 20:00, come prima\.$/.test(marta[0]?.body ?? ''), `Marta, in Italian (${said(marta)})`);
  // Moved again after all: the ordinary question, from the first time.
  await as(JONAH, `UPDATE events SET start_time = '22:00' WHERE id = $1`, [ev]);
  const again = await notices(LEO, ev);
  ok(again.length === 1 && /from 8 PM to 10 PM/.test(again[0]?.body ?? ''), `then moved for real (${said(again)})`);
  const emma2 = await notices(EMMA, ev);
  ok(emma2.length === 1 && emma2[0]?.title === 'New time: Rooftop Session' && /Was 8 PM · now 10 PM/.test(emma2[0]?.body ?? ''), `Emma too (${said(emma2)})`);

  const ev2 = await gig();
  await as(JONAH, `UPDATE events SET event_date = '2099-01-23' WHERE id = $1`, [ev2]);
  await as(JONAH, `UPDATE events SET event_date = '${FUTURE}', venue_name = 'Union Pool' WHERE id = $1`, [ev2]);
  const leo2 = await notices(LEO, ev2);
  ok(leo2.length === 1 && leo2[0]?.title === 'Back as planned: Rooftop Session' && /Your answer still counts\. Also new: venue\.$/.test(leo2[0]?.body ?? '') && (await rsvp(ev2, LEO)).status === 'confirmed',
     `the date put back with a new place, Leo (${said(leo2)})`);
  const emma3 = await notices(EMMA, ev2);
  ok(emma3.length === 1 && /as before\. Also new: venue\.$/.test(emma3[0]?.body ?? '') && changesOf(emma3[0]) === '["venue"]', `Emma (${said(emma3)})`);

  // Only the start is back: the end did change, and is still told.
  const ev3 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00', end_time = '23:59' WHERE id = $1`, [ev3]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev3]);
  const leo3 = await notices(LEO, ev3);
  ok(leo3.length === 1 && !/from 8 PM to 8 PM/.test(leo3[0]?.body ?? '') && /Also new: time\.$/.test(leo3[0]?.body ?? ''), `the end stays moved, Leo (${said(leo3)})`);
  ok((await rsvp(ev3, LEO)).status === 'confirmed', 'an end alone never asks again: his yes is back');
  const emma4 = await notices(EMMA, ev3);
  ok(emma4.length === 1 && changesOf(emma4[0]) === '["time"]' && !/Back as/.test(emma4[0]?.title ?? ''), `Emma (${said(emma4)})`);

  // Two moves, then back: still his first answer. A "maybe" comes back as a maybe; a no given meanwhile stays.
  const ev5 = await gig();
  await db.query(`UPDATE event_members SET status = 'maybe' WHERE event_id = $1 AND user_id = '${LEO}'`, [ev5]);
  await as(EMMA, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev5]);
  await as(EMMA, `UPDATE events SET start_time = '22:00' WHERE id = $1`, [ev5]);
  await db.query(`UPDATE event_members SET status = 'declined' WHERE event_id = $1 AND user_id = '${JONAH}'`, [ev5]);
  await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev5]);
  ok((await rsvp(ev5, LEO)).status === 'maybe' && (await rsvp(ev5, JONAH)).status === 'declined',
     `a maybe is a maybe again, a no said meanwhile stays (${(await rsvp(ev5, LEO)).status}, ${(await rsvp(ev5, JONAH)).status})`);

  // Review 12-21 r3: whoever puts it back, whatever was read and whatever else is saved with it.
  // Emma plays too: Jonah moves it, she puts it back. Hers is a yes again; so is his, never asked about 9 PM.
  const ev6 = await gig();
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES ($1, '${EMMA}', 'confirmed', '${YES}')`, [ev6]);
  await db.query(`UPDATE event_members SET responded_at = '${YES}' WHERE event_id = $1 AND user_id = '${JONAH}'`, [ev6]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev6]);
  await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev6]);
  ok((await rsvp(ev6, EMMA)).status === 'confirmed' && (await rsvp(ev6, EMMA)).same && (await notices(EMMA, ev6)).length === 0,
     `who puts it back has their yes back, and no old question (${JSON.stringify(await rsvp(ev6, EMMA))}, ${said(await notices(EMMA, ev6))})`);
  const jon = await notices(JONAH, ev6);
  ok((await rsvp(ev6, JONAH)).status === 'confirmed' && (await rsvp(ev6, JONAH)).same && jon.length === 1 && jon[0]?.title === 'Back as planned: Rooftop Session',
     `who moved it keeps theirs, told once, not asked (${JSON.stringify(await rsvp(ev6, JONAH))}, ${said(jon)})`);
  // Jonah moved it and only then said yes: that yes was for 9 PM.
  const ev7 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev7]);
  await db.query(`UPDATE event_members SET responded_at = now() WHERE event_id = $1 AND user_id = '${JONAH}'`, [ev7]);
  await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev7]);
  ok((await rsvp(ev7, JONAH)).status === 'pending' && (await notices(JONAH, ev7))[0]?.type === 'event_invite', 'a yes given only for 9 PM is asked again');

  const read = (e) => db.query(`UPDATE notifications SET read = true WHERE reference_id = $1 AND user_id = '${LEO}'`, [e]);
  for (const [what, between, re] of [['the place', `venue_name = 'Union Pool'`, /still counts\. Also new: venue\.$/], ['the time again', `start_time = '22:00'`, /still counts\.$/]]) {
    const e = await gig();
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await read(e);
    await as(JONAH, `UPDATE events SET ${between} WHERE id = $1`, [e]);
    await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e]);
    const l = await notices(LEO, e);
    ok((await rsvp(e, LEO)).status === 'confirmed' && l.length === 1 && l[0]?.title === 'Back as planned: Rooftop Session' && re.test(l[0]?.body ?? ''),
       `question read, ${what} changed, then back: his yes, one notice (${said(l)})`);
  }

  for (const [what, before, save, titles] of [
    ['confirmed', `status = 'tentative'`, `status = 'confirmed'`, 2],
    ['called off', `status = 'confirmed'`, `status = 'cancelled'`, 1]]) {
    const e = await gig();
    await db.query(`UPDATE events SET ${before} WHERE id = $1`, [e]);
    await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [e]);
    await db.query(`UPDATE event_members SET status = 'confirmed' WHERE event_id = $1 AND user_id = '${LEO}'`, [e]);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    const was = (await rsvp(e, LEO)).status;
    await as(JONAH, `UPDATE events SET start_time = '20:00', ${save} WHERE id = $1`, [e]);
    const l = await notices(LEO, e);
    ok(was === 'pending' && (await rsvp(e, LEO)).status === 'confirmed' && l.length === titles && !l.some((n) => n.type === 'event_invite'),
       `put back and ${what} in one save: his yes, no old question (${was}, ${said(l)})`);
  }
  // A whole residency put back: one summary tells it (250), so no line per gig.
  const ev8 = await gig();
  const series = id(9901);
  await db.query(`UPDATE events SET series_id = $2 WHERE id = $1`, [ev8, series]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev8]);
  await db.exec(fnFrom('250_gig_residency.sql', 'bw_trg_gig_series_bulk_quiet'));
  await db.exec(`CREATE TRIGGER bw_notifications_0_gig_series_bulk BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_gig_series_bulk_quiet();`);
  await db.exec(`BEGIN; INSERT INTO gig_series_bulk_marks VALUES (txid_current(), '${series}'); UPDATE events SET start_time = '20:00' WHERE id = '${ev8}'; COMMIT;`);
  await db.exec(`DROP TRIGGER bw_notifications_0_gig_series_bulk ON public.notifications;`);
  ok((await rsvp(ev8, LEO)).status === 'confirmed' && !(await notices(LEO, ev8)).some((n) => n.type === 'event_invite'),
     `a whole residency put back: his yes, no old question (${said(await notices(LEO, ev8))})`);

  // Review 12-21 r4: the whole lineup had said yes, nobody else on it (no "updated" notice left to go by).
  const trio = async (at = `'${YES}'`) => {
    const e = await gig();
    await db.query(`DELETE FROM event_members WHERE event_id = $1 AND user_id = '${MARTA}'`, [e]);
    await db.query(`DELETE FROM deputy_requests WHERE event_id = $1`, [e]);
    await db.query(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, '${EMMA}', 'confirmed')`, [e]);
    await db.query(`UPDATE event_members SET responded_at = ${at} WHERE event_id = $1`, [e]);
    return e;
  };
  const all = async (e) => (await q(`SELECT string_agg(status::text, ',' ORDER BY user_id) AS s FROM event_members WHERE event_id = $1`, [e]))[0]?.s;
  const yes3 = 'confirmed,confirmed,confirmed';
  for (const [there, back] of [[JONAH, EMMA], [EMMA, JONAH], [LEO, EMMA]]) {
    const e = await trio();
    await as(there, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await as(back, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e]);
    const l = [EMMA, LEO, JONAH].filter((u) => u !== back);
    const told = (await Promise.all(l.map((u) => notices(u, e)))).map((n) => said(n));
    ok(await all(e) === yes3 && told.every((t) => /^event_update: Back as planned/.test(t)), `three yeses, moved and put back by two people: three yeses, all told (${await all(e)}; ${told.join(' || ')})`);
  }
  // Moved by one, moved again and put back by another. An answer with no date (the gig's creator) counts too.
  for (const at of [`'${YES}'`, 'NULL']) {
    const e = await trio(at);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await as(EMMA, `UPDATE events SET start_time = '22:00' WHERE id = $1`, [e]);
    await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e]);
    ok(await all(e) === yes3 && !(await notices(JONAH, e)).some((n) => n.type === 'event_invite'), `8, 9, 10, back to 8, answers ${at}: three yeses (${await all(e)}, ${said(await notices(JONAH, e))})`);
  }
  // The place changes, then Jonah says yes at 8, then he moves it: his yes was for 8 PM.
  const ev9 = await trio();
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev9]);
  await db.query(`UPDATE event_members SET responded_at = now() WHERE event_id = $1 AND user_id = '${JONAH}'`, [ev9]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev9]);
  await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev9]);
  ok(await all(ev9) === yes3, `a yes given before the time moved counts, whatever changed before (${await all(ev9)})`);
  // One answer that can't be written back (or was given at that moment) doesn't take the others with it.
  for (const [what, act] of [['fails', `RAISE EXCEPTION 'test'`], ['is not written', 'RETURN NULL']]) {
    const e = await trio();
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await db.exec(`CREATE FUNCTION test_leo() RETURNS trigger LANGUAGE plpgsql AS $t$ BEGIN ${act}; END $t$;
      CREATE TRIGGER test_leo_t BEFORE UPDATE ON event_members FOR EACH ROW WHEN (NEW.user_id = '${LEO}') EXECUTE FUNCTION test_leo();`);
    await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e]);
    await db.exec(`DROP TRIGGER test_leo_t ON event_members; DROP FUNCTION test_leo();`);
    const l = await notices(LEO, e);
    ok((await rsvp(e, JONAH)).status === 'confirmed' && (await rsvp(e, EMMA)).status === 'confirmed' && !l.some((n) => /still counts/.test(n.body)),
       `Leo's ${what}: the others have theirs, he is not told it counts (${await all(e)}, ${said(l)})`);
  }

  // Review 12-21 r5: an answer given for 9 PM is never one for 8 PM, whatever changed before and after it.
  const says = (e, u, st) => db.query(`UPDATE event_members SET status = '${st}', responded_at = now() WHERE event_id = $1 AND user_id = '${u}'`, [e]);
  const e10 = await trio();
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [e10]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e10]);
  await read(e10);
  await new Promise((r) => setTimeout(r, 2));
  await says(e10, JONAH, 'maybe');
  await as(JONAH, `UPDATE events SET venue_name = 'Baby''s All Right' WHERE id = $1`, [e10]);
  await as(EMMA, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e10]);
  ok((await rsvp(e10, JONAH)).status === 'pending' && (await notices(JONAH, e10)).some((n) => n.type === 'event_invite') && (await rsvp(e10, LEO)).status === 'confirmed',
     `place, time, place, back: a maybe for 9 PM is asked again (${await all(e10)}, ${said(await notices(JONAH, e10))})`);
  // The end moved first, then the start there and back: the new end is still told.
  const e11 = await trio();
  await as(JONAH, `UPDATE events SET end_time = '23:30' WHERE id = $1`, [e11]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e11]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e11]);
  const l11 = await notices(LEO, e11);
  ok(l11.length === 1 && /still counts\. Also new: time\.$/.test(l11[0]?.body ?? '') && (await rsvp(e11, LEO)).status === 'confirmed', `a new end is not lost with the put-back (${said(l11)})`);
  // Yes at 8, no at 9, maybe at 8 again: the maybe is the one that comes back.
  const e12 = await trio();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e12]);
  await says(e12, EMMA, 'declined');
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e12]);
  await says(e12, EMMA, 'maybe');
  await as(EMMA, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e12]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [e12]);
  ok((await rsvp(e12, EMMA)).status === 'maybe', `the last answer for 8 PM, not the first (${(await rsvp(e12, EMMA)).status})`);

  // The end alone, moved twice: a change like any other.
  const ev4 = await gig();
  await as(JONAH, `UPDATE events SET end_time = '23:30' WHERE id = $1`, [ev4]);
  await as(JONAH, `UPDATE events SET end_time = '23:45' WHERE id = $1`, [ev4]);
  const emma5 = await notices(EMMA, ev4);
  ok(emma5.length === 1 && changesOf(emma5[0]) === '["time"]' && !/Back as/.test(emma5[0]?.title ?? ''), `the end alone, twice (${said(emma5)})`);
}

// 290 (applied after this one) calls bw_b8_event_past by name: without it every sub notice stops.
ok((await q(`SELECT to_regprocedure('public.bw_b8_event_past(uuid, date, boolean)') IS NOT NULL AS is_there`))[0]?.is_there === true, '298 keeps bw_b8_event_past for 290');

// Audit 12-21 (5): a gig that is over is only put right in the archive: nobody is told.
{
  for (const [what, prep] of [['gone', `event_date = current_date - 20`], ['marked as played', `status = 'completed'`]]) {
    const ev = await gig();
    await db.query(`UPDATE events SET ${prep} WHERE id = $1`, [ev]);
    await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [ev]);
    await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev]);
    await as(JONAH, `UPDATE events SET start_time = '19:00' WHERE id = $1`, [ev]);
    const all = await q(`SELECT type, title FROM notifications WHERE reference_id = $1`, [ev]);
    ok(all.length === 0, `a gig ${what}, corrected: no notice (${all.map((n) => n.title).join(' | ')})`);
  }
  // Yesterday's gig, 11 PM to 5 AM, at 2 AM where the band is: still on.
  const hour = new Date().getUTCHours();
  const off = ((hour - 2 + 36) % 24) - 12;
  const zone = `Etc/GMT${off >= 0 ? '+' : ''}${off}`;
  const tz0 = (await q(`SELECT time_zone FROM bands WHERE id = '${BAND}'`))[0]?.time_zone ?? null;
  await db.query(`UPDATE bands SET time_zone = $1 WHERE id = '${BAND}'`, [zone]);
  for (const [end, told] of [['05:00', 1], ['01:00', 0]]) {
    const late = await gig();
    await db.query(`UPDATE events SET event_date = (now() AT TIME ZONE '${zone}')::date - 1, start_time = '23:00', end_time = '${end}' WHERE id = $1`, [late]);
    await db.query(`DELETE FROM notifications WHERE reference_id IN ($1, $2)`, [late, await req(late, NINA_D)]);
    await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [late]);
    const l = await notices(LEO, late);
    ok(l.length === told, `last night's gig until ${end}, at 2 AM: ${told ? 'still told' : 'over, not told'} (${l.length})`);
    // Nina, a sub with an account, the same: a new place, new notes, then a cancel. 290 re-creates this trigger, from this 298's body.
    const n = await notices(NINA_U, await req(late, NINA_D), 'deputy_gig_changed');
    ok(n.length === told, `… and its sub ${told ? 'too' : 'neither'}: a new place (${n.length})`);
    for (const [what, set] of [['new notes', `notes = 'Side door'`], ['a cancel', `status = 'cancelled'`]]) {
      await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [await req(late, NINA_D)]);
      await as(JONAH, `UPDATE events SET ${set} WHERE id = $1`, [late]);
      const heard = await notices(NINA_U, await req(late, NINA_D));
      ok(heard.length === told, `… ${what} (${heard.length})`);
    }
  }
  await db.query(`UPDATE bands SET time_zone = $1 WHERE id = '${BAND}'`, [tz0]);
  const ev = await gig();
  await db.query(`UPDATE events SET event_date = current_date - 20 WHERE id = $1`, [ev]);
  await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET event_date = '${FUTURE}' WHERE id = $1`, [ev]);
  ok((await notices(MARTA, ev, 'event_update')).length === 1, 'moved from the past to a day to come: told');
}

// The subs too. With an account it says so. Without one the email still goes, with
// the date and time as they are now: they may have read the other on their page, in
// a reminder or in an email being sent, and nothing here knows it.
{
  const said = (l) => l.map((n) => `${n.title} / ${n.body} ${changesOf(n)}`).join(' | ');
  const mail = async (ev) => (await queue(await req(ev, SAM_D))).filter((x) => x.kind === 'changed' && !x.claimed_at);
  const told = (l) => l.map((x) => `${JSON.stringify(x.payload?.gigs?.[0]?.changes)} ${x.payload?.gigs?.[0]?.when}`).join(' | ');
  for (const [what, there, back] of [['time', `start_time = '21:00'`, `start_time = '20:00'`], ['date', `event_date = '2099-01-23'`, `event_date = '${FUTURE}'`]]) {
    const ev = await gig();
    await as(JONAH, `UPDATE events SET ${there} WHERE id = $1`, [ev]);
    // Read on their page, then answered.
    await samSaid(ev, 'available');
    await as(JONAH, `UPDATE events SET ${back} WHERE id = $1`, [ev]);
    const nina = await notices(NINA_U, await req(ev, NINA_D));
    ok(nina.length === 1 && nina[0]?.title === 'Back as planned: Rooftop Session' && /Jan 22 · 8 PM, as before\.$/.test(nina[0]?.body ?? ''), `the ${what} put back, Nina (${said(nina)})`);
    const sam = await mail(ev);
    ok(sam.length === 1 && /Jan 22 · 8 PM$/.test(sam[0]?.payload?.gigs?.[0]?.when ?? ''), `the ${what} put back: one email to Sam, as it is now (${told(sam)})`);
  }
  const ev2 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev2]);
  await db.query(`UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE request_id = $1 AND kind = 'changed'`, [await req(ev2, SAM_D)]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev2]);
  const again = await mail(ev2);
  ok(again.length === 1 && / 8 PM$/.test(again[0]?.payload?.gigs?.[0]?.when ?? ''), `one that may have gone is corrected (${told(again)})`);
  // Called off, back on at the first time, then moved again, all before any email went.
  const ev3 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev3]);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev3]);
  await as(JONAH, `UPDATE events SET status = 'confirmed', start_time = '20:00' WHERE id = $1`, [ev3]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev3]);
  const last = await mail(ev3);
  ok(last.length === 1 && / 9 PM$/.test(last[0]?.payload?.gigs?.[0]?.when ?? ''), `off, on at 8, then 9: told 9 PM (${told(last)})`);
}

// A gig with no start time, and one more change after the put-back.
{
  const said = (l) => l.map((n) => `${n.title} / ${n.body} ${changesOf(n)}`).join(' | ');
  const ev = await gig();
  await db.query(`UPDATE events SET start_time = NULL WHERE id = $1`, [ev]);
  await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [ev]);
  for (const t of [`'20:00'`, `'21:00'`, `'20:00'`]) await as(JONAH, `UPDATE events SET start_time = ${t} WHERE id = $1`, [ev]);
  const emma = await notices(EMMA, ev);
  ok(emma.length === 1 && !/as before/.test(emma[0]?.body ?? '') && changesOf(emma[0]) === '["time"]', `there was no time: 8 PM is new (${said(emma)})`);
  await as(JONAH, `UPDATE events SET start_time = NULL WHERE id = $1`, [ev]);
  const none = await notices(EMMA, ev);
  ok(none.length === 1 && /Jan 22, as before\.$/.test(none[0]?.body ?? ''), `no time again: as before (${said(none)})`);
  const ev2 = await gig();
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev2]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev2]);
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev2]);
  const emma2 = await notices(EMMA, ev2);
  ok(emma2.length === 1 && /8 PM, as before\. Also new: venue\.$/.test(emma2[0]?.body ?? ''), `a new place after the put-back says both (${said(emma2)})`);
}

// Audit 12-21 (3): the phone replaces a notice only with the one that took its place:
// a burst shares data.push_key, a later change has its own.
{
  const ev = await gig();
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [ev]);
  const first = (await notices(EMMA, ev))[0];
  await as(JONAH, `UPDATE events SET load_in_time = '18:00' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET venue_city = 'Queens' WHERE id = $1`, [ev]);
  const third = (await notices(EMMA, ev))[0];
  ok(first && first.data?.push_key === undefined && third?.id !== first.id && third?.data?.push_key === first.id,
     `three changes in a burst keep the first one's key (${first?.id} → ${third?.data?.push_key})`);
  await db.query(`UPDATE notifications SET created_at = created_at - interval '3 hours' WHERE reference_id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET load_in_time = '17:00' WHERE id = $1`, [ev]);
  const later = await notices(EMMA, ev);
  ok(later.length === 2 && later[1]?.data?.push_key === undefined, `three hours later: its own (${later.map((n) => n.data?.push_key).join(' | ')})`);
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
  ok(sam.length === 1 && JSON.stringify(sam[0]?.payload?.gigs?.[0]?.changes) === '["time","address"]', `Sam: ${JSON.stringify(sam[0]?.payload?.gigs?.[0]?.changes)}`);
}

// Review 12-21 r4 (L4): a sub without an account on a weekly rehearsal: the email names its next date.
{
  const ev = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, is_recurring, recurrence_rule, created_by)
                  VALUES ($1, $2, 'Monday Rehearsal', 'rehearsal', 'confirmed', '2020-01-06', '19:00', '22:00', true, '{"freq":"weekly"}', $3)`,
    [ev, BAND, JONAH]);
  await db.query(`INSERT INTO deputy_requests (band_id, event_id, deputy_id, deputy_name, status, created_by)
                  VALUES ($1, $2, '${SAM_D}', 'Sam', 'available', '${JONAH}')`, [BAND, ev]);
  await samSaid(ev, 'available');
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [ev]);
  const next = (await q(`SELECT public.bw_calendar_next_occurrence('{}'::jsonb, '2020-01-06', (now() AT TIME ZONE public.bw_band_time_zone('${BAND}'))::date)::text AS d`))[0]?.d;
  const sam = await queue(await req(ev, SAM_D));
  ok(sam.length === 1 && sam[0]?.payload?.gigs?.[0]?.date === next, `Sam's email: ${sam[0]?.payload?.gigs?.[0]?.date}, not 2020-01-06 (next ${next})`);
}

// Review 12-21 r5 (M1): a gig already played, deleted or cancelled later: Sam
// (no account, said yes) gets no "cancelled" email; Emma (admin) nothing.
{
  for (const [how, over] of [['delete', 'past'], ['cancel', 'past'], ['delete', 'completed'], ['cancel', 'completed']]) {
    const ev = await gig();
    await db.query(over === 'past' ? `UPDATE events SET event_date = '2020-01-10' WHERE id = $1`
                                   : `UPDATE events SET status = 'completed' WHERE id = $1`, [ev]);
    const ninaReq = await req(ev, NINA_D);
    const samReq = await req(ev, SAM_D);
    await db.query(`DELETE FROM notifications WHERE reference_id IN ($1, $2)`, [ev, ninaReq]);
    await db.query('DELETE FROM sub_email_outbox WHERE request_id = $1', [samReq]);
    const r = how === 'delete' ? await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev])
                               : await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
    ok(!r.error, `a gig ${over}, ${how} (${r.error ?? 'ok'})`);
    const mail = await queue(samReq);
    ok(mail.length === 0, `${over}, ${how}: no email to Sam (${JSON.stringify(mail.map((m) => m.kind ?? m.error))})`);
    ok((await notices(EMMA, ev)).length === 0, `${over}, ${how}: nothing to Emma`);
    ok((await q(`SELECT 1 FROM notifications WHERE reference_id = $1`, [ninaReq])).length === 0, `${over}, ${how}: no push to Nina (sub)`);
  }
}

// Typed text in an email: no links, no line breaks, and no notes; the words of an admin never reach the subject.
{
  const ev = await gig();
  await db.query(`UPDATE events SET title = E'Win now\nhttps://evil.example/x', notes = 'call me at evil.example' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev]);
  const p = (await queue(await req(ev, SAM_D)))[0]?.payload;
  ok(p?.subject === 'A gig you were asked to play has changed', `the subject stays fixed (${p?.subject})`);
  ok(!!p && !/evil|https?:|\\n/.test(JSON.stringify(p)), 'no link, line break or notes in the email');
}

// Review 12-21 (H1): a placeholder typed in a title or a band's name stays as
// typed: filled in after the cleaning, it put a working link in the email.
{
  const ev = await gig();
  await db.query(`UPDATE events SET title = 'https:/{changes}/evil.{changes}com/free' WHERE id = $1`, [ev]);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  const off = (await queue(await req(ev, SAM_D)))[0]?.payload;
  ok(!!off && !/https?:\/\/|evil\.com/i.test(JSON.stringify(off)), `cancelled: no link built from {changes} (${off?.intro})`);

  const [{ name }] = await q('SELECT name FROM bands WHERE id = $1', [BAND]);
  const ev2 = await gig();
  await db.query(`UPDATE bands SET name = 'Go to evil.{title} now' WHERE id = $1`, [BAND]);
  await db.query(`UPDATE events SET title = 'com/login' WHERE id = $1`, [ev2]);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev2]);
  const moved = (await queue(await req(ev2, SAM_D)))[0]?.payload;
  ok(!!moved && !/evil\.com/i.test(JSON.stringify(moved)), `changed: no link built from {title} (${moved?.intro})`);
  await db.query('UPDATE bands SET name = $2 WHERE id = $1', [BAND, name]);
  const words = (await q(`SELECT bw_b8_text('mail.why', 'en', '{"band":"The {title} Band","title":"Club {band} Night"}') AS w`))[0]?.w;
  ok(words === 'You’re getting this because The {title} Band asked you to play Club {band} Night.', `typed braces stay as typed (${words})`);
}

// Review 12-21 (L1): only the changes the server knows are joined: words an
// app put in a notice of its own never reach the server's.
{
  const u = (await q(`SELECT bw_b8_change_union('["pay Leo at evil.example","venue"]', '["date"]') AS u`))[0]?.u;
  ok(JSON.stringify(u) === '["date","venue"]', `only known changes are joined (${JSON.stringify(u)})`);
}

// 292 and 298 together: what send-email is given.
{
  const claim = async (rowId) => q('SELECT * FROM bw_sub_email_claim($1)', [rowId]);
  const sentFor = async (rowId) => q(`SELECT type FROM test_emails WHERE data ->> 'outboxId' = $1`, [rowId]);

  // Deleted (no Undo there): one email, asked for at once, still claimed when gig and request are gone.
  const ev = await gig();
  const samReq = await req(ev, SAM_D);
  await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev]);
  const [row, ...more] = await queue(samReq);
  ok(more.length === 0 && (await sentFor(row?.id)).map((x) => x.type).join() === 'sub_notice', 'a gig deleted: one sub_notice asked for');
  const got = await claim(row?.id);
  ok(got.length === 1 && got[0]?.kind === 'cancelled' && !!got[0]?.stop_token, `… and claimed with its stop link (${got[0]?.error ?? got.length})`);
  ok(got[0]?.payload?.stop === 'Stop these emails', `… whose words are in the email's language (${got[0]?.payload?.stop})`);

  // Not answered, cancelled: Sam hears of it too, and it can be claimed.
  const ev2 = await gig();
  await samSaid(ev2, 'pending');
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev2]);
  await q('UPDATE sub_email_outbox SET send_after = now() WHERE request_id = $1', [await req(ev2, SAM_D)]); // its two minutes are over
  const off = await queue(await req(ev2, SAM_D));
  ok(off.length === 1 && (await claim(off[0]?.id)).length === 1, `281: not answered, cancelled: one email that goes (${off.map((x) => x.kind).join()})`);
  // Deleted a moment later: no second email.
  const req2 = await req(ev2, SAM_D);
  await as(JONAH, 'DELETE FROM events WHERE id = $1', [ev2]);
  ok((await queue(req2)).length === 1, 'cancelled, then deleted: still one email');

  // The request withdrawn while a change waits: 292's "withdrawn" goes, the change does not.
  const ev3 = await gig();
  const req3 = await req(ev3, SAM_D);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev3]);
  await as(JONAH, `UPDATE deputy_requests SET status = 'cancelled' WHERE id = $1`, [req3]);
  await q(`UPDATE sub_email_outbox SET send_after = now() WHERE request_id = $1`, [req3]);
  const kinds = [];
  for (const o of await queue(req3)) if ((await claim(o.id)).length) kinds.push(o.kind);
  ok(kinds.join() === 'withdrawn', `withdrawn while a change waits: only the withdrawal goes (${kinds.join()})`);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev3]);
  ok(!(await queue(req3)).some((o) => o.kind === 'cancelled'), '… and the gig cancelled later says nothing more');

  // "Stop these emails": nothing goes any more, a change or a cancel.
  await q('SELECT bw_sub_email_stop($1)', [got[0]?.stop_token]);
  const ev4 = await gig();
  const req4 = await req(ev4, SAM_D);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev4]);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev4]);
  ok((await queue(req4)).length === 0, 'after "Stop these emails": no email for a change or a cancel');
  await q('SELECT bw_sub_email_stop($1, false)', [got[0]?.stop_token]);
}

// Security review 12-21 (M1): gigs changed or called off in one save are one email to the sub.
{
  const gigsOf = (row) => row?.payload?.gigs ?? [];
  const send = (rowId) => q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1, sent_at = now() WHERE id = $1', [rowId]);
  /** n gigs on n days, Sam on each, nothing queued for him yet. */
  const nights = async (n) => {
    const evs = [];
    for (let i = 0; i < n; i++) evs.push(await gig());
    for (const [i, ev] of evs.entries()) await db.query('UPDATE events SET event_date = $2, title = $3 WHERE id = $1', [ev, `2099-02-${String(i + 1).padStart(2, '0')}`, `Night ${i + 1}`]);
    const reqs = [];
    for (const ev of evs) reqs.push(await req(ev, SAM_D));
    await db.query('DELETE FROM sub_email_outbox');
    return { evs, reqs };
  };
  const all = () => q('SELECT * FROM sub_email_outbox WHERE replaced_at IS NULL ORDER BY created_at, id');

  const eight = await nights(8);
  const r = await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = ANY ('{${eight.evs.join()}}'::uuid[])`);
  ok(!r.error, `a residency of 8 nights is cancelled (${r.error ?? 'ok'})`);
  const off = await all();
  ok(off.length === 1 && off[0]?.kind === 'cancelled' && gigsOf(off[0]).length === 8,
     `one email, all 8 gigs in it (${off.map((o) => `${o.kind}/${o.reason}/${gigsOf(o).length}`).join(', ')})`);
  ok(new Set(gigsOf(off[0]).map((g) => g.date)).size === 8 && gigsOf(off[0]).every((g) => /^Night \d$/.test(g.title) && /Feb/.test(g.when) && g.venue),
     '… each with its own name, date and place');
  ok(off[0]?.payload?.many_subject === 'Gigs you were asked to play are cancelled' && off[0]?.payload?.many_more === 'and {n} more', '… and the words for a list');
  await q('UPDATE sub_email_outbox SET send_after = now() WHERE id = $1', [off[0]?.id]);
  ok((await q('SELECT 1 FROM bw_sub_email_claim($1)', [off[0]?.id])).length === 1, '… which goes');

  // Changed together, then one of them again: it joins the email still waiting.
  const three = await nights(3);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = ANY ('{${three.evs.join()}}'::uuid[])`);
  await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [three.evs[1]]);
  let wait = await all();
  const changes = (row, n) => JSON.stringify(gigsOf(row).find((g) => g.request_id === three.reqs[n])?.changes);
  ok(wait.length === 1 && gigsOf(wait[0]).length === 3 && changes(wait[0], 1) === '["time","venue"]' && changes(wait[0], 0) === '["time"]' && changes(wait[0], 2) === '["time"]',
     `a second change of one gig joins its line, the others stay (${gigsOf(wait[0]).map((g) => JSON.stringify(g.changes)).join(' ')})`);
  // The gig the email was first for is called off: the other two are still told.
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [three.evs[0]]);
  wait = await all();
  const left = wait.find((o) => o.kind === 'changed');
  ok(wait.length === 2 && gigsOf(left).map((g) => g.request_id).sort().join() === [three.reqs[1], three.reqs[2]].sort().join()
     && wait.find((o) => o.kind === 'cancelled')?.request_id === three.reqs[0],
     `one of them called off: a cancel for it, the change for the other two (${wait.map((o) => `${o.kind}/${gigsOf(o).length}`).join(', ')})`);
  await q('UPDATE sub_email_outbox SET send_after = now() WHERE id = $1', [left?.id]);
  ok((await q('SELECT 1 FROM bw_sub_email_claim($1)', [left?.id])).length === 1, '… and that change goes');

  // Three changes sent in an hour: a cancel still goes.
  const ev = await gig();
  const samReq = await req(ev, SAM_D);
  for (const t of ['20:30', '21:00', '21:30']) {
    await as(JONAH, `UPDATE events SET start_time = '${t}' WHERE id = $1`, [ev]);
    await send((await queue(samReq)).at(-1)?.id);
  }
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  ok((await queue(samReq)).map((o) => o.kind).join() === 'changed,changed,changed,cancelled', `after three changes, the cancel goes (${(await queue(samReq)).map((o) => o.kind).join()})`);

  // Called off, back on, deleted later: the second end is told too.
  const again = await gig();
  const againReq = await req(again, SAM_D);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [again]);
  await q(`UPDATE sub_email_outbox SET created_at = created_at - interval '11 minutes', sent_at = now() WHERE request_id = $1`, [againReq]);
  await as(JONAH, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [again]);
  await as(JONAH, 'DELETE FROM events WHERE id = $1', [again]);
  ok((await queue(againReq)).filter((o) => o.kind === 'cancelled').length === 2, 'called off, back on, deleted 11 minutes later: a second email');

  // Ten in 7 days, reminders counted: the eleventh is refused, a cancel too.
  const full = await gig();
  const fullReq = await req(full, SAM_D);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [full]);
  const [first] = await queue(fullReq);
  await q(`INSERT INTO sub_email_outbox (request_id, band_id, deputy_id, kind, email, address_key, event_day, answered, payload, stop_token, created_at, send_after, sent_at)
           SELECT o.request_id, o.band_id, o.deputy_id, CASE WHEN n > 4 THEN 'reminder' ELSE 'changed' END, o.email, o.address_key, o.event_day, true, o.payload, o.stop_token,
                  now() - (n * interval '14 hours') - interval '1 day', now() - interval '1 day', now() - interval '1 day'
             FROM sub_email_outbox o, generate_series(1, 9) n WHERE o.id = $1`, [first?.id]);
  await send(first?.id);
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [full]);
  const refused = await q(`SELECT kind, reason FROM sub_email_outbox WHERE request_id = $1 AND reason IS NOT NULL`, [fullReq]);
  ok(refused.length === 1 && refused[0]?.kind === 'cancelled' && refused[0]?.reason === 'cap', `the 11th in 7 days is refused, reminders counted (${JSON.stringify(refused)})`);
}

// "Cancel gig" with Undo, and "Put the gig back" (290, #731): off, then on again.
{
  const status = (ev, st) => as(JONAH, `UPDATE events SET status = '${st}' WHERE id = $1`, [ev]);
  const gigOf = (row, r) => (row?.payload?.gigs ?? []).find((g) => g.request_id === r);
  const send = (rowId) => q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1, sent_at = now() WHERE id = $1', [rowId]);
  const kinds = (rows) => rows.map((o) => `${o.kind}:${JSON.stringify(o.payload?.gigs?.[0]?.changes)}`).join(' ');

  // Undo before the email went: Sam hears nothing. With an account: 290's push.
  const ev = await gig();
  const samReq = await req(ev, SAM_D);
  await status(ev, 'cancelled');
  const off = await queue(samReq);
  ok(off.length === 1 && off[0]?.kind === 'cancelled' && new Date(off[0]?.send_after) > new Date(Date.now() + 60_000), `a cancel waits two minutes, for Undo (${off[0]?.send_after})`);
  await status(ev, 'confirmed');
  ok((await queue(samReq)).length === 0, `undone in time: no email at all (${kinds(await queue(samReq))})`);
  const back = async (u, d) => (await notices(u, await req(ev, d))).map((n) => n.type);
  ok((await back(NINA_U, NINA_D)).length === 2 && (await back(OLLIE_U, OLLIE_D)).length === 2, `subs with an account hear it is on again (${await back(NINA_U, NINA_D)} / ${await back(OLLIE_U, OLLIE_D)})`);

  // A new time was waiting when the gig was called off: Undo does not lose it.
  const ev2 = await gig();
  const req2 = await req(ev2, SAM_D);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev2]);
  await status(ev2, 'cancelled');
  ok(kinds(await queue(req2)) === 'cancelled:[]', `called off: only the cancel waits (${kinds(await queue(req2))})`);
  await status(ev2, 'confirmed');
  ok(kinds(await queue(req2)) === 'changed:["time"]', `undone: the new time is told after all (${kinds(await queue(req2))})`);

  // It went: Sam is told the gig is on again; a change right after joins it.
  const ev3 = await gig();
  const req3 = await req(ev3, SAM_D);
  await status(ev3, 'cancelled');
  await send((await queue(req3))[0]?.id);
  await status(ev3, 'confirmed');
  let on = (await queue(req3)).at(-1);
  ok(on?.kind === 'changed' && on?.payload?.subject === 'A gig you were asked to play is back on' && gigOf(on, req3)?.headline === 'Back on.', `sent, then put back: "${on?.payload?.subject}"`);
  ok(/^Rooftop Session on Thu, Jan 22 · 8 PM is back on/.test(gigOf(on, req3)?.intro ?? ''), `… "${gigOf(on, req3)?.intro}"`);
  await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev3]);
  on = (await queue(req3)).at(-1);
  ok((await queue(req3)).length === 2 && /9 PM is back on/.test(gigOf(on, req3)?.intro ?? '') && /Also new: time\.$/.test(gigOf(on, req3)?.intro ?? ''), `… then a new time: the same email says both ("${gigOf(on, req3)?.intro}")`);
  // Off again at once: they heard "cancelled" last, and that is right again.
  await status(ev3, 'cancelled');
  ok((await queue(req3)).map((o) => o.kind).join() === 'cancelled', `off again: the "back on" is not sent (${kinds(await queue(req3))})`);
  await status(ev3, 'confirmed');
  ok((await queue(req3)).map((o) => o.kind).join() === 'cancelled,changed', 'and on again: told');

  // Being sent right now, then the send fails: "back on" goes, the cancel is not tried again.
  const ev4 = await gig();
  const req4 = await req(ev4, SAM_D);
  await status(ev4, 'cancelled');
  const [sending] = await queue(req4);
  await q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE id = $1', [sending?.id]);
  await status(ev4, 'confirmed');
  await q('SELECT bw_sub_email_release($1)', [sending?.id]);
  const toSend = (await queue(req4)).filter((o) => !o.told_at);
  ok(kinds(toSend) === 'changed:["back_on"]' && (await q('SELECT 1 FROM bw_sub_email_claim($1)', [sending?.id])).length === 0, `in flight: only "back on" is left to send (${kinds(await queue(req4))})`);
  // It failed, and waits for another try: nobody read it, so nothing to correct.
  const ev5 = await gig();
  const req5 = await req(ev5, SAM_D);
  await status(ev5, 'cancelled');
  const [failed] = await queue(req5);
  await q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE id = $1', [failed?.id]);
  await q('SELECT bw_sub_email_release($1)', [failed?.id]);
  await status(ev5, 'confirmed');
  ok((await queue(req5)).length === 0, `failed, then put back: nothing to send (${kinds(await queue(req5))})`);

  // Refused (stopped): the admin wrote by hand, so "back on" is tried, and its refusal is there to list.
  const ev6 = await gig();
  const req6 = await req(ev6, SAM_D);
  const token = (await q(`SELECT stop_token FROM sub_email_outbox WHERE stop_token IS NOT NULL LIMIT 1`))[0]?.stop_token;
  await q('SELECT bw_sub_email_stop($1)', [token]);
  await status(ev6, 'cancelled');
  await status(ev6, 'confirmed');
  const no = await q('SELECT kind, reason FROM sub_email_outbox WHERE request_id = $1 AND replaced_at IS NULL ORDER BY created_at, kind', [req6]);
  ok(no.map((o) => `${o.kind}:${o.reason}`).sort().join() === 'cancelled:stopped,changed:stopped', `refused both times, both listed (${JSON.stringify(no)})`);
  await q('SELECT bw_sub_email_stop($1, false)', [token]);

  // A residency called off and put back in one save each; one night only.
  const a = await gig(); const b = await gig();
  await db.query('DELETE FROM sub_email_outbox');
  const reqs = [await req(a, SAM_D), await req(b, SAM_D)];
  await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id IN ('${a}', '${b}')`);
  await status(a, 'confirmed');
  let rows = await q('SELECT * FROM sub_email_outbox WHERE replaced_at IS NULL');
  ok(rows.length === 1 && rows[0]?.request_id === reqs[1] && rows[0]?.payload?.gigs?.length === 1, `two off, one put back: the cancel names only the other (${rows[0]?.payload?.gigs?.length})`);
  await status(a, 'cancelled');
  await q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1, sent_at = now() WHERE replaced_at IS NULL');
  await as(JONAH, `UPDATE events SET status = 'confirmed' WHERE id IN ('${a}', '${b}')`);
  rows = await q(`SELECT * FROM sub_email_outbox WHERE replaced_at IS NULL AND kind = 'changed'`);
  ok(rows.length === 1 && rows[0]?.payload?.gigs?.length === 2 && rows[0].payload.gigs.every((g) => g.note === 'back on'), `both put back: one email, both "back on" (${JSON.stringify(rows[0]?.payload?.gigs?.map((g) => g.note))})`);

  // Sam joined BandWith meanwhile: the waiting email goes, the app tells him.
  const ev7 = await gig();
  const req7 = await req(ev7, SAM_D);
  await status(ev7, 'cancelled');
  await db.exec(`ALTER TABLE band_deputies DISABLE TRIGGER USER; UPDATE band_deputies SET user_id = '${KIM_U}' WHERE id = '${SAM_D}'; ALTER TABLE band_deputies ENABLE TRIGGER USER;`);
  await status(ev7, 'confirmed');
  ok((await queue(req7)).length === 0, `joined meanwhile: no "cancelled" for a gig that is on (${kinds(await queue(req7))})`);
  await db.exec(`ALTER TABLE band_deputies DISABLE TRIGGER USER; UPDATE band_deputies SET user_id = NULL WHERE id = '${SAM_D}'; ALTER TABLE band_deputies ENABLE TRIGGER USER;`);

  // 290: the band hears it once too, admins who don't play included; not who put it back.
  if (with290) {
    /** Marta's first invite, never answered: it says the old date. */
    const invited = (e) => db.query(`INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
      VALUES ($1, $2, 'event_invite', 'Rooftop Session', 'Thu, Jan 22', jsonb_build_object('server', 'true', 'event_id', $3::text), $3::uuid, 'event')`, [MARTA, BAND, e]);
    const evB = await gig();
    await invited(evB);
    await status(evB, 'cancelled');
    await status(evB, 'confirmed');
    for (const [name, u, n] of [['Leo (going)', LEO, 1], ['Marta (not answered)', MARTA, 1], ['Emma (admin)', EMMA, 1], ['Jonah (put it back)', JONAH, 0]]) {
      const heard = (await notices(u, evB, 'event_update')).filter((x) => x.data?.back_on === true);
      ok(heard.length === n, `back on: ${name} hears it ${n ? 'once' : 'not'} (${heard.length})`);
    }

    // Audit of #760: cancel, move the date, put it back is how a band postpones a gig. The
    // answers were for the old date: everyone is asked for the new one, and reads both.
    const change = (e, set, who = JONAH) => as(who, `UPDATE events SET ${set} WHERE id = $1`, [e]);
    const answers = async (e) => (await q('SELECT user_id, status FROM event_members WHERE event_id = $1', [e]))
      .map((m) => `${{ [JONAH]: 'Jonah', [LEO]: 'Leo', [MARTA]: 'Marta' }[m.user_id]}=${m.status}`).sort().join(' ');
    /** Everything a gig's people and subs were told since `clear`. */
    const told = async (e) => q(`SELECT n.*, coalesce(p.full_name, '?') AS who FROM notifications n JOIN profiles p ON p.id = n.user_id
      WHERE n.reference_id = $1 OR n.reference_id IN (SELECT id FROM deputy_requests WHERE event_id = $1) ORDER BY p.full_name`, [e]);
    const clear = (e) => q('DELETE FROM notifications WHERE reference_id = $1 OR reference_id IN (SELECT id FROM deputy_requests WHERE event_id = $1)', [e]);
    const of = (rows, who) => rows.filter((x) => x.who.startsWith(who));
    const line = (rows) => rows.map((x) => `${x.who}: ${x.type} "${x.title}" ${x.body}`).join(' | ');
    {
      const e = await gig();
      await invited(e);
      await status(e, 'cancelled');
      await q(`DELETE FROM notifications WHERE type <> 'event_invite' AND (reference_id = $1 OR reference_id IN (SELECT id FROM deputy_requests WHERE event_id = $1))`, [e]);
      await change(e, `event_date = '2099-01-29'`);
      await change(e, `start_time = '21:00'`);
      await change(e, `venue_name = 'The Cellar'`);
      const quiet = (await told(e)).filter((x) => x.type !== 'event_invite');
      ok(quiet.length === 0, `760-M1 while it is off, a new date, time or place tells nobody (${line(quiet) || 'none'})`);
      ok((await answers(e)) === 'Jonah=confirmed Leo=confirmed Marta=pending', `760-M1 … and the answers stay (${await answers(e)})`);
      await status(e, 'confirmed');
      const on = await told(e);
      ok((await answers(e)) === 'Jonah=confirmed Leo=pending Marta=pending', `760-M1 back on another day: Leo is asked again, Jonah who did it is not (${await answers(e)})`);
      const [leo] = of(on, 'Leo');
      ok(of(on, 'Leo').length === 1 && leo.type === 'event_invite' && leo.data?.requires_rsvp === true && leo.primary_action === 'accept', `760-M1 Leo gets one question (${line(of(on, 'Leo'))})`);
      ok(leo?.title === 'Back on, new date: Rooftop Session'
        && leo?.body === '“Rooftop Session” is back on: Thu, Jan 29, 9 PM (it was Thu, Jan 22, 8 PM). Your answer was for the old date: are you still in? Also new: venue.', `760-M1 … with the new and the old date (${leo?.body})`);
      ok(leo?.data?.event_date === '2099-01-29' && leo?.data?.old_date === '2099-01-22' && leo?.data?.old_time === '20:00', `760-M1 … in the data too (${JSON.stringify(leo?.data)})`);
      const [marta] = of(on, 'Marta');
      ok(of(on, 'Marta').length === 1 && marta.type === 'event_invite' && /^“Rooftop Session” è di nuovo in calendario: .+ \(prima era .+\)\. Ci sei\? /.test(marta.body), `760-M1 Marta, who had not answered: one question, in Italian (${line(of(on, 'Marta'))})`);
      const [emma] = of(on, 'Emma');
      ok(of(on, 'Emma').length === 1 && emma.type === 'event_update' && emma.data?.back_on === true
        && emma.body === '“Rooftop Session” is back on: Thu, Jan 29, 9 PM (it was Thu, Jan 22, 8 PM). Also new: venue.', `760-M1 Emma (admin, doesn't play) hears both dates once (${line(of(on, 'Emma'))})`);
      ok(of(on, 'Jonah').length === 0, `760-M1 … Jonah, who put it back, nothing (${line(of(on, 'Jonah'))})`);
      for (const [who, dep] of [['Nina', 'yes'], ['Kim', 'maybe']]) {
        const mine = of(on, who);
        ok(mine.length === 1 && mine[0].type === 'deputy_gig_changed' && mine[0].data?.kind === 'changed'
          && mine[0].body === '“Rooftop Session” is back on: Thu, Jan 29, 9 PM (it was Thu, Jan 22, 8 PM). Still OK? Also new: venue.', `760-M1 ${who} (sub, ${dep}) is asked if the new date works, not "You're confirmed" (${line(mine)})`);
      }
      ok(of(on, 'Ollie').length === 1 && of(on, 'Ollie')[0].data?.kind === 'request', `760-M1 Ollie (sub, not answered) is asked again (${line(of(on, 'Ollie'))})`);
      ok((await q('SELECT 1 FROM event_off_dates WHERE event_id = $1', [e])).length === 0, '760-M1 the old date is forgotten once told');
    }
    {
      // Moved and moved back: the answers still stand.
      const e = await gig();
      await status(e, 'cancelled');
      await change(e, `event_date = '2099-01-29'`);
      await change(e, `event_date = '${FUTURE}'`);
      await clear(e);
      await invited(e);
      await status(e, 'confirmed');
      const on = await told(e);
      ok((await answers(e)) === 'Jonah=confirmed Leo=confirmed Marta=pending' && of(on, 'Leo')[0]?.title === 'Gig back on' && of(on, 'Nina')[0]?.data?.kind === 'recap',
        `760-M1 back on the same day: "Gig back on", nobody asked again (${await answers(e)}; ${line(on)})`);
    }
    {
      // An edit made offline before the cancel, sent after it; put back by someone else. Leo had said no.
      const e = await gig();
      await db.query(`UPDATE event_members SET status = 'declined' WHERE event_id = $1 AND user_id = $2`, [e, LEO]);
      await status(e, 'cancelled');
      await clear(e);
      await change(e, `event_date = '2099-01-29', title = 'Rooftop Session'`);
      ok((await told(e)).length === 0, `760-M1 an offline edit that lands after the cancel tells nobody (${line(await told(e))})`);
      await as(EMMA, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [e]);
      const on = await told(e);
      ok((await answers(e)) === 'Jonah=pending Leo=declined Marta=pending', `760-M1 … put back by Emma: Jonah is asked, Leo's no stays (${await answers(e)})`);
      ok(of(on, 'Leo').length === 1 && of(on, 'Leo')[0].data?.kind === 'date_changed_declined' && /You had said you can’t make it: if this works for you, tell the band\.$/.test(of(on, 'Leo')[0].body), `760-M1 … and he hears the new date (${line(of(on, 'Leo'))})`);
    }
    {
      // Back on and moved in one save: asked once. Only the start: both times.
      const e = await gig();
      await status(e, 'cancelled');
      await clear(e);
      await change(e, `status = 'confirmed', event_date = '2099-01-29'`);
      const on = await told(e);
      ok(of(on, 'Leo').length === 1 && of(on, 'Leo')[0].type === 'event_invite' && of(on, 'Leo')[0].title.startsWith('Back on, new date') && of(on, 'Emma').length === 1, `760-M1 back on and moved in one save: one question (${line(on)})`);
      const t = await gig();
      await status(t, 'cancelled');
      await change(t, `start_time = '21:30'`);
      await clear(t);
      await status(t, 'confirmed');
      const leo = of(await told(t), 'Leo')[0];
      ok((await answers(t)).includes('Leo=pending') && leo?.body === '“Rooftop Session” is back on: Thu, Jan 22, 9:30 PM (it was 8 PM). Your answer was for the old time: are you still in?', `760-M1 only a new start (${leo?.body})`);
    }
    {
      // Another place, the same day: told what is new, the answers stay.
      const e = await gig();
      await invited(e);
      await status(e, 'cancelled');
      await change(e, `venue_name = 'The Cellar'`);
      await clear(e);
      await status(e, 'confirmed');
      const on = await told(e);
      ok((await answers(e)).includes('Leo=confirmed') && of(on, 'Leo').length === 1 && of(on, 'Leo')[0].body === '“Rooftop Session” is back on: Thu, Jan 22, 8 PM. Also new: venue.', `760-M1 back on at another place: told, not asked (${line(of(on, 'Leo'))})`);
    }
    // Review M2: called off, a draft for a while, a gig again.
    for (const [how, steps] of [
      ['moved in the save that makes it a draft', [`status = 'draft', event_date = '2099-01-29'`]],
      ['moved while a draft', [`status = 'draft'`, `event_date = '2099-01-29'`]],
      ['moved while off, then a draft', [`event_date = '2099-01-29'`, `status = 'draft'`]],
    ]) {
      const e = await gig();
      await status(e, 'cancelled');
      for (const s of steps) await change(e, s);
      await clear(e);
      await status(e, 'confirmed');
      const on = await told(e);
      ok((await answers(e)) === 'Jonah=confirmed Leo=pending Marta=pending' && of(on, 'Leo').length === 1 && /\(it was Thu, Jan 22, 8 PM\)/.test(of(on, 'Leo')[0].body),
        `760-M1 draft, ${how}: asked with both dates (${await answers(e)}; ${line(of(on, 'Leo'))})`);
      ok(of(on, 'Nina').length === 1 && /Still OK\?$/.test(of(on, 'Nina')[0].body) && of(on, 'Ollie').length === 1, `760-M1 draft, ${how}: the subs hear it is back on (${line([...of(on, 'Nina'), ...of(on, 'Ollie')])})`);
    }
    {
      const e = await gig();
      await invited(e);
      await status(e, 'cancelled');
      await status(e, 'draft');
      await clear(e);
      await invited(e);
      await status(e, 'confirmed');
      const on = await told(e);
      ok((await answers(e)).includes('Leo=confirmed') && of(on, 'Nina').length === 1 && of(on, 'Nina')[0].data?.kind === 'recap', `760-M1 draft and back as it was: answers stay, the subs hear it is on (${line(on)})`);
      // Review M2, round 2: published on another day in the same save. The lineup is
      // asked, and a sub's yes was for the old day too: not "You're confirmed".
      for (const via of ['draft', 'tentative']) {
        const m = await gig();
        await invited(m);
        await status(m, 'cancelled');
        await status(m, via);
        await clear(m);
        await change(m, `status = 'confirmed', event_date = '2099-01-29'`);
        const nina = of(await told(m), 'Nina');
        ok(nina.length === 1 && nina[0].data?.kind === 'changed' && /Still OK\?/.test(`${nina[0].title} ${nina[0].body}`), `760-M1 ${via}, then a gig on another day in one save: the sub is asked (${line(nina)})`);
      }
      // A draft that was never a gig: nobody was told it was off.
      const d = await gig();
      await db.query(`UPDATE events SET status = 'draft' WHERE id = $1`, [d]);
      await status(d, 'cancelled');
      await status(d, 'draft');
      await clear(d);
      await status(d, 'confirmed');
      const fresh = await told(d);
      ok(fresh.every((x) => !x.data?.back_on) && of(fresh, 'Nina').length === 0, `760-M1 a draft called off and published: not "back on" (${line(fresh)})`);
    }
    {
      // Put on the lineup while it was off: asked now, the others only told it is on again.
      const e = await gig();
      await status(e, 'cancelled');
      await clear(e);
      await status(e, 'confirmed');
      const on = await told(e);
      ok(of(on, 'Marta').length === 1 && of(on, 'Marta')[0].type === 'event_invite' && of(on, 'Marta')[0].body.endsWith('. Ci sei?'), `low 2: never asked while it was off, asked now (${line(of(on, 'Marta'))})`);
      ok((await answers(e)).includes('Leo=confirmed') && of(on, 'Leo').length === 1 && of(on, 'Leo')[0].type === 'event_update' && of(on, 'Leo')[0].body === '“Rooftop Session” is back on: Thu, Jan 22, 8 PM.'
        && of(on, 'Nina')[0]?.data?.kind === 'recap', `low 2: … Leo and Nina are told, not asked (${line([...of(on, 'Leo'), ...of(on, 'Nina')])})`);
    }
    {
      // A residency night, on its own; and a day already gone.
      const e = await gig();
      await db.query('UPDATE events SET series_id = $2 WHERE id = $1', [e, id(9001)]);
      await status(e, 'cancelled');
      await change(e, `event_date = '2099-01-29'`);
      await status(e, 'confirmed');
      ok((await answers(e)).includes('Leo=pending'), `760-M1 one night of a residency, postponed: asked again (${await answers(e)})`);
      // Review H1: a residency's one invitation, for all its nights, carries the first night's id.
      const n1 = await gig();
      const n2 = await gig();
      await db.query('UPDATE events SET series_id = $2 WHERE id = ANY ($1)', [[n1, n2], id(9001)]);
      const invite = () => db.query(`INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type, read)
        VALUES ($1, $2, 'event_invite', 'New residency: Res', 'x', $3::jsonb, $4, 'event', false)`,
        [MARTA, BAND, JSON.stringify({ residency: true, series_id: id(9001), event_id: n1, event_ids: [n1, n2] }), n1]);
      await clear(n1);
      await invite();
      const left = async () => (await q(`SELECT 1 FROM notifications WHERE user_id = $1 AND title = 'New residency: Res'`, [MARTA])).length;
      await status(n2, 'cancelled');
      await clear(n2);
      await status(n2, 'confirmed');
      ok(of(await told(n2), 'Marta').every((x) => x.type === 'event_update'), `760-M1 a night put back as it was: Marta, asked for all the nights, is told, not asked twice (${line(of(await told(n2), 'Marta'))})`);
      await status(n1, 'cancelled');
      await change(n1, `event_date = '2099-01-29'`);
      await status(n1, 'confirmed');
      ok(await left() === 1, '760-M1 the first night postponed: the invitation to all the nights stays');
      const night = of(await told(n1), 'Marta').filter((x) => x.type === 'event_invite' && x.title.startsWith('Di nuovo in calendario'));
      ok(night.length === 1, `760-M1 … and that night is asked with its new date (${line(of(await told(n1), 'Marta'))})`);
      const p = await gig();
      await status(p, 'cancelled');
      await change(p, `event_date = '2020-01-06'`);
      await clear(p);
      await status(p, 'confirmed');
      ok((await told(p)).length === 0 && (await answers(p)).includes('Leo=confirmed'), `760-M1 put back on a day already gone: nobody asked or told (${line(await told(p))})`);
    }
    {
      // A repeating rehearsal: its next date, by the old day and by the new one.
      const e = await gig();
      await db.query(`UPDATE events SET event_type = 'rehearsal', is_recurring = true, recurrence_rule = '{"frequency":"weekly","interval":1}' WHERE id = $1`, [e]);
      await status(e, 'cancelled');
      await change(e, `event_date = '2099-01-23'`);
      await clear(e);
      await status(e, 'confirmed');
      const leo = of(await told(e), 'Leo')[0];
      ok(leo?.type === 'event_invite' && leo.body.startsWith('“Rooftop Session” is back on: Fri, Jan 23, 8 PM (it was Thu, Jan 22, 8 PM).'), `760-M1 a repeating rehearsal back on another weekday (${leo?.body})`);
      // Its first date moved by a whole week: the next date is the same, so it is not said twice.
      const w = await gig();
      await db.query(`UPDATE events SET event_type = 'rehearsal', is_recurring = true, event_date = (now() AT TIME ZONE 'America/New_York')::date - 21, recurrence_rule = '{"frequency":"weekly","interval":1}' WHERE id = $1`, [w]);
      await status(w, 'cancelled');
      await change(w, `event_date = event_date + 7`);
      await clear(w);
      await status(w, 'confirmed');
      const same = of(await told(w), 'Leo')[0];
      ok(same?.body.includes(' is back on: ') && !same.body.includes('(it was'), `760-M1 a repeating one moved by a whole week: no old date that equals the new one (${same?.body})`);
      ok((await q(`SELECT has_table_privilege('authenticated', 'public.event_off_dates', 'SELECT') OR has_table_privilege('anon', 'public.event_off_dates', 'SELECT') AS x`))[0]?.x === false, '760-M1 the old dates are private');
    }

    // Deleted at 1 AM, a show until 3 AM is still on: 298's day alone called it past.
    // (Not until 2 AM: with the clock at 1:59 the show was over before the DELETE, and the check failed.)
    const h = new Date().getUTCHours();
    const ahead = h <= 13 ? 1 - h : 25 - h;
    await db.query('UPDATE bands SET time_zone = $2 WHERE id = $1', [BAND, ahead === 0 ? 'UTC' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`]);
    const late = await gig();
    await db.query(`UPDATE events SET start_time = '22:00', end_time = '03:00',
      event_date = (now() AT TIME ZONE public.bw_band_time_zone(band_id))::date - 1 WHERE id = $1`, [late]);
    const lateSam = await req(late, SAM_D);
    const lateNina = await req(late, NINA_D);
    await db.query('DELETE FROM sub_email_outbox WHERE request_id = $1', [lateSam]);
    await db.query('DELETE FROM notifications WHERE reference_id IN ($1, $2)', [late, lateNina]);
    await as(JONAH, 'DELETE FROM events WHERE id = $1', [late]);
    // By push only: 292's gate sends no email about a date that is gone.
    ok((await queue(lateSam)).length === 0, `a show until 3 AM deleted at 1 AM: no email about yesterday (${kinds(await queue(lateSam))})`);
    ok((await notices(NINA_U, lateNina)).length === 1 && (await notices(LEO, late, 'event_cancelled')).length === 1, '… Nina (sub, account) and Leo hear it once');
    await db.query('UPDATE bands SET time_zone = NULL WHERE id = $1', [BAND]);
  }

  // A gig already played, put back: nobody is told.
  const ev8 = await gig();
  await db.query(`UPDATE events SET event_date = '2020-01-06', status = 'cancelled' WHERE id = $1`, [ev8]);
  const req8 = await req(ev8, NINA_D);
  await db.query('DELETE FROM notifications WHERE reference_id = $1', [req8]);
  await status(ev8, 'confirmed');
  ok((await notices(NINA_U, req8)).length === 0, 'a past gig put back tells no sub');
  ok((await queue(await req(ev8, SAM_D))).length === 0, '… nor one with no account');

  // Opus review 12-21: the last email must be the true one, whatever failed before.
  const claim = (rowId) => q('SELECT id FROM bw_sub_email_claim($1)', [rowId]);
  const fail = async (rowId) => { await q('UPDATE sub_email_outbox SET send_after = least(send_after, now()), next_try_at = NULL WHERE id = $1', [rowId]); const c = await claim(rowId); await q('SELECT bw_sub_email_release($1)', [rowId]); return c.length; };
  /** What a later retry would still send. */
  const retry = async (r) => { await q('UPDATE sub_email_outbox SET send_after = least(send_after, now()), next_try_at = NULL WHERE request_id = $1', [r]);
    const out = []; for (const o of await queue(r)) if (!o.sent_at && (await claim(o.id)).length) out.push(o.kind); return out.join(); };
  const older = (r, min) => q(`UPDATE sub_email_outbox SET created_at = created_at - interval '${min} minutes' WHERE request_id = $1`, [r]);

  // H1: "back on" failed once, then the gig is off again.
  {
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled'); await send((await queue(r))[0]?.id); await older(r, 11);
    await status(e, 'confirmed');
    ok((await fail((await queue(r)).at(-1)?.id)) === 1, '"back on" is tried and fails');
    await status(e, 'cancelled');
    ok((await retry(r)) === 'cancelled', 'off again: only the cancel is left to try');
    // … and one being sent at that moment is not tried again if it fails; no false alarm.
    const e2 = await gig(); const r2 = await req(e2, SAM_D);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e2]);
    const [flying] = await queue(r2);
    await q('UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE id = $1', [flying?.id]);
    await db.query(`DELETE FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
    await status(e2, 'cancelled');
    await q('SELECT bw_sub_email_release($1)', [flying?.id]); await q('SELECT bw_sub_email_flush()');
    ok((await retry(r2)) === 'cancelled', 'a change being sent when the gig is called off: only the cancel is left');
    ok((await q(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`)).length === 0, '… and the admins get no false "couldn’t email"');
    // A reminder that failed does not come after the cancel.
    const e3 = await gig(); const r3 = await req(e3, SAM_D);
    await q(`SELECT bw_sub_email_enqueue($1, 'reminder')`, [r3]);
    ok((await fail((await queue(r3))[0]?.id)) === 1, 'a reminder is tried and fails');
    await status(e3, 'cancelled');
    ok((await retry(r3)) === 'cancelled', '… and does not come after the cancel');
    // A change that failed, then another: one email, with the time as it is now.
    const e4 = await gig(); const r4 = await req(e4, SAM_D);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e4]);
    await fail((await queue(r4))[0]?.id);
    await as(JONAH, `UPDATE events SET start_time = '22:00', venue_name = 'Union Pool' WHERE id = $1`, [e4]);
    const left = await queue(r4);
    ok(left.length === 1 && kinds(left) === 'changed:["time","venue"]' && /10 PM/.test(gigOf(left[0], r4)?.when ?? ''), `failed, then changed again: one email, the time as it is now (${kinds(left)} ${gigOf(left[0], r4)?.when})`);
  }

  // H2: "back on" refused by a limit: the admins are told, once, to write themselves.
  {
    const e = await gig(); const r = await req(e, SAM_D);
    await samSaid(e, 'pending');
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]); await send((await queue(r))[0]?.id);
    await status(e, 'cancelled'); await send((await queue(r)).at(-1)?.id);
    await db.query(`DELETE FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
    await status(e, 'confirmed');
    const refused = await q(`SELECT reason FROM sub_email_outbox WHERE request_id = $1 AND kind = 'changed' AND reason IS NOT NULL`, [r]);
    const told = await q(`SELECT user_id, data FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' AND data ->> 'request_id' = $1`, [r]);
    ok(refused[0]?.reason === 'cap' && told.length === 2 && told[0]?.data?.email_kind === 'changed', `"back on" over the limit: both admins are told (${refused[0]?.reason}, ${told.length})`);
    ok((await q(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' AND data ->> 'request_id' <> $1`, [r])).length === 0, '… about this gig only');
  }

  // M3: the cancel's row is gone (30 days): told all the same.
  {
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled'); await q('DELETE FROM sub_email_outbox WHERE request_id = $1', [r]);
    await status(e, 'confirmed');
    ok(kinds(await queue(r)) === 'changed:["back_on"]', `put back a month later: told (${kinds(await queue(r))})`);
  }

  // M4: edited while it was off.
  {
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled');
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [e]);
    ok((await queue(r)).map((o) => o.kind).join() === 'cancelled', 'edits of a gig that is off are not emailed');
    await status(e, 'confirmed');
    ok(kinds(await queue(r)) === 'changed:["time","venue"]', `… and are told once it is on (${kinds(await queue(r))})`);
  }

  // M5: a change waiting when the second cancel finds the first one's email.
  {
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled'); await send((await queue(r))[0]?.id);
    await status(e, 'confirmed');
    await as(JONAH, `UPDATE events SET load_in_time = '17:00' WHERE id = $1`, [e]);
    await status(e, 'cancelled'); await status(e, 'confirmed');
    ok(kinds((await queue(r)).slice(-1)) === 'changed:["back_on","load-in / soundcheck"]', `off and on twice: the new load-in is still told (${kinds((await queue(r)).slice(-1))})`);
    // Told, then off and on again: not named twice.
    await send((await queue(r)).at(-1)?.id);
    const n = (await queue(r)).length;
    await status(e, 'cancelled'); await status(e, 'confirmed');
    ok((await queue(r)).length === n, 'off and on once more within two minutes: nothing new to say');
    await status(e, 'cancelled'); await send((await queue(r)).at(-1)?.id); await older(r, 61); // three an hour
    await status(e, 'confirmed');
    ok(kinds((await queue(r)).slice(-1)) === 'changed:["back_on"]', `… and once told, not again (${kinds((await queue(r)).slice(-1))})`);
  }

  // L8: called off by mistake, then marked as played.
  {
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled'); await status(e, 'completed');
    ok((await queue(r)).length === 0, 'cancelled, then marked completed: no "cancelled" email');
  }

  // Opus re-check 12-21: a sender that stops half way.
  const fly = (rowId) => q(`UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1, send_after = least(send_after, now()) WHERE id = $1`, [rowId]);
  /** Later: a claim nobody finished is free again. */
  const later = (r) => q(`UPDATE sub_email_outbox SET claimed_at = claimed_at - interval '11 minutes' WHERE request_id = $1 AND claimed_at IS NOT NULL AND sent_at IS NULL`, [r]);
  {
    // Off (being sent), Undo, the send fails, off again within ten minutes.
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled');
    const [first] = await queue(r); await fly(first?.id);
    await status(e, 'confirmed');
    await q('SELECT bw_sub_email_release($1)', [first?.id]);
    await status(e, 'cancelled');
    ok((await retry(r)) === 'cancelled', 'the first cancel never went: the second does');
  }
  {
    // 9 PM is being sent and its sender stops; the gig moves to 10 PM.
    const e = await gig(); const r = await req(e, SAM_D);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await fly((await queue(r))[0]?.id);
    await as(JONAH, `UPDATE events SET start_time = '22:00' WHERE id = $1`, [e]);
    await later(r);
    const rows = await queue(r);
    ok((await retry(r)) === 'changed' && /10 PM/.test(gigOf(rows.at(-1), r)?.when ?? ''), 'an old time never goes after the new one, whatever happened to its sender');
    // … the same with another gig in that email, which still goes.
    const a = await gig(); const b = await gig(); const ra = await req(a, SAM_D); const rb = await req(b, SAM_D);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id IN ($1, $2)`, [a, b]);
    const [both] = await q(`SELECT * FROM sub_email_outbox WHERE payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', $1::uuid)) AND payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', $2::uuid))`, [ra, rb]);
    await fly(both?.id);
    await as(JONAH, `UPDATE events SET start_time = '22:00' WHERE id = $1`, [a]);
    const [left] = await q('SELECT * FROM sub_email_outbox WHERE id = $1', [both?.id]);
    ok(both && !gigOf(left, ra) && !!gigOf(left, rb), 'two gigs in one email: only the one that moved again leaves it');
  }
  {
    // "Back on" is being sent and its sender stops; a new time then is over the limit.
    const e = await gig(); const r = await req(e, SAM_D);
    await samSaid(e, 'pending');
    await status(e, 'cancelled'); await send((await queue(r))[0]?.id);
    await status(e, 'confirmed'); await fly((await queue(r)).at(-1)?.id);
    await db.query(`DELETE FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e]);
    await later(r);
    const goes = await retry(r);
    const told = await q(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' AND data ->> 'request_id' = $1`, [r]);
    ok(goes === 'changed' || told.length === 2, `"back on" lost on the way: they are emailed, or the admins are told (${goes || 'no email'}, ${told.length})`);
    await db.query(`DELETE FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
    // A new time whose email keeps failing, then an edit over the limit: the admins are told.
    const others = [await gig(), await gig(), await gig()]; // each empties the outbox
    const e3 = await gig(); const r3 = await req(e3, SAM_D);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e3]);
    await fail((await queue(r3))[0]?.id); await older(r3, 61);
    for (const x of others) { await as(JONAH, `UPDATE events SET start_time = '20:30' WHERE id = $1`, [x]); await send((await queue(await req(x, SAM_D)))[0]?.id); }
    await as(JONAH, `UPDATE events SET venue_name = 'Union Pool' WHERE id = $1`, [e3]);
    const lost = await q(`SELECT reason FROM sub_email_outbox WHERE request_id = $1 AND reason IS NOT NULL`, [r3]);
    const told3 = await q(`SELECT 1 FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' AND data ->> 'request_id' = $1`, [r3]);
    ok(lost[0]?.reason === 'cap' && told3.length === 2, `a failed change replaced by a refused one: both admins are told (${lost[0]?.reason}, ${told3.length})`);
    await db.query(`DELETE FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
    // "Back on" failed, then a new time: one email, its subject says it is back on.
    const e2 = await gig(); const r2 = await req(e2, SAM_D);
    await db.query(`UPDATE sub_email_outbox SET created_at = created_at - interval '8 days'`);
    await status(e2, 'cancelled'); await send((await queue(r2))[0]?.id);
    await status(e2, 'confirmed'); await fail((await queue(r2)).at(-1)?.id);
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [e2]);
    const p2 = (await queue(r2)).at(-1)?.payload;
    ok(p2?.gigs?.[0]?.headline === 'Back on.' && /back on/i.test(p2?.subject ?? ''), `subject and headline agree (${p2?.subject} / ${p2?.gigs?.[0]?.headline})`);
  }
  {
    // A cancel refused (no address): the admins write themselves, once.
    const told = async (r) => q(`SELECT data FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed' AND data ->> 'request_id' = $1`, [r]);
    const [{ email }] = await q('SELECT email FROM band_deputies WHERE id = $1', [SAM_D]);
    await q('UPDATE band_deputies SET email = NULL WHERE id = $1', [SAM_D]);
    const e = await gig(); const r = await req(e, SAM_D);
    await status(e, 'cancelled');
    const first = await told(r);
    ok(first.length === 2 && first[0]?.data?.email_kind === 'cancelled', `a cancel that can’t be emailed: both admins are told (${first.length})`);
    // Deleted: the app asks the admin on the spot.
    const e2 = await gig(); const r2 = await req(e2, SAM_D);
    await as(JONAH, 'DELETE FROM events WHERE id = $1', [e2]);
    ok((await told(r2)).length === 0, 'a gig deleted: no notice, the app has its own message');
    await q('UPDATE band_deputies SET email = $2 WHERE id = $1', [SAM_D, email]);
  }
  await db.query(`DELETE FROM notifications WHERE data ->> 'kind' = 'sub_not_emailed'`);
}

// 284: one date of a repeating rehearsal skipped, moved or put back: a sub with
// no account hears of it by email (291 tells the ones with an account).
{
  const day = async (n) => (await q(`SELECT ((now() AT TIME ZONE public.bw_band_time_zone('${BAND}'))::date + $1::int)::text AS d`, [n]))[0].d;
  const [d1, d2, d3, past] = [await day(7), await day(14), await day(15), await day(-7)];
  const word = async (d) => (await q(`SELECT public.bw_series_date($1::date, 'en') AS w`, [d]))[0].w;
  const [w1, w2, w3] = [await word(d1), await word(d2), await word(d3)];
  const weekly = async (rule = '{"frequency":"weekly"}') => {
    const ev = await gig();
    await db.query(`UPDATE events SET title = 'Monday Rehearsal', event_type = 'rehearsal', event_date = $2, start_time = '19:00', is_recurring = true, recurrence_rule = $3 WHERE id = $1`,
      [ev, past, rule]);
    await db.query('DELETE FROM sub_email_outbox');
    return { ev, samReq: await req(ev, SAM_D) };
  };
  const skips = (ev, days, flag = '') => as(JONAH, `WITH f AS (SELECT set_config('bw.restore_skip', $3, true))
    UPDATE events SET recurrence_rule = recurrence_rule || jsonb_build_object('skip_dates', $2::jsonb) FROM f WHERE id = $1`, [ev, JSON.stringify(days), flag]);
  const one = (rows) => rows[0]?.payload?.gigs?.[0];
  const sent = (reqId) => q(`UPDATE sub_email_outbox SET sent_at = now(), attempts = 1 WHERE request_id = $1`, [reqId]);

  // 291's trigger (bw_event_rehearsal_subs_notify) looks for this email in the same
  // save, to tell the admin when there is none: 298's must run first and queue at once.
  {
    const x = await weekly();
    await db.exec(`CREATE TABLE test_seen (n int);
      CREATE FUNCTION test_291() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN
        INSERT INTO test_seen SELECT count(*) FROM public.bw_sub_email_waiting('${x.samReq}', 'changed'); RETURN NULL; END $f$;
      ALTER TABLE test_seen OWNER TO authenticated;
      ALTER FUNCTION test_291() SECURITY DEFINER;
      CREATE TRIGGER bw_event_rehearsal_subs_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION test_291();`);
    const saved = await skips(x.ev, [d1]);
    ok((await q('SELECT n FROM test_seen'))[0]?.n === 1, `291 finds 298's email in the same save (${saved.error ?? 'ok'})`);
    await db.exec('DROP TRIGGER bw_event_rehearsal_subs_notify ON public.events; DROP FUNCTION test_291(); DROP TABLE test_seen;');
  }

  // Opus re-check 12-21: "nothing on the 28th" is being sent when the date comes back.
  {
    const x = await weekly();
    await skips(x.ev, [d1]);
    await q(`UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE request_id = $1`, [x.samReq]);
    await skips(x.ev, [], 'on');
    const last = (await queue(x.samReq)).at(-1);
    ok(last?.attempts === 0 && last?.payload?.gigs?.[0]?.dates?.[d1]?.k === 'back', `"off" may have arrived: "back" is told (${JSON.stringify(last?.payload?.gigs?.[0]?.dates)})`);
    // … and off again within two minutes: "off" is told, the first may never arrive.
    await skips(x.ev, [d1]);
    const again = (await queue(x.samReq)).at(-1);
    ok(again?.attempts === 0 && again?.payload?.gigs?.[0]?.dates?.[d1]?.k === 'off', `off, on, off while the first is being sent: "off" is told (${JSON.stringify(again?.payload?.gigs?.[0]?.dates)})`);
    // … also when the date came back while the whole rehearsal was off.
    const w = await weekly();
    await skips(w.ev, [d1]);
    await q(`UPDATE sub_email_outbox SET claimed_at = now(), attempts = 1 WHERE request_id = $1`, [w.samReq]);
    await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [w.ev]);
    await skips(w.ev, [], 'on');
    await as(JONAH, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [w.ev]);
    await skips(w.ev, [d1]);
    const off = (await queue(w.samReq)).at(-1);
    ok(off?.kind === 'changed' && off?.attempts === 0 && off?.payload?.gigs?.[0]?.dates?.[d1]?.k === 'off', `back while it was off, then off again: told (${off?.kind} ${JSON.stringify(off?.payload?.gigs?.[0]?.dates)})`);
    // The try before failed: they read nothing, so nothing is told.
    const y = await weekly();
    await skips(y.ev, [d1]);
    await q(`UPDATE sub_email_outbox SET attempts = 1 WHERE request_id = $1`, [y.samReq]);
    await skips(y.ev, [], 'on');
    ok((await queue(y.samReq)).length === 0, 'a failed "off", then back: no email');
    // A date skipped while the whole rehearsal is off.
    const z = await weekly();
    await as(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [z.ev]);
    await skips(z.ev, [d2]);
    await as(JONAH, `UPDATE events SET status = 'confirmed' WHERE id = $1`, [z.ev]);
    const back = await queue(z.samReq);
    ok(back.length === 1 && back[0]?.payload?.gigs?.[0]?.dates?.[d2]?.k === 'off', `a date skipped while it was off: told once it is on (${back.map((o) => o.kind)})`);
  }

  const a = await weekly();
  const r = await skips(a.ev, [d1]);
  let sam = await queue(a.samReq);
  ok(!r.error && sam.length === 1 && sam[0]?.kind === 'changed' && one(sam)?.headline === `Nothing on ${w1}.`,
     `284: a date skipped: one email, "${one(sam)?.headline ?? r.error}"`);
  ok(one(sam)?.intro === `Velvet Static changed Monday Rehearsal: nothing on ${w1}. The other dates stay.` && one(sam)?.when === `${w1} · 7 PM`,
     `… "${one(sam)?.intro}" (${one(sam)?.when})`);
  ok(sam[0]?.payload?.subject === 'A rehearsal you were asked to play has changed' && sam[0]?.payload?.kicker === 'Rehearsal changed', `… about a rehearsal, not a gig (${sam[0]?.payload?.subject})`);
  ok((await q(`SELECT 1 FROM sub_email_outbox WHERE band_id = $1`, [BAND])).length === 1, '… and nobody with an account is emailed');

  // A second date and a new time within two minutes: the same email says it all.
  await skips(a.ev, [d1, d2]);
  await as(JONAH, `UPDATE events SET start_time = '20:00' WHERE id = $1`, [a.ev]);
  sam = await queue(a.samReq);
  ok(sam.length === 1 && Object.keys(one(sam)?.dates ?? {}).join() === [d1, d2].join() && one(sam)?.headline === 'New time.'
     && one(sam)?.intro.endsWith(`Nothing on ${w1}; nothing on ${w2}.`), `two dates and the time: one email (${sam.length}; ${one(sam)?.intro})`);

  // Put back before it went: that date is not named; the only thing in it: no email.
  const b = await weekly();
  await skips(b.ev, [d1]);
  await skips(b.ev, [], 'on');
  ok((await queue(b.samReq)).length === 0, 'skipped and put back within two minutes: no email');
  await skips(b.ev, [d1]);
  await sent(b.samReq);
  await skips(b.ev, [], 'on');
  sam = (await queue(b.samReq)).filter((o) => !o.sent_at);
  ok(sam.length === 1 && one(sam)?.headline === `${w1} is back on.`, `put back after the email went: they are told (${one(sam)?.headline})`);

  // "Only this date" moved: where it went, not "nothing on".
  const c = await weekly();
  const moved = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, venue_name, venue_city, created_by)
                  VALUES ($1, $2, 'Monday Rehearsal', 'rehearsal', 'confirmed', $3, '20:00', 'https://evil.example/x', NULL, $4)`, [moved, BAND, d3, JONAH]);
  await as(JONAH, `WITH f AS (SELECT set_config('bw.skip_moved_to', $3, true))
    UPDATE events SET recurrence_rule = recurrence_rule || jsonb_build_object('skip_dates', jsonb_build_array($2::text)) FROM f WHERE id = $1`, [c.ev, d2, moved]);
  sam = await queue(c.samReq);
  ok(sam.length === 1 && one(sam)?.intro.includes(`${w2} is now ${w3} · 8 PM`), `one date moved: the new day and time (${one(sam)?.intro})`);
  ok(!!sam.length && !/https?:|evil\.example/.test(JSON.stringify(sam[0]?.payload)), '… and no link typed as its place');

  ok(one(sam)?.when === `${w3} · 8 PM` && !one(sam)?.venue, `… and When is the new day, not the old one (${one(sam)?.when} / ${one(sam)?.venue})`);

  // Moved and put back before the email went; off (told), back, off again: nothing new to say.
  await skips(c.ev, [], 'on');
  ok((await queue(c.samReq)).length === 0, 'moved and put back within two minutes: no email');
  const h = await weekly();
  await skips(h.ev, [d1]);
  await sent(h.samReq);
  await skips(h.ev, [], 'on');
  await skips(h.ev, [d1]);
  ok((await queue(h.samReq)).filter((o) => !o.sent_at).length === 0, 'off (told), back, off again: no second "nothing on"');

  // Several dates: each says what happened, When included.
  const k = await weekly();
  await skips(k.ev, [d1, d2]);
  sam = await queue(k.samReq);
  ok(one(sam)?.headline === `Nothing on ${w1}; nothing on ${w2}.` && one(sam)?.when === `Nothing on ${w1}; nothing on ${w2}`, `two dates off (${one(sam)?.headline} / ${one(sam)?.when})`);

  // The last date of a series skipped: told too, though nothing is left to play.
  const e = await weekly();
  await db.exec(`CREATE OR REPLACE FUNCTION public.bw_calendar_next_occurrence(p_rule jsonb, p_start date, p_from date) RETURNS date LANGUAGE sql AS $f$ SELECT NULL::date $f$;`);
  await skips(e.ev, [d1]);
  sam = await queue(e.samReq);
  ok(sam.length === 1 && one(sam)?.intro === `Velvet Static changed Monday Rehearsal: nothing on ${w1}.`, `the last date of a series skipped: one email, no "other dates" (${one(sam)?.intro})`);
  // A new time waiting when the last dates go: the email still goes, about the dates.
  // Never about the series' own first day, Mon, Jan 6, 2020 (with its weekday: on Dec 23, d2 is a Jan 6 too).
  // request_id is random and can hold "2020" by chance, so it is left out.
  await db.query('DELETE FROM sub_email_outbox');
  await as(JONAH, `UPDATE events SET start_time = '18:00' WHERE id = $1`, [e.ev]);
  await db.query(`UPDATE sub_email_outbox SET reason = NULL, event_day = $1::date`, [d1]);
  await skips(e.ev, [d1, d2]);
  await q('UPDATE sub_email_outbox SET send_after = now()');
  sam = await queue(e.samReq);
  ok(sam.length === 1 && one(sam)?.date === d2 && !/Mon, Jan 6|2020/.test(JSON.stringify({ ...one(sam), request_id: '' })) && (await q('SELECT 1 FROM bw_sub_email_claim($1)', [sam[0]?.id])).length === 1,
     `a new time, then the last dates off: the email goes (${one(sam)?.date}: ${one(sam)?.intro})`);
  await db.exec(`CREATE OR REPLACE FUNCTION public.bw_calendar_next_occurrence(p_rule jsonb, p_start date, p_from date) RETURNS date LANGUAGE sql AS $f$
    SELECT CASE WHEN p_from <= p_start THEN p_start ELSE p_start + (((p_from - p_start) + 6) / 7) * 7 END $f$;`);

  // Nothing to tell: a date gone by, a private quote, a series that moved its day, no longer asked.
  const f = await weekly();
  await skips(f.ev, [past]);
  ok((await queue(f.samReq)).length === 0, 'a date gone by: no email');
  await db.query(`UPDATE events SET event_type = 'gig', status = 'pending', quote_id = gen_random_uuid() WHERE id = $1`, [f.ev]);
  await skips(f.ev, [past, d1]);
  ok((await queue(f.samReq)).length === 0, 'a private quote: no email');
  const g = await weekly();
  await as(JONAH, `UPDATE deputy_requests SET status = 'declined' WHERE id = $1`, [g.samReq]);
  await db.query('DELETE FROM sub_email_outbox');
  await skips(g.ev, [d1]);
  ok((await queue(g.samReq)).length === 0, 'a sub who said no: no email');
}

// 292's "We couldn't email Sam" to the admins: one for each email, never joined by the merge of 298.
{
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const ev = await gig();
    await as(JONAH, `UPDATE events SET start_time = '21:00' WHERE id = $1`, [ev]);
    ids.push((await queue(await req(ev, SAM_D)))[0]?.id);
  }
  for (const x of ids) await q('SELECT bw_sub_email_unsent($1)', [x]);
  const told = await q(`SELECT title, body FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'sub_not_emailed'`, [JONAH]);
  ok(told.length === 2 && told.every((n) => /Sam$/.test(n.title) && /^Rooftop Session: send them a message\.$/.test(n.body)),
     `two emails that never went: two notices, their words unchanged (${JSON.stringify(told)})`);
}

// 305 (final audit A1): an edit saved by the Dec 19 app never puts a cancelled gig back on.
if (with290) {
  await db.exec(`ALTER TABLE events ADD COLUMN client_name text, ADD COLUMN fee numeric, ADD COLUMN indoor_outdoor text,
    ADD COLUMN estimated_guests int, ADD COLUMN performance_minutes int, ADD COLUMN payment_status text;`);
  // As the apps write: PostgREST runs the update as the role "authenticated".
  const app = async (uid, sql, params) => {
    await new Promise((res) => setTimeout(res, 2));
    try {
      const claims = JSON.stringify({ sub: uid, role: 'authenticated' });
      await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '${claims}', true); SET LOCAL ROLE authenticated;`);
      const r = await db.query(sql, params);
      await db.exec('COMMIT');
      return { rows: r.rows };
    } catch (e) {
      await db.exec('ROLLBACK');
      return { error: e.message, rows: [] };
    }
  };
  const write = (uid, ev, row) =>
    app(uid, `UPDATE events SET ${Object.keys(row).map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING status`, [ev, ...Object.values(row)]);
  const putBack = (ev) => app(JONAH, `UPDATE events SET status = 'confirmed' WHERE id = $1 AND status = 'cancelled' RETURNING id`, [ev]);
  /** The row 90ef06cf4 sends (AuthenticatedApp.tsx:4312, CreateEventModal.tsx:1169), online and from its queue alike. */
  const dec19 = (over = {}) => ({
    band_id: BAND, title: 'Rooftop Session', event_type: 'gig', status: 'confirmed', event_date: FUTURE, start_time: '20:00', end_time: '23:00',
    load_in_time: null, soundcheck_time: null, venue_name: 'The Roof', venue: 'The Roof', venue_address: 'Brooklyn', venue_city: 'Brooklyn',
    client_name: null, fee: 900, notes: 'Bring the long cable', indoor_outdoor: null, estimated_guests: null, performance_minutes: null,
    is_recurring: false, recurrence_rule: null, ...over });
  const row = async (ev) => (await q('SELECT title, status, event_date::text AS day, notes, fee::int AS fee FROM events WHERE id = $1', [ev]))[0];
  const answers = async (ev) => (await q(`SELECT string_agg(user_id::text || status, ',' ORDER BY user_id) AS a FROM event_members WHERE event_id = $1`, [ev]))[0].a;
  const told = async (ev, seen = []) => (await q(
    'SELECT id, user_id, type, title FROM notifications WHERE reference_id = $1 OR reference_id IN (SELECT id FROM deputy_requests WHERE event_id = $1)', [ev]))
    .filter((n) => !seen.includes(n.id));
  /** A gig called off in the new app, and the notices its lineup has by then. */
  const off = async (status = 'cancelled') => {
    const ev = await gig();
    await write(JONAH, ev, { status });
    return { ev, seen: (await told(ev)).map((n) => n.id) };
  };

  for (const [what, over] of [
    ['nothing else changed', {}],
    ['new notes and fee', { notes: 'Park in the back', fee: 1200 }],
    ['another date', { event_date: '2099-01-30' }],
    ['the quote form', { status: 'tentative' }],
  ]) {
    const { ev, seen } = await off();
    const before = await answers(ev);
    const r = await write(EMMA, ev, dec19(over));
    const now = await row(ev);
    ok(!r.error && now.status === 'cancelled' && r.rows[0]?.status === 'cancelled', `305: the Dec 19 app saves a cancelled gig (${what}): still cancelled (${r.error ?? now.status})`);
    ok(now.notes === (over.notes ?? 'Bring the long cable') && now.fee === (over.fee ?? 900) && now.day === (over.event_date ?? FUTURE), `… the rest is saved (${JSON.stringify(now)})`);
    ok((await answers(ev)) === before, '… nobody is asked again');
    const news = (await told(ev, seen)).filter((n) => /back on|new date|new time/i.test(n.title) || n.type === 'event_invite');
    ok(news.length === 0, `… nobody reads "back on" (${news.map((n) => n.title).join(' | ')})`);
    ok(!(await queue(await req(ev, SAM_D))).some((m) => m.kind === 'changed'), '… nor does Sam, by email');
  }
  {
    // As some older rows spell it.
    const { ev } = await off('Canceled');
    await write(EMMA, ev, dec19());
    ok((await row(ev)).status === 'Canceled', '305: the other spelling too');
  }
  {
    // The old app moves it, then the new app puts it back: the band hears the new date, once.
    const { ev, seen } = await off();
    await write(EMMA, ev, dec19({ event_date: '2099-01-30' }));
    const r = await putBack(ev);
    ok(r.rows.length === 1 && (await row(ev)).status === 'confirmed', `305: "Put the gig back" (the status alone) still works (${r.error ?? 'ok'})`);
    const leo = (await told(ev, seen)).filter((n) => n.user_id === LEO && /back on/i.test(n.title));
    ok(leo.length === 1 && /new date/i.test(leo[0].title), `… Leo hears it is back on, on its new date (${leo.map((n) => n.title).join(' | ')})`);
  }
  {
    // A residency's night, called off and put back as the app does (residency.ts), an old edit in between.
    const ev = await gig();
    await q('UPDATE events SET series_id = gen_random_uuid() WHERE id = $1', [ev]);
    await app(JONAH, `UPDATE events SET status = 'cancelled' WHERE id = $1 RETURNING id`, [ev]);
    await write(EMMA, ev, dec19());
    ok((await row(ev)).status === 'cancelled', '305: a residency night called off stays off');
    ok((await putBack(ev)).rows.length === 1 && (await row(ev)).status === 'confirmed', '… "Put it back" still works');
  }
  {
    // A gig that is on: the old form's save goes through as it did.
    const ev = await gig();
    await write(EMMA, ev, dec19({ title: 'Rooftop Session II' }));
    const now = await row(ev);
    ok(now.status === 'confirmed' && now.title === 'Rooftop Session II', `305: a gig that is on is edited as before (${JSON.stringify(now)})`);
    await write(EMMA, ev, dec19({ status: 'cancelled' }));
    ok((await row(ev)).status === 'cancelled', '… and a cancel written with the title is a cancel');
    // Not an app's edit: the database's own functions run as their owner.
    await q(`UPDATE events SET title = 'Rooftop Session', status = 'confirmed' WHERE id = $1`, [ev]);
    ok((await row(ev)).status === 'confirmed', '305: a function of the database can still set both');
  }
  ok((await q(`SELECT 1 FROM pg_proc p WHERE p.proname = 'bw_trg_event_stays_cancelled' AND NOT p.prosecdef
                  AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')`)).length === 1, '305: its function runs as the caller, and users can’t call it');
}

// Server only.
{
  const r = await q(`SELECT p.proname FROM pg_proc p WHERE p.proname IN ('bw_sub_email_enqueue', 'bw_sub_email_drop_waiting', 'bw_b8_date_words', 'bw_trg_event_dates_sub_email',
                        'bw_sub_email_back_on', 'bw_sub_email_stop_gig', 'bw_sub_email_undo_add', 'bw_sub_email_tell_refused')
                      AND NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')`);
  ok(r.length === 8, `only the server queues or drops an email (${r.map((x) => x.proname ?? x.error).join(', ')})`);
  ok((await q(`SELECT 1 FROM pg_trigger WHERE tgname IN ('bw_event_deleted_sub_email', 'bw_event_called_off_sub_email')`)).length === 0, '292’s two triggers are gone');
}

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
