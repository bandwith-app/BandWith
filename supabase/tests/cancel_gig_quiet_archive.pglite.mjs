// Migration 290 (Dec 20 feedback, block 4 E3, cases 74 and 75).
// #74: removing a past gig from the archive told its lineup (and its subs)
//      "Gig cancelled … was removed from the calendar". Now nobody is told.
// #75: "Cancel gig" is undone by setting the gig back to confirmed: the lineup
//      hears "Gig back on", a sub who said yes gets the recap again. 178 said
//      nothing then.
//
// PGlite with stand-ins for 178's helpers, the 178 / 086 trigger functions as
// written in their files, then 290. Failing first: with /dev/null as 290 the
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
  const s = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}()`);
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
  venue text, venue_name text, venue_address text, venue_city text, quote_id uuid, currency text);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.event_members (event_id uuid REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid, status text);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, converted_to_event_id uuid);
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, band_id uuid, announced_at timestamptz, released_at timestamptz,
  release_reason text, confirmed_once_at timestamptz);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar(255), body text, data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, reference_id uuid,
  reference_type varchar(50), created_at timestamptz DEFAULT now());
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, user_id uuid);
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY, event_id uuid, deputy_id uuid, status text);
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

// The functions as they are live before 290 (178's and 086's), and their triggers (046, 086).
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_trg_event_changed', '$function$;'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_trg_deputy_gig_changed', '$$;'));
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
  INSERT INTO band_deputies VALUES ('${id(50)}', '${DEPUSER}');`);

let n = 100;
/** A gig with Nina and Sam on it (and a sub who said yes), `days` from today in New York. */
async function gig(days, extra = {}) {
  const ev = id(n++);
  const req = id(n++);
  const { rows } = await db.query(`SELECT ((now() AT TIME ZONE 'America/New_York')::date + $1::int)::text AS d`, [days]);
  const d = rows[0].d;
  await db.query(
    `INSERT INTO events (id, band_id, title, event_type, status, event_date, date, start_time, end_time, venue_name)
     VALUES ($1, $2, $3, 'gig', $4, $5, $5, $6, $7, 'Blue Lantern')`,
    [ev, BAND, extra.title ?? 'Summer Fest', extra.status ?? 'confirmed', d, extra.start ?? '21:00', extra.end ?? '23:30'],
  );
  await db.query(`INSERT INTO event_members VALUES ($1, $2, 'confirmed'), ($1, $3, 'pending'), ($1, $4, 'confirmed')`, [ev, ADMIN, NINA, SAM]);
  await db.query(`INSERT INTO deputy_requests VALUES ($1, $2, '${id(50)}', 'available')`, [req, ev]);
  return { ev, req };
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
