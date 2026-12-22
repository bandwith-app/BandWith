// Migration 289 (Dec 20 feedback #103): a residency answer is saved only for the nights as the
// member saw them. An admin moves a night while Marta reads the invite; her "I'm in for all
// nights" used to be saved for the new day nobody showed her (263's answer checks no date).
// bw_answer_gig_series_seen writes nothing then and returns the night with its new and old day;
// with the days as they are, it is 263's answer.
//
// PGlite with the residency schema of 250, 259, 260, 261 (its currency trigger) and 263, then
// the migration under test. Failing first: with /dev/null as the migration every check fails.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node residency_answer_seen.pglite.mjs <repo> <289-file>
//   node residency_answer_seen.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/289_residency_answer_seen.sql`;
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
await db.exec(M('263_residency_audit_1217.sql'));
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '289 runs'); } catch (e) { ok(false, `289 runs: ${e.message}`); }
try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, '289 runs twice'); } catch (e) { ok(false, `289 runs twice: ${e.message}`); }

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

// Every night from tomorrow on, four of them.
const S = await create(everyDay('Case 103', { start_date: day(1), end_date: day(4) }));
const [n1, n2] = S.event_ids;
const dateOf = async (ev) => (await one(`SELECT event_date::text d FROM events WHERE id = $1`, [ev])).d;
const status = async (ev, u) => (await row(ev, u))?.status;
const seenN1 = await dateOf(n1);
const seenN2 = await dateOf(n2);
const notices = () => count(`SELECT count(*) n FROM notifications WHERE data ->> 'kind' = 'residency_answer'`);
const noticesBefore = await notices();

// The admin moves night 2 by a day while Marta reads.
await db.query(`UPDATE events SET event_date = event_date + 1 WHERE id = $1`, [n2]);
const SEEN = { [n1]: seenN1, [n2]: seenN2 };
let r = await as(MARTA, `SELECT bw_answer_gig_series_seen($1, NULL, $2, $3, $4) AS r`, [S.series_id, [], TODAY, SEEN]);
ok(!r.error, `the answer runs${r.error ? `: ${r.error}` : ''}`);
const moved = r.rows[0]?.r?.moved ?? [];
ok(moved.length === 1 && moved[0].id === n2, 'the night that moved comes back');
ok(moved[0]?.was === seenN2 && moved[0]?.date === (await dateOf(n2)), 'with the day she saw and the day it is now');
ok((await status(n1, MARTA)) === 'pending' && (await status(n2, MARTA)) === 'pending', 'nothing is saved: every night still waits for her');
ok((await notices()) === noticesBefore, 'nobody is told');

// Again, with the new day on her screen: saved as 263 does.
r = await as(MARTA, `SELECT bw_answer_gig_series_seen($1, NULL, $2, $3, $4) AS r`, [S.series_id, [n2], TODAY, { [n1]: seenN1, [n2]: await dateOf(n2) }]);
ok(!r.error && !r.rows[0]?.r?.moved, `the answer for the days as they are is saved${r.error ? `: ${r.error}` : ''}`);
ok((await status(n1, MARTA)) === 'confirmed' && (await status(n2, MARTA)) === 'declined', "in for night 1, can't make night 2");
ok(r.rows[0]?.r?.in === 3 && r.rows[0]?.r?.out === 1, 'counts as 263 gives them');
ok((await notices()) > noticesBefore, 'the band is told, as before');

// One invite's nights (the inbox), a night moved: nothing saved.
const S2 = await create(everyDay('Case 103 invite', { start_date: day(1), end_date: day(3) }));
const seen2 = Object.fromEntries(await Promise.all(S2.event_ids.map(async (e) => [e, await dateOf(e)])));
await db.query(`UPDATE events SET event_date = event_date + 7 WHERE id = $1`, [S2.event_ids[0]]);
r = await as(LEO, `SELECT bw_answer_gig_series_seen($1, $2, $3, $4, $5) AS r`, [S2.series_id, S2.event_ids, [], TODAY, seen2]);
ok((r.rows[0]?.r?.moved ?? []).length === 1, 'an invite\'s answer with a moved night: the night comes back');
ok((await Promise.all(S2.event_ids.map((e) => status(e, LEO)))).every((s) => s === 'pending'), 'and nothing is saved');

// Guards: not a member, an empty invite, no seen days (263's answer).
r = await as(OTTO, `SELECT bw_answer_gig_series_seen($1, NULL, $2, $3, $4) AS r`, [S.series_id, [], TODAY, {}]);
ok(/residency_not_member/.test(r.error ?? ''), 'someone outside the band is refused');
r = await as(LEO, `SELECT bw_answer_gig_series_seen($1, $2, $3, $4, $5) AS r`, [S2.series_id, [], [], TODAY, {}]);
ok(/residency_invite/.test(r.error ?? ''), 'an invite with no nights is refused');
r = await as(null, `SELECT bw_answer_gig_series_seen($1, NULL, $2, $3, $4) AS r`, [S.series_id, [], TODAY, {}]);
ok(!!r.error, 'anon cannot call it');
r = await as(ADA, `SELECT bw_answer_gig_series_seen($1, NULL, $2, $3, $4) AS r`, [S.series_id, [], TODAY, {}]);
ok(!r.error && !r.rows[0]?.r?.moved && (await status(n1, ADA)) === 'confirmed', 'no days sent: answered as 263 does');

process.exit(fails ? 1 : 0);
