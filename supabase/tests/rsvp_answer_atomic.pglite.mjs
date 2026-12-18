// Migration 265 (Codex delta 12-17 H12, M4, M5; Codex rev2 of #703): an answer is for what the
// member saw.
//
// (a) bw_answer_own_invite writes the caller's own answer only if the event is still on the day
//     (a date of a repeating rehearsal, the first included) and at the start time they saw, else
//     'moved'; only on the row they answered ('replaced'); an answer kept on a phone only if the
//     row hasn't changed since the phone read it, except by that phone ('stale', no clocks);
//     a request sent again gets its first reply; own row only, as 233's update policy.
// (b) A date change refreshes the open invitation of who hadn't answered yet, in place (no new
//     row, no push), current band members only, never a residency's; 258's new question for who
//     had said yes stays as 258 writes it.
//
// PGlite with the schema of 258's suite (date_change_reask.pglite.mjs), 258 itself, and
// stand-ins for 178's bw_event_quote_hidden, 182's bw_calendar_is_occurrence, 216's
// bw_band_time_zone and bw_is_band_member. Failing first: with /dev/null as 265 every check fails.
//
//   cd <dir with @electric-sql/pglite> && node rsvp_answer_atomic.pglite.mjs <repo> <258-file> [265-file]
//   node rsvp_answer_atomic.pglite.mjs <repo> <258-file> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG258 = process.argv[3] ?? `${REPO}/supabase/migrations/258_date_change_reask.sql`;
const MIG = process.argv[4] ?? `${REPO}/supabase/migrations/265_rsvp_answer_atomic.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADA, MARTA, LEO, MAX, DEP, SERIES, OTHER, OUT] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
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
  user_id uuid NOT NULL, status varchar(20) DEFAULT 'pending', responded_at timestamptz, created_at timestamptz DEFAULT now(),
  decline_reason text, role text, notes text, fee numeric, UNIQUE (event_id, user_id));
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


await db.exec(`
-- Stand-ins for the live helpers 265 also needs (178, 182, 216, bw_is_band_member).
CREATE FUNCTION public.bw_event_quote_hidden(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND e.quote_id IS NOT NULL AND lower(coalesce(e.status, '')) NOT IN ('confirmed', 'completed')
                  AND NOT EXISTS (SELECT 1 FROM band_members b WHERE b.band_id = e.band_id AND b.user_id = p_user_id AND b.role = 'admin')) $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members b WHERE b.band_id = p_band_id AND b.user_id = p_user_id AND coalesce(b.is_active, true)) $f$;
CREATE FUNCTION public.bw_calendar_is_occurrence(p_rule jsonb, p_start date, p_date date) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
  SELECT p_date IS NOT NULL AND public.bw_calendar_next_occurrence(p_rule, p_start, p_date) IS NOT DISTINCT FROM p_date $f$;
CREATE FUNCTION public.bw_band_time_zone(p_band_id uuid) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT 'UTC'::text $f$;
REVOKE ALL ON FUNCTION public.bw_calendar_next_occurrence(jsonb, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_calendar_is_occurrence(jsonb, date, date) FROM PUBLIC, anon, authenticated;
`);

await db.exec(`INSERT INTO profiles VALUES ('${OUT}', 'Olly Former', 'en');
               INSERT INTO band_members VALUES ('${BAND}', '${OUT}', 'member', false);`);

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
/** A gig: Ada (admin) yes, Marta yes, Leo declined, Max not answered yet, Olly (left the band) not answered. */
async function gig(extra = {}) {
  const ev = id(seq++);
  const e = { title: 'Harbor Lights', event_type: 'gig', status: 'confirmed', event_date: FUTURE, start_time: '21:00',
              quote_id: null, is_recurring: false, recurrence_rule: null, ...extra };
  await db.query(`INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, quote_id, is_recurring, recurrence_rule)
                  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [ev, BAND, e.title, e.event_type, e.status, e.event_date, e.start_time, e.quote_id, e.is_recurring,
     e.recurrence_rule ? JSON.stringify(e.recurrence_rule) : null]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status, responded_at) VALUES
    ($1,'${ADA}','confirmed',now() - interval '1 day'), ($1,'${MARTA}','confirmed',now() - interval '1 day'),
    ($1,'${LEO}','declined',now() - interval '1 day'), ($1,'${MAX}','pending',NULL), ($1,'${OUT}','pending',NULL)`, [ev]);
  return ev;
}
/** The invitation the app wrote when the gig was made (client text, old date). */
const invite = (ev, u, day = FUTURE, time = '21:00') => db.query(
  `INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
   VALUES ($1, $2, 'event_invite', 'New Gig', 'Ada Admin scheduled "Harbor Lights" for Fri, Jun 12 at 21:00.',
           jsonb_build_object('event_id', $3::text, 'event_title', 'Harbor Lights', 'event_date', $4::text, 'event_time', $5::text, 'requires_rsvp', true), $3::uuid, 'event')`,
  [u, BAND, ev, day, time]);
const SIG = 'uuid, text, date, text, boolean, uuid, uuid, timestamptz, boolean, timestamptz, uuid[], uuid, jsonb';
const answer = async (uid, ev, st, o = {}) => {
  const r = await as(uid, 'SELECT public.bw_answer_own_invite($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) AS r',
    [ev, st, o.day === undefined ? FUTURE : o.day, o.start === undefined ? '21:00' : o.start, o.checkStart ?? true,
     o.request ?? null, o.member ?? null, o.invitedAt ?? null, o.checkSeen ?? false, o.seenAt ?? null, o.own ?? null,
     o.user ?? null, o.series === undefined ? null : JSON.stringify(o.series)]);
  return r.error ? { error: r.error } : r.rows[0]?.r;
};
const status = async (ev, u) => (await one('SELECT id, status, responded_at, responded_at::text AS seen, created_at, created_at::text AS made FROM event_members WHERE event_id = $1 AND user_id = $2', [ev, u]));
const notes = async (ev, u, type) => (await db.query('SELECT * FROM notifications WHERE reference_id = $1 AND user_id = $2 AND type = $3 ORDER BY created_at, title', [ev, u, type])).rows;
const req = (n) => id(70000 + n);

await db.exec(readFileSync(MIG258, 'utf8'));
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '265 runs'); } catch (e) { ok(false, `265 runs: ${e.message}`); }

// (a) 1. The day and time the member saw: written. The same status again still moves responded_at.
{
  const ev = await gig();
  const r = await answer(MAX, ev, 'confirmed');
  ok(r?.result === 'saved' && r?.previous === 'pending' && r?.member?.status === 'confirmed' && r?.member?.user_id === MAX,
     `an answer for the day and time as they are: saved (${JSON.stringify(r)})`);
  ok((await status(ev, MAX)).status === 'confirmed', '…on the member\'s own row');
  ok(r?.member && !('fee' in r.member), 'the row comes back without the fee');
  const before = (await status(ev, MAX)).seen;
  const again = await answer(MAX, ev, 'confirmed');
  const after = (await status(ev, MAX)).seen;
  ok(again?.result === 'unchanged' && again?.previous === 'confirmed', `the same answer again: unchanged (${again?.result})`);
  ok((await one('SELECT $1::timestamptz > $2::timestamptz AS a', [after, before])).a, 'rev2 #4: …and it still moves responded_at (a newer answer, the same status)');
  const t = await answer(MAX, ev, 'declined', { start: '21:00:00' });
  ok(t?.result === 'saved', `the time read back with seconds is the same time (${t?.result})`);
}

// (a) 2. Moved since: nothing written, the member answers again.
{
  const ev = await gig();
  await as(ADA, "UPDATE events SET event_date = '2099-06-13', start_time = '21:00' WHERE id = $1", [ev]);
  const r = await answer(MAX, ev, 'confirmed');
  ok(r?.result === 'moved' && r?.date === '2099-06-13' && r?.start_time === '21:00', `a yes for the old day: moved (${JSON.stringify(r)})`);
  ok((await status(ev, MAX)).status === 'pending', '…and nothing is written');
  await as(ADA, "UPDATE events SET start_time = '20:00' WHERE id = $1", [ev]);
  const t = await answer(MAX, ev, 'confirmed', { day: '2099-06-13' });
  ok(t?.result === 'moved', `a yes for the old start time: moved (${t?.result})`);
  ok((await answer(MAX, ev, 'confirmed', { day: '2099-06-13', start: null }))?.result === 'moved', 'no start time seen, one set now: moved');
  const legacy = await answer(MAX, ev, 'confirmed', { day: '2099-06-13', checkStart: false });
  ok(legacy?.result === 'saved', `an answer kept by an older build (no time kept): the day only (${legacy?.result})`);
  const ev2 = await gig({ start_time: null });
  ok((await answer(MAX, ev2, 'confirmed', { start: null }))?.result === 'saved', 'no start time seen, none set: saved');
  ok((await answer(LEO, ev2, 'confirmed', { day: null, start: null }))?.result === 'moved', 'rev2 #1: no day known: never written');
  // rev2 #12: a row with only the older "time" column.
  const old = await gig({ start_time: null });
  await db.query(`UPDATE events SET "time" = '19:00' WHERE id = $1`, [old]);
  ok((await answer(MAX, old, 'confirmed', { start: '19:00' }))?.result === 'saved', 'rev2 #12: a row with only "time": its time is the start time');
  ok((await answer(LEO, old, 'confirmed', { start: null }))?.result === 'moved', '…and "no time" for it is a different time');
}

// (a) 3. A repeating rehearsal: the day seen is one of its dates (the first included).
{
  const WEEKLY = { frequency: 'weekly', interval: 1 };
  const occ = '2099-07-03';
  const ev = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: WEEKLY });
  ok((await answer(MAX, ev, 'confirmed', { day: occ }))?.result === 'saved', 'a later date of the series: saved');
  ok((await answer(LEO, ev, 'confirmed', { day: FUTURE }))?.result === 'saved', 'its first date: saved');
  ok((await answer(MARTA, ev, 'declined', { day: '2099-07-04' }))?.result === 'moved', 'a day that is not one of its dates: moved');
  const firstGone = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: { ...WEEKLY, skip_dates: [FUTURE] } });
  ok((await answer(MAX, firstGone, 'confirmed', { day: FUTURE }))?.result === 'moved', 'rev2 #3: its first date deleted on its own: moved');
  const gone = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: { ...WEEKLY, skip_dates: [occ] } });
  ok((await answer(MAX, gone, 'confirmed', { day: occ }))?.result === 'moved', 'that date deleted on its own: moved');
  const ended = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: { ...WEEKLY, until: '2099-06-26' } });
  ok((await answer(MAX, ended, 'confirmed', { day: occ }))?.result === 'moved', 'the series now ends before it: moved');
  const moved = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: WEEKLY, event_date: '2099-06-13' });
  ok((await answer(MAX, moved, 'confirmed', { day: occ }))?.result === 'moved', 'the series moved to another weekday: moved');
  const single = await gig();
  ok((await answer(MAX, single, 'confirmed', { day: '2099-06-19' }))?.result === 'moved', 'not repeating: only its own day');
}

// (a) 3b. The series as the member saw it (Codex rev3 of #703 #3): its first date and its rule.
//     Another cadence, a date deleted, or another first date: moved, even when the day is still on.
{
  const WEEKLY = { frequency: 'weekly', interval: 1 };
  const occ = '2099-07-10';
  const ev = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: WEEKLY });
  const seen = { repeats: true, anchor: FUTURE, rule: WEEKLY };
  ok((await answer(MAX, ev, 'confirmed', { day: occ, series: seen }))?.result === 'saved', 'the series as seen: saved');
  await db.query(`UPDATE events SET recurrence_rule = '{"interval": 2, "frequency": "weekly"}'::jsonb WHERE id = $1`, [ev]);
  const r = await answer(LEO, ev, 'confirmed', { day: occ, series: seen });
  ok(r?.result === 'moved' && (await status(ev, LEO)).status !== 'confirmed', `every other week now, that day still on: moved (${r?.result})`);
  ok((await answer(LEO, ev, 'confirmed', { day: occ, series: { repeats: true, anchor: FUTURE, rule: { frequency: 'weekly', interval: 2 } } }))?.result === 'saved',
     'the rule as it is now (keys in any order): saved');
  const single = await gig();
  ok((await answer(MAX, single, 'confirmed', { series: seen }))?.result === 'moved', 'seen repeating, now one date: moved');
  ok((await answer(LEO, single, 'confirmed', { series: { repeats: false } }))?.result === 'saved', 'seen as one date, still one: saved');
  const nowRepeats = await gig({ event_type: 'rehearsal', is_recurring: true, recurrence_rule: WEEKLY });
  ok((await answer(MAX, nowRepeats, 'confirmed', { series: { repeats: false } }))?.result === 'moved', 'seen as one date, now repeating: moved');
}

// (a) 3c. The account the answer was given by (rev3 #10): another account signed in on that phone
//     meanwhile answers nothing for it.
{
  const ev = await gig();
  const r = await answer(LEO, ev, 'confirmed', { user: MAX });
  ok(r?.result === 'other_user' && (await status(ev, LEO)).status !== 'confirmed' && (await status(ev, MAX)).status !== 'confirmed',
     `given by another account than the one signed in: other_user, nothing written (${r?.result})`);
  ok((await answer(MAX, ev, 'confirmed', { user: MAX }))?.result === 'saved', 'the same account: saved');
}

// (a) 4. An answer kept on a phone: only over the row the phone read (M5, rev2 #4 #8).
{
  const ev = await gig();
  const seen = (await status(ev, MAX)).seen; // never answered: null
  ok((await answer(MAX, ev, 'declined', { request: req(1) }))?.result === 'saved', 'another device: a no, online');
  const late = await answer(MAX, ev, 'confirmed', { checkSeen: true, seenAt: seen, request: req(2) });
  ok(late?.result === 'stale' && late?.member?.status === 'declined', `a yes kept on a phone that read the row before: stale (${late?.result})`);
  ok((await status(ev, MAX)).status === 'declined', '…the newer answer stays');
  const now = (await status(ev, MAX)).seen;
  ok((await answer(MAX, ev, 'confirmed', { checkSeen: true, seenAt: now, request: req(3) }))?.result === 'saved', 'kept on a phone that read the row as it is: saved');
  // The same status given again elsewhere is still newer (rev2 #4: unchanged → saved → declined).
  const ev2 = await gig();
  await answer(MAX, ev2, 'confirmed', { request: req(4) });
  const read = (await status(ev2, MAX)).seen;
  ok((await answer(MAX, ev2, 'confirmed', { request: req(5) }))?.result === 'unchanged', 'another device answers Going again');
  ok((await answer(MAX, ev2, 'declined', { checkSeen: true, seenAt: read, request: req(6) }))?.result === 'stale',
     'rev2 #4: a no kept from before it is stale, not written over the newer Going');
  ok((await status(ev2, MAX)).status === 'confirmed', '…Going stays');
  // The phone's own earlier request changed the row (its reply came, or not): not someone else.
  const ev3 = await gig();
  const read3 = (await status(ev3, MAX)).seen;
  ok((await answer(MAX, ev3, 'confirmed', { request: req(7) }))?.result === 'saved', 'this phone: Going online');
  ok((await answer(MAX, ev3, 'declined', { checkSeen: true, seenAt: read3, own: [req(7)], request: req(8) }))?.result === 'saved',
     'then a no kept on the same phone, read before its own Going: saved (its own change)');
  ok((await answer(MAX, ev3, 'confirmed', { checkSeen: true, seenAt: read3, own: [req(7)], request: req(9) }))?.result === 'stale',
     '…but not over a change that is not the phone\'s (the no above, not in its list)');
  ok((await answer(MAX, ev3, 'confirmed', { checkSeen: false }))?.result === 'saved', 'kept by an older build (nothing read kept): not checked');
  // rev3 #4 #5: a Going sent online is held up; a no given after it (offline, or from the inbox)
  // reaches the server first. The Going, older, arrives last: it does not undo the no.
  const ev4 = await gig();
  const read4 = (await status(ev4, MAX)).seen;
  ok((await answer(MAX, ev4, 'declined', { checkSeen: true, seenAt: read4, own: [req(30)], request: req(31) }))?.result === 'saved',
     'the newer no (begun after the Going, which it lists as the phone\'s): saved');
  const held = await answer(MAX, ev4, 'confirmed', { checkSeen: true, seenAt: read4, own: [], request: req(30) });
  ok(held?.result === 'stale' && (await status(ev4, MAX)).status === 'declined', `the older Going arriving last: stale, the no stays (${held?.result})`);
}

// (a) 5. Only the row the member answered (rev2 #7).
{
  const ev = await gig();
  const row = await status(ev, MAX);
  await db.query('DELETE FROM event_members WHERE id = $1', [row.id]);
  await db.query(`INSERT INTO event_members (event_id, user_id, status, created_at) VALUES ($1, $2, 'pending', now() + interval '1 second')`, [ev, MAX]);
  const r1 = await answer(MAX, ev, 'confirmed', { member: row.id });
  ok(r1?.result === 'replaced' && (await status(ev, MAX)).status === 'pending', `removed and invited again: the old row's answer is not written (${r1?.result})`);
  const r2 = await answer(MAX, ev, 'confirmed', { invitedAt: row.made });
  ok(r2?.result === 'replaced', `the inbox: an invitation older than the row: replaced (${r2?.result})`);
  const fresh = await status(ev, MAX);
  ok((await answer(MAX, ev, 'confirmed', { member: fresh.id, invitedAt: new Date(Date.now() + 5000).toISOString() }))?.result === 'saved',
     'the row and the invitation as they are: saved');
}

// (a) 6. A request sent again after its reply was lost: its first reply (rev2 #10).
{
  const ev = await gig();
  const first = await answer(MAX, ev, 'confirmed', { request: req(20) });
  const again = await answer(MAX, ev, 'confirmed', { request: req(20), checkSeen: true, seenAt: null });
  ok(first?.result === 'saved' && again?.result === 'saved' && again?.previous === 'pending' && again?.retry === true,
     `the same request again: saved, from pending, as the first time (${JSON.stringify(again)})`);
  ok((await answer(MAX, ev, 'declined', { request: req(21) }))?.result === 'saved', 'then a newer answer');
  const old = await answer(MAX, ev, 'confirmed', { request: req(20), checkSeen: true, seenAt: null, own: [] });
  ok(old?.result === 'stale' && !old?.retry, `the first request again after it: not its old reply, stale (${old?.result})`);
  const rows = await one('SELECT count(*)::int n FROM event_answer_requests WHERE id = $1', [req(20)]).catch(() => null);
  ok(rows?.n === 1, 'one row per request');
}

// (a) 7. Who may answer: own row, a current band member, not a hidden quote.
{
  const ev = await gig();
  ok((await answer(DEP, ev, 'confirmed'))?.result === 'not_on_event', 'not on the lineup: not_on_event');
  ok((await answer(OUT, ev, 'confirmed'))?.result === 'not_on_event' && (await status(ev, OUT)).status === 'pending', 'left the band: not_on_event, nothing written');
  ok((await answer(MAX, id(999), 'confirmed'))?.result === 'not_on_event', 'an event that is gone: not_on_event');
  const q = await gig({ status: 'tentative', quote_id: id(901) });
  ok((await answer(MAX, q, 'confirmed'))?.result === 'not_on_event', 'a quote hidden from members: not_on_event');
  ok((await status(ev, MARTA)).status === 'confirmed', 'nobody else\'s row is touched');
  const bad = await answer(MAX, ev, 'removed');
  ok(!!bad?.error, 'only yes, no or maybe');
  const anon = await as(null, `SELECT public.bw_answer_own_invite($1, $2, $3, $4) AS r`, [ev, 'confirmed', FUTURE, '21:00']);
  ok(!!anon.error, 'no account: refused');
  ok((await one(`SELECT to_regprocedure('public.bw_answer_own_invite(${SIG})') IS NOT NULL AND has_function_privilege('authenticated', 'public.bw_answer_own_invite(${SIG})', 'EXECUTE') a`)).a,
     'signed-in users may call it');
  ok((await one(`SELECT to_regprocedure('public.bw_answer_own_invite(${SIG})') IS NOT NULL AND NOT has_function_privilege('anon', 'public.bw_answer_own_invite(${SIG})', 'EXECUTE') a`)).a,
     'anon may not');
  const t = await as(MAX, 'SELECT count(*) FROM public.event_answer_requests');
  ok(!!t.error, `the requests are the server's only (${t.error ?? 'readable'})`);
}

// (b) 6. A new date: the open invitation of who hadn't answered says it, in place.
{
  const ev = await gig();
  await invite(ev, MAX);
  await invite(ev, MARTA);
  const before = (await notes(ev, MAX, 'event_invite'))[0];
  await as(ADA, "UPDATE events SET event_date = '2099-06-19', start_time = '20:30' WHERE id = $1", [ev]);
  const maxInv = await notes(ev, MAX, 'event_invite');
  ok(maxInv.length === 1 && maxInv[0]?.id === before?.id, 'Max: still one invitation, the same row (no new push)');
  ok(maxInv[0]?.data?.event_date === '2099-06-19' && maxInv[0]?.data?.event_time === '20:30' && maxInv[0]?.data?.old_date === FUTURE,
     `…with the new day and time (${JSON.stringify(maxInv[0]?.data)})`);
  ok(/Ada Admin moved “Harbor Lights” to .* at 8:30 PM\. Can you make it\?/.test(maxInv[0]?.body ?? ''), `…and the text says it (${maxInv[0]?.body})`);
  ok(maxInv[0]?.read === false && maxInv[0]?.data?.requires_rsvp === true, '…still answerable');
  const marta = await notes(ev, MARTA, 'event_invite');
  ok(marta.length === 2, `Marta (had said yes): 258 asks her again (${marta.length} invitations)`);
  const reask = marta.find((n) => n.data?.reask === true);
  ok(/La tua risposta era per la data precedente/.test(reask?.body ?? '') && !reask?.data?.refreshed, `…in 258's words, not rewritten (${reask?.body})`);
  const orig = marta.find((n) => !n.data?.reask);
  ok(orig?.data?.event_date === FUTURE && !orig?.data?.refreshed, 'her old invitation is left to 258 (she had answered)');
  await as(ADA, "UPDATE events SET start_time = NULL WHERE id = $1", [ev]);
  const day = (await notes(ev, MAX, 'event_invite'))[0];
  ok(day?.data?.event_time === null && /Can you make it\?/.test(day?.body ?? '') && !/ at /.test(day?.body ?? ''), `no start time: the day only (${day?.body})`);
  const marta2 = await notes(ev, MARTA, 'event_invite');
  ok(marta2.every((n) => n.data?.event_date === '2099-06-19'), 'a second move: who is now waiting to answer (Marta) gets her open invitations refreshed too');
}

// (b) 6b. Never a former member, never a residency's invitation (rev2 #6, #13).
{
  const ev = await gig();
  await invite(ev, OUT);
  await db.query(`INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
                  VALUES ($1, $2, 'event_invite', 'New residency: Harbor Lights', 'Ada booked 3 nights at Harbor Lights.',
                          jsonb_build_object('residency', true, 'series_id', $4::text, 'event_id', $3::text, 'event_ids', jsonb_build_array($3::text),
                                             'event_date', $5::text, 'requires_rsvp', true), $3::uuid, 'event')`,
                 [MAX, BAND, ev, SERIES, FUTURE]);
  await as(ADA, "UPDATE events SET event_date = '2099-06-26' WHERE id = $1", [ev]);
  const out = (await notes(ev, OUT, 'event_invite'))[0];
  ok(out?.data?.event_date === FUTURE && !out?.data?.refreshed && !/2099|Jun 26/.test(out?.body ?? ''), `left the band: told nothing (${out?.body})`);
  const res = (await notes(ev, MAX, 'event_invite'))[0];
  ok(res?.data?.event_date === FUTURE && !res?.data?.refreshed && /3 nights/.test(res?.body ?? ''), `a residency's invitation: left as it is (${res?.body})`);
}

// (b) 7. Left alone: the end time, quotes, past days, someone who answered no.
{
  const ev = await gig();
  await invite(ev, MAX);
  await invite(ev, LEO);
  await as(ADA, "UPDATE events SET end_time = '23:59' WHERE id = $1", [ev]);
  ok((await notes(ev, MAX, 'event_invite'))[0]?.data?.event_date === FUTURE && !(await notes(ev, MAX, 'event_invite'))[0]?.data?.refreshed, 'only the end time: nothing');
  await as(ADA, "UPDATE events SET event_date = '2099-06-20' WHERE id = $1", [ev]);
  ok(!(await notes(ev, LEO, 'event_invite'))[0]?.data?.refreshed, 'who said no: their invitation is not rewritten');
  const q = await gig({ status: 'tentative', quote_id: id(902) });
  await invite(q, MAX);
  await as(null, "UPDATE events SET event_date = '2099-07-01' WHERE id = $1", [q]);
  ok(!(await notes(q, MAX, 'event_invite'))[0]?.data?.refreshed, 'a quote: left to 178');
  const past = await gig({ event_date: '2001-01-05' });
  await invite(past, MAX, '2001-01-05');
  await as(null, "UPDATE events SET event_date = '2001-01-06' WHERE id = $1", [past]);
  ok(!(await notes(past, MAX, 'event_invite'))[0]?.data?.refreshed, 'a past day: nothing');
}

// (a) 8. Every reply about the row says the row as it is now (Codex rev4 of #703 #4 #5): the app
//     shows the server's answer for an answer of its own that wasn't written.
{
  const ev = await gig();
  await as(ADA, "UPDATE events SET event_date = '2099-06-13' WHERE id = $1", [ev]);
  const moved = await answer(MAX, ev, 'confirmed');
  ok(moved?.result === 'moved' && moved?.member?.status === 'pending' && moved?.member?.user_id === MAX && !('fee' in (moved?.member || {})),
     `moved: the row comes back, without the fee (${JSON.stringify(moved?.member)})`);
  const ev2 = await gig();
  const replaced = await answer(MAX, ev2, 'confirmed', { member: id(903) });
  ok(replaced?.result === 'replaced' && replaced?.member?.status === 'pending', `replaced: the row comes back (${JSON.stringify(replaced)})`);
}

// (a) 9. A request id is its member's (Codex rev5 of #703 #11): another member sending it (an
//     admin sees it in a notice) answers for themselves and takes over nothing.
{
  const ev = await gig();
  const mine = await answer(MAX, ev, 'confirmed', { request: req(50) });
  const theirs = await answer(LEO, ev, 'maybe', { request: req(50) });
  ok(mine?.result === 'saved' && theirs?.result === 'saved', `both answers written (${mine?.result}, ${theirs?.result})`);
  const max = await status(ev, MAX);
  const receipt = await one('SELECT member_id FROM event_answer_requests WHERE id = $1', [req(50)]);
  ok(receipt?.member_id === max.id, `the receipt stays the first member's (${receipt?.member_id})`);
  const again = await answer(MAX, ev, 'confirmed', { request: req(50), checkSeen: true, seenAt: null });
  ok(again?.result === 'saved' && again?.retry === true, `its member sending it again: its first reply (${JSON.stringify(again?.result)})`);
}

// (c) The admins' notice of an answer: once per admin and request (rev4 #7).
{
  const ev = await gig();
  const notice = (u, r) => db.query(
    `INSERT INTO notifications (user_id, band_id, type, title, data) VALUES ($1, $2, 'event_confirmed', 'Max confirmed', jsonb_build_object('event_id', $3::text, 'answer_request', $4::text))`,
    [u, BAND, ev, r]).then(() => null, (e) => e);
  ok((await notice(ADA, req(40))) === null, 'an answer\'s notice: stored');
  const twice = await notice(ADA, req(40));
  ok(twice?.code === '23505', `the same request told the same admin again: refused (${twice?.code ?? twice?.message})`);
  ok((await notice(LEO, req(40))) === null, '…another admin for the same request: stored');
  ok((await notice(ADA, req(41))) === null, '…another request: stored');
  const plain = () => db.query(`INSERT INTO notifications (user_id, band_id, type, title, data) VALUES ($1, $2, 'event_update', 'Gig updated', jsonb_build_object('event_id', $3::text))`, [ADA, BAND, ev]);
  await plain();
  ok((await plain().then(() => null, (e) => e)) === null, 'notices without a request are left alone');
  ok((await one('SELECT count(*)::int n FROM notifications WHERE user_id = $1 AND data ->> \'answer_request\' = $2', [ADA, req(40)])).n === 1, 'one notice per admin and request');
}

try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '265 runs twice'); } catch (e) { ok(false, `265 runs twice: ${e.message}`); }
ok((await one(`SELECT to_regprocedure('public.bw_trg_event_invite_refresh()') IS NOT NULL
                  AND NOT has_function_privilege('authenticated', 'public.bw_trg_event_invite_refresh()', 'EXECUTE') a`)).a,
   'the trigger function is not callable by clients');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
