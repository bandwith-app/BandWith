// Migration 258 (owner 12-16): a band event's day or start time moves → the
// lineup's yes / maybe answers go back to "not answered", each of those
// members gets the availability question again (event_invite, in their
// language, pushed), the "Gig updated — new date" notice isn't sent twice.
// Declined stays declined; the editor keeps their answer; end time, venue and
// notes reset nothing; quotes (178's hold), personal gigs, drafts, cancelled
// and past events, a residency's bulk change (250) are left alone.
//
// PGlite with the pieces of the live schema the trigger touches (events,
// event_members, band_members, notifications, profiles, 250's bulk marks) and
// stand-ins for the live helpers (bw_event_is_quote, bw_series_lang,
// bw_series_date) and for bw_trg_event_changed's "updated" notice.
// Failing first: with /dev/null as the migration every check fails.
//
//   cd <dir with @electric-sql/pglite> && node date_change_reask.pglite.mjs <repo> [258-file]
//   node date_change_reask.pglite.mjs <repo> /dev/null    # before: FAILs expected
//   node date_change_reask.pglite.mjs <repo> [258-file] [259-file]
//
// 259 (audit 12-17 #11): "today" is the band's, not UTC's. Section 11 loads
// 259 on top and moves tonight's gig in the evening; with /dev/null as the
// 259 file its checks FAIL (258 alone compares with the UTC date).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/258_date_change_reask.sql`;
const MIG259 = process.argv[4] ?? `${REPO}/supabase/migrations/259_band_today_former_members.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADA, MARTA, LEO, MAX, DEP, SERIES] = [1, 2, 3, 4, 5, 6, 7].map(id);
const FUTURE = '2099-06-12';

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, venue text, venue_name text, notes text,
  quote_id uuid, series_id uuid, is_recurring boolean DEFAULT false, recurrence_rule jsonb, parent_event_id uuid);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, status varchar(20) DEFAULT 'pending', responded_at timestamptz, UNIQUE (event_id, user_id));
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text,
  data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, priority varchar(20) DEFAULT 'normal',
  primary_action varchar(50), secondary_action varchar(50), reference_id uuid, reference_type varchar(50),
  created_at timestamptz DEFAULT now());
CREATE TABLE public.gig_series_bulk_marks (txid bigint, series_id uuid, PRIMARY KEY (txid, series_id));
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.events TO authenticated;
CREATE POLICY events_select ON public.events FOR SELECT TO authenticated USING (true);
CREATE POLICY events_update ON public.events FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM band_members b WHERE b.band_id = events.band_id AND b.user_id = auth.uid() AND b.role = 'admin'));
-- Members read the lineup; only their own row is theirs to change (no policy for UPDATE here: the trigger is SECURITY DEFINER).
CREATE POLICY em_select ON public.event_members FOR SELECT TO authenticated USING (true);

-- Stand-ins for the live helpers (178, 250).
CREATE FUNCTION public.bw_event_is_quote(p_status text, p_type text, p_quote uuid) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
  SELECT p_quote IS NOT NULL AND lower(coalesce(p_status, '')) NOT IN ('confirmed', 'completed') $f$;
CREATE FUNCTION public.bw_series_lang(p_user uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT coalesce((SELECT preferred_language FROM profiles WHERE id = p_user), 'en') $f$;
CREATE FUNCTION public.bw_series_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT CASE WHEN p_lang = 'en' THEN to_char(p_date, 'Dy, Mon FMDD') ELSE to_char(p_date, 'DD/MM') END $f$;

-- 182's next date of a series (weekly / monthly, skip_dates, until, count), as live.
CREATE FUNCTION public.bw_calendar_next_occurrence(p_rule jsonb, p_start date, p_from date) RETURNS date LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE v_freq text; v_every int := 1; v_count int := 1000; v_until text; v_skip jsonb; v_cur date;
BEGIN
  IF p_rule IS NULL OR jsonb_typeof(p_rule) <> 'object' OR p_start IS NULL OR p_from IS NULL THEN RETURN NULL; END IF;
  v_freq := lower(coalesce(p_rule->>'freq', p_rule->>'frequency', ''));
  IF v_freq NOT IN ('weekly', 'biweekly', 'monthly') THEN RETURN NULL; END IF;
  v_skip := CASE WHEN jsonb_typeof(p_rule->'skip_dates') = 'array' THEN p_rule->'skip_dates' ELSE '[]'::jsonb END;
  IF (p_rule->>'interval') ~ '^[0-9]{1,2}$' THEN v_every := (p_rule->>'interval')::int; END IF;
  IF (p_rule->>'count') ~ '^[0-9]{1,4}$' THEN v_count := (p_rule->>'count')::int; END IF;
  v_until := substring(coalesce(p_rule->>'until', '') FROM '^([0-9]{4}-[0-9]{2}-[0-9]{2})');
  FOR i IN 0..v_count LOOP
    IF i = 0 THEN v_cur := p_start;
    ELSIF v_freq = 'weekly' THEN v_cur := p_start + 7 * v_every * i;
    ELSIF v_freq = 'biweekly' THEN v_cur := p_start + 14 * i;
    ELSE v_cur := (p_start + make_interval(months => v_every * i))::date;
    END IF;
    IF i > 0 AND v_until IS NOT NULL AND to_char(v_cur, 'YYYY-MM-DD') > v_until THEN RETURN NULL; END IF;
    IF v_cur >= p_from AND NOT (v_skip ? to_char(v_cur, 'YYYY-MM-DD')) THEN RETURN v_cur; END IF;
  END LOOP;
  RETURN NULL;
END $f$;

-- Stand-in for 195's bw_trg_events_skip_notice on "Only this date": one "updated" notice
-- for the new one-off to the series' lineup (not who declined), data.event_id = the one-off.
CREATE FUNCTION public.bw_test_skip_notice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_moved text := coalesce(current_setting('bw.skip_moved_to', true), '');
BEGIN
  IF v_moved !~ '^[0-9a-f-]{36}$' THEN RETURN NULL; END IF;
  INSERT INTO notifications (user_id, band_id, type, title, data, reference_id, reference_type)
  SELECT em.user_id, NEW.band_id, 'event_update', 'Rehearsal updated',
         jsonb_build_object('event_id', v_moved, 'changes', '["date"]'::jsonb, 'series_id', NEW.id), v_moved::uuid, 'event'
    FROM event_members em WHERE em.event_id = NEW.id AND em.user_id IS DISTINCT FROM auth.uid()
     AND lower(em.status) NOT IN ('declined', 'dropped_out', 'removed');
  RETURN NULL;
END $f$;
CREATE TRIGGER bw_events_skip_notice AFTER UPDATE OF recurrence_rule ON public.events
  FOR EACH ROW WHEN (NEW.recurrence_rule IS DISTINCT FROM OLD.recurrence_rule) EXECUTE FUNCTION public.bw_test_skip_notice();

-- Stand-in for bw_trg_event_changed's "updated" notice (to everyone but the editor, with data.changes).
CREATE FUNCTION public.bw_test_event_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE c text[] := '{}';
BEGIN
  IF NEW.event_date IS DISTINCT FROM OLD.event_date THEN c := c || 'date'::text; END IF;
  IF NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN c := c || 'time'::text; END IF;
  IF NEW.venue_name IS DISTINCT FROM OLD.venue_name THEN c := c || 'venue'::text; END IF;
  IF cardinality(c) > 0 THEN
    INSERT INTO notifications (user_id, band_id, type, title, data, reference_id, reference_type)
    SELECT em.user_id, NEW.band_id, 'event_update', 'Gig updated', jsonb_build_object('event_id', NEW.id, 'changes', to_jsonb(c)), NEW.id, 'event'
      FROM event_members em WHERE em.event_id = NEW.id AND em.user_id IS DISTINCT FROM auth.uid()
       AND lower(em.status) NOT IN ('declined', 'dropped_out', 'removed'); -- as bw_event_recipient_ids
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER bw_event_changed_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_test_event_changed();

INSERT INTO profiles VALUES ('${ADA}', 'Ada Admin', 'en'), ('${MARTA}', 'Marta Keys', 'it'), ('${LEO}', 'Leo Drums', 'en'),
  ('${MAX}', 'Max Bass', 'en'), ('${DEP}', 'Dee Deputy', 'en');
INSERT INTO band_members VALUES ('${BAND}', '${ADA}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true),
  ('${BAND}', '${LEO}', 'member', true), ('${BAND}', '${MAX}', 'member', true);
`);

const as = async (uid, sql, params) => {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : JSON.stringify({ role: 'service_role' });
    await db.exec(`BEGIN; ${uid ? 'SET LOCAL ROLE authenticated;' : ''} SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

let seq = 100;
/** A fresh event with Ada yes, Marta yes, Leo declined, Max maybe, a deputy yes (not in the band). */
async function gig(extra = {}) {
  const ev = id(seq++);
  const e = { band_id: BAND, title: 'Harbor Lights', event_type: 'gig', status: 'confirmed', event_date: FUTURE,
              start_time: '21:00', end_time: '23:30', venue_name: 'Harbor Lights Bar', quote_id: null, series_id: null,
              is_recurring: false, recurrence_rule: null, ...extra };
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, quote_id, series_id,
                                      is_recurring, recurrence_rule)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [ev, e.band_id, e.title, e.event_type, e.status, e.event_date, e.start_time, e.end_time, e.venue_name, e.quote_id, e.series_id,
     e.is_recurring, e.recurrence_rule ? JSON.stringify(e.recurrence_rule) : null]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES
    ($1,'${ADA}','confirmed',now()), ($1,'${MARTA}','confirmed',now()), ($1,'${LEO}','declined',now()),
    ($1,'${MAX}','maybe',now()), ($1,'${DEP}','confirmed',now())`, [ev]);
  return ev;
}
const status = async (ev, u) => (await one('SELECT status, responded_at FROM event_members WHERE event_id = $1 AND user_id = $2', [ev, u]));
const notes = async (ev, u, type) => (await db.query('SELECT * FROM notifications WHERE reference_id = $1 AND user_id = $2 AND type = $3', [ev, u, type])).rows;

await db.exec(readFileSync(MIG, 'utf8'));

// 1. The day moves (the admin edits it).
{
  const ev = await gig();
  const r = await as(ADA, 'UPDATE events SET event_date = $1 WHERE id = $2', ['2099-06-19', ev]);
  ok(!r.error, `the admin moves the day (${r.error ?? 'ok'})`);
  const marta = await status(ev, MARTA);
  ok(marta.status === 'pending' && marta.responded_at === null, 'a yes goes back to not answered');
  ok((await status(ev, MAX)).status === 'pending', 'a maybe goes back to not answered');
  ok((await status(ev, LEO)).status === 'declined', 'declined stays declined');
  ok((await status(ev, ADA)).status === 'confirmed', 'the editor keeps their own answer');
  ok((await status(ev, DEP)).status === 'confirmed', 'a deputy outside the band is left to the deputy flow');

  const inv = await notes(ev, MARTA, 'event_invite');
  ok(inv.length === 1, 'Marta is asked again, once');
  ok(inv[0]?.title === 'Nuova data: Harbor Lights', `in her language (${inv[0]?.title})`);
  ok(/spostato “Harbor Lights” a 19\/06 alle 21:00/.test(inv[0]?.body ?? '') && /Ada Admin/.test(inv[0]?.body ?? ''), `the body says who, the new day and time (${inv[0]?.body})`);
  ok(inv[0]?.data?.server === 'true' && inv[0]?.data?.reask === true && inv[0]?.data?.requires_rsvp === true
     && inv[0]?.data?.event_id === ev && inv[0]?.data?.old_date === FUTURE, 'server text (not rewritten), RSVP, the old day kept');
  ok(inv[0]?.primary_action === 'accept' && inv[0]?.secondary_action === 'decline' && inv[0]?.priority === 'high', 'answerable from the notice');
  const maxInv = await notes(ev, MAX, 'event_invite');
  ok(maxInv[0]?.title === 'New date: Harbor Lights' && /at 9:00 PM\./.test(maxInv[0]?.body ?? ''), `English, US time (${maxInv[0]?.body})`);
  ok((await notes(ev, MARTA, 'event_update')).length === 0 && (await notes(ev, MAX, 'event_update')).length === 0,
     'no second "Gig updated" notice for who is asked again');
  const leo = await notes(ev, LEO, 'event_update');
  ok(leo.length === 1 && (await notes(ev, LEO, 'event_invite')).length === 0, 'who declined is only told the new date, once');
  ok(leo[0]?.title === 'New date: Harbor Lights' && /You had said you can’t make it: if the new date works for you, tell the band\./.test(leo[0]?.body ?? '')
     && leo[0]?.data?.kind === 'date_changed_declined' && !leo[0]?.data?.server, `told, with a way back (${leo[0]?.body})`);
  ok((await notes(ev, ADA, 'event_invite')).length === 0, 'the editor is not asked');
}

// 2. The start time moves: asks again. The end time alone: nothing.
{
  const ev = await gig();
  await as(ADA, 'UPDATE events SET end_time = $1 WHERE id = $2', ['23:59', ev]);
  ok((await status(ev, MARTA)).status === 'confirmed', 'only the end time: answers kept');
  ok((await notes(ev, MARTA, 'event_invite')).length === 0, 'only the end time: nobody asked again');
  ok((await notes(ev, MARTA, 'event_update')).length === 1, 'only the end time: the usual "updated" notice still goes out');
  await as(ADA, 'UPDATE events SET start_time = $1 WHERE id = $2', ['20:30', ev]);
  ok((await status(ev, MARTA)).status === 'pending', 'the start time: asked again');
  ok(/alle 20:30/.test((await notes(ev, MARTA, 'event_invite'))[0]?.body ?? ''), 'with the new time');
}

// 3. Venue or notes: nothing. The day and the venue together: asked, and still told about the venue.
{
  const ev = await gig();
  await as(ADA, "UPDATE events SET venue_name = 'Blue Note', notes = 'Bring the red cables' WHERE id = $1", [ev]);
  ok((await status(ev, MARTA)).status === 'confirmed', 'venue + notes: answers kept');
  await as(ADA, "UPDATE events SET venue_name = 'Birdland', event_date = '2099-06-20' WHERE id = $1", [ev]);
  ok((await status(ev, MARTA)).status === 'pending', 'day + venue: asked again');
  ok((await notes(ev, MARTA, 'event_update')).length === 2, 'day + venue: the venue notice still goes out');
  const last = (await notes(ev, MARTA, 'event_update')).find((n) => (n.data?.changes ?? []).includes('date'));
  ok(JSON.stringify(last?.data?.changes) === '["date","venue"]', `…the one of the same update, saying the venue (${JSON.stringify(last?.data?.changes)})`);
}

// 4. Left alone: quotes, personal gigs, drafts, cancelled, past, a residency's bulk change.
for (const [label, extra, change] of [
  ['a quote (178 asks again)', { status: 'tentative', quote_id: id(900) }, "event_date = '2099-07-01'"],
  ['a draft', { status: 'draft' }, "event_date = '2099-07-01'"],
  ['a cancelled gig', { status: 'cancelled' }, "event_date = '2099-07-01'"],
  ['a day already past', { event_date: '2001-01-05' }, "event_date = '2001-01-06'"],
]) {
  const ev = await gig(extra);
  await as(null, `UPDATE events SET ${change} WHERE id = $1`, [ev]);
  ok((await status(ev, MARTA)).status === 'confirmed' && (await notes(ev, MARTA, 'event_invite')).length === 0, `${label}: nothing reset`);
}
{
  const ev = id(seq++);
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date) VALUES ($1, NULL, 'Solo set', 'gig', 'confirmed', $2)`, [ev, FUTURE]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, '${MARTA}', 'confirmed')`, [ev]);
  await as(MARTA, "UPDATE events SET event_date = '2099-07-02' WHERE id = $1", [ev]);
  await as(null, "UPDATE events SET event_date = '2099-07-03' WHERE id = $1", [ev]);
  ok((await status(ev, MARTA)).status === 'confirmed', 'a personal gig: nothing reset');
}
{
  const bulk = await gig({ series_id: SERIES });
  const r = await as(ADA, `WITH m AS (INSERT INTO gig_series_bulk_marks VALUES (txid_current(), '${SERIES}') RETURNING 1)
                           UPDATE events SET start_time = '22:00' WHERE id = $1 AND EXISTS (SELECT 1 FROM m)`, [bulk]);
  ok(!r.error && (await status(bulk, MARTA)).status === 'confirmed', `a residency's "all upcoming nights": its own model (${r.error ?? 'ok'})`);
  const night = await gig({ series_id: SERIES });
  await as(ADA, "UPDATE events SET event_date = '2099-07-04' WHERE id = $1", [night]);
  ok((await status(night, MARTA)).status === 'pending', 'one residency night moved by hand: asked again');
}

// 5. Rehearsals too, in their own words; a server-side change (no editor) asks everyone who said yes.
{
  const ev = await gig({ event_type: 'rehearsal', title: 'Tuesday run-through' });
  await as(null, "UPDATE events SET event_date = '2099-06-16' WHERE id = $1", [ev]);
  ok((await status(ev, ADA)).status === 'pending' && (await status(ev, MARTA)).status === 'pending', 'no editor: every yes asked again');
  const n = (await notes(ev, ADA, 'event_invite'))[0];
  ok(n?.title === 'Rehearsal moved: Tuesday run-through' && /^A bandmate moved/.test(n?.body ?? ''), `rehearsal wording (${n?.title} · ${n?.body})`);
}

// 6. Nothing to reset: no notice, nothing marked; a member can't move the gig (RLS, unchanged).
{
  const ev = await gig();
  const r = await as(MARTA, "UPDATE events SET event_date = '2099-08-01' WHERE id = $1", [ev]);
  ok(r.n === 0 && (await status(ev, MARTA)).status === 'confirmed', 'a member moving the gig changes nothing');
  ok((await one("SELECT count(*)::int n FROM pg_proc WHERE proname = 'bw_trg_event_reask' AND prosecdef")).n === 1, 'the trigger runs as definer');
  ok((await one("SELECT has_function_privilege('authenticated', to_regprocedure('public.bw_trg_event_reask()'), 'EXECUTE') x")).x === false, 'not callable by apps');
}

// 7. The guard drops only the date / time notice of the members asked again, for that event.
{
  const ev = await gig();
  const other = await gig();
  const r = await as(ADA, `WITH m AS (UPDATE events SET event_date = '2099-09-01' WHERE id = $1 RETURNING 1)
                           SELECT count(*) FROM m`, [ev]);
  ok(!r.error, `moved (${r.error ?? 'ok'})`);
  const dee = await notes(ev, DEP, 'event_update');
  ok(dee.length === 1 && JSON.stringify(dee[0]?.data?.changes) === '["date"]', 'not asked again (a deputy): still told the new date');
  ok((await notes(ev, MARTA, 'event_update')).length === 0, 'asked again: no second notice');
  // Same transaction: Marta's date notice for ANOTHER event still goes out.
  await db.exec('BEGIN');
  await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${ADA}","role":"authenticated"}', true)`);
  await db.query("UPDATE events SET event_date = '2099-09-02' WHERE id = $1", [ev]);
  await db.query(`INSERT INTO notifications (user_id, band_id, type, title, data, reference_id, reference_type)
                  VALUES ($1, $2, 'event_update', 'Gig updated', jsonb_build_object('event_id', $3::text, 'changes', '["date"]'::jsonb), $3::uuid, 'event')`,
                 [MARTA, BAND, other]);
  await db.exec('COMMIT');
  ok((await notes(other, MARTA, 'event_update')).length === 1, 'same transaction, another event: its notice goes out');
}

// 8. An admin who is not on the lineup moves the day: nothing errors, every yes is asked again.
{
  const ZED = id(990);
  await db.exec(`INSERT INTO profiles VALUES ('${ZED}', 'Zed Admin', 'en'); INSERT INTO band_members VALUES ('${BAND}', '${ZED}', 'admin', true);`);
  const ev = await gig();
  const r = await as(ZED, "UPDATE events SET event_date = '2099-10-01' WHERE id = $1", [ev]);
  ok(!r.error && r.n === 1, `an admin off the lineup moves it (${r.error ?? 'ok'})`);
  ok((await status(ev, ADA)).status === 'pending' && (await status(ev, MARTA)).status === 'pending', 'every yes on the lineup asked again');
  ok(!(await status(ev, ZED)), 'no row is made for the editor');
  ok(/^Zed Admin ha spostato/.test((await notes(ev, MARTA, 'event_invite'))[0]?.body ?? ''), 'the notice names who moved it');
}

// 9. Rehearsals. A one-off: as a gig. A repeating one: one answer per member for the series.
const WEEKLY = { frequency: 'weekly', interval: 1 };
// A series that started three weeks ago (182 looks 1000 dates ahead, as live).
const PAST = (await one("SELECT (current_date - 21)::text d")).d;
const PAST2 = (await one("SELECT (current_date - 19)::text d")).d;
const ENDED = (await one("SELECT (current_date - 7)::text d")).d;
const rehearsal = (extra = {}) => gig({ event_type: 'rehearsal', title: 'Tuesday run-through', ...extra });
const nextDate = async (ev) => (await one(
  'SELECT bw_calendar_next_occurrence(recurrence_rule, event_date, current_date)::text d FROM events WHERE id = $1', [ev])).d;
/** 195's bw_move_rehearsal_date, step by step: the one-off copy (answers as they were), then the old date skipped. */
async function moveOneDate(series, from, to, start, venue) {
  const copy = id(seq++);
  await db.exec('BEGIN');
  try {
    await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${ADA}","role":"authenticated"}', true)`);
    await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, venue_name, parent_event_id)
                    SELECT $2, band_id, title, event_type, status, $3, coalesce($4::time, start_time), end_time, coalesce($5, venue_name), id
                      FROM events WHERE id = $1`, [series, copy, to, start ?? null, venue ?? null]);
    await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at)
                    SELECT $2, user_id, status, responded_at FROM event_members WHERE event_id = $1`, [series, copy]);
    await db.query(`SELECT set_config('bw.skip_moved_to', $1, true)`, [copy]);
    await db.query(`UPDATE events SET recurrence_rule = recurrence_rule || jsonb_build_object('skip_dates', jsonb_build_array($2::text))
                    WHERE id = $1`, [series, from]);
    await db.exec(`SELECT set_config('bw.skip_moved_to', '', true)`);
    await db.exec('COMMIT');
  } catch (e) {
    await db.exec('ROLLBACK');
    throw e;
  }
  return copy;
}
{
  // A one-off rehearsal.
  const ev = await rehearsal();
  await as(ADA, "UPDATE events SET event_date = '2099-06-17' WHERE id = $1", [ev]);
  ok((await status(ev, MARTA)).status === 'pending' && (await status(ev, ADA)).status === 'confirmed', 'a one-off rehearsal: asked again, the editor keeps theirs');
  ok((await notes(ev, MARTA, 'event_invite'))[0]?.title === 'Prova spostata: Tuesday run-through', 'a one-off rehearsal: its own words');
}
{
  // A series that started long ago: a new start time asks it again, for the next date.
  const ev = await rehearsal({ event_date: PAST, recurrence_rule: WEEKLY, is_recurring: true });
  const next = await nextDate(ev);
  const r = await as(ADA, "UPDATE events SET start_time = '20:00' WHERE id = $1", [ev]);
  ok(!r.error && (await status(ev, MARTA)).status === 'pending' && (await status(ev, MAX)).status === 'pending', `a series, new start time: asked again (${r.error ?? 'ok'})`);
  ok((await status(ev, LEO)).status === 'declined' && (await status(ev, ADA)).status === 'confirmed', 'a series: declined stays, the editor keeps theirs');
  const inv = (await notes(ev, MARTA, 'event_invite'))[0];
  ok(inv?.data?.event_date === next && /alle 20:00/.test(inv?.body ?? ''), `a series: the notice names the next date (${inv?.data?.event_date} vs ${next})`);
  ok((await notes(ev, MARTA, 'event_update')).length === 0, 'a series: one notice, not two');
}
{
  // The whole series to another weekday (its start date moves).
  const ev = await rehearsal({ event_date: PAST, recurrence_rule: WEEKLY, is_recurring: true });
  await as(ADA, 'UPDATE events SET event_date = $2 WHERE id = $1', [ev, PAST2]);
  ok((await status(ev, MARTA)).status === 'pending', 'a series to another weekday: asked again');
}
{
  // A series that is over: nothing.
  const ev = await rehearsal({ event_date: PAST, recurrence_rule: { ...WEEKLY, until: ENDED }, is_recurring: true });
  await as(ADA, "UPDATE events SET start_time = '20:00' WHERE id = $1", [ev]);
  ok((await status(ev, MARTA)).status === 'confirmed' && (await notes(ev, MARTA, 'event_invite')).length === 0, 'a series already over: nothing reset');
}
{
  // "Only this date": the copy's lineup is asked again for it; the series' answers stay.
  const ev = await rehearsal({ event_date: PAST, recurrence_rule: WEEKLY, is_recurring: true });
  const from = await nextDate(ev);
  const to = (await one("SELECT ($1::date + 1)::text d", [from])).d;
  const copy = await moveOneDate(ev, from, to);
  ok((await status(copy, MARTA)).status === 'pending' && (await status(copy, MAX)).status === 'pending', 'only this date: its lineup asked again');
  ok((await status(copy, ADA)).status === 'confirmed' && (await status(copy, LEO)).status === 'declined', 'only this date: the editor keeps theirs, declined stays');
  ok((await status(copy, DEP)).status === 'confirmed', 'only this date: a deputy outside the band is left alone');
  ok((await status(ev, MARTA)).status === 'confirmed' && (await notes(ev, MARTA, 'event_invite')).length === 0, 'only this date: the series answers stay');
  const inv = await notes(copy, MARTA, 'event_invite');
  ok(inv.length === 1 && inv[0]?.data?.event_date === to && inv[0]?.data?.old_date === from, `only this date: asked for the new date (${inv[0]?.data?.event_date})`);
  ok((await notes(copy, MARTA, 'event_update')).length === 0, 'only this date: no second "updated" notice for who is asked');
  ok((await notes(copy, DEP, 'event_update')).length === 1, 'only this date: the deputy is still told');
  ok((await notes(copy, LEO, 'event_update')).length === 1 && /You had said/.test((await notes(copy, LEO, 'event_update'))[0]?.body ?? ''), 'only this date: who declined is told');
  // The same date at the same time, only a new place: nothing to ask.
  const from2 = (await one("SELECT ($1::date + 7)::text d", [from])).d;
  const same = await moveOneDate(ev, from2, from2, null, 'Studio B');
  ok((await status(same, MARTA)).status === 'confirmed' && (await notes(same, MARTA, 'event_invite')).length === 0, 'only this date, same day and time: nothing reset');
  // #650: "Extend" / Ends (until, count) rewrite the rule with skip_dates kept: the copy made
  // earlier is not asked again, even with the move's flag still set in that transaction.
  await db.query("UPDATE event_members SET status = 'confirmed' WHERE event_id = $1", [copy]);
  await as(ADA, "UPDATE events SET recurrence_rule = recurrence_rule || jsonb_build_object('until', '2099-12-31') WHERE id = $1", [ev]);
  await db.exec('BEGIN');
  await db.exec(`SELECT set_config('request.jwt.claims', '{"sub":"${ADA}","role":"authenticated"}', true)`);
  await db.query(`SELECT set_config('bw.skip_moved_to', $1, true)`, [copy]);
  await db.query("UPDATE events SET recurrence_rule = recurrence_rule || jsonb_build_object('count', 40) WHERE id = $1", [ev]);
  await db.exec('COMMIT');
  ok((await status(copy, MARTA)).status === 'confirmed' && (await notes(copy, MARTA, 'event_invite')).length === 1,
     'an Extend / Ends edit later: the moved date is not asked again (no new skip date)');
  // A date deleted (no copy): nothing.
  const from3 = (await one("SELECT ($1::date + 14)::text d", [from])).d;
  await as(ADA, "UPDATE events SET recurrence_rule = recurrence_rule || jsonb_build_object('skip_dates', recurrence_rule->'skip_dates' || jsonb_build_array($2::text)) WHERE id = $1", [ev, from3]);
  ok((await status(ev, MARTA)).status === 'confirmed', 'a date deleted: nothing reset');
}

// 10. Runs twice cleanly.
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, 'runs twice'); } catch (e) { ok(false, `runs twice: ${e.message}`); }
ok((await one("SELECT count(*)::int n FROM pg_trigger WHERE tgname IN ('bw_event_00_reask', 'bw_event_00_reask_moved', 'bw_notifications_0_reask_quiet')")).n === 3, 'one trigger each');

// 11. 259: tonight is the band's tonight. On Supabase the session runs in UTC,
// which in a New York evening is already tomorrow; here the session is put
// at UTC+14 and the band at UTC-12, so the session's current_date is always
// a day or two after the band's today, whatever the hour the suite runs.
await db.exec(`
CREATE TABLE IF NOT EXISTS public.bands (id uuid PRIMARY KEY, time_zone text);
-- 259 also re-creates two of 250's residency helpers (their %ROWTYPE needs the table).
CREATE TABLE IF NOT EXISTS public.gig_series (id uuid PRIMARY KEY, band_id uuid);
INSERT INTO public.bands VALUES ('${BAND}', 'Etc/GMT+12') ON CONFLICT (id) DO UPDATE SET time_zone = EXCLUDED.time_zone;
-- 216's helper (the band's zone, America/New_York when it has none).
CREATE OR REPLACE FUNCTION public.bw_band_time_zone(p_band_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT coalesce((SELECT time_zone FROM bands WHERE id = p_band_id), 'America/New_York') $f$;
`);
try { await db.exec(readFileSync(MIG259, 'utf8')); ok(true, '259 runs'); } catch (e) { ok(false, `259 runs: ${e.message}`); }
await db.exec(`SET TimeZone = 'Etc/GMT-14'`);
{
  const tonight = (await one(`SELECT (now() AT TIME ZONE 'Etc/GMT+12')::date::text d`)).d;
  ok((await one('SELECT current_date::text d')).d > tonight, `the session's day (${(await one('SELECT current_date::text d')).d}) is after the band's (${tonight})`);
  const ev = await gig({ event_date: tonight });
  await as(ADA, "UPDATE events SET start_time = '22:00' WHERE id = $1", [ev]);
  ok((await status(ev, MARTA)).status === 'pending', '259: tonight\'s gig moved by an hour in the evening asks the lineup again');
  ok((await notes(ev, MARTA, 'event_invite')).length === 1, '259: …and Marta gets the question');
  const past = await gig({ event_date: (await one(`SELECT ($1::date - 1)::text d`, [tonight])).d });
  await as(ADA, "UPDATE events SET start_time = '22:00' WHERE id = $1", [past]);
  ok((await status(past, MARTA)).status === 'confirmed', '259: the band\'s yesterday is still past: nothing reset');
}
{
  // "Only this date" of a weekly rehearsal, moved to the band's tonight at a new time.
  const tonight = (await one(`SELECT (now() AT TIME ZONE 'Etc/GMT+12')::date::text d`)).d;
  const day = (n) => one(`SELECT ($1::date + $2::int)::text d`, [tonight, n]).then((r) => r.d);
  const series = await rehearsal({ event_date: await day(-7), is_recurring: true, recurrence_rule: WEEKLY });
  const copy = await moveOneDate(series, await day(7), tonight, '22:00');
  ok((await status(copy, MARTA)).status === 'pending', '259: "Only this date" moved to tonight asks that date\'s lineup again');
  // A weekly series whose last date is the band's tonight: a new start time still asks.
  const last = await rehearsal({ event_date: await day(-14), is_recurring: true, recurrence_rule: { ...WEEKLY, until: tonight } });
  await as(ADA, "UPDATE events SET start_time = '22:00' WHERE id = $1", [last]);
  ok((await status(last, MARTA)).status === 'pending', '259: a series whose last date is tonight asks again');
}
await db.exec(`RESET TimeZone`);
try { await db.exec(readFileSync(MIG259, 'utf8')); ok(true, '259 runs twice'); } catch (e) { ok(false, `259 runs twice: ${e.message}`); }
ok(!(await one(`SELECT has_function_privilege('authenticated', 'public.bw_trg_event_reask()', 'EXECUTE') a`)).a, '259: the trigger function is still not callable by clients');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
