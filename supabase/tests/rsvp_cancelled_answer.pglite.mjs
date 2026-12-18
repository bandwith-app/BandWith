// Migration 269 (final total audit 12-18 #9): a cancelled event takes no answer.
// 265's bw_answer_own_invite never read the event's status: a "Going" on an
// earlier invitation confirmed the member on a night cancelled since.
//
// PGlite as rsvp_answer_atomic.pglite.mjs (258, 265 and its stand-ins), then
// 269. Failing first: with /dev/null as 269 the cancelled cases FAIL.
//
//   cd <dir with @electric-sql/pglite> && node rsvp_cancelled_answer.pglite.mjs <repo> <258-file> <265-file> [269-file]
//   node rsvp_cancelled_answer.pglite.mjs <repo> <258-file> <265-file> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG258 = process.argv[3] ?? `${REPO}/supabase/migrations/258_date_change_reask.sql`;
const MIG265 = process.argv[4] ?? `${REPO}/supabase/migrations/265_rsvp_answer_atomic.sql`;
const MIG = process.argv[5] ?? `${REPO}/supabase/migrations/269_rsvp_cancelled_event.sql`;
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
await db.exec(readFileSync(MIG265, 'utf8'));
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '269 runs'); } catch (e) { ok(false, `269 runs: ${e.message}`); }

// 1. Cancelled since the invitation: "Going" is not written, from the screen.
{
  const ev = await gig();
  await as(ADA, "UPDATE events SET status = 'cancelled' WHERE id = $1", [ev]);
  const r = await answer(MAX, ev, 'confirmed');
  ok(r?.result === 'cancelled' && r?.member?.status === 'pending', `a yes on a cancelled gig: cancelled, nothing written (${JSON.stringify(r)})`);
  ok((await status(ev, MAX)).status === 'pending', '…the row still waits');
  ok((await answer(MAX, ev, 'declined'))?.result === 'cancelled', '…a no is not written either');
  ok((await answer(MARTA, ev, 'declined'))?.result === 'cancelled' && (await status(ev, MARTA)).status === 'confirmed',
     '…nor over a yes given before the cancel');
}

// 2. The other spelling, and an answer kept on a phone (offline replay): the same.
{
  const ev = await gig({ status: 'canceled' });
  const before = await status(ev, MAX);
  const r = await answer(MAX, ev, 'confirmed', { checkSeen: true, seenAt: null, request: req(1) });
  ok(r?.result === 'cancelled', `a kept answer on a "canceled" gig: cancelled (${r?.result})`);
  ok((await status(ev, MAX)).seen === before.seen && (await status(ev, MAX)).status === 'pending', '…and the row is untouched');
}

// 3. A request written before the cancel keeps its first reply (sent again, its reply lost).
{
  const ev = await gig();
  const first = await answer(MAX, ev, 'confirmed', { request: req(2) });
  ok(first?.result === 'saved', `answered before the cancel: saved (${first?.result})`);
  await as(ADA, "UPDATE events SET status = 'cancelled' WHERE id = $1", [ev]);
  const again = await answer(MAX, ev, 'confirmed', { request: req(2) });
  ok(again?.result === 'saved' && again?.retry === true, `the same request again: its first reply (${JSON.stringify(again)})`);
}

// 4. Not cancelled: written as before.
{
  const ev = await gig();
  ok((await answer(MAX, ev, 'confirmed'))?.result === 'saved', 'a gig that is on: saved');
  const draft = await gig({ status: 'draft' });
  ok((await answer(MAX, draft, 'maybe'))?.result === 'saved', 'a draft: saved');
}

try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '269 runs twice'); } catch (e) { ok(false, `269 runs twice: ${e.message}`); }
ok((await one(`SELECT has_function_privilege('authenticated', 'public.bw_answer_own_invite(${SIG})', 'EXECUTE')
                  AND NOT has_function_privilege('anon', 'public.bw_answer_own_invite(${SIG})', 'EXECUTE') a`)).a,
   'members may call it, anon may not (as 265)');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
