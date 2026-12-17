// Migration 250 (owner 12-15): gig residencies. Every night is a real gig row
// linked to a series; created in one transaction, capped at 104 nights; the
// night fee and each musician's fee stay with the admins (a member: own fee
// only); "all upcoming nights" keeps the nights edited on their own; a member
// answers once; end early and extend; one notice per person, never per night.
//
// PGlite with the pieces of the live schema the RPCs touch (events,
// event_members with 071's column grants, notifications, profiles, the band
// helpers) and two stand-ins for the live per-row notice triggers
// (bw_trg_event_changed on a time change or a cancel, bw_trg_member_fee_changed).
// Failing first: with /dev/null as the migration every check fails.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node gig_residency.pglite.mjs <repo> [250-file]
//   node gig_residency.pglite.mjs <repo> /dev/null    # before: FAILs expected
//   node gig_residency.pglite.mjs <repo> [250-file] [259-file]
//
// 259 (audit 12-17, 01 #5): an extension's nights and invite only for who is
// still in the band. With /dev/null as the 259 file those checks FAIL (250
// alone copies the saved lineup as it is).
//   node gig_residency.pglite.mjs <repo> [250-file] [259-file] [260-file]
//
// 260 (audit 12-17, 01 #4): a create or an extend sent twice with the same
// request id is done once. With /dev/null as the 260 file those checks FAIL
// (250 has no request id: the second call is refused, or doubles the nights).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/250_gig_residency.sql`;
const MIG259 = process.argv[4] ?? `${REPO}/supabase/migrations/259_band_today_former_members.sql`;
const MIG260 = process.argv[5] ?? `${REPO}/supabase/migrations/260_gig_series_requests.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADA, MARTA, LEO, OTHER_BAND, OTTO] = [1, 2, 3, 4, 5, 6].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
-- As on Supabase: what a migration creates in public is granted to the API roles unless it revokes it.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, venue text, venue_name text, venue_address text,
  venue_city varchar(100), fee numeric, price numeric, currency varchar(3) DEFAULT 'EUR', notes text, created_by uuid,
  payment_status varchar(20) DEFAULT 'pending', paid_on date);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, status varchar(20) DEFAULT 'pending', fee numeric(10,2), role varchar(50), responded_at timestamptz,
  decline_reason text, paid_at timestamptz, UNIQUE (event_id, user_id));
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text,
  data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, priority varchar(20) DEFAULT 'normal',
  primary_action varchar(50), secondary_action varchar(50), reference_id uuid, reference_type varchar(50),
  created_at timestamptz DEFAULT now());
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
-- 071 / 078 / 081: column grants as live (fee, paid_at, client and money are not readable).
GRANT SELECT (id, band_id, title, event_type, status, event_date, start_time, end_time, venue, venue_name, venue_address, venue_city, currency, notes, created_by)
  ON public.events TO authenticated;
GRANT UPDATE ON public.events TO authenticated;
GRANT SELECT (id, event_id, user_id, status, role, responded_at, decline_reason) ON public.event_members TO authenticated;

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_active_band_member_ids(p_band_id uuid, p_admins_only boolean) RETURNS uuid[]
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT array_agg(user_id) FROM band_members WHERE band_id = p_band_id AND COALESCE(is_active, true) AND (NOT p_admins_only OR role = 'admin'); $f$;
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT to_char(p_date, 'DD/MM') $f$;
CREATE FUNCTION public.bw_i18n_amount(p_amount numeric, p_currency text, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT CASE WHEN p_lang = 'en' THEN '$' || to_char(p_amount, 'FM999G990D00') ELSE to_char(p_amount, 'FM999G990D00') || ' $' END $f$;
CREATE POLICY events_select ON public.events FOR SELECT TO authenticated
  USING (band_id IS NOT NULL AND bw_is_band_member(band_id));
CREATE POLICY events_update ON public.events FOR UPDATE TO authenticated
  USING (bw_is_band_admin(band_id)) WITH CHECK (bw_is_band_admin(band_id));
CREATE POLICY event_members_select ON public.event_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM events e WHERE e.id = event_id AND bw_is_band_member(e.band_id)));

-- Stand-ins for the live per-row notices (one per night).
CREATE FUNCTION public.bw_test_event_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    INSERT INTO notifications (user_id, band_id, type, title, data, reference_id, reference_type)
    SELECT em.user_id, NEW.band_id, 'event_cancelled', 'Gig cancelled', jsonb_build_object('event_id', NEW.id), NEW.id, 'event'
    FROM event_members em WHERE em.event_id = NEW.id AND em.user_id IS DISTINCT FROM auth.uid();
  ELSIF NEW.start_time IS DISTINCT FROM OLD.start_time THEN
    INSERT INTO notifications (user_id, band_id, type, title, data, reference_id, reference_type)
    SELECT em.user_id, NEW.band_id, 'event_update', 'Gig updated', jsonb_build_object('event_id', NEW.id), NEW.id, 'event'
    FROM event_members em WHERE em.event_id = NEW.id AND em.user_id IS DISTINCT FROM auth.uid();
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER bw_event_changed_notify AFTER UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.bw_test_event_changed();
CREATE FUNCTION public.bw_test_fee_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.fee IS DISTINCT FROM OLD.fee AND NEW.user_id IS DISTINCT FROM auth.uid() THEN
    INSERT INTO notifications (user_id, type, title, data, reference_id, reference_type)
    VALUES (NEW.user_id, 'fee_changed', 'Your fee changed', jsonb_build_object('event_id', NEW.event_id), NEW.event_id, 'event');
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER bw_member_fee_changed AFTER UPDATE OF fee ON public.event_members FOR EACH ROW EXECUTE FUNCTION public.bw_test_fee_changed();
`);

await db.exec(`
INSERT INTO profiles VALUES ('${ADA}', 'Ada Admin', 'en'), ('${MARTA}', 'Marta Keys', 'it'), ('${LEO}', 'Leo Drums', 'en'), ('${OTTO}', 'Otto Other', 'en');
INSERT INTO bands VALUES ('${BAND}', 'The Late Set'), ('${OTHER_BAND}', 'Other');
INSERT INTO band_members VALUES ('${BAND}', '${ADA}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true),
  ('${BAND}', '${LEO}', 'member', true), ('${OTHER_BAND}', '${OTTO}', 'admin', true);
`);

const as = async (uid, sql, params) => {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : JSON.stringify({ role: 'anon' });
    await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};
const count = async (sql, params) => Number((await db.query(sql, params)).rows[0].n);

// Expected nights, computed here independently: Fri + Sat, Dec 19 2026 → Mar 28 2027.
const expected = [];
for (let d = new Date(Date.UTC(2026, 11, 19)); d <= new Date(Date.UTC(2027, 2, 28)); d.setUTCDate(d.getUTCDate() + 1)) {
  if ([5, 6].includes(d.getUTCDay())) expected.push(d.toISOString().slice(0, 10));
}

await db.exec(readFileSync(MIG, 'utf8'));

const series = {
  title: 'Blue Note residency', venue_name: 'Blue Note', venue_address: '131 W 3rd St', venue_city: 'New York',
  weekdays: [5, 6], start_time: '21:00', end_time: '23:30', start_date: '2026-12-19', end_date: '2027-03-28',
  night_fee: 1200, currency: 'USD',
};
const lineup = [
  { user_id: ADA, role: 'Vocals', fee: 300 },
  { user_id: MARTA, role: 'Keys', fee: 250 },
  { user_id: LEO, role: 'Drums', fee: 200 },
];
const TODAY = '2026-12-15';

// ── Dates ───────────────────────────────────────────────────────────────────
let r = await as(ADA, `SELECT bw_gig_series_dates('{5,6}'::smallint[], '2026-12-19', '2027-03-28', NULL) AS d`);
ok(!r.error && JSON.stringify(r.rows[0]?.d?.map((x) => new Date(x).toISOString().slice(0, 10))) === JSON.stringify(expected),
  `dates: Fri & Sat Dec 19 → Mar 28 = ${expected.length} nights (${r.error ?? r.rows[0]?.d?.length})`);
r = await as(ADA, `SELECT bw_gig_series_dates('{1}'::smallint[], '2026-12-14', NULL, 3) AS d`);
ok(!r.error && r.rows[0]?.d?.length === 3, `dates: "after 3 nights" makes 3 (${r.error ?? r.rows[0]?.d?.length})`);

// ── Who may create ──────────────────────────────────────────────────────────
r = await as(MARTA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, series, lineup]);
ok(!!r.error, `a member cannot create a residency (${r.error ?? 'created'})`);
r = await as(OTTO, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, series, lineup]);
ok(!!r.error, `another band's admin cannot create one (${r.error ?? 'created'})`);
r = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, series, [...lineup, { user_id: OTTO, fee: 1 }]]);
ok(!!r.error, `a lineup with a non-member is refused (${r.error ?? 'created'})`);
ok(await count(`SELECT count(*) n FROM events`) === 0 && (await count(`SELECT count(*) n FROM gig_series`).catch(() => -1)) === 0,
  'refused creates leave nothing behind');

// ── Cap and all or nothing ──────────────────────────────────────────────────
r = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, { ...series, end_date: null, count: 105 }, lineup]);
ok(!!r.error && /too_many/.test(r.error), `105 nights are refused (${r.error ?? 'created'})`);
r = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, { ...series, weekdays: [0, 1, 2, 3, 4, 5, 6], end_date: '2027-06-30' }, lineup]);
ok(!!r.error && /too_many/.test(r.error), `every day for 6 months (>104) is refused (${r.error ?? 'created'})`);
ok(await count(`SELECT count(*) n FROM events`).catch(() => -1) === 0 && await count(`SELECT count(*) n FROM gig_series`).catch(() => -1) === 0
  && await count(`SELECT count(*) n FROM notifications`).catch(() => -1) === 0, 'over the cap: no series, no night, no notice');
r = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, { ...series, count: 4 }, lineup]);
ok(!!r.error, `until AND count together are refused (${r.error ?? 'created'})`);

// ── Create ──────────────────────────────────────────────────────────────────
r = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, series, lineup]);
const created = r.rows[0]?.r;
ok(!r.error && created?.nights === expected.length, `the admin creates ${expected.length} nights in one call (${r.error ?? JSON.stringify(created)?.slice(0, 80)})`);
const SID = created?.series_id;
const ids = created?.event_ids ?? [];
ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND event_type = 'gig' AND status = 'confirmed' AND fee = 1200 AND start_time = '21:00'`, [SID]) === expected.length,
  'every night is a real confirmed gig row with the series, time and night fee');
ok(await count(`SELECT count(*) n FROM event_members em JOIN events e ON e.id = em.event_id WHERE e.series_id = $1`, [SID]) === expected.length * 3,
  'every night has the 3-person lineup');
ok(await count(`SELECT count(*) n FROM event_members em JOIN events e ON e.id = em.event_id WHERE e.series_id = $1 AND em.user_id = $2 AND em.status = 'confirmed'`, [SID, ADA]) === expected.length
  && await count(`SELECT count(*) n FROM event_members em JOIN events e ON e.id = em.event_id WHERE e.series_id = $1 AND em.user_id = $2 AND em.status = 'pending' AND em.fee = 250`, [SID, MARTA]) === expected.length,
  'the creator is in; the others wait for their answer, with their own fee');
let notes = (await db.query(`SELECT user_id, type, title, body, data FROM notifications ORDER BY user_id`)).rows;
ok(notes.length === 2 && notes.every((n) => n.type === 'event_invite' && n.data.residency === true && n.data.series_id === SID),
  `one residency invite per musician, not per night (${notes.length})`);
const martaInvite = notes.find((n) => n.user_id === MARTA);
// Read without the ids: random uuids can hold "1200" (CI flake on #692, 12-17).
const martaText = martaInvite && JSON.stringify({ ...martaInvite, user_id: null, data: { ...martaInvite.data, series_id: null, event_id: null, event_ids: null } });
ok(martaInvite && Number(martaInvite.data.member_fee) === 250 && !martaText.includes('1200') && !martaText.includes('200.00'),
  `Marta's invite carries her own fee only (${martaInvite?.body})`);
ok(martaInvite && /serate fisse/i.test(martaInvite.title), `Marta's invite is in Italian (${martaInvite?.title})`);
const leoInvite = notes.find((n) => n.user_id === LEO);
ok(leoInvite && leoInvite.body.includes(`${expected.length} nights at Blue Note`) && leoInvite.body.includes('$200.00 a night'),
  `Leo's invite says the nights, the venue and his fee (${leoInvite?.body})`);

// ── Privacy ─────────────────────────────────────────────────────────────────
r = await as(MARTA, `SELECT id, title, weekdays FROM gig_series`);
ok(!r.error && r.rows.length === 1, `a member reads the series (${r.error ?? r.rows.length})`);
r = await as(MARTA, `SELECT night_fee FROM gig_series`);
ok(!!r.error, `a member cannot read the night fee (${r.error ?? JSON.stringify(r.rows)})`);
r = await as(MARTA, `SELECT fee FROM gig_series_members`);
ok(!!r.error, `a member cannot read the lineup's fees (${r.error ?? JSON.stringify(r.rows)})`);
r = await as(MARTA, `SELECT user_id, role FROM gig_series_members`);
ok(!r.error && r.rows.length === 3, `a member sees who plays (${r.error ?? r.rows.length})`);
r = await as(MARTA, `SELECT bw_gig_series_fees($1) AS f`, [[SID]]);
let f = r.rows[0]?.f?.[0];
ok(!r.error && f && f.night_fee === null && f.fees.length === 1 && f.fees[0].user_id === MARTA && Number(f.fees[0].fee) === 250,
  `fees RPC: a member gets only her own fee, no night fee (${r.error ?? JSON.stringify(f)})`);
r = await as(ADA, `SELECT bw_gig_series_fees($1) AS f`, [[SID]]);
f = r.rows[0]?.f?.[0];
ok(!r.error && f && Number(f.night_fee) === 1200 && f.fees.length === 3, `fees RPC: the admin gets the night fee and every fee (${r.error ?? JSON.stringify(f)})`);
r = await as(OTTO, `SELECT bw_gig_series_fees($1) AS f`, [[SID]]);
ok(!r.error && r.rows[0]?.f?.length === 0, `fees RPC: another band gets nothing (${r.error ?? JSON.stringify(r.rows)})`);
r = await as(OTTO, `SELECT id FROM gig_series`);
ok(!r.error && r.rows.length === 0, `another band does not see the series (${r.error ?? r.rows.length})`);
r = await as(null, `SELECT id FROM gig_series`);
ok(!!r.error, `anon reads nothing (${r.error ?? 'read'})`);
r = await as(null, `SELECT bw_gig_series_fees($1) AS f`, [[SID]]);
ok(!!r.error, `anon cannot call the fees RPC (${r.error ?? 'called'})`);
r = await as(MARTA, `SELECT series_id FROM events WHERE id = $1`, [ids[0]]);
ok(!r.error && r.rows[0]?.series_id === SID, `a member reads a night's series (${r.error ?? JSON.stringify(r.rows)})`);
r = await as(MARTA, `INSERT INTO gig_series (band_id, title, weekdays, start_date) VALUES ($1, 'x', '{1}', '2027-01-01')`, [BAND]);
ok(!!r.error, `no direct writes to the series, even for members (${r.error ?? 'inserted'})`);
r = await as(ADA, `UPDATE gig_series_members SET fee = 9999`);
ok(!!r.error, `no direct writes to the lineup fees, even for admins (${r.error ?? 'updated'})`);

// ── Edit all upcoming nights ────────────────────────────────────────────────
// Night 3 was moved to 22:00 on its own; night 4 gave Leo a different fee.
await db.query(`UPDATE events SET start_time = '22:00' WHERE id = $1`, [ids[2]]);
await db.query(`UPDATE event_members SET fee = 260 WHERE event_id = $1 AND user_id = $2`, [ids[3], LEO]);
await db.query(`DELETE FROM notifications`);
r = await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [SID, { start_time: '20:30', end_time: '23:30' }, TODAY]);
let u = r.rows[0]?.r;
ok(!r.error && u.nights === expected.length && u.changed === expected.length - 1 && u.kept === 1 && u.kept_event_ids[0] === ids[2],
  `dry run: ${expected.length - 1} nights change, 1 kept (edited on its own) (${r.error ?? JSON.stringify(u)})`);
ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND start_time = '20:30'`, [SID]) === 0, 'the dry run changes nothing');
r = await as(MARTA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [SID, { start_time: '20:00' }, TODAY]);
ok(!!r.error, `a member cannot edit the residency (${r.error ?? 'edited'})`);
r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [SID, { start_time: '20:30', end_time: '23:30' }, TODAY]);
ok(!r.error && r.rows[0]?.r?.changed === expected.length - 1, `apply: time changed (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND start_time = '20:30'`, [SID]) === expected.length - 1
  && (await db.query(`SELECT start_time FROM events WHERE id = $1`, [ids[2]])).rows[0].start_time === '22:00:00',
  'every night follows the new time but the one edited on its own');
notes = (await db.query(`SELECT user_id, type, body, data FROM notifications`)).rows;
ok(notes.length === 2 && notes.every((n) => n.type === 'event_update' && n.data.kind === 'residency_update'),
  `one "new time" notice per musician, the per-night ones dropped (${notes.length}: ${notes.map((n) => n.type).join(',')})`);

await db.query(`DELETE FROM notifications`);
const newLineup = lineup.map((l) => (l.user_id === LEO ? { ...l, fee: 225 } : l));
r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [SID, { lineup: newLineup }, TODAY]);
u = r.rows[0]?.r;
ok(!r.error && u.kept === 1, `fee for Leo on all upcoming nights, 1 kept (${r.error ?? JSON.stringify(u)})`);
ok(await count(`SELECT count(*) n FROM event_members em JOIN events e ON e.id = em.event_id WHERE e.series_id = $1 AND em.user_id = $2 AND em.fee = 225`, [SID, LEO]) === expected.length - 1
  && Number((await db.query(`SELECT fee FROM event_members WHERE event_id = $1 AND user_id = $2`, [ids[3], LEO])).rows[0].fee) === 260,
  "Leo's fee follows on every night but the one edited on its own");
notes = (await db.query(`SELECT user_id, type, data FROM notifications`)).rows;
ok(notes.length === 1 && notes[0].user_id === LEO && notes[0].type === 'fee_changed', `one fee notice, to Leo only (${JSON.stringify(notes.map((n) => [n.user_id === LEO, n.type]))})`);

// ── A member answers once ───────────────────────────────────────────────────
await db.query(`DELETE FROM notifications`);
r = await as(MARTA, `SELECT bw_answer_gig_series($1, $2, $3) AS r`, [SID, [ids[5], ids[8]], TODAY]);
let a = r.rows[0]?.r;
ok(!r.error && a.out === 2 && a.in === expected.length - 2, `Marta: in for all but 2 nights (${r.error ?? JSON.stringify(a)})`);
ok(await count(`SELECT count(*) n FROM event_members WHERE user_id = $1 AND status = 'declined' AND event_id = ANY ($2)`, [MARTA, [ids[5], ids[8]]]) === 2,
  'those 2 nights say declined (the "Find a deputy" flow)');
notes = (await db.query(`SELECT user_id, type, title, body FROM notifications`)).rows;
ok(notes.length === 1 && notes[0].user_id === ADA && /need a sub/.test(notes[0].body), `the admin gets one summary (${JSON.stringify(notes.map((n) => n.body))})`);
r = await as(OTTO, `SELECT bw_answer_gig_series($1, $2, $3) AS r`, [SID, [], TODAY]);
ok(!!r.error, `an outsider cannot answer (${r.error ?? 'answered'})`);

// ── End early ───────────────────────────────────────────────────────────────
await db.query(`DELETE FROM notifications`);
const last = expected[19];
r = await as(MARTA, `SELECT bw_end_gig_series($1, $2) AS r`, [SID, last]);
ok(!!r.error, `a member cannot end it (${r.error ?? 'ended'})`);
r = await as(ADA, `SELECT bw_end_gig_series($1, $2) AS r`, [SID, last]);
ok(!r.error && r.rows[0]?.r?.cancelled === expected.length - 20, `end after night 20: ${expected.length - 20} cancelled (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND status = 'cancelled'`, [SID]) === expected.length - 20
  && await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND status = 'confirmed' AND event_date <= $2`, [SID, last]) === 20,
  'the nights up to the last one are kept');
notes = (await db.query(`SELECT user_id, type, data FROM notifications`)).rows;
ok(notes.length === 2 && notes.every((n) => n.type === 'event_cancelled' && n.data.kind === 'residency_end'),
  `one "it ends" notice per musician (${notes.length})`);
r = await as(ADA, `SELECT status, end_date FROM gig_series WHERE id = $1`, [SID]);
ok(r.rows[0]?.status === 'ended', `the series is ended (${JSON.stringify(r.rows[0])})`);

// ── Extend ──────────────────────────────────────────────────────────────────
await db.query(`DELETE FROM notifications`);
r = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 4) AS r`, [SID]);
const ext = r.rows[0]?.r;
ok(!r.error && ext?.nights === 4, `extend by 4 nights (${r.error ?? JSON.stringify(ext)})`);
const extDates = (await db.query(`SELECT event_date, extract(dow FROM event_date)::int dow FROM events WHERE id = ANY ($1) ORDER BY event_date`, [ext?.event_ids ?? []])).rows;
ok(extDates.length === 4 && extDates.every((x) => [5, 6].includes(x.dow)) && extDates[0].event_date > new Date(last),
  'the new nights keep the pattern, after the last one');
ok(await count(`SELECT count(*) n FROM event_members WHERE event_id = ANY ($1) AND user_id = $2 AND fee = 225`, [ext?.event_ids ?? [], LEO]) === 4,
  'the new nights take the current default lineup and fees');
notes = (await db.query(`SELECT user_id, type, data FROM notifications`)).rows;
ok(notes.length === 2 && notes.every((n) => n.type === 'event_invite' && n.data.extended === true), `one "more nights" invite per musician (${notes.length})`);
r = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 200) AS r`, [SID]);
ok(!!r.error, `extending past the cap is refused (${r.error ?? 'extended'})`);

// ── Outside the RPCs nothing changes ────────────────────────────────────────
await db.query(`DELETE FROM notifications`);
r = await as(ADA, `UPDATE events SET status = 'cancelled' WHERE id = $1`, [ids[0]]);
ok(!r.error && await count(`SELECT count(*) n FROM notifications WHERE type = 'event_cancelled'`) === 2,
  'cancelling one night by hand still tells the band (the per-night notice is kept)');

// ── The bulk mark cannot be forged ──────────────────────────────────────────
// Only the residency RPCs (SECURITY DEFINER) write a mark, for the current
// transaction, and remove it before returning. A client can neither write one
// nor call the helper, and the old session setting silences nothing.
r = await as(ADA, `INSERT INTO gig_series_bulk_marks (txid, series_id) VALUES (txid_current(), $1)`, [SID]);
ok(!!r.error, `an admin cannot write a bulk mark (${r.error ?? 'written'})`);
r = await as(ADA, `SELECT txid FROM gig_series_bulk_marks`);
ok(!!r.error, `nor read the marks (${r.error ?? 'read'})`);
r = await as(ADA, `SELECT public.bw_series_bulk($1, true)`, [SID]);
ok(!!r.error, `nor call the helper that writes one (${r.error ?? 'called'})`);
r = await as(null, `SELECT public.bw_series_bulk($1, true)`, [SID]);
ok(!!r.error, `anon neither (${r.error ?? 'called'})`);
ok(await count(`SELECT count(*) n FROM gig_series_bulk_marks`).catch(() => -1) === 0, 'no mark is left after the RPCs above');
{
  await db.query(`DELETE FROM notifications`);
  const night = (await db.query(`SELECT id FROM events WHERE series_id = $1 AND lower(coalesce(status, '')) <> 'cancelled' ORDER BY event_date LIMIT 1`, [SID])).rows[0]?.id;
  const claims = JSON.stringify({ sub: ADA, role: 'authenticated' });
  // Session-wide (false) and transaction-local (true) forged settings, with the value 250 once used.
  await db.exec(`SELECT set_config('bw.gig_series_bulk', '${SID}', false)`);
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '${claims}', true);
    SELECT set_config('bw.gig_series_bulk', '${SID}', true); SELECT set_config('bw.gig_series_bulk_txid', txid_current()::text, true);
    UPDATE events SET start_time = '22:15' WHERE id = '${night}'; COMMIT;`);
  await db.exec(`RESET bw.gig_series_bulk`);
  ok(!!night && await count(`SELECT count(*) n FROM notifications WHERE type = 'event_update'`) === 2,
    'a client-set bw.gig_series_bulk silences nothing: a residency night changed by hand still tells the band');
}

// ── 259: a former member is not on an extension's nights, nor invited ───────
try { await db.exec(readFileSync(MIG259, 'utf8')); ok(true, '259 runs'); } catch (e) { ok(false, `259 runs: ${e.message}`); }
{
  await db.query(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
  await db.query(`DELETE FROM notifications`);
  r = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2) AS r`, [SID]);
  const more = r.rows[0]?.r?.event_ids ?? [];
  ok(!r.error && more.length === 2, `259: extend by 2 after Leo left the band (${r.error ?? more.length})`);
  ok(await count(`SELECT count(*) n FROM event_members WHERE event_id = ANY ($1) AND user_id = $2`, [more, LEO]) === 0,
    '259: the former member is on none of the new nights');
  ok(await count(`SELECT count(*) n FROM notifications WHERE user_id = $1`, [LEO]) === 0, '259: …and gets no "more nights" invite');
  ok(await count(`SELECT count(*) n FROM event_members WHERE event_id = ANY ($1) AND user_id = $2`, [more, MARTA]) === 2
     && await count(`SELECT count(*) n FROM notifications WHERE user_id = $1 AND type = 'event_invite'`, [MARTA]) === 1,
    '259: who is still in the band gets the nights and one invite');
  ok(await count(`SELECT count(*) n FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [SID, LEO]) === 1,
    '259: their place in the default lineup is kept');
  // Back in the band: on the next nights again.
  await db.query(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
  r = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 1) AS r`, [SID]);
  ok(await count(`SELECT count(*) n FROM event_members WHERE event_id = ANY ($1) AND user_id = $2`, [r.rows[0]?.r?.event_ids ?? [], LEO]) === 1,
    '259: back in the band, they are on the next nights again');
  const g = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_series_add_nights(uuid, date[])', 'EXECUTE') a,
    has_function_privilege('authenticated', 'public.bw_series_invite(uuid, uuid[], boolean)', 'EXECUTE') b`)).rows[0];
  ok(g && !g.a && !g.b, '259: the two helpers are still not callable by clients');
}

// ── 260: a residency is created, or extended, once per request ─────────────
try { await db.exec(readFileSync(MIG260, 'utf8')); ok(true, '260 runs'); } catch (e) { ok(false, `260 runs: ${e.message}`); }
{
  const [REQ_A, REQ_B, REQ_X, REQ_OTTO] = [9001, 9002, 9003, 9004].map(id);
  const mondays = { title: 'Smalls Mondays', venue_name: 'Smalls', weekdays: [1], start_time: '20:00', start_date: '2027-05-03', count: 3, night_fee: 600, currency: 'USD' };
  const duo = [{ user_id: ADA, role: 'Vocals', fee: 200 }, { user_id: MARTA, role: 'Keys', fee: 200 }];
  const seriesCount = () => count(`SELECT count(*) n FROM gig_series`);
  await db.query(`DELETE FROM notifications`);
  const before = await seriesCount();

  // The same create twice (the answer of the first was lost).
  const a1 = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, mondays, duo, REQ_A]);
  const a2 = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, mondays, duo, REQ_A]);
  const made = a1.rows[0]?.r;
  ok(!a1.error && made?.nights === 3, `260: a create with a request id (${a1.error ?? made?.nights})`);
  ok(!a2.error && JSON.stringify(a2.rows[0]?.r) === JSON.stringify(made), `260: the same request again returns the same answer (${a2.error ?? 'ok'})`);
  ok(await seriesCount() === before + 1, `260: …and makes one residency, not two (${await seriesCount() - before})`);
  ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1`, [made?.series_id ?? id(0)]) === 3, '260: three nights, once');
  ok(await count(`SELECT count(*) n FROM notifications WHERE type = 'event_invite'`) === 1, '260: one invite for the musician, not two');

  // Another request: another residency. No request id (older builds): as before.
  const b = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, mondays, duo, REQ_B]);
  ok(!b.error && b.rows[0]?.r?.series_id && b.rows[0].r.series_id !== made?.series_id, `260: another request id makes another residency (${b.error ?? 'ok'})`);
  const old = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, mondays, duo]);
  ok(!old.error && old.rows[0]?.r?.nights === 3, `260: without a request id it works as before (${old.error ?? 'ok'})`);
  ok(await seriesCount() === before + 3, '260: three residencies by now');

  // The same extend twice.
  const nights = (sid) => count(`SELECT count(*) n FROM events WHERE series_id = $1`, [sid]);
  const x1 = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2, $2) AS r`, [made?.series_id, REQ_X]);
  const x2 = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2, $2) AS r`, [made?.series_id, REQ_X]);
  ok(!x1.error && x1.rows[0]?.r?.nights === 2 && !x2.error && JSON.stringify(x2.rows[0]?.r) === JSON.stringify(x1.rows[0]?.r),
    `260: the same extend again returns the same answer (${x1.error ?? x2.error ?? 'ok'})`);
  ok(await nights(made?.series_id ?? id(0)) === 5, `260: …and adds 2 nights, not 4 (${await nights(made?.series_id ?? id(0))})`);
  const x3 = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 1) AS r`, [made?.series_id]);
  ok(!x3.error && await nights(made?.series_id ?? id(0)) === 6, `260: an extend without a request id works as before (${x3.error ?? 'ok'})`);

  // A request id is the caller's, for that band, series and call.
  await db.query(`INSERT INTO band_members VALUES ($1, $2, 'admin', true)`, [BAND, OTTO]);
  let bad = await as(OTTO, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, mondays, [], REQ_A]);
  ok(/residency_request/.test(bad.error ?? '') && !bad.rows[0], `260: another admin's request id is refused, nothing of it returned (${bad.error ?? JSON.stringify(bad.rows[0])})`);
  await db.query(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [BAND, OTTO]);
  bad = await as(MARTA, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, mondays, duo, REQ_A]);
  ok(/residency_admins_only/.test(bad.error ?? ''), `260: a member with a done request id is still refused as a member (${bad.error ?? 'answered'})`);
  bad = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2, $2) AS r`, [b.rows[0]?.r?.series_id, REQ_X]);
  ok(/residency_request/.test(bad.error ?? ''), `260: an extend's request id is not valid for another series (${bad.error ?? 'answered'})`);
  bad = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2, $2) AS r`, [made?.series_id, REQ_A]);
  ok(/residency_request/.test(bad.error ?? ''), `260: a create's request id is not valid for an extend (${bad.error ?? 'answered'})`);
  ok(await nights(made?.series_id ?? id(0)) === 6 && await seriesCount() === before + 3, '260: the refused calls changed nothing');
  // A failed call stores nothing: the same id can be tried again.
  const failed = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, { ...mondays, count: 500 }, duo, REQ_OTTO]);
  const again = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3, $4) AS r`, [BAND, mondays, duo, REQ_OTTO]);
  ok(!!failed.error && !again.error && again.rows[0]?.r?.nights === 3, `260: a refused call stores nothing; its id works on the next try (${again.error ?? 'ok'})`);

  // One signature each; the table and the helper are the functions' only.
  ok(await count(`SELECT count(*) n FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('bw_create_gig_series', 'bw_extend_gig_series')`) === 2,
    '260: one signature each (the old ones are gone)');
  const g = (await db.query(`SELECT
      has_function_privilege('authenticated', 'public.bw_create_gig_series(uuid, jsonb, jsonb, uuid)', 'EXECUTE') a,
      has_function_privilege('authenticated', 'public.bw_extend_gig_series(uuid, date, int, uuid)', 'EXECUTE') b,
      has_function_privilege('anon', 'public.bw_create_gig_series(uuid, jsonb, jsonb, uuid)', 'EXECUTE') c,
      has_function_privilege('anon', 'public.bw_extend_gig_series(uuid, date, int, uuid)', 'EXECUTE') d,
      has_function_privilege('authenticated', 'public.bw_gig_series_request_done(uuid)', 'EXECUTE') e`).catch(() => ({ rows: [] }))).rows[0];
  ok(g && g.a && g.b && !g.c && !g.d && !g.e, `260: signed-in users call the two RPCs; anon cannot; the helper is private (${JSON.stringify(g ?? null)})`);
  r = await as(ADA, `SELECT request_id FROM gig_series_requests`);
  ok(/permission denied/.test(r.error ?? ''), `260: an admin cannot read the requests table (${r.error ?? 'read'})`);
  r = await as(ADA, `INSERT INTO gig_series_requests (request_id, user_id, result) VALUES ($1, $2, '{}')`, [id(9099), ADA]);
  ok(!!r.error, `260: nor write a row into it (${r.error ?? 'written'})`);
  try { await db.exec(readFileSync(MIG260, 'utf8')); ok(true, '260 runs twice'); } catch (e) { ok(false, `260 runs twice: ${e.message}`); }
  ok(await count(`SELECT count(*) n FROM gig_series_requests`).catch(() => -1) === 4, '260: running it again keeps the requests done');
  // Before 250 it must not run: 250 would then add the old signatures back next to the new ones.
  const bare = new PGlite();
  const alone = await bare.exec(readFileSync(MIG260, 'utf8')).then(() => 'ran', (e) => e.message);
  ok(/260 needs 250/.test(alone), `260: refuses to run on a database without 250 (${alone})`);
  await bare.close();
}

// ── Gigs and rehearsals outside a residency notify exactly as before ───────
// The one object 250 adds on an existing table is a BEFORE INSERT trigger on
// notifications; it lets every row through unless a residency RPC marked this
// transaction for a series AND the notice is about a night of that series.
// Proof: the same time change and cancel on a plain gig and a rehearsal give
// the same notices, field by field, with the trigger, without it, and while
// another series is marked in the same transaction.
const plainNotices = async (mode) => {
  await db.query(`DELETE FROM notifications`);
  await db.query(`DELETE FROM events WHERE title IN ('Plain gig', 'Plain rehearsal')`);
  const ev = (await db.query(`INSERT INTO events (band_id, title, event_type, status, event_date, start_time, created_by)
    VALUES ($1, 'Plain gig', 'gig', 'confirmed', '2027-01-08', '20:00', $2), ($1, 'Plain rehearsal', 'rehearsal', 'confirmed', '2027-01-09', '18:00', $2)
    RETURNING id`, [BAND, ADA])).rows.map((x) => x.id);
  for (const e of ev) {
    await db.query(`INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed'), ($1, $3, 'confirmed'), ($1, $4, 'pending')`, [e, ADA, MARTA, LEO]);
  }
  const mark = mode === 'mark' ? `INSERT INTO gig_series_bulk_marks (txid, series_id) VALUES (txid_current(), '${SID}');` : '';
  for (const e of ev) {
    const claims = JSON.stringify({ sub: ADA, role: 'authenticated' });
    await db.exec(`BEGIN; ${mark} SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '${claims}', true);
      UPDATE events SET start_time = '21:30' WHERE id = '${e}'; UPDATE events SET status = 'cancelled' WHERE id = '${e}'; COMMIT;`);
  }
  const rows = (await db.query(`SELECT n.user_id, n.band_id, n.type, n.title, n.body, n.data, n.priority, n.reference_type, e.title AS ev
    FROM notifications n JOIN events e ON e.id = n.reference_id ORDER BY e.title, n.type, n.user_id`)).rows;
  return JSON.stringify(rows.map((x) => ({ ...x, data: Object.keys(x.data).sort() })));
};
const withTrigger = await plainNotices('plain');
const withMark = await plainNotices('mark');
await db.exec(`DROP TRIGGER IF EXISTS bw_notifications_0_gig_series_bulk ON public.notifications`);
const withoutTrigger = await plainNotices('plain');
ok(JSON.parse(withoutTrigger).length === 8, `without 250's trigger a plain gig + rehearsal give 8 notices (2 people × update + cancel × 2) (${JSON.parse(withoutTrigger).length})`);
ok(withTrigger === withoutTrigger, 'a plain gig and a rehearsal notify exactly as before 250 (same rows, same fields)');
ok(withMark === withoutTrigger, "another residency's bulk mark never silences a plain gig or rehearsal");

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
