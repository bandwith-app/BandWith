// Migration 231 (external review 12-13, privacy P3 + P6): a band gig's lineup
// holds only that band's members, and a lineup row alone opens nobody's
// profile or payout details.
//
// P3: any signed-in account could create a band, put a stranger on one of its
// gigs (event_members_insert checked only who manages the event) and then read
// the stranger's payout handle (bw_event_payout_prefs) and whole profile
// (profiles_select_related → bw_shares_event). P6: a former member kept
// reading current members' profiles through an old lineup row.
//
// PGlite with the pieces as 073 / 221 left them (policy, bw_shares_event,
// bw_event_payout_prefs, profiles_select_related), then the migration.
// Failing first: with /dev/null as the migration the leaks are there.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node lineup_band_members_only.pglite.mjs <repo> [231-file]
//   node lineup_band_members_only.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/231_lineup_band_members_only.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [ATT, VICTIM, ATT_BAND, ATT_GIG, ADMIN, MARTA, BAND, GIG, OLD_GIG, FORMER, NEWBIE, OTHER_BAND, OTHER_MEMBER, SOLO_GIG, PLANTED_GIG] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, full_name text, phone text, location text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, status text);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, status text DEFAULT 'pending', role text, fee numeric(10,2), UNIQUE (event_id, user_id));
CREATE TABLE public.member_payout_prefs (user_id uuid PRIMARY KEY, method text, handle text);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_payout_prefs ENABLE ROW LEVEL SECURITY;
-- Supabase's default grants (the app writes event_members directly; profiles read).
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT (id, event_id, user_id, status, role) ON public.event_members TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.event_members TO authenticated;

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_event_band_id(p_event_id uuid) RETURNS uuid
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT band_id FROM events WHERE id = p_event_id; $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
CREATE FUNCTION public.bw_can_view_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_member(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
CREATE FUNCTION public.bw_shares_band(p_other uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members a JOIN band_members b ON b.band_id = a.band_id
    WHERE a.user_id = p_user_id AND COALESCE(a.is_active, true) AND b.user_id = p_other AND COALESCE(b.is_active, true)); $f$;
CREATE FUNCTION public.bw_shares_chat(p_other uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT false; $f$;

-- 073: who manages the event may add anyone to a band gig.
CREATE POLICY event_members_insert ON public.event_members AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((bw_can_manage_event(event_id) AND ((bw_event_band_id(event_id) IS NOT NULL) OR (user_id = auth.uid()))));
CREATE POLICY event_members_select ON public.event_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.bw_can_view_event(event_id));
CREATE POLICY event_members_delete ON public.event_members FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.bw_can_manage_event(event_id));

-- 073: one side an active member is enough.
CREATE FUNCTION public.bw_shares_event(p_other uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (
    SELECT 1 FROM event_members a JOIN event_members b ON b.event_id = a.event_id
    WHERE a.user_id = p_user_id AND b.user_id = p_other
  ) OR EXISTS (
    SELECT 1 FROM event_members em JOIN events e ON e.id = em.event_id
    JOIN band_members bm ON bm.band_id = e.band_id AND coalesce(bm.is_active, true)
    WHERE (em.user_id = p_other AND bm.user_id = p_user_id) OR (em.user_id = p_user_id AND bm.user_id = p_other)
  ); $f$;
GRANT EXECUTE ON FUNCTION public.bw_shares_event(uuid, uuid) TO authenticated;
CREATE POLICY profiles_select_related ON public.profiles FOR SELECT TO authenticated
  USING ((id = auth.uid()) OR bw_shares_band(id) OR bw_shares_chat(id) OR bw_shares_event(id));

-- 221: every non-declined lineup row.
CREATE FUNCTION public.bw_event_payout_prefs(p_event_id uuid) RETURNS TABLE (user_id uuid, method text, handle text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT p.user_id, p.method, p.handle FROM member_payout_prefs p
  JOIN event_members em ON em.user_id = p.user_id AND em.event_id = p_event_id
  JOIN events e ON e.id = em.event_id
  WHERE auth.uid() IS NOT NULL AND e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, auth.uid())
    AND COALESCE(em.status, '') <> 'declined'; $f$;
REVOKE ALL ON FUNCTION public.bw_event_payout_prefs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_payout_prefs(uuid) TO authenticated;
`);

// People. Victoria is in no band with the attacker; Former left the band after
// an old gig; Newbie joined after Former left.
const people = [
  [ATT, 'Attacker', 'att@example.invalid', '+1 555 0100'],
  [VICTIM, 'Victoria Stranger', 'victoria@example.invalid', '+1 555 0199'],
  [ADMIN, 'Ada Admin', 'ada@example.invalid', '+1 555 0101'],
  [MARTA, 'Marta Keys', 'marta@example.invalid', '+1 555 0102'],
  [FORMER, 'Frank Former', 'frank@example.invalid', '+1 555 0103'],
  [NEWBIE, 'Nina New', 'nina@example.invalid', '+1 555 0104'],
  [OTHER_MEMBER, 'Otto Other', 'otto@example.invalid', '+1 555 0105'],
];
for (const [u, n, e, p] of people) await db.query(`INSERT INTO profiles (id, full_name, email, phone, location) VALUES ($1, $2, $3, $4, 'Brooklyn, NY')`, [u, n, e, p]);
await db.query(`INSERT INTO member_payout_prefs VALUES ($1, 'bank', 'IBAN IT60 X054 2811 1010 0000 0123 456'), ($2, 'zelle', 'marta@example.invalid'), ($3, 'venmo', '@frank')`, [VICTIM, MARTA, FORMER]);
await db.exec(`
INSERT INTO band_members VALUES ('${ATT_BAND}', '${ATT}', 'admin', true),
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true),
  ('${OTHER_BAND}', '${OTHER_MEMBER}', 'member', true);
INSERT INTO events VALUES ('${ATT_GIG}', '${ATT_BAND}', '${ATT}', 'Throwaway', 'confirmed'),
  ('${GIG}', '${BAND}', '${ADMIN}', 'Wedding', 'confirmed'),
  ('${OLD_GIG}', '${BAND}', '${ADMIN}', 'Old gig', 'completed'),
  ('${SOLO_GIG}', NULL, '${ATT}', 'My own gig', 'confirmed'),
  ('${PLANTED_GIG}', '${ATT_BAND}', '${ATT}', 'Planted before 231', 'confirmed');
-- Former was on the old gig with Ada and Marta, then left (hard delete, as the app does).
INSERT INTO event_members (event_id, user_id, status) VALUES ('${OLD_GIG}', '${ADMIN}', 'confirmed'),
  ('${OLD_GIG}', '${MARTA}', 'confirmed'), ('${OLD_GIG}', '${FORMER}', 'confirmed'),
  ('${GIG}', '${ADMIN}', 'confirmed'), ('${GIG}', '${MARTA}', 'pending');
-- A stranger planted on a lineup before 231 (data already there when it goes in).
INSERT INTO event_members (event_id, user_id, status) VALUES ('${PLANTED_GIG}', '${VICTIM}', 'invited');
INSERT INTO band_members VALUES ('${BAND}', '${NEWBIE}', 'member', true);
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

// The migration.
await db.exec(readFileSync(MIG, 'utf8'));
const has231 = (await db.query(`SELECT 1 FROM pg_proc WHERE proname = 'bw_lineup_names'`)).rows.length > 0;

// ── P3: a stranger on a lineup ──────────────────────────────────────────────
let r = await as(ATT, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'invited')`, [ATT_GIG, VICTIM]);
ok(!!r.error, `P3: an admin cannot put a non-member on their band's gig (${r.error ?? 'inserted'})`);
r = await as(ATT, `SELECT * FROM bw_event_payout_prefs($1)`, [ATT_GIG]);
ok(r.rows.length === 0, `P3: no payout handle of a stranger through a gig of the attacker's band (${JSON.stringify(r.rows)})`);
r = await as(ATT, `SELECT email, phone FROM profiles WHERE id = $1`, [VICTIM]);
ok(r.rows.length === 0, `P3: the stranger's profile stays closed (${JSON.stringify(r.rows)})`);
await db.query(`DELETE FROM event_members WHERE event_id = $1 AND user_id = $2`, [ATT_GIG, VICTIM]);

// A row planted before 231 opens nothing either.
r = await as(ATT, `SELECT * FROM bw_event_payout_prefs($1)`, [PLANTED_GIG]);
ok(r.rows.length === 0, `P3: a planted row (before 231) gives no payout handle (${JSON.stringify(r.rows)})`);
r = await as(ATT, `SELECT email FROM profiles WHERE id = $1`, [VICTIM]);
ok(r.rows.length === 0, `P3: a planted row gives no profile (${JSON.stringify(r.rows)})`);
// The name stays (as on a former member's past gig; bw_search_invitable_users
// shows it to any band admin anyway), never more than the name.
r = await as(ATT, `SELECT * FROM bw_lineup_names($1)`, [[VICTIM]]);
ok(!has231 || (!r.error && r.rows.every((x) => Object.keys(x).join() === 'user_id,full_name')), `P3: a planted row gives the name at most (${JSON.stringify(r.rows)})`);

// A member of another band is not this band's either.
r = await as(ADMIN, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'pending')`, [GIG, OTHER_MEMBER]);
ok(!!r.error, `P3: an admin cannot put another band's member on their gig (${r.error ?? 'inserted'})`);

// ── What keeps working ─────────────────────────────────────────────────────
r = await as(ADMIN, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'pending')`, [GIG, NEWBIE]);
ok(!r.error, `the admin adds a member of the band to its gig (${r.error ?? 'ok'})`);
r = await as(ATT, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed')`, [ATT_GIG, ATT]);
ok(!r.error, `the admin adds themself to their band's gig (${r.error ?? 'ok'})`);
r = await as(ATT, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed')`, [SOLO_GIG, ATT]);
ok(!r.error, `a personal gig takes the creator's own row (${r.error ?? 'ok'})`);
r = await as(ATT, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed')`, [SOLO_GIG, VICTIM]);
ok(!!r.error, `a personal gig takes nobody else (${r.error ?? 'inserted'})`);
r = await as(MARTA, `INSERT INTO event_members (event_id, user_id, status) VALUES ($1, $2, 'confirmed')`, [GIG, NEWBIE]);
ok(!!r.error, `a plain member cannot change the lineup (${r.error ?? 'inserted'})`);
r = await as(ADMIN, `SELECT user_id, handle FROM bw_event_payout_prefs($1)`, [GIG]);
ok(r.rows.length === 1 && r.rows[0].user_id === MARTA, `the admin reads the payout handle of a member on the gig (${JSON.stringify(r.rows)})`);
r = await as(MARTA, `SELECT * FROM bw_event_payout_prefs($1)`, [GIG]);
ok(r.rows.length === 0, `a plain member reads no payout handles (${JSON.stringify(r.rows)})`);
r = await as(MARTA, `SELECT id FROM profiles WHERE id IN ($1, $2) ORDER BY id`, [ADMIN, NEWBIE]);
ok(r.rows.length === 2, `members still read each other's profiles (${JSON.stringify(r.rows)})`);
r = await as(MARTA, `SELECT bw_shares_event($1) AS s`, [ADMIN]);
ok(r.rows[0]?.s === true, 'two active members on one gig share it');

// ── P6: a former member and an old lineup row ──────────────────────────────
r = await as(FORMER, `SELECT id, email, phone FROM profiles WHERE id IN ($1, $2, $3)`, [ADMIN, MARTA, NEWBIE]);
ok(r.rows.length === 0, `P6: a former member reads no current member's profile through an old gig (${JSON.stringify(r.rows.map((x) => x.email))})`);
r = await as(FORMER, `SELECT bw_shares_event($1) AS s`, [MARTA]);
ok(r.rows[0]?.s === false, 'P6: a former member shares no event with the band any more');
r = await as(ADMIN, `SELECT email FROM profiles WHERE id = $1`, [FORMER]);
ok(r.rows.length === 0, `P6: current members no longer read a former member's contacts (${JSON.stringify(r.rows)})`);
r = await as(ADMIN, `SELECT * FROM bw_event_payout_prefs($1)`, [OLD_GIG]);
ok(!r.rows.some((x) => x.user_id === FORMER), `a former member's payout handle is gone from the band's old gig (${JSON.stringify(r.rows)})`);

// The caller is always the one asked about.
r = await as(ATT, `SELECT bw_shares_event($1, $2) AS s`, [MARTA, ADMIN]);
ok(r.rows[0]?.s === false, 'bw_shares_event answers for the caller, never for a user id passed in');

// ── Names of former members on past gigs, and nothing else ─────────────────
if (has231) {
  r = await as(ADMIN, `SELECT user_id, full_name FROM bw_lineup_names($1)`, [[FORMER, VICTIM, OTHER_MEMBER]]);
  ok(r.rows.length === 1 && r.rows[0].user_id === FORMER && r.rows[0].full_name === 'Frank Former' && Object.keys(r.rows[0]).length === 2,
    `bw_lineup_names: the former member's name on the band's old gig, nobody else's, no other column (${JSON.stringify(r.rows)})`);
  r = await as(MARTA, `SELECT full_name FROM bw_lineup_names($1)`, [[FORMER]]);
  ok(r.rows.length === 1, 'bw_lineup_names: members of the band see the name too');
  r = await as(OTHER_MEMBER, `SELECT full_name FROM bw_lineup_names($1)`, [[FORMER, MARTA]]);
  ok(r.rows.length === 0, `bw_lineup_names: someone outside the band gets nothing (${JSON.stringify(r.rows)})`);
  r = await as(FORMER, `SELECT full_name FROM bw_lineup_names($1)`, [[MARTA, NEWBIE]]);
  ok(r.rows.length === 0, `bw_lineup_names: the former member gets nothing of the band (${JSON.stringify(r.rows)})`);
  await db.query(`UPDATE profiles SET full_name = 'frank@example.invalid' WHERE id = $1`, [FORMER]);
  r = await as(ADMIN, `SELECT full_name FROM bw_lineup_names($1)`, [[FORMER]]);
  ok(r.rows.length === 0, `bw_lineup_names: never an e-mail written as a name (${JSON.stringify(r.rows)})`);
  await db.query(`UPDATE profiles SET full_name = 'Frank' WHERE id = $1`, [FORMER]);
  r = await as(ADMIN, `SELECT full_name FROM bw_lineup_names($1)`, [[FORMER]]);
  ok(r.rows.length === 0, `bw_lineup_names: never the part of the e-mail before the @ (${JSON.stringify(r.rows)})`);
  r = await as(null, `SELECT * FROM bw_lineup_names($1)`, [[FORMER]]);
  ok(!!r.error, 'bw_lineup_names: closed to anon');
} else {
  ok(false, 'bw_lineup_names exists (231)');
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
