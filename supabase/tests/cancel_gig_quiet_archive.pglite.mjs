// Migration 290 (Dec 20 feedback, block 4 E3, cases 74 and 75).
// #74: removing a past gig from the archive told its lineup (and its subs)
//      "Gig cancelled … was removed from the calendar". Now nobody is told.
// #75: "Cancel gig" is undone by setting the gig back to confirmed: the lineup
//      hears "Gig back on", a sub who said yes gets the recap again. 178 said
//      nothing then.
//
// PGlite with stand-ins for 178's and 298's helpers, the 178 / 298 trigger
// functions as written in their files, then 290. (every_change_told_once runs
// 290 after the whole of 292 and 298: the subs' emails.) Failing first: with /dev/null as 290 the
// past-delete and back-on cases FAIL.
//
//   cd <dir with @electric-sql/pglite> && node cancel_gig_quiet_archive.pglite.mjs <repo> <290-file>
//   node cancel_gig_quiet_archive.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/290_cancel_gig_quiet_archive.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, NINA, SAM, DEPROW, DEPUSER] = [1, 2, 3, 4, 5, 6].map(id);

/** One function, as its migration file writes it. */
const fnFrom = (file, name, end) => {
  const src = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const s = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const e = src.indexOf(end, s) + end.length;
  if (s < 0 || e < end.length) throw new Error(`${name} not found in ${file}`);
  return src.slice(s, e);
};

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;

CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, time_zone text);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, load_in_time time, soundcheck_time time,
  venue text, venue_name text, venue_address text, venue_city text, quote_id uuid, currency text,
  notes text, series_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid, status text, responded_at timestamptz);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, is_active boolean);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, converted_to_event_id uuid);
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, band_id uuid, announced_at timestamptz, released_at timestamptz,
  release_reason text, confirmed_once_at timestamptz);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar(255), body text, data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, reference_id uuid,
  reference_type varchar(50), created_at timestamptz DEFAULT now());
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, user_id uuid);
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY, event_id uuid, deputy_id uuid, status text, band_id uuid);
CREATE TABLE public.gig_series_bulk_marks (txid bigint, series_id uuid);
CREATE TABLE public.deputy_log (request_id uuid, kind text);

-- Stand-ins for the live helpers (046, 178, 216, 086).
CREATE FUNCTION public.bw_notify(p_user_ids uuid[], p_band_id uuid, p_type text, p_title text, p_body text,
  p_data jsonb DEFAULT '{}'::jsonb, p_reference_id uuid DEFAULT NULL, p_reference_type text DEFAULT NULL, p_throttle interval DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql AS $f$
DECLARE n integer;
BEGIN
  INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
  SELECT DISTINCT u, p_band_id, p_type, p_title, p_body, p_data, p_reference_id, p_reference_type
    FROM unnest(coalesce(p_user_ids, '{}'::uuid[])) u WHERE u IS NOT NULL AND u IS DISTINCT FROM auth.uid();
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $f$;
CREATE FUNCTION public.bw_event_recipient_ids(p_event uuid, p_band uuid, p_quote boolean) RETURNS uuid[] LANGUAGE sql STABLE AS $f$
  SELECT coalesce(array_agg(user_id), '{}') FROM event_members WHERE event_id = p_event AND coalesce(status, '') <> 'declined' $f$;
CREATE FUNCTION public.bw_active_band_member_ids(p_band uuid, p_admins boolean DEFAULT false) RETURNS uuid[] LANGUAGE sql STABLE AS $f$
  SELECT ARRAY['${ADMIN}'::uuid] $f$;
CREATE FUNCTION public.bw_event_quote_private(p_event_id uuid, p_status text, p_event_type text, p_quote_id uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $f$ SELECT p_quote_id IS NOT NULL AND lower(coalesce(p_status, '')) NOT IN ('confirmed', 'completed') $f$;
CREATE FUNCTION public.bw_date_hold_gone(uuid, uuid, date, time, time, text, text) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_date_hold_sync(uuid, boolean) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_quote_private_period(uuid, uuid, boolean, boolean DEFAULT false) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_quote_chat_prune(uuid) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_quote_event_confirmed(uuid) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_band_time_zone(p_band uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT coalesce((SELECT time_zone FROM bands WHERE id = p_band), 'America/New_York') $f$;
CREATE FUNCTION public.bw_deputy_notify(p_request_id uuid, p_kind text, p_changes text[] DEFAULT NULL) RETURNS integer
  LANGUAGE sql AS $f$ INSERT INTO deputy_log VALUES (p_request_id, p_kind) RETURNING 1 $f$;
`);

// 298's helpers: an email shows in the log as "email:<kind>".
await db.exec(`
CREATE FUNCTION public.bw_b8_event_past(p_band uuid, p_day date, p_recurring boolean) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT p_day IS NOT NULL AND NOT coalesce(p_recurring, false) AND p_day < (now() AT TIME ZONE public.bw_band_time_zone(p_band))::date $f$;
CREATE FUNCTION public.bw_sub_email_enqueue(p_request uuid, p_kind text, p_changes text[] DEFAULT NULL) RETURNS uuid
  LANGUAGE sql AS $f$ INSERT INTO deputy_log VALUES (p_request, 'email:' || p_kind) RETURNING request_id $f$;
CREATE FUNCTION public.bw_sub_email_back_on(p_request uuid, p_changes text[] DEFAULT NULL) RETURNS void LANGUAGE sql AS $f$
  INSERT INTO deputy_log SELECT q.id, 'email:back_on' FROM deputy_requests q JOIN band_deputies d ON d.id = q.deputy_id
   WHERE q.id = p_request AND d.user_id IS NULL $f$;
CREATE FUNCTION public.bw_sub_email_stop_gig(uuid, text) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_sub_email_drop_waiting(uuid) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE FUNCTION public.bw_sub_email_undo_add(uuid, jsonb) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
`);

// What 290's "back on another day" needs (182, 250, 258, 298), here only for its guard and the
// gigs put back as they were: every_change_told_once runs it with the real ones.
await db.exec(`
CREATE FUNCTION public.bw_event_status_cancelled(p_status text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
  SELECT coalesce(lower(btrim(p_status)) IN ('cancelled', 'canceled'), false) $f$;
CREATE FUNCTION public.bw_calendar_next_occurrence(p_rule jsonb, p_start date, p_from date) RETURNS date LANGUAGE sql AS $f$ SELECT p_start $f$;
CREATE FUNCTION public.bw_series_lang(p_user uuid) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT 'en' $f$;
CREATE FUNCTION public.bw_series_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT p_date::text $f$;
CREATE FUNCTION public.bw_trg_event_reask() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NULL; END $f$;
CREATE FUNCTION public.bw_reask_skips(p_band uuid, p_status text, p_type text, p_quote uuid) RETURNS boolean LANGUAGE sql AS $f$
  SELECT p_band IS NULL OR lower(btrim(coalesce(p_status, ''))) IN ('draft', 'cancelled', 'canceled', 'completed') $f$;
CREATE FUNCTION public.bw_b8_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb) RETURNS text LANGUAGE sql AS $f$ SELECT p_key $f$;
CREATE FUNCTION public.bw_b8_change_words(p_changes jsonb, p_lang text) RETURNS text LANGUAGE sql AS $f$ SELECT p_changes::text $f$;
CREATE FUNCTION public.bw_b8_time(p_t time, p_lang text) RETURNS text LANGUAGE sql AS $f$ SELECT p_t::text $f$;
`);

// The functions as they are live before 290 (178's and 298's), and their triggers (046, 086).
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_trg_event_changed', '$function$;'));
await db.exec(fnFrom('298_every_change_told_once.sql', 'bw_b8_event_over', '\n$f$;'));
await db.exec(fnFrom('298_every_change_told_once.sql', 'bw_trg_deputy_gig_changed', '\n$$;'));
await db.exec(`
CREATE TRIGGER bw_event_changed_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_changed();
CREATE TRIGGER bw_event_deleted_notify BEFORE DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_changed();
CREATE TRIGGER bw_event_deputy_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();
CREATE TRIGGER bw_event_deputy_deleted_notify BEFORE DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_gig_changed();
`);

// 195's text trigger (it/es/fr/de/pt readers get their language), with stand-ins for its text tables.
await db.exec(`
CREATE FUNCTION public.bw_server_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb) RETURNS text LANGUAGE sql AS $f$ SELECT p_key $f$;
CREATE FUNCTION public.bw_deputy_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb) RETURNS text LANGUAGE sql AS $f$ SELECT p_key $f$;
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql AS $f$ SELECT p_date::text $f$;
`);
await db.exec(fnFrom('195_rehearsal_poll_privacy_publish.sql', 'bw_trg_server_notification_text', '\n$$;'));
await db.exec(`CREATE TRIGGER bw_notification_text BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_server_notification_text()`);

const mig = readFileSync(MIG, 'utf8');
if (mig.trim()) await db.exec(mig);
console.log(mig.trim() ? `290 applied (${MIG})` : 'no 290 (before)');

// The admin acts.
await db.exec(`SET request.jwt.claims = '{"sub":"${ADMIN}"}'`);
await db.exec(`INSERT INTO bands VALUES ('${BAND}', 'Night Owls', 'America/New_York');
  INSERT INTO band_deputies VALUES ('${id(50)}', '${DEPUSER}'), ('${id(51)}', NULL);`);

// A band where it is a little after 1 AM now, whatever the hour the suite runs at.
const utc = new Date().getUTCHours();
const ahead = utc <= 13 ? 1 - utc : 25 - utc;
const NIGHT = id(60);
await db.query(`INSERT INTO bands VALUES ($1, 'Late Set', $2)`, [NIGHT, ahead === 0 ? 'UTC' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`]);

let n = 100;
/** A gig with Nina and Sam on it (a sub with an account and one without said yes), `days` from today where the band is. */
async function gig(days, extra = {}) {
  const ev = id(n++);
  const req = id(n++);
  const mail = id(n++);
  const band = extra.band ?? BAND;
  const { rows } = await db.query(`SELECT ((now() AT TIME ZONE public.bw_band_time_zone($2))::date + $1::int)::text AS d`, [days, band]);
  const d = rows[0].d;
  await db.query(
    `INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, end_time, venue_name, is_recurring)
     VALUES ($1, $2, $3, $8, $4, $5, $5, $6, $7, 'Blue Lantern', $9)`,
    [ev, band, extra.title ?? 'Summer Fest', extra.status ?? 'confirmed', d, extra.start ?? '21:00', extra.end ?? '23:30',
      extra.type ?? 'gig', extra.recurring ?? false],
  );
  await db.query(`INSERT INTO event_members VALUES ($1, $2, 'confirmed'), ($1, $3, 'pending'), ($1, $4, 'confirmed')`, [ev, ADMIN, NINA, SAM]);
  await db.query(`INSERT INTO deputy_requests VALUES ($1, $2, '${id(50)}', 'available', $4), ($3, $2, '${id(51)}', 'available', $4)`, [req, ev, mail, band]);
  return { ev, req, mail };
}
const notes = async (ev, type) =>
  (await db.query(`SELECT user_id, type, title, data FROM notifications WHERE reference_id = $1 ${type ? 'AND type = $2' : ''}`, type ? [ev, type] : [ev])).rows;
const subLog = async (req) => (await db.query(`SELECT kind FROM deputy_log WHERE request_id = $1`, [req])).rows.map((r) => r.kind);

// ── #74: a past gig removed from the archive tells nobody ──────────────────
{
  const { ev, req } = await gig(-400);
  await db.query(`DELETE FROM events WHERE id = $1`, [ev]);
  const sent = await notes(ev);
  ok(sent.length === 0, `#74 a gig 400 days old removed from the archive: no notification (got ${sent.map((s) => s.title).join(' / ') || 'none'})`);
  ok((await subLog(req)).length === 0, `#74 …and its sub is not told it was cancelled (got ${(await subLog(req)).join(',') || 'none'})`);
}
{
  // Yesterday's show (ended before midnight) is over too.
  const { ev } = await gig(-1);
  await db.query(`DELETE FROM events WHERE id = $1`, [ev]);
  ok((await notes(ev)).length === 0, '#74 yesterday\'s gig removed: no notification');
}
{
  // 1 AM, the show runs until 2: it is still on, so everyone hears it is off.
  const { ev, req, mail } = await gig(-1, { band: NIGHT, start: '22:00', end: '02:00' });
  await db.query(`DELETE FROM events WHERE id = $1`, [ev]);
  ok((await notes(ev, 'event_cancelled')).length === 2, `a show until 2 AM deleted at 1 AM: its lineup told (${(await notes(ev, 'event_cancelled')).length})`);
  ok((await subLog(req)).join() === 'cancelled', `…and its sub with an account (${(await subLog(req)).join() || 'none'})`);
  ok((await subLog(mail)).join() === 'email:cancelled', `…and its sub without one, by email (${(await subLog(mail)).join() || 'none'})`);
  // The same night's show that ended at 12:30 is over: quiet.
  const done = await gig(-1, { band: NIGHT, start: '21:00', end: '00:30' });
  await db.query(`DELETE FROM events WHERE id = $1`, [done.ev]);
  ok((await notes(done.ev)).length + (await subLog(done.req)).length + (await subLog(done.mail)).length === 0, 'a show that ended at 12:30 AM deleted at 1 AM: nobody told');
}
{
  // A repeating rehearsal keeps its first date (two months ago): deleting it is not a clean-up.
  const { ev, req, mail } = await gig(-60, { type: 'rehearsal', recurring: true, title: 'Tuesday rehearsal' });
  await db.query(`DELETE FROM events WHERE id = $1`, [ev]);
  const sent = await notes(ev, 'event_cancelled');
  ok(sent.length === 2 && sent[0]?.title === 'Rehearsal cancelled', `a repeating rehearsal deleted: its people told (${sent.length})`);
  ok([...(await subLog(req)), ...(await subLog(mail))].join() === 'cancelled,email:cancelled', `…and its subs (${[...(await subLog(req)), ...(await subLog(mail))].join() || 'none'})`);
}
{
  // Control: an upcoming gig deleted still tells its lineup (not the admin who deletes) and its sub.
  const { ev, req } = await gig(10);
  await db.query(`DELETE FROM events WHERE id = $1`, [ev]);
  const sent = await notes(ev, 'event_cancelled');
  ok(sent.length === 2 && !sent.some((s) => s.user_id === ADMIN), `an upcoming gig deleted: Nina and Sam told (${sent.length})`);
  ok((await subLog(req)).includes('cancelled'), 'an upcoming gig deleted: its sub told');
}

// ── #75: cancel keeps the gig, Undo / Put it back tells them it is on again ─
{
  const { ev, req } = await gig(12, { title: 'Rooftop Session' });
  await db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  const off = await notes(ev, 'event_cancelled');
  ok(off.length === 2 && off.every((s) => s.title === 'Gig cancelled'), `#75 Cancel gig: the lineup hears "Gig cancelled" (${off.length})`);
  ok((await db.query(`SELECT 1 FROM event_members WHERE event_id = $1`, [ev])).rows.length === 3, '#75 the cancelled gig keeps its lineup');
  await db.query(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [ev]);
  const on = await notes(ev, 'event_update');
  ok(on.length === 2 && on.every((s) => s.title === 'Gig back on' && s.data.back_on === true),
    `#75 put back: Nina and Sam hear "Gig back on" (got ${on.map((s) => s.title).join(' / ') || 'none'})`);
  ok(!on.some((s) => s.user_id === ADMIN), '#75 …not the admin who put it back');
  ok((await subLog(req)).includes('recap'), `#75 put back: the sub who said yes gets the recap again (got ${(await subLog(req)).join(',')})`);

  // Review M1: an Italian reader gets "back on" in Italian (195's text trigger),
  // not "Gig updated" with an English body. Spanish and English alike.
  await db.query(`INSERT INTO profiles VALUES ($1, 'it'), ($2, 'es') ON CONFLICT DO NOTHING`, [NINA, SAM]);
  await db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  await db.query(`DELETE FROM notifications WHERE reference_id = $1`, [ev]);
  await db.query(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [ev]);
  const loc = Object.fromEntries((await notes(ev, 'event_update')).map((r) => [r.user_id, r]));
  const body = async (u) => (await db.query(`SELECT body FROM notifications WHERE reference_id = $1 AND user_id = $2`, [ev, u])).rows[0]?.body ?? '';
  ok(loc[NINA]?.title === 'Gig di nuovo in calendario', `M1 Italian: title (got ${loc[NINA]?.title})`);
  ok((await body(NINA)).includes('è di nuovo in calendario') && !(await body(NINA)).includes('is on again'), `M1 Italian: body (got ${await body(NINA)})`);
  ok(loc[SAM]?.title === 'Concierto de nuevo en el calendario', `M1 Spanish: title (got ${loc[SAM]?.title})`);
  ok(loc[NINA]?.data.back_on === true, 'M1 back_on stays in the data');

  // A past gig, cancelled by mistake and put back: only the archive set right.
  const old = await gig(-30);
  await db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [old.ev]);
  await db.query(`UPDATE events SET status = 'confirmed' WHERE id = $1`, [old.ev]);
  ok((await notes(old.ev, 'event_update')).length === 0, `a past gig put back: no "back on" (${(await notes(old.ev, 'event_update')).length})`);

  // Deleting a gig already cancelled tells nobody a second time.
  await db.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [ev]);
  const before = (await notes(ev, 'event_cancelled')).length;
  await db.query(`DELETE FROM events WHERE id = $1`, [ev]);
  ok((await notes(ev, 'event_cancelled')).length === before, '#75 a cancelled gig deleted: no second "cancelled"');
}

// ── bw_event_over: as the app's isGigOver ───────────────────────────────────
{
  const over = async (days, start, end) => {
    try {
      const { rows } = await db.query(
        `SELECT public.bw_event_over($1, ((now() AT TIME ZONE 'America/New_York')::date + $2::int), $3::time, $4::time) AS o`,
        [BAND, days, start, end],
      );
      return rows[0].o;
    } catch (e) {
      return `error: ${e.message}`;
    }
  };
  ok((await over(0, '21:00', '23:30')) === false, 'tonight\'s gig is not over');
  ok((await over(-1, '21:00', '23:30')) === true, 'yesterday\'s gig is over');
  ok((await over(1, null, null)) === false, 'tomorrow is not over');
  ok((await over(-3, '22:00', '02:00')) === true, 'a show that ran past midnight days ago is over');
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
