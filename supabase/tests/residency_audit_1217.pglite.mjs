// Migration 263 (Codex delta review 12-17): residencies.
//   H1  "all upcoming nights" never edits a settled night (completed, venue
//       paid, a lineup row with a payout); the count and the change agree.
//   H2  end early never cancels a night on or before the band's today, nor a
//       settled one, whatever last night is sent.
//   H3  a night's series is its band's: refused otherwise, and the API roles
//       can't name a night's series at all.
//   H9  a currency named on an event (EUR included) is kept; only a missing
//       one takes the band's.
//   H10 one invite's answer touches only that invite's nights.
//   M3  a former member gets no residency notice.
// Codex re-review 12-17 (rev 2):
//   R1  a payout flagged as not received is settled: the row and its flag stay.
//   R2  the bulk change and end early lock the nights and lineup rows first.
//   R3  263 stops on a night already linked to another band's residency.
//   R4  end early counts, names and keeps a paid night after the last one;
//       the series ends on its latest night still on.
//   R5  an invite's answer tells the admins about that invite's nights only.
//   R6  an invite with no night left is refused, and nobody is told.
// Round 3:
//   R7  payout notes are locked too before deciding what is settled.
//   R8  end early cancels exactly the nights confirmed, or nothing.
//   R9  the end notice says which nights stay on, not why (no payment info).
//   R10 "off the lineup" names the nights, and those a musician still plays.
//   R11 the series ends on its latest night still on, a night moved later too.
//   R12 a new lineup is saved for later nights even when every night is kept.
// Round 4:
//   R13 end early's confirmation covers each night's date and decision, not ids only.
//   R14 edit all applies only the plan it showed (a payment undone meanwhile: nothing).
//   R15 a fee notice only for rows whose fee really changed.
// Round 5:
//   R16 edit all's plan covers the series' defaults (another admin's saved fee isn't overwritten).
//   R17 an invite's answer counts from the band's today, not the phone's.
//   R18 an extension starts from the band's today, not the database's date.
//   R19 two nights on one date: the kept one is named with its time, and its time is in the plan.
//   R20 fees are saved to the cent: 200.001 is no change and no notice.
// Round 6:
//   R21 a lineup that isn't a list is refused, not read as "nobody".
// Round 7:
//   R22 edit all carries the defaults it was opened with: another admin's save before the count refuses it.
//   R23 "off the lineup" with two bookings on one date names each with its time.
//   R24 end early: same date and time, the venue tells them apart (label and plan).
//   R25 any numeric form of a fee is rounded to the cent ("+200.001" is $200).
// Round 8:
//   R26 the editor's defaults and their key come from one snapshot.
//   R27 same date, time and venue: the title tells them apart.
//   R28 an extension confirms the first night it showed; another one is refused.
//   R29 edit all's key covers what changes on each night: a payout undone since the count refuses it.
// Round 9:
//   R30 same date, start, venue and title: the end time tells them apart (label and end early's plan).
//   R31 the extension checks the confirmed first night on the very dates it adds (no reschedule between).
//   R32 edit all's key covers the changes asked for: other amounts or other people leaving are refused.
//   R33 edit all without the defaults' key is refused (a member's view has none: no fees saved as $0).
// Round 10:
//   R34 a change locks every night of the series before its plan check (a past night moved up can't slip in).
//   R35 a change needs its count's key; "no lineup" and "an empty lineup" are different plans.
//   R36 nights with no start time: the end time still tells them apart.
// Round 11:
//   R37 the asked-for lineup is hashed as JSON (a role can't fake another entry).
//   R38 the defaults key keeps a missing start apart from a missing end.
//   R39 end early's key keeps venue and title apart.
// Round 12:
//   R40 a night with no venue (named by its title) and one at that venue: the end time tells them apart.
//   R41 end early locks every night of the series before reading its plan.
//
// PGlite with the pieces of the live schema the RPCs touch (as
// gig_residency.pglite.mjs, plus payout_receipts, bands.pricing_currency and
// 216's bw_band_time_zone), then 250, 259, 260, 261's currency trigger and
// 263. Dates are relative to the band's today, so the suite doesn't age.
// Failing first: with /dev/null as the 263 file the checks FAIL.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node residency_audit_1217.pglite.mjs <repo> [263-file]
//   node residency_audit_1217.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/263_residency_audit_1217.sql`;
const M = (f) => readFileSync(`${REPO}/supabase/migrations/${f}`, 'utf8');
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
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, pricing_currency text DEFAULT 'EUR', time_zone text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, event_type varchar(50), status varchar(50),
  event_date date, date date, start_time time, end_time time, "time" time, venue text, venue_name text, venue_address text,
  venue_city varchar(100), fee numeric, price numeric, currency varchar(3) DEFAULT 'EUR', notes text, created_by uuid,
  quote_id uuid, payment_status varchar(20) DEFAULT 'pending', paid_on date);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, status varchar(20) DEFAULT 'pending', fee numeric(10,2), role varchar(50), responded_at timestamptz,
  decline_reason text, paid_at timestamptz, UNIQUE (event_id, user_id));
-- 221: a closed payout; the row goes with its lineup row.
CREATE TABLE public.payout_receipts (
  event_id uuid NOT NULL, user_id uuid NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), confirmed_by uuid, amount numeric(10,2),
  PRIMARY KEY (event_id, user_id), FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE);
REVOKE ALL ON public.payout_receipts FROM anon, authenticated;
-- 254: who sent a payout, and the member's "I haven't received this".
CREATE TABLE public.payout_notes (
  event_id uuid NOT NULL, user_id uuid NOT NULL, paid_by uuid, flagged_at timestamptz, flag_note text, flag_notified_at timestamptz,
  PRIMARY KEY (event_id, user_id), FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE);
REVOKE ALL ON public.payout_notes FROM anon, authenticated;
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text,
  data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, priority varchar(20) DEFAULT 'normal',
  primary_action varchar(50), secondary_action varchar(50), reference_id uuid, reference_type varchar(50),
  created_at timestamptz DEFAULT now());
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT (id, band_id, title, event_type, status, event_date, start_time, end_time, venue, venue_name, venue_address, venue_city, currency, notes, created_by)
  ON public.events TO authenticated;
GRANT INSERT, UPDATE ON public.events TO authenticated;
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
-- 216, as live: the band's zone, New York when it has none.
CREATE FUNCTION public.bw_band_time_zone(p_band_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT COALESCE((SELECT b.time_zone FROM bands b WHERE b.id = p_band_id AND b.time_zone IS NOT NULL), 'America/New_York') $f$;
CREATE FUNCTION public.bw_i18n_short_date(p_date date, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT to_char(p_date, 'DD/MM') $f$;
CREATE FUNCTION public.bw_i18n_amount(p_amount numeric, p_currency text, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$
  SELECT '$' || to_char(p_amount, 'FM999G990D00') $f$;
CREATE POLICY events_select ON public.events FOR SELECT TO authenticated
  USING (band_id IS NOT NULL AND bw_is_band_member(band_id));
CREATE POLICY events_insert ON public.events FOR INSERT TO authenticated WITH CHECK (bw_is_band_admin(band_id));
CREATE POLICY events_update ON public.events FOR UPDATE TO authenticated
  USING (bw_is_band_admin(band_id)) WITH CHECK (bw_is_band_admin(band_id));
CREATE POLICY event_members_select ON public.event_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM events e WHERE e.id = event_id AND bw_is_band_member(e.band_id)));

INSERT INTO profiles VALUES ('${ADA}', 'Ada Admin', 'en'), ('${MARTA}', 'Marta Keys', 'en'), ('${LEO}', 'Leo Drums', 'en'), ('${OTTO}', 'Otto Other', 'en');
INSERT INTO bands (id, name, pricing_currency) VALUES ('${BAND}', 'The Late Set', 'USD'), ('${OTHER_BAND}', 'Other', 'USD');
INSERT INTO band_members VALUES ('${BAND}', '${ADA}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true),
  ('${BAND}', '${LEO}', 'member', true), ('${OTHER_BAND}', '${OTTO}', 'admin', true);
`);

await db.exec(M('250_gig_residency.sql'));
await db.exec(M('259_band_today_former_members.sql'));
await db.exec(M('260_gig_series_requests.sql'));
{
  // 261's part 5 only (its other parts need tables this suite doesn't build).
  const src = M('261_audit_1217_logic.sql');
  const at = src.indexOf('CREATE OR REPLACE FUNCTION public.bw_trg_event_band_currency()');
  await db.exec(src.slice(at, src.indexOf("NOTIFY pgrst, 'reload schema';", at)));
}
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '263 runs'); } catch (e) { ok(false, `263 runs: ${e.message}`); }
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '263 runs twice'); } catch (e) { ok(false, `263 runs twice: ${e.message}`); }

const asRaw = async (uid, sql, params) => {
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
// Edit all as the app sends it (263 rev 9: the defaults' key is required): with
// a fresh key unless the test names one. asRaw sends exactly what it's given.
const as = async (uid, sql, params) => {
  if (/bw_update_gig_series\(/.test(sql) && params?.[1] && typeof params[1] === 'object' && !('defaults_key' in params[1])) {
    const k = await asRaw(uid, `SELECT bw_gig_series_defaults($1) ->> 'key' AS k`, [params[0]]);
    if (!k.error) params = [params[0], { ...params[1], defaults_key: k.rows[0]?.k }, ...params.slice(2)];
  }
  // rev 9: a change confirms its count (plan_key required): counted first, as the sheet does.
  if (/bw_update_gig_series\(\$1, \$2, true/.test(sql) && params?.[1] && typeof params[1] === 'object' && !('plan_key' in params[1])) {
    const d = await asRaw(uid, sql.replace('$2, true', '$2, false'), params);
    if (!d.error) params = [params[0], { ...params[1], plan_key: d.rows[0]?.r?.plan_key }, ...params.slice(2)];
  }
  return asRaw(uid, sql, params);
};
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const count = async (sql, params) => Number((await one(sql, params)).n);
const TODAY = (await one(`SELECT to_char((now() AT TIME ZONE 'America/New_York')::date, 'YYYY-MM-DD') d`)).d;
const day = (n) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const lineup = [
  { user_id: ADA, role: 'Vocals', fee: 300 },
  { user_id: MARTA, role: 'Keys', fee: 250 },
  { user_id: LEO, role: 'Drums', fee: 200 },
];
// Every day from 3 days ago to 4 days ahead: nights 0–2 past, 3 tonight, 4–7 ahead.
const everyDay = (title, extra = {}) => ({
  title, venue_name: 'Blue Note', weekdays: [0, 1, 2, 3, 4, 5, 6], start_time: '21:00', end_time: '23:30',
  start_date: day(-3), end_date: day(4), night_fee: 1000, currency: 'USD', ...extra,
});
const create = async (series, l = lineup) => {
  const r = await as(ADA, `SELECT bw_create_gig_series($1, $2, $3) AS r`, [BAND, series, l]);
  if (r.error) console.log('ERROR create', r.error);
  return r.rows[0]?.r ?? { event_ids: [] };
};
const row = (ev, u) => one(`SELECT * FROM event_members WHERE event_id = $1 AND user_id = $2`, [ev, u]);
const pay = async (ev, u) => {
  await db.query(`UPDATE event_members SET paid_at = now() WHERE event_id = $1 AND user_id = $2`, [ev, u]);
  await db.query(`INSERT INTO payout_receipts (event_id, user_id, confirmed_by, amount) SELECT event_id, user_id, user_id, fee FROM event_members WHERE event_id = $1 AND user_id = $2`, [ev, u]);
};
// End early as the app does it: the preview, then the confirmed nights.
const endEarly = async (uid, sid, last) => {
  const pv = await as(uid, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [sid, last]);
  if (pv.error) return pv;
  return as(uid, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [sid, last, pv.rows[0]?.r?.plan_key ?? '']);
};
const receipt = (ev, u) => count(`SELECT count(*) n FROM payout_receipts WHERE event_id = $1 AND user_id = $2`, [ev, u]);

// ── H1: the bulk edit never touches a settled night or row ─────────────────
{
  const A = await create(everyDay('H1 residency'));
  const ids = A.event_ids;
  ok(ids.length === 8, `H1: 8 nights, 3 past (${ids.length})`);
  await db.query(`UPDATE events SET status = 'completed' WHERE id = $1`, [ids[3]]); // tonight, played
  await pay(ids[3], LEO);
  await pay(ids[4], LEO); // tomorrow, paid in advance
  await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = $1`, [ids[5]]); // the venue paid
  const change = { night_fee: 1200, lineup: lineup.filter((l) => l.user_id !== LEO) };
  // A phone with a stale day (3 days ago) asks for the count.
  const dry = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [A.series_id, change, day(-3)])).rows[0]?.r;
  ok(dry?.nights === 4, `H1: the count has the 4 nights ahead, not the past ones nor tonight's completed one (${JSON.stringify(dry)})`);
  const keptDry = new Set(dry?.kept_event_ids ?? []);
  ok(keptDry.has(ids[4]) && keptDry.has(ids[5]) && keptDry.size === 2,
    `H1: the count says the paid-in-advance night and the venue-paid night are kept (${JSON.stringify(dry?.kept_event_ids)})`);
  const done = (await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [A.series_id, change, day(-3)])).rows[0]?.r;
  ok(done && JSON.stringify(done) === JSON.stringify(dry), `H1: the change does what the count said (${JSON.stringify(done)})`);
  ok(!!(await row(ids[3], LEO)) && await receipt(ids[3], LEO) === 1, "H1: tonight's completed night keeps Leo's paid row and its receipt");
  ok(!!(await row(ids[4], LEO)) && await receipt(ids[4], LEO) === 1, "H1: a night Leo was already paid for keeps his row and its receipt");
  ok(!(await row(ids[5], LEO)) && !(await row(ids[6], LEO)) && !(await row(ids[7], LEO)), 'H1: Leo is off the other nights ahead');
  ok(!!(await row(ids[0], LEO)) && !!(await row(ids[2], LEO)), 'H1: the past nights keep their lineup');
  const fee = async (i) => Number((await one(`SELECT fee FROM events WHERE id = $1`, [ids[i]])).fee);
  ok(await fee(5) === 1000 && await fee(4) === 1200 && await fee(7) === 1200 && await fee(2) === 1000 && await fee(3) === 1000,
    `H1: the new night fee on the nights ahead, not on the venue-paid one, tonight's completed one or the past (${[await fee(2), await fee(3), await fee(4), await fee(5), await fee(7)]})`);
  // A paid row never gets a new fee (it would drop its receipt).
  await pay(ids[6], MARTA);
  const marta275 = lineup.filter((l) => l.user_id !== LEO).map((l) => (l.user_id === MARTA ? { ...l, fee: 275 } : l));
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [A.series_id, { lineup: marta275 }, TODAY]);
  ok(!r.error && (r.rows[0]?.r?.kept_event_ids ?? []).includes(ids[6]), `H1: Marta's paid night is kept (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(Number((await row(ids[6], MARTA)).fee) === 250 && await receipt(ids[6], MARTA) === 1 && Number((await row(ids[7], MARTA)).fee) === 275,
    "H1: Marta's paid row keeps its fee and receipt; her other nights take the new fee");
}

// ── H2 + M3: end early, and who is told ─────────────────────────────────────
{
  const B = await create(everyDay('H2 residency'));
  const ids = B.event_ids;
  await pay(ids[6], MARTA);
  await db.query(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
  await db.query(`DELETE FROM notifications`);
  // M3: a new time: Leo left the band, still on the nights' lineup.
  let r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [B.series_id, { start_time: '20:00', end_time: '23:30' }, TODAY]);
  ok(!r.error && await count(`SELECT count(*) n FROM notifications WHERE user_id = $1`, [MARTA]) === 1,
    `M3: Marta is told the new time (${r.error ?? 'ok'})`);
  ok(await count(`SELECT count(*) n FROM notifications WHERE user_id = $1`, [LEO]) === 0, 'M3: the former member is not told the new time');
  await db.query(`DELETE FROM notifications`);
  // H2: the picker of an old build sent the first night, 3 days ago.
  r = await endEarly(ADA, B.series_id, day(-3));
  ok(!r.error && r.rows[0]?.r?.cancelled === 3, `H2: only 3 nights ahead are cancelled (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  const status = async (i) => (await one(`SELECT status FROM events WHERE id = $1`, [ids[i]])).status;
  ok((await status(0)) === 'confirmed' && (await status(1)) === 'confirmed' && (await status(2)) === 'confirmed' && (await status(3)) === 'confirmed',
    'H2: the past nights and tonight are never cancelled');
  ok((await status(6)) === 'confirmed', 'H2: a night with a payout is not cancelled');
  ok((await status(4)) === 'cancelled' && (await status(5)) === 'cancelled' && (await status(7)) === 'cancelled', 'H2: the other nights ahead are');
  const notes = (await db.query(`SELECT user_id, body FROM notifications WHERE data ->> 'kind' = 'residency_end'`)).rows;
  ok(notes.length === 1 && notes[0].user_id === MARTA, `M3: the end notice goes to Marta only, not to the former member (${notes.length})`);
  await db.query(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [BAND, LEO]);
}

// ── H3: a night's series is its band's ──────────────────────────────────────
{
  const C = await create(everyDay('H3 residency', { start_date: day(10), end_date: day(11) }));
  const other = (await one(`INSERT INTO events (band_id, title, event_type, status, event_date) VALUES ($1, 'Otto gig', 'gig', 'confirmed', $2) RETURNING id`,
    [OTHER_BAND, day(40)])).id;
  const plain = (await one(`INSERT INTO events (band_id, title, event_type, status, event_date) VALUES ($1, 'Plain gig', 'gig', 'confirmed', $2) RETURNING id`,
    [BAND, day(40)])).id;
  let r = await as(OTTO, `UPDATE events SET series_id = $1 WHERE id = $2`, [C.series_id, other]);
  ok(!!r.error, `H3: another band's admin can't put their gig in this residency (${r.error ?? 'updated'})`);
  r = await as(OTTO, `INSERT INTO events (band_id, title, event_type, status, event_date, series_id) VALUES ($1, 'x', 'gig', 'confirmed', $2, $3)`,
    [OTHER_BAND, day(41), C.series_id]);
  ok(!!r.error, `H3: …nor insert one into it (${r.error ?? 'inserted'})`);
  r = await as(ADA, `UPDATE events SET series_id = $1 WHERE id = $2`, [C.series_id, plain]);
  ok(!!r.error, `H3: an admin can't name a night's series by hand either: only the residency functions do (${r.error ?? 'updated'})`);
  const owner = await db.query(`UPDATE events SET series_id = $1 WHERE id = $2`, [C.series_id, other]).then(() => 'updated', (e) => e.message);
  ok(/residency_series_band/.test(owner), `H3: a series of another band is refused for anyone (${owner})`);
  const moved = await db.query(`UPDATE events SET band_id = $1 WHERE id = $2`, [OTHER_BAND, C.event_ids[0]]).then(() => 'updated', (e) => e.message);
  ok(/residency_series_band/.test(moved), `H3: a night can't move to another band with its series (${moved})`);
  r = await as(ADA, `UPDATE events SET title = 'Renamed night' WHERE id = $1`, [C.event_ids[0]]);
  ok(!r.error && r.n === 1, `H3: editing a night otherwise still works (${r.error ?? r.n})`);
  r = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 1) AS r`, [C.series_id]);
  ok(!r.error && r.rows[0]?.r?.nights === 1, `H3: the residency functions still add nights (${r.error ?? 'ok'})`);
}

// ── H9: a currency named is kept ────────────────────────────────────────────
{
  const cur = async (cols, vals, params = []) => (await one(`INSERT INTO events (${cols}) VALUES (${vals}) RETURNING currency`, params)).currency;
  ok((await cur('band_id, title, currency', `'${BAND}', 'Euro gig', 'EUR'`)) === 'EUR', 'H9: EUR named on purpose on a USD band is kept');
  ok((await cur('band_id, title', `'${BAND}', 'No currency'`)) === 'USD', "H9: a currency left out takes the band's");
  ok((await cur('created_by, title', `'${ADA}', 'Personal gig'`)) === 'EUR', 'H9: a personal event with none: EUR, as the old default');
  {
    const D = await create(everyDay('Euro residency', { start_date: day(20), end_date: day(21), currency: 'EUR' }));
    ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND currency = 'EUR'`, [D.series_id]) === 2,
      "H9: a EUR residency's nights stay in EUR on a USD band");
    const x = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2) AS r`, [D.series_id]);
    const ext = x.rows[0]?.r?.event_ids ?? [];
    ok(ext.length === 2 && await count(`SELECT count(*) n FROM events WHERE id = ANY ($1) AND currency = 'EUR'`, [ext]) === 2,
      `H9: …and its extension too (${x.error ?? ext.length})`);
  }
  const def = (await one(`SELECT column_default d FROM information_schema.columns WHERE table_name = 'events' AND column_name = 'currency'`)).d;
  ok(def === null, `H9: events.currency has no default, so a missing one is told apart (${def})`);
}

// ── H10: one invite's answer, only its nights ───────────────────────────────
{
  const duo = lineup.filter((l) => l.user_id !== LEO);
  const E = await create(everyDay('H10 residency', { start_date: day(30), end_date: day(33) }), duo);
  const first = E.event_ids;
  const x = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 2) AS r`, [E.series_id]);
  const more = x.rows[0]?.r?.event_ids ?? [];
  ok(first.length === 4 && more.length === 2, `H10: 4 nights, then 2 more (${first.length}, ${more.length})`);
  const st = (ids, s) => count(`SELECT count(*) n FROM event_members WHERE user_id = $1 AND event_id = ANY ($2) AND status = $3`, [MARTA, ids, s]);
  // Marta declines the "2 more nights" invite.
  let r = await as(MARTA, `SELECT bw_answer_gig_series_invite($1, $2, $3, $4) AS r`, [E.series_id, more, more, TODAY]);
  ok(!r.error && await st(more, 'declined') === 2, `H10: the 2 new nights are declined (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(await st(first, 'pending') === 4, 'H10: the 4 nights of the first invite are still waiting for her answer, not confirmed');
  // Then accepts the first invite.
  await db.query(`DELETE FROM notifications`);
  r = await as(MARTA, `SELECT bw_answer_gig_series_invite($1, $2, $3, $4) AS r`, [E.series_id, first, [], TODAY]);
  ok(!r.error && await st(first, 'confirmed') === 4 && await st(more, 'declined') === 2,
    `H10: accepting the first invite confirms its 4 nights and leaves the others as answered (${r.error ?? 'ok'})`);
  const told = (await db.query(`SELECT title, body FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'residency_answer'`, [ADA])).rows;
  ok(told.length === 1 && /in the invite/.test(told[0].body) && !/every night/.test(told[0].body) && /in for 4 of 4/.test(told[0].title),
    `R5: the admin hears Marta is in for the invite's 4 nights, not "every night" (${JSON.stringify(told)})`);
  // R6: an extension cancelled before Marta answers its invite.
  const y = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 1) AS r`, [E.series_id]);
  const gone = y.rows[0]?.r?.event_ids ?? [];
  await db.query(`UPDATE events SET status = 'cancelled' WHERE id = ANY ($1)`, [gone]);
  await db.query(`DELETE FROM notifications`);
  r = await as(MARTA, `SELECT bw_answer_gig_series_invite($1, $2, $3, $4) AS r`, [E.series_id, gone, gone, TODAY]);
  ok(gone.length === 1 && /residency_invite_gone/.test(r.error ?? ''), `R6: an invite whose nights are cancelled is refused (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(await count(`SELECT count(*) n FROM notifications`) === 0, 'R6: …and nobody is told "in for 0 of 0"');
  r = await as(MARTA, `SELECT bw_answer_gig_series_invite($1, $2, $3, $4) AS r`, [E.series_id, [], [], TODAY]);
  ok(/residency_invite/.test(r.error ?? ''), `H10: an invite answer names its nights (${r.error ?? 'answered'})`);
  r = await as(OTTO, `SELECT bw_answer_gig_series_invite($1, $2, $3, $4) AS r`, [E.series_id, first, [], TODAY]);
  ok(!!r.error, `H10: an outsider can't answer (${r.error ?? 'answered'})`);
  r = await as(MARTA, `SELECT bw_answer_gig_series($1, $2, $3) AS r`, [E.series_id, [], TODAY]);
  ok(!r.error && r.rows[0]?.r?.nights === 6, `H10: the whole-series answer of the gig page still covers every night (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  const g = (await db.query(`SELECT
      has_function_privilege('authenticated', 'public.bw_answer_gig_series_invite(uuid, uuid[], uuid[], date)', 'EXECUTE') a,
      has_function_privilege('anon', 'public.bw_answer_gig_series_invite(uuid, uuid[], uuid[], date)', 'EXECUTE') b,
      has_function_privilege('authenticated', 'public.bw_series_answer(uuid, uuid[], uuid[], date)', 'EXECUTE') c`).catch(() => ({ rows: [] }))).rows[0];
  ok(g && g.a && !g.b && !g.c, `H10: signed-in users call the invite answer; anon can't; the shared body is private (${JSON.stringify(g ?? null)})`);
}

// ── R1: a flagged payout is settled ────────────────────────────────────────
{
  const F = await create(everyDay('R1 residency'));
  const ids = F.event_ids;
  // Tonight: Marta says her payout hasn't arrived (254's flag; no paid_at, no receipt).
  await db.query(`INSERT INTO payout_notes (event_id, user_id, flagged_at, flag_note) VALUES ($1, $2, now(), 'not yet')`, [ids[3], MARTA]);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [F.series_id, { lineup: lineup.filter((l) => l.user_id !== MARTA) }, TODAY]);
  ok(!r.error && (r.rows[0]?.r?.kept_event_ids ?? []).includes(ids[3]), `R1: tonight's night, with Marta's flag, is kept (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(!!(await row(ids[3], MARTA)) && await count(`SELECT count(*) n FROM payout_notes WHERE event_id = $1 AND user_id = $2 AND flagged_at IS NOT NULL`, [ids[3], MARTA]) === 1,
    "R1: Marta's row and her flag stay");
  ok(!(await row(ids[4], MARTA)), 'R1: she is off the other nights ahead');
}

// ── R2: settled is decided on locked rows ───────────────────────────────────
// PGlite has one connection, so the race itself can't run here: the bodies
// must lock the nights and their lineup rows (by id) before deciding.
{
  for (const fn of ['bw_update_gig_series(uuid, jsonb, boolean, date)', 'bw_end_gig_series(uuid, date, text)']) {
    const def = (await one(`SELECT pg_get_functiondef(to_regprocedure($1)) d`, [`public.${fn}`]))?.d ?? '';
    const series = def.search(/FROM gig_series WHERE id = p_series_id FOR UPDATE/);
    const nights = def.search(/ORDER BY e\.id FOR UPDATE;/);
    const rows = def.search(/ORDER BY em\.event_id, em\.user_id FOR UPDATE OF em;/);
    const notes = def.search(/ORDER BY pn\.event_id, pn\.user_id FOR UPDATE OF pn;/);
    const decide = def.search(/bw_series_member_settled|bw_series_end_plan\(s\.id/);
    ok(series > 0 && nights > series && rows > nights && decide > rows,
      `R2: ${fn.split('(')[0]} locks the series, then its nights, then their lineup rows, before deciding what is settled`);
    ok(notes > rows && decide > notes, `R7: ${fn.split('(')[0]} also locks the payout notes before deciding`);
  }
}

// ── R4: end early keeps a paid night after the last one, and says so ───────
{
  const G = await create(everyDay('R4 residency', { start_date: day(0), end_date: day(5) }));
  const ids = G.event_ids;
  await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = $1`, [ids[2]]); // prepaid by the venue
  const pre = await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [G.series_id, day(0)]);
  const pv = pre.rows[0]?.r;
  ok(!pre.error && pv?.cancelled === 4 && JSON.stringify(pv?.kept_dates) === JSON.stringify([day(2)]),
    `R4: the preview counts 4 nights cancelled and the paid one kept (${pre.error ?? JSON.stringify(pv)})`);
  ok(!!(await as(MARTA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [G.series_id, day(0)])).error, 'R4: the preview is for admins only');
  await db.query(`DELETE FROM notifications`);
  const r = await as(ADA, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [G.series_id, day(0), pv?.plan_key ?? '']);
  ok(!r.error && r.rows[0]?.r?.cancelled === pv?.cancelled, `R4: end early does what the preview said (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok((await one(`SELECT status FROM events WHERE id = $1`, [ids[2]])).status === 'confirmed', 'R4: the paid night stays on');
  const end = (await one(`SELECT to_char(end_date, 'YYYY-MM-DD') d FROM gig_series WHERE id = $1`, [G.series_id])).d;
  ok(end === day(2), `R4: the series ends on its latest night still on (${end})`);
  const kept = (await one(`SELECT bw_series_date($1::date, 'en') d`, [day(2)])).d;
  const note = (await db.query(`SELECT body FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'residency_end'`, [MARTA])).rows[0]?.body ?? '';
  ok(note.includes(kept) && /These nights stay on/.test(note) && !/The last night is/.test(note),
    `R4: the notice names the night still on (${note})`);
  ok(!/paid/i.test(note), `R9: …without saying it's paid (the venue's payment is for admins only) (${note})`);
}

// ── R8 + R11: end early cancels what was confirmed; the end is the latest night on ──
{
  const H = await create(everyDay('R8 residency', { start_date: day(0), end_date: day(5) }));
  const ids = H.event_ids;
  await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = $1`, [ids[2]]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [H.series_id, day(0)])).rows[0]?.r;
  ok(pv?.cancelled === 4 && typeof pv?.plan_key === 'string' && pv.plan_key.length > 0,
    `R8: the preview counts the 4 nights it would cancel and gives the plan to confirm (${JSON.stringify(pv)})`);
  // Another admin undoes the venue's payment before the first one confirms.
  await db.query(`UPDATE events SET payment_status = 'pending' WHERE id = $1`, [ids[2]]);
  let r = await as(ADA, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [H.series_id, day(0), pv?.plan_key ?? '']);
  ok(/residency_plan_changed/.test(r.error ?? ''), `R8: the plan changed: nothing is cancelled, the sheet asks again (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND status = 'cancelled'`, [H.series_id]) === 0, 'R8: …no night was cancelled');
  r = await as(ADA, `SELECT bw_end_gig_series($1, $2) AS r`, [H.series_id, day(0)]);
  ok(!!r.error, `R8: the two-argument end early is gone (${r.error ?? 'ran'})`);
  // R11: the paid night moved after the series' end.
  await db.query(`UPDATE events SET payment_status = 'paid', event_date = $2, date = $2 WHERE id = $1`, [ids[2], day(8)]);
  r = await endEarly(ADA, H.series_id, day(0));
  const end = (await one(`SELECT to_char(end_date, 'YYYY-MM-DD') d FROM gig_series WHERE id = $1`, [H.series_id])).d;
  ok(!r.error && end === day(8), `R11: the series ends on its latest night still on, moved past the old end (${r.error ?? end})`);
}

// ── R13: a night moved meanwhile changes the plan, even with the same ids ───
{
  const K = await create(everyDay('R13 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = K.event_ids; // a: day 1, cancellable; b: day 2, paid by the venue
  await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = $1`, [b]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [K.series_id, day(0)])).rows[0]?.r;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([day(2)]), `R13: the preview keeps day 2 (${JSON.stringify(pv)})`);
  // Another admin swaps the two nights' dates.
  await db.query(`UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [a, day(2)]);
  await db.query(`UPDATE events SET event_date = $2, date = $2 WHERE id = $1`, [b, day(1)]);
  const r = await as(ADA, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [K.series_id, day(0), pv?.plan_key ?? '']);
  ok(/residency_plan_changed/.test(r.error ?? ''), `R13: the dates changed: the sheet asks again (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(await count(`SELECT count(*) n FROM events WHERE series_id = $1 AND status = 'cancelled'`, [K.series_id]) === 0, 'R13: …and nothing is cancelled');
}

// ── R14: edit all applies the plan it showed, or nothing ────────────────────
{
  const L = await create(everyDay('R14 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = L.event_ids;
  await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = ANY ($1)`, [[a, b]]);
  const change = { night_fee: 850 };
  const dry = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [L.series_id, change, TODAY])).rows[0]?.r;
  ok(dry?.changed === 0 && dry?.kept === 2 && typeof dry?.plan_key === 'string', `R14: both venue-paid nights are kept (${JSON.stringify(dry)})`);
  // Another admin undoes one payment before the first one saves.
  await db.query(`UPDATE events SET payment_status = 'pending' WHERE id = $1`, [a]);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [L.series_id, { ...change, plan_key: dry?.plan_key }, TODAY]);
  ok(/residency_plan_changed/.test(r.error ?? ''), `R14: the plan changed: nothing is saved, the sheet asks again (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  ok(Number((await one(`SELECT fee FROM events WHERE id = $1`, [a])).fee) === 1000, 'R14: …the night keeps its fee');
  const again = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [L.series_id, change, TODAY])).rows[0]?.r;
  const ok2 = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [L.series_id, { ...change, plan_key: again?.plan_key }, TODAY]);
  ok(!ok2.error && ok2.rows[0]?.r?.changed === 1, `R14: confirmed again, the change applies (${ok2.error ?? JSON.stringify(ok2.rows[0]?.r)})`);
}

// ── R15: the fee notice counts only the rows whose fee changed ──────────────
{
  const N = await create(everyDay('R15 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = N.event_ids;
  await db.query(`UPDATE event_members SET fee = 400 WHERE event_id = $1 AND user_id = $2`, [a, LEO]); // negotiated on its own
  await pay(b, LEO); // paid at 200
  await db.query(`DELETE FROM notifications`);
  const l400 = lineup.map((l) => (l.user_id === LEO ? { ...l, fee: 400 } : l));
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [N.series_id, { lineup: l400 }, TODAY]);
  const notes = await count(`SELECT count(*) n FROM notifications WHERE user_id = $1 AND type = 'fee_changed'`, [LEO]);
  ok(!r.error && r.rows[0]?.r?.changed === 0 && notes === 0, `R15: no night's fee changed, so no "Your fee changed" (${r.error ?? `${JSON.stringify(r.rows[0]?.r)}, ${notes} notice(s)`})`);
}

// ── R10: "off the lineup" names the nights, and those still played ──────────
{
  const I = await create(everyDay('R10 residency', { start_date: day(0), end_date: day(3) }));
  const ids = I.event_ids;
  await pay(ids[0], LEO); // tonight, paid in advance: he still plays it
  await db.query(`DELETE FROM notifications`);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [I.series_id, { lineup: lineup.filter((l) => l.user_id !== LEO) }, TODAY]);
  const body = (await db.query(`SELECT body FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'residency_off'`, [LEO])).rows[0]?.body ?? '';
  const d = async (n) => (await one(`SELECT bw_series_date($1::date, 'en') d`, [day(n)])).d;
  ok(!r.error && body.includes(await d(1)) && body.includes(await d(3)) && new RegExp(`You still play ${await d(0)}`).test(body),
    `R10: Leo is told the nights he's off and the one he still plays (${r.error ?? body})`);
}

// ── R12: a new lineup for later nights, every night kept ────────────────────
{
  const J = await create(everyDay('R12 residency', { start_date: day(1), end_date: day(2) }));
  for (const ev of J.event_ids) await pay(ev, LEO);
  const change = { lineup: lineup.filter((l) => l.user_id !== LEO) };
  const dry = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [J.series_id, change, TODAY])).rows[0]?.r;
  ok(dry?.changed === 0 && dry?.kept === 2, `R12: no night changes, both are kept (${JSON.stringify(dry)})`);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [J.series_id, change, TODAY]);
  ok(!r.error && await count(`SELECT count(*) n FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [J.series_id, LEO]) === 0,
    `R12: the new lineup is saved for later nights (${r.error ?? 'ok'})`);
  await db.query(`DELETE FROM notifications`);
  const x = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 1) AS r`, [J.series_id]);
  const added = x.rows[0]?.r?.event_ids ?? [];
  ok(added.length === 1 && !(await row(added[0], LEO)) && await count(`SELECT count(*) n FROM notifications WHERE user_id = $1`, [LEO]) === 0,
    `R12: an extension then leaves Leo out and doesn't invite him (${x.error ?? added.length})`);
}

// ── R16: edit all's plan covers the series' defaults ────────────────────────
{
  const P = await create(everyDay('R16 residency', { start_date: day(1), end_date: day(2) }));
  for (const ev of P.event_ids) { await pay(ev, LEO); await pay(ev, MARTA); }
  const noLeo = { lineup: lineup.filter((l) => l.user_id !== LEO) };
  const a = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [P.series_id, noLeo, TODAY])).rows[0]?.r;
  ok(a?.changed === 0, `R16: admin A's count: no night changes (${JSON.stringify(a)})`);
  // Admin B saves Marta's new default fee meanwhile.
  const marta500 = { lineup: lineup.map((l) => (l.user_id === MARTA ? { ...l, fee: 500 } : l)) };
  const b = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [P.series_id, marta500, TODAY])).rows[0]?.r;
  const rb = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [P.series_id, { ...marta500, plan_key: b?.plan_key }, TODAY]);
  ok(!rb.error, `R16: admin B's fee is saved (${rb.error ?? 'ok'})`);
  const ra = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [P.series_id, { ...noLeo, plan_key: a?.plan_key }, TODAY]);
  const fee = Number((await one(`SELECT fee FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [P.series_id, MARTA])).fee);
  ok(/residency_plan_changed/.test(ra.error ?? '') && fee === 500, `R16: A's stale save is refused, Marta keeps $500 (${ra.error ?? 'saved'}, ${fee})`);
}

// ── R17: an invite's answer counts from the band's today ───────────────────
{
  const Q = await create(everyDay('R17 residency', { start_date: day(0), end_date: day(0) }));
  const r = await as(LEO, `SELECT bw_answer_gig_series_invite($1, $2, $3, $4) AS r`, [Q.series_id, Q.event_ids, [], day(1)]);
  ok(!r.error && r.rows[0]?.r?.in === 1, `R17: a phone already on tomorrow still answers tonight's night (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
}

// ── R19: two nights on one date ─────────────────────────────────────────────
{
  const S = await create(everyDay('R19 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = S.event_ids;
  // b moves onto a's date, earlier, and the venue paid it.
  await db.query(`UPDATE events SET event_date = $2, date = $2, start_time = '18:00', payment_status = 'paid' WHERE id = $1`, [b, day(1)]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [S.series_id, day(0)])).rows[0]?.r;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([`${day(1)} 18:00`]), `R19: the kept night is named with its time (${JSON.stringify(pv)})`);
  await db.query(`UPDATE events SET start_time = '19:00' WHERE id = $1`, [b]);
  let r = await as(ADA, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [S.series_id, day(0), pv?.plan_key ?? '']);
  ok(/residency_plan_changed/.test(r.error ?? ''), `R19: its time changed meanwhile: the sheet asks again (${r.error ?? 'ran'})`);
  await db.query(`DELETE FROM notifications`);
  r = await endEarly(ADA, S.series_id, day(0));
  const body = (await db.query(`SELECT body FROM notifications WHERE data ->> 'kind' = 'residency_end' LIMIT 1`)).rows[0]?.body ?? '';
  ok(!r.error && /19:00/.test(body), `R19: the notice names the night kept with its time (${r.error ?? body})`);
}

// ── R20: fees to the cent ───────────────────────────────────────────────────
{
  const T = await create(everyDay('R20 residency', { start_date: day(1), end_date: day(2) }));
  await db.query(`DELETE FROM notifications`);
  const odd = { lineup: lineup.map((l) => (l.user_id === LEO ? { ...l, fee: 200.001 } : l)) };
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [T.series_id, odd, TODAY]);
  const notes = await count(`SELECT count(*) n FROM notifications WHERE user_id = $1 AND type = 'fee_changed'`, [LEO]);
  ok(!r.error && r.rows[0]?.r?.changed === 0 && notes === 0, `R20: $200.001 is $200: no change, no notice (${r.error ?? `${JSON.stringify(r.rows[0]?.r)}, ${notes}`})`);
}

// ── R18: an extension starts from the band's today ──────────────────────────
{
  // A zone whose date is never the database's (UTC) date right now.
  const utcHour = Number((await one(`SELECT extract(hour FROM now() AT TIME ZONE 'UTC') h`)).h);
  await db.query(`UPDATE bands SET time_zone = $2 WHERE id = $1`, [BAND, utcHour < 12 ? 'Etc/GMT+12' : 'Etc/GMT-14']);
  const bandDay = (await one(`SELECT to_char(bw_series_band_today($1), 'YYYY-MM-DD') d`, [BAND])).d;
  const U = await create(everyDay('R18 residency', { start_date: day(-12), end_date: day(-10) }));
  const x = await as(ADA, `SELECT bw_extend_gig_series($1, NULL, 1) AS r`, [U.series_id]);
  const first = (await one(`SELECT to_char(event_date, 'YYYY-MM-DD') d FROM events WHERE id = $1`, [x.rows[0]?.r?.event_ids?.[0]]))?.d;
  ok(!x.error && first === bandDay, `R18: the first new night is the band's today (${x.error ?? `${first} vs ${bandDay}`})`);
  await db.query(`UPDATE bands SET time_zone = NULL WHERE id = $1`, [BAND]);
}

// ── R21: a lineup that isn't a list is refused (not read as "nobody") ──────
{
  const V = await create(everyDay('R21 residency', { start_date: day(1), end_date: day(2) }));
  const before = await count(`SELECT count(*) n FROM event_members WHERE event_id = ANY ($1)`, [V.event_ids]);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [V.series_id, { lineup: null }, TODAY]);
  const after = await count(`SELECT count(*) n FROM event_members WHERE event_id = ANY ($1)`, [V.event_ids]);
  const members = await count(`SELECT count(*) n FROM gig_series_members WHERE series_id = $1`, [V.series_id]);
  ok(/residency_lineup/.test(r.error ?? '') && after === before && members === 3, `R21: {"lineup": null} is refused, nobody removed (${r.error ?? 'ran'}, ${before} → ${after}, ${members})`);
}

// ── R22: edit all carries the defaults it was opened with ───────────────────
{
  const W = await create(everyDay('R22 residency', { start_date: day(1), end_date: day(2) }));
  for (const ev of W.event_ids) { await pay(ev, LEO); await pay(ev, MARTA); }
  const k = await as(ADA, `SELECT bw_gig_series_defaults($1) ->> 'key' AS r`, [W.series_id]);
  ok(!k.error && typeof k.rows[0]?.r === 'string', `R22: the editor gets the defaults' key at load (${k.error ?? k.rows[0]?.r})`);
  ok(!!(await as(MARTA, `SELECT bw_gig_series_defaults($1) AS r`, [W.series_id])).error, 'R22: …admins only');
  // Admin B saves Marta's new fee before A even counts.
  const marta500 = { lineup: lineup.map((l) => (l.user_id === MARTA ? { ...l, fee: 500 } : l)) };
  await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [W.series_id, marta500, TODAY]);
  const noLeo = { lineup: lineup.filter((l) => l.user_id !== LEO), defaults_key: k.rows[0]?.r };
  const dry = await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [W.series_id, noLeo, TODAY]);
  const ap = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [W.series_id, noLeo, TODAY]);
  const fee = Number((await one(`SELECT fee FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [W.series_id, MARTA])).fee);
  ok(/residency_plan_changed/.test(dry.error ?? '') && /residency_plan_changed/.test(ap.error ?? '') && fee === 500,
    `R22: the stale form is refused at the count and at the save, Marta keeps $500 (${dry.error ?? 'counted'}, ${ap.error ?? 'saved'}, ${fee})`);
}

// ── R23: "off the lineup" with two bookings on one date ─────────────────────
{
  const X = await create(everyDay('R23 residency', { start_date: day(1), end_date: day(3) }));
  const [a, b] = X.event_ids;
  await db.query(`UPDATE events SET event_date = $2, date = $2, start_time = '18:00' WHERE id = $1`, [b, day(1)]);
  await pay(b, LEO); // he still plays the 18:00 one
  await db.query(`DELETE FROM notifications`);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [X.series_id, { lineup: lineup.filter((l) => l.user_id !== LEO) }, TODAY]);
  const body = (await db.query(`SELECT body FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'residency_off'`, [LEO])).rows[0]?.body ?? '';
  ok(!r.error && /21:00/.test(body) && /18:00/.test(body) && body.indexOf('21:00') < body.indexOf('You still play') && body.indexOf('18:00') > body.indexOf('You still play'),
    `R23: the night he's off (21:00) and the one he still plays (18:00) are told apart (${r.error ?? body})`);
}

// ── R24: same date and time: the venue tells them apart ─────────────────────
{
  const Y = await create(everyDay('R24 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = Y.event_ids;
  await db.query(`UPDATE events SET event_date = $2, date = $2, venue_name = 'Village Vanguard', payment_status = 'paid' WHERE id = $1`, [b, day(1)]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [Y.series_id, day(0)])).rows[0]?.r;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([`${day(1)} 21:00 · Village Vanguard`]), `R24: the kept night is named with its venue (${JSON.stringify(pv?.kept_dates)})`);
  await db.query(`UPDATE events SET venue_name = 'Blue Note' WHERE id = $1`, [b]);
  await db.query(`UPDATE events SET venue_name = 'Village Vanguard' WHERE id = $1`, [a]);
  const r = await as(ADA, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [Y.series_id, day(0), pv?.plan_key ?? '']);
  ok(/residency_plan_changed/.test(r.error ?? ''), `R24: the venues swapped meanwhile: the sheet asks again (${r.error ?? 'ran'})`);
}

// ── R25: any numeric form of a fee, to the cent ─────────────────────────────
{
  const Z = await create(everyDay('R25 residency', { start_date: day(1), end_date: day(2) }));
  await db.query(`DELETE FROM notifications`);
  for (const form of ['+200.001', ' 200.004 ', '2.00001e2']) {
    const odd = { lineup: lineup.map((l) => (l.user_id === LEO ? { ...l, fee: form } : l)) };
    const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [Z.series_id, odd, TODAY]);
    ok(!r.error && r.rows[0]?.r?.changed === 0, `R25: "${form}" is $200: no change (${r.error ?? JSON.stringify(r.rows[0]?.r)})`);
  }
  const notes = await count(`SELECT count(*) n FROM notifications WHERE user_id = $1 AND type = 'fee_changed'`, [LEO]);
  ok(notes === 0, `R25: …and no "Your fee changed" (${notes})`);
}

// ── R26: the editor's defaults and their key, one snapshot ──────────────────
{
  const V = await create(everyDay('R26 residency', { start_date: day(1), end_date: day(2) }));
  const d0 = (await as(ADA, `SELECT bw_gig_series_defaults($1) AS r`, [V.series_id])).rows[0]?.r;
  const marta = (d) => Number(d?.members?.find((m) => m.user_id === MARTA)?.fee);
  ok(marta(d0) === 250 && Number(d0?.night_fee) === 1000 && String(d0?.start_time).startsWith('21:00'),
    `R26: the defaults the editor shows (${JSON.stringify(d0)})`);
  // Admin B saves Marta's new fee: the snapshot shows it, with a key that saves.
  await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [V.series_id, { lineup: lineup.map((l) => (l.user_id === MARTA ? { ...l, fee: 500 } : l)) }, TODAY]);
  const d1 = (await as(ADA, `SELECT bw_gig_series_defaults($1) AS r`, [V.series_id])).rows[0]?.r;
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [V.series_id, { night_fee: 900, defaults_key: d1?.key }, TODAY]);
  ok(marta(d1) === 500 && d1?.key !== d0?.key && !r.error, `R26: a new snapshot, its key accepted (${marta(d1)}, ${r.error ?? 'ok'})`);
}

// ── R27: same date, time and venue: the title tells them apart ──────────────
{
  const T = await create(everyDay('R27 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = T.event_ids;
  await db.query(`UPDATE events SET title = 'Main Stage' WHERE id = $1`, [a]);
  await db.query(`UPDATE events SET event_date = $2, date = $2, title = 'Side Stage', payment_status = 'paid' WHERE id = $1`, [b, day(1)]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [T.series_id, day(0)])).rows[0]?.r;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([`${day(1)} 21:00 · Blue Note · Side Stage`]),
    `R27: the kept night is named with its venue and title (${JSON.stringify(pv?.kept_dates)})`);
}

// ── R28: an extension confirms the first night it showed ────────────────────
{
  const X = await create(everyDay('R28 residency', { start_date: day(1), end_date: day(2) }));
  const before = await count(`SELECT count(*) n FROM events WHERE series_id = $1`, [X.series_id]);
  const stale = await as(ADA, `SELECT bw_extend_gig_series_from($1, $2, NULL, 1) AS r`, [X.series_id, day(2)]);
  const after = await count(`SELECT count(*) n FROM events WHERE series_id = $1`, [X.series_id]);
  ok(/residency_plan_changed/.test(stale.error ?? '') && after === before, `R28: a first night that isn't the server's is refused, nothing added (${stale.error ?? 'added'}, ${after - before})`);
  const REQ = '00000000-0000-4000-8000-0000000002a8';
  const good = await as(ADA, `SELECT bw_extend_gig_series_from($1, $2, NULL, 1, $3) AS r`, [X.series_id, day(3), REQ]);
  ok(!good.error && good.rows[0]?.r?.last === day(3), `R28: the first night shown is added (${good.error ?? JSON.stringify(good.rows[0]?.r)})`);
  // A retry of that request (its answer lost) returns what it added, though the first night moved on.
  const again = await as(ADA, `SELECT bw_extend_gig_series_from($1, $2, NULL, 1, $3) AS r`, [X.series_id, day(3), REQ]);
  ok(!again.error && again.rows[0]?.r?.last === day(3), `R28: …a retry returns it, adds nothing (${again.error ?? JSON.stringify(again.rows[0]?.r)})`);
  ok(!!(await as(MARTA, `SELECT bw_extend_gig_series_from($1, $2, NULL, 1) AS r`, [X.series_id, day(4)])).error, 'R28: …admins only');
}

// ── R29: a payout undone after the count changes what edit all does ─────────
{
  const Y = await create(everyDay('R29 residency', { start_date: day(1), end_date: day(2) }));
  const [a] = Y.event_ids;
  await db.query(`UPDATE events SET fee = 1234 WHERE id = $1`, [a]); // its own venue fee: kept either way
  await pay(a, LEO);
  const change = { night_fee: 900, lineup: lineup.filter((l) => l.user_id !== LEO).map((l) => (l.user_id === MARTA ? { ...l, fee: 300 } : l)) };
  const pv = (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [Y.series_id, change, TODAY])).rows[0]?.r;
  // Leo's payout is undone: now he'd leave night a too.
  await db.query(`UPDATE event_members SET paid_at = NULL WHERE event_id = $1 AND user_id = $2`, [a, LEO]);
  await db.query(`DELETE FROM payout_receipts WHERE event_id = $1 AND user_id = $2`, [a, LEO]);
  const r = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [Y.series_id, { ...change, plan_key: pv?.plan_key }, TODAY]);
  const leo = await count(`SELECT count(*) n FROM event_members WHERE event_id = $1 AND user_id = $2`, [a, LEO]);
  ok(/residency_plan_changed/.test(r.error ?? '') && leo === 1, `R29: refused, Leo stays on that night (${r.error ?? 'saved'}, ${leo})`);
}

// ── R30: same date, start, venue and title: the end time ────────────────────
{
  const Q = await create(everyDay('R30 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = Q.event_ids;
  await db.query(`UPDATE events SET event_date = $2, date = $2, end_time = '22:00', payment_status = 'paid' WHERE id = $1`, [b, day(1)]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [Q.series_id, day(0)])).rows[0]?.r;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([`${day(1)} 21:00–22:00 · Blue Note · R30 residency`]),
    `R30: the kept night is named with its end time (${JSON.stringify(pv?.kept_dates)})`);
  await db.query(`UPDATE events SET end_time = '23:00' WHERE id = $1`, [b]);
  const r = await as(ADA, `SELECT bw_end_gig_series($1, $2, $3) AS r`, [Q.series_id, day(0), pv?.plan_key ?? '']);
  ok(/residency_plan_changed/.test(r.error ?? ''), `R30: its end time changed meanwhile: the sheet asks again (${r.error ?? 'ran'})`);
  void a;
}

// ── R31: the first night is checked on the dates added ──────────────────────
{
  // The confirmed first night reaches the extension itself (bw_extend_gig_series_from
  // hands it over), so a night moved between a check and the insert can't slip through.
  const X = await create(everyDay('R31 residency', { start_date: day(1), end_date: day(2) }));
  const before = await count(`SELECT count(*) n FROM events WHERE series_id = $1`, [X.series_id]);
  const r = await as(ADA, `SELECT set_config('bw.extend_first', $2, true) AS s, bw_extend_gig_series($1, NULL, 1) AS r`, [X.series_id, day(9)]);
  const after = await count(`SELECT count(*) n FROM events WHERE series_id = $1`, [X.series_id]);
  ok(/residency_plan_changed/.test(r.error ?? '') && after === before, `R31: a first night that isn't the one added is refused (${r.error ?? 'added'}, ${after - before})`);
  const def = (await one(`SELECT pg_get_functiondef('public.bw_extend_gig_series(uuid, date, integer, uuid)'::regprocedure) d`)).d;
  const retry = def.indexOf('bw_gig_series_request_done'), check = def.indexOf('bw.extend_first'), add = def.indexOf('bw_series_add_nights');
  ok(retry > 0 && check > retry && add > check, `R31: checked after the retry, before the nights are added (${retry}, ${check}, ${add})`);
}

// ── R32: the key covers the changes asked for ───────────────────────────────
{
  const P = await create(everyDay('R32 residency', { start_date: day(1), end_date: day(2) }));
  const ask = async (lu) => (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [P.series_id, { lineup: lu }, TODAY])).rows[0]?.r?.plan_key;
  const leoAt = (fee) => lineup.map((l) => (l.user_id === LEO ? { ...l, fee } : l));
  const k225 = await ask(leoAt(225));
  const r1 = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [P.series_id, { lineup: leoAt(2), plan_key: k225 }, TODAY]);
  const noLeo = lineup.filter((l) => l.user_id !== LEO);
  const kNoLeo = await ask(noLeo);
  const r2 = await as(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [P.series_id, { lineup: noLeo.filter((l) => l.user_id !== MARTA), plan_key: kNoLeo }, TODAY]);
  const fee = Number((await one(`SELECT fee FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [P.series_id, LEO]))?.fee ?? NaN);
  const marta = await count(`SELECT count(*) n FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [P.series_id, MARTA]);
  ok(/residency_plan_changed/.test(r1.error ?? '') && /residency_plan_changed/.test(r2.error ?? '') && fee === 200 && marta === 1,
    `R32: a fee or a lineup other than the one counted is refused (${r1.error ?? 'saved'}, ${r2.error ?? 'saved'}, ${fee}, ${marta})`);
}

// ── R33: edit all needs the defaults' key ───────────────────────────────────
{
  const H = await create(everyDay('R33 residency', { start_date: day(1), end_date: day(2) }));
  // A just-promoted admin's form filled from a member's view: no key, others' fees blank.
  const memberView = lineup.map((l) => (l.user_id === ADA ? { ...l, fee: 350 } : { ...l, fee: null }));
  const dry = await asRaw(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [H.series_id, { lineup: memberView }, TODAY]);
  const ap = await asRaw(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [H.series_id, { lineup: memberView }, TODAY]);
  const marta = Number((await one(`SELECT fee FROM gig_series_members WHERE series_id = $1 AND user_id = $2`, [H.series_id, MARTA]))?.fee);
  ok(/residency_plan_changed/.test(dry.error ?? '') && /residency_plan_changed/.test(ap.error ?? '') && marta === 250,
    `R33: refused at the count and at the save, Marta keeps $250 (${dry.error ?? 'counted'}, ${ap.error ?? 'saved'}, ${marta})`);
}

// ── R34: every night of the series is locked before the plan check ──────────
{
  const def = (await one(`SELECT pg_get_functiondef('public.bw_update_gig_series(uuid, jsonb, boolean, date)'::regprocedure) d`)).d;
  const check = def.indexOf("public.bw_update_gig_series(p_series_id, c - 'plan_key', false, p_today)");
  const locks = [...def.matchAll(/PERFORM 1 FROM (events e|event_members em|payout_notes pn)[\s\S]*?FOR UPDATE/g)].filter((m) => m.index < check);
  ok(check > 0 && locks.length === 3 && locks.every((m) => !/event_date|status/.test(m[0])),
    `R34: nights, lineup rows and notes of every night locked, whatever their date (${locks.length}, ${locks.map((m) => /event_date|status/.test(m[0])).join()})`);
}

// ── R35: a change needs its count; an empty lineup is its own plan ──────────
{
  const G = await create(everyDay('R35 residency', { start_date: day(1), end_date: day(2) }));
  // Every night paid by the venue, every musician paid: each night keeps its own either way.
  for (const ev of G.event_ids) {
    await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = $1`, [ev]);
    for (const l of lineup) await pay(ev, l.user_id);
  }
  const key = (await asRaw(ADA, `SELECT bw_gig_series_defaults($1) ->> 'key' AS k`, [G.series_id])).rows[0]?.k;
  const fee850 = (await asRaw(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [G.series_id, { night_fee: 850, defaults_key: key }, TODAY])).rows[0]?.r?.plan_key;
  const wider = await asRaw(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [G.series_id, { night_fee: 850, lineup: [], defaults_key: key, plan_key: fee850 }, TODAY]);
  const bare = await asRaw(ADA, `SELECT bw_update_gig_series($1, $2, true, $3) AS r`, [G.series_id, { night_fee: 850, defaults_key: key }, TODAY]);
  const people = await count(`SELECT count(*) n FROM gig_series_members WHERE series_id = $1`, [G.series_id]);
  ok(/residency_plan_changed/.test(bare.error ?? '') && /residency_plan_changed/.test(wider.error ?? '') && people === 3,
    `R35: no key, or an empty lineup the count didn't ask for, is refused; the lineup stays (${bare.error ?? 'saved'}, ${wider.error ?? 'saved'}, ${people})`);
}

// ── R36: no start time: the end time still names the night ──────────────────
{
  const O = await create(everyDay('R36 residency', { start_date: day(1), end_date: day(2) }));
  const [a, b] = O.event_ids;
  await db.query(`UPDATE events SET start_time = NULL WHERE id = $1`, [a]);
  await db.query(`UPDATE events SET event_date = $2, date = $2, start_time = NULL, end_time = '22:00', payment_status = 'paid' WHERE id = $1`, [b, day(1)]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [O.series_id, day(0)])).rows[0]?.r;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([`${day(1)} –22:00 · Blue Note · R36 residency`]),
    `R36: the kept night is named with its end time (${JSON.stringify(pv?.kept_dates)})`);
}

// ── R37: a lineup is hashed field by field (roles can't fake another entry) ─
{
  const Q = await create(everyDay('R37 residency', { start_date: day(1), end_date: day(2) }));
  // Every night settled: no night follows either way, only the asked-for lineup tells the plans apart.
  for (const ev of Q.event_ids) {
    await db.query(`UPDATE events SET payment_status = 'paid' WHERE id = $1`, [ev]);
    for (const l of lineup) await pay(ev, l.user_id);
  }
  const ask = async (lu) => (await as(ADA, `SELECT bw_update_gig_series($1, $2, false, $3) AS r`, [Q.series_id, { lineup: lu }, TODAY])).rows[0]?.r?.plan_key;
  const two = await ask([{ user_id: ADA, role: 'X', fee: 1 }, { user_id: MARTA, role: 'Y', fee: 2 }]);
  const one_ = await ask([{ user_id: ADA, role: `X:1.00,${MARTA}:Y`, fee: 2 }]);
  ok(two && one_ && two !== one_, `R37: Ada + Marta and Ada alone with a crafted role give different keys (${two}, ${one_})`);
}

// ── R38: the defaults key keeps which time is missing ───────────────────────
{
  const S = await create(everyDay('R38 residency', { start_date: day(1), end_date: day(2) }));
  const k = async () => (await asRaw(ADA, `SELECT bw_gig_series_defaults($1) ->> 'key' AS k`, [S.series_id])).rows[0]?.k;
  await db.query(`UPDATE gig_series SET start_time = NULL, end_time = '21:00' WHERE id = $1`, [S.series_id]);
  const endOnly = await k();
  await db.query(`UPDATE gig_series SET start_time = '21:00', end_time = NULL WHERE id = $1`, [S.series_id]);
  const startOnly = await k();
  ok(endOnly && startOnly && endOnly !== startOnly, `R38: no start vs no end give different defaults keys (${endOnly}, ${startOnly})`);
}

// ── R39: end early's key keeps venue and title apart ────────────────────────
{
  const E = await create(everyDay('R39 residency', { start_date: day(1), end_date: day(2) }));
  const [a] = E.event_ids;
  const key = async () => (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [E.series_id, day(0)])).rows[0]?.r?.plan_key;
  await db.query(`UPDATE events SET venue_name = 'Blue', title = 'Main:Late' WHERE id = $1`, [a]);
  const before = await key();
  await db.query(`UPDATE events SET venue_name = 'Blue:Main', title = 'Late' WHERE id = $1`, [a]);
  const after = await key();
  ok(before && after && before !== after, `R39: Blue / Main:Late and Blue:Main / Late give different end keys (${before}, ${after})`);
}

// ── R40: a night with no venue (named by its title) vs one at that venue ────
{
  const V = await create(everyDay('Blue Note', { start_date: day(1), end_date: day(2) }));
  const [a, b] = V.event_ids;
  await db.query(`UPDATE events SET venue_name = NULL, title = 'Blue Note', start_time = '21:00', end_time = '22:00', payment_status = 'paid' WHERE id = $1`, [a]);
  await db.query(`UPDATE events SET event_date = $2, date = $2, venue_name = 'Blue Note', title = 'Blue Note', start_time = '21:00', end_time = '23:30' WHERE id = $1`, [b, day(1)]);
  const pv = (await as(ADA, `SELECT bw_end_gig_series_preview($1, $2) AS r`, [V.series_id, day(0)])).rows[0]?.r;
  const both = (await one(`SELECT bw_series_labels($1, $1) l`, [[a, b]])).l;
  ok(JSON.stringify(pv?.kept_dates) === JSON.stringify([`${day(1)} 21:00–22:00 · Blue Note`]) && new Set(both).size === 2,
    `R40: the kept night is told apart by its end time (${JSON.stringify(pv?.kept_dates)}, ${JSON.stringify(both)})`);
}

// ── R41: end early locks every night of the series before reading its plan ──
{
  const def = (await one(`SELECT pg_get_functiondef('public.bw_end_gig_series(uuid, date, text)'::regprocedure) d`)).d;
  const read = def.indexOf('FROM public.bw_series_end_plan(s.id, s.band_id, v_cut) p;');
  const locks = [...def.matchAll(/PERFORM 1 FROM (events e|event_members em|payout_notes pn)[\s\S]*?FOR UPDATE/g)].filter((m) => m.index < read);
  ok(read > 0 && locks.length === 3 && locks.every((m) => !/event_date|status/.test(m[0])),
    `R41: nights, lineup rows and notes of every night locked before the plan is read (${locks.length}, ${locks.map((m) => /event_date|status/.test(m[0])).join()})`);
}

// ── R3: an existing link to another band's residency stops 263 ──────────────
{
  const series = (await one(`SELECT id FROM gig_series LIMIT 1`)).id;
  await db.exec(`ALTER TABLE events DISABLE TRIGGER bw_event_series_band`);
  const stray = (await one(`INSERT INTO events (band_id, title, event_type, status, event_date, series_id) VALUES ($1, 'Stray', 'gig', 'confirmed', $2, $3) RETURNING id`,
    [OTHER_BAND, day(60), series])).id;
  await db.exec(`ALTER TABLE events ENABLE TRIGGER bw_event_series_band`);
  const again = await db.exec(readFileSync(MIG, 'utf8')).then(() => 'ran', (e) => e.message);
  await db.exec('ROLLBACK').catch(() => {});
  ok(/another band's residency/.test(again), `R3: 263 stops on a night linked to another band's residency (${again})`);
  await db.query(`UPDATE events SET series_id = NULL WHERE id = $1`, [stray]);
  const clean = await db.exec(readFileSync(MIG, 'utf8')).then(() => 'ran', (e) => e.message);
  ok(clean === 'ran', `R3: …and runs once it's cleared (${clean})`);
}

// Before 216/221/250/254/260/261 it must not run.
{
  const bare = new PGlite();
  const alone = await bare.exec(readFileSync(MIG, 'utf8')).then(() => 'ran', (e) => e.message);
  ok(/263 needs/.test(alone), `263 refuses to run on a database without its prerequisites (${alone})`);
  await bare.close();
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
