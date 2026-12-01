// Local check of migration 207 (payouts: how and when, plan F3) without
// Docker: PGlite with event_members as 071 / 178 left it (fee and paid_at not
// readable as columns, the lineup readable by the band, the guard trigger).
// Failing first: with /dev/null as the migration the columns and the
// functions are missing.
//
//   mkdir -p /tmp/pg207 && cd /tmp/pg207 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/payout_method_date.pglite.mjs . && node payout_method_date.pglite.mjs <repo>
//   node payout_method_date.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/207_payout_method_date.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, JONAH, WEDDING, FEST, REHEARSAL, OTHER_BAND, OUTSIDER, OTHER_GIG, FORMER] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, event_type text, status text,
  event_date date, venue_name text, venue text);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL, user_id uuid NOT NULL, status text DEFAULT 'pending',
  responded_at timestamptz, created_at timestamptz DEFAULT now(), decline_reason text, role text, notes text,
  fee numeric(10,2), paid_at timestamptz, UNIQUE (event_id, user_id));
ALTER TABLE public.event_members ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id)) OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;
CREATE FUNCTION public.bw_can_view_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND public.bw_is_band_member(e.band_id, p_user_id)); $f$;
-- 178: a quote's lineup is hidden from members; no quotes here.
CREATE FUNCTION public.bw_event_quote_hidden(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT false; $f$;

-- 178: the band reads the lineup; 071: managers update, a member their own row.
CREATE POLICY event_members_select ON public.event_members FOR SELECT TO authenticated
  USING ((user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id)) OR public.bw_can_view_event(event_id));
CREATE POLICY event_members_update_manager ON public.event_members FOR UPDATE TO authenticated
  USING (public.bw_can_manage_event(event_id)) WITH CHECK (public.bw_can_manage_event(event_id));
CREATE POLICY event_members_update_own ON public.event_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
-- 071: the guard (members change only their answer) and the column grants.
CREATE FUNCTION public.bw_guard_event_member_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.bw_can_manage_event(NEW.event_id) THEN RETURN NEW; END IF;
  IF NEW.fee IS DISTINCT FROM OLD.fee OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Only band admins can change fees, roles or payouts' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER bw_guard_event_member_update BEFORE UPDATE ON public.event_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_guard_event_member_update();
GRANT SELECT (id, event_id, user_id, status, responded_at, created_at, decline_reason, role, notes) ON public.event_members TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.event_members TO authenticated;
-- 093: one musician paid / not paid, as apps already installed call it.
CREATE FUNCTION public.bw_set_member_paid(p_event_id uuid, p_user_id uuid, p_paid boolean)
RETURNS TABLE (user_id uuid, paid_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NOT public.bw_can_manage_event(p_event_id) THEN RAISE EXCEPTION 'Only band admins can mark payouts' USING ERRCODE = '42501'; END IF;
  RETURN QUERY UPDATE event_members em SET paid_at = CASE WHEN p_paid THEN coalesce(em.paid_at, now()) ELSE NULL END
    WHERE em.event_id = p_event_id AND em.user_id = p_user_id AND COALESCE(em.status, '') <> 'declined' RETURNING em.user_id, em.paid_at;
END; $f$;
GRANT EXECUTE ON FUNCTION public.bw_set_member_paid(uuid, uuid, boolean) TO authenticated;

INSERT INTO public.band_members VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${JONAH}', 'member', true),
  ('${BAND}', '${FORMER}', 'member', false), ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true), ('${OTHER_BAND}', '${MARTA}', 'member', true);
INSERT INTO public.events VALUES
  ('${WEDDING}', '${BAND}', '${ADMIN}', 'Hudson Valley Wedding', 'gig', 'confirmed', '2026-12-06', 'Glenwood Manor', NULL),
  ('${FEST}', '${BAND}', '${ADMIN}', 'Summer Fest Opening', 'gig', 'completed', '2026-07-04', NULL, 'Riverside Bandshell'),
  ('${REHEARSAL}', '${BAND}', '${ADMIN}', 'Weekly rehearsal', 'rehearsal', 'confirmed', '2026-11-30', 'Blackbox Studios', NULL),
  ('${OTHER_GIG}', '${OTHER_BAND}', '${OUTSIDER}', 'Other band gig', 'gig', 'confirmed', '2026-10-10', 'Elsewhere', NULL);
INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES
  ('${WEDDING}', '${ADMIN}', 'confirmed', 300), ('${WEDDING}', '${MARTA}', 'confirmed', 250), ('${WEDDING}', '${JONAH}', 'confirmed', 250),
  ('${WEDDING}', '${FORMER}', 'pending', 250),
  ('${FEST}', '${ADMIN}', 'confirmed', 300), ('${FEST}', '${MARTA}', 'confirmed', 200), ('${FEST}', '${JONAH}', 'declined', 200),
  ('${REHEARSAL}', '${MARTA}', 'confirmed', 0), ('${OTHER_GIG}', '${MARTA}', 'confirmed', 90);
`);

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'runs (twice)');

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message }; } };
const row = async (ev, u) => (await db.query('SELECT paid_at, paid_method, paid_on::text AS paid_on, paid_note FROM public.event_members WHERE event_id = $1 AND user_id = $2', [ev, u]).catch(() => ({ rows: [{}] }))).rows[0];

const SET = 'SELECT user_id, paid_at, paid_method, paid_on::text AS paid_on, paid_note FROM public.bw_set_member_payout($1, $2, $3, $4, $5, $6)';
const ALL = 'SELECT user_id, paid_method, paid_on::text AS paid_on FROM public.bw_mark_event_payouts($1, $2, $3, $4)';
const READ = 'SELECT event_id, user_id, fee::float AS fee, paid_at, paid_method, paid_on::text AS paid_on, paid_note FROM public.bw_event_member_payouts($1)';
const STATEMENT = 'SELECT event_id, title, event_date::text AS event_date, venue, fee::float AS fee, paid_at, paid_method, paid_on::text AS paid_on, paid_note FROM public.bw_member_statement($1, $2, $3, $4)';

// ── An admin marks one musician paid: how, when, a note ──────────────────
const paid = await tryAs(ADMIN, SET, [WEDDING, MARTA, true, 'zelle', '2026-11-28', '  Sent after the gig  ']);
ok(!paid.error && paid.rows[0]?.paid_method === 'zelle' && paid.rows[0]?.paid_on === '2026-11-28' && paid.rows[0]?.paid_note === 'Sent after the gig' && !!paid.rows[0]?.paid_at,
  `an admin marks a musician paid by Zelle on Nov 28 with a note (trimmed)${paid.error ? `: ${paid.error}` : ''}`);
const noDate = await tryAs(ADMIN, SET, [WEDDING, ADMIN, true, 'cash', null, null]);
ok(!noDate.error && /^\d{4}-\d\d-\d\d$/.test(noDate.rows[0]?.paid_on ?? '') && noDate.rows[0]?.paid_note === null, 'no date given: today');
const edited = await tryAs(ADMIN, SET, [WEDDING, MARTA, true, 'venmo', '2026-11-29', null]);
ok(!edited.error && edited.rows[0]?.paid_method === 'venmo' && edited.rows[0]?.paid_on === '2026-11-29' && edited.rows[0]?.paid_note === null
  && String(edited.rows[0]?.paid_at) === String(paid.rows[0]?.paid_at), 'marking again corrects the details and keeps the first paid_at');
for (const [m, d, n, why] of [
  ['bitcoin', '2026-11-28', null, 'an unknown method'],
  ['zelle', '2026-11-28', 'x'.repeat(121), 'a note over 120 characters'],
  ['zelle', '1999-12-31', null, 'a date before 2000'],
  ['zelle', '2999-01-01', null, 'a date far in the future'],
]) ok(!!(await tryAs(ADMIN, SET, [WEDDING, JONAH, true, m, d, n])).error, `refuses ${why}`);
ok((await row(WEDDING, JONAH)).paid_at == null, 'and nothing was stamped by the refused calls');
ok(!!(await db.query(`UPDATE public.event_members SET paid_method = 'gold' WHERE event_id = '${WEDDING}' AND user_id = '${MARTA}'`).catch((e) => e.message))?.length, 'the table refuses an unknown method too (CHECK)');

// ── Unmarking clears them, whoever does it (old apps call 093) ───────────
const unpaid = await tryAs(ADMIN, SET, [WEDDING, MARTA, false, 'zelle', '2026-11-28', 'ignored']);
const cleared = await row(WEDDING, MARTA);
ok(!unpaid.error && cleared.paid_at == null && cleared.paid_method == null && cleared.paid_on == null && cleared.paid_note == null, 'unmarking clears method, date and note');
await as(ADMIN, SET, [WEDDING, MARTA, true, 'zelle', '2026-11-28', 'Sent after the gig']);
await as(ADMIN, 'SELECT * FROM public.bw_set_member_paid($1, $2, false)', [WEDDING, MARTA]);
const clearedOld = await row(WEDDING, MARTA);
ok(clearedOld.paid_at == null && clearedOld.paid_method == null && clearedOld.paid_on == null && clearedOld.paid_note == null, 'an older app unmarking (093) clears them too');
await as(ADMIN, 'SELECT * FROM public.bw_set_member_paid($1, $2, true)', [WEDDING, MARTA]);
const oldPaid = await row(WEDDING, MARTA);
ok(oldPaid.paid_at != null && oldPaid.paid_method == null && oldPaid.paid_on == null, 'an older app marking paid leaves method and date empty');
await as(ADMIN, SET, [WEDDING, MARTA, true, 'zelle', '2026-11-28', 'Sent after the gig']);

// ── Mark all: who is owed (186), one method and date for all ─────────────
await as(ADMIN, SET, [WEDDING, ADMIN, false, null, null, null]);
const all = await tryAs(ADMIN, ALL, [WEDDING, 'check', '2026-11-30', null]);
const who = all.rows.map((r) => r.user_id).sort();
ok(!all.error && who.length === 2 && who.includes(ADMIN) && who.includes(JONAH) && all.rows.every((r) => r.paid_method === 'check' && r.paid_on === '2026-11-30'),
  `mark all pays the confirmed musicians still owed, by check on Nov 30${all.error ? `: ${all.error}` : ''}`);
ok((await row(WEDDING, MARTA)).paid_method === 'zelle', 'and leaves who was already paid as it was');
ok((await row(WEDDING, FORMER)).paid_at == null, 'and skips who has not confirmed');

// ── Privacy: a member never reads another member's method, note or fee ───
for (const col of ['paid_method', 'paid_on', 'paid_note', 'fee', 'paid_at']) {
  const r = await tryAs(JONAH, `SELECT ${col} FROM public.event_members WHERE event_id = $1`, [WEDDING]);
  ok(!!r.error && r.rows.length === 0, `a member cannot select ${col} from the table (their own row included)`);
}
const lineup = await tryAs(JONAH, 'SELECT user_id, status FROM public.event_members WHERE event_id = $1', [WEDDING]);
ok(!lineup.error && lineup.rows.length === 4, 'while the lineup itself stays readable');
const probe = await tryAs(JONAH, `UPDATE public.event_members SET status = status WHERE paid_method = 'zelle' RETURNING user_id`);
ok(!!probe.error, 'nor probe it through a WHERE');
const jonahSees = await tryAs(JONAH, READ, [[WEDDING]]);
ok(!jonahSees.error && jonahSees.rows.length === 1 && jonahSees.rows[0].user_id === JONAH && jonahSees.rows[0].paid_method === 'check' && jonahSees.rows[0].fee === 250,
  `a member reads only their own payout of a gig${jonahSees.error ? `: ${jonahSees.error}` : ''}`);
const jonahAll = await tryAs(JONAH, READ, [null]);
ok(!jonahAll.error && jonahAll.rows.length > 0 && jonahAll.rows.every((r) => r.user_id === JONAH), 'and only their own rows when asking for everything');
const adminSees = await tryAs(ADMIN, READ, [[WEDDING]]);
ok(!adminSees.error && adminSees.rows.length === 4 && adminSees.rows.find((r) => r.user_id === MARTA)?.paid_note === 'Sent after the gig', 'an admin reads every musician of the gig, note included');
const outsiderSees = await tryAs(OUTSIDER, READ, [[WEDDING]]);
ok(!outsiderSees.error && outsiderSees.rows.length === 0, 'someone outside the band reads nothing');

// A member cannot write them: not through the functions, not on their own row.
ok(/admins/i.test((await tryAs(JONAH, SET, [WEDDING, MARTA, true, 'cash', '2026-11-28', null])).error || ''), 'a member cannot mark another musician paid');
ok(/admins/i.test((await tryAs(JONAH, SET, [WEDDING, JONAH, false, null, null, null])).error || ''), 'nor unmark themselves');
ok(/admins/i.test((await tryAs(JONAH, ALL, [WEDDING, 'cash', null, null])).error || ''), 'nor mark all');
for (const [set, why] of [["paid_method = 'cash'", 'method'], ["paid_on = '2026-01-01'", 'date'], ["paid_note = 'me'", 'note']]) {
  const w = await tryAs(JONAH, `UPDATE public.event_members SET ${set} WHERE user_id = $1 AND event_id = $2`, [JONAH, WEDDING]);
  ok(/admins/i.test(w.error || ''), `nor change the ${why} on their own row`);
}
ok(!(await tryAs(JONAH, `UPDATE public.event_members SET status = 'confirmed' WHERE user_id = $1 AND event_id = $2`, [JONAH, WEDDING])).error, 'while still answering the invite');
ok((await row(WEDDING, JONAH)).paid_method === 'check', 'their payout untouched');
ok(/admins/i.test((await tryAs(OUTSIDER, SET, [WEDDING, MARTA, false, null, null, null])).error || ''), "another band's admin cannot touch it");

// ── Statement: one musician, one period ──────────────────────────────────
const mine = await tryAs(MARTA, STATEMENT, [BAND, MARTA, '2026-01-01', '2026-12-31']);
ok(!mine.error && mine.rows.length === 2 && mine.rows[0].title === 'Summer Fest Opening' && mine.rows[0].venue === 'Riverside Bandshell' && mine.rows[0].fee === 200 && mine.rows[0].paid_at == null
  && mine.rows[1].title === 'Hudson Valley Wedding' && mine.rows[1].paid_method === 'zelle' && mine.rows[1].paid_on === '2026-11-28' && mine.rows[1].paid_note === 'Sent after the gig',
  `a member gets their own statement: this band's gigs by date, no rehearsals${mine.error ? `: ${mine.error}` : ''}`);
const range = await tryAs(MARTA, STATEMENT, [BAND, MARTA, '2026-12-01', '2026-12-31']);
ok(!range.error && range.rows.length === 1 && range.rows[0].title === 'Hudson Valley Wedding', 'the period filters by gig date');
const peek = await tryAs(JONAH, STATEMENT, [BAND, MARTA, '2026-01-01', '2026-12-31']);
ok(!peek.error && peek.rows.length === 0, "a member gets nothing of another member's statement");
const jonahOwn = await tryAs(JONAH, STATEMENT, [BAND, JONAH, '2026-01-01', '2026-12-31']);
ok(!jonahOwn.error && jonahOwn.rows.length === 1 && jonahOwn.rows[0].title === 'Hudson Valley Wedding', 'a gig they declined is not on their statement');
const byAdmin = await tryAs(ADMIN, STATEMENT, [BAND, MARTA, '2026-01-01', '2026-12-31']);
ok(!byAdmin.error && byAdmin.rows.length === 2, 'an admin gets any musician of the band');
const otherAdmin = await tryAs(OUTSIDER, STATEMENT, [BAND, MARTA, '2026-01-01', '2026-12-31']);
ok(!otherAdmin.error && otherAdmin.rows.length === 0, "another band's admin gets nothing, even for a musician they share");
const former = await tryAs(FORMER, STATEMENT, [BAND, FORMER, '2026-01-01', '2026-12-31']);
ok(!former.error && former.rows.length === 0, 'a former member gets nothing from the band they left');

// ── Nothing to anon, nothing readable as a column ────────────────────────
for (const col of ['paid_method', 'paid_on', 'paid_note']) {
  const g = await db.query(`SELECT has_column_privilege('anon', 'public.event_members', '${col}', 'SELECT') AS a, has_column_privilege('authenticated', 'public.event_members', '${col}', 'SELECT') AS u`).catch(() => ({ rows: [{ a: true, u: true }] }));
  ok(g.rows[0].a === false && g.rows[0].u === false, `no column grant on ${col} (anon, authenticated)`);
}
for (const fn of ['bw_set_member_payout(uuid, uuid, boolean, text, date, text)', 'bw_mark_event_payouts(uuid, text, date, text)', 'bw_event_member_payouts(uuid[])', 'bw_member_statement(uuid, uuid, date, date)']) {
  const g = await db.query(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE') AS a, has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') AS u`).catch(() => ({ rows: [{ a: true, u: false }] }));
  ok(g.rows[0].a === false && g.rows[0].u === true, `${fn.split('(')[0]}: authenticated only`);
}
await db.exec(`SELECT set_config('request.jwt.claims', '', false); SET ROLE anon;`);
const anonRead = await db.query(READ, [[WEDDING]]).catch((e) => ({ error: e.message }));
await db.exec('RESET ROLE;');
ok(!!anonRead.error, 'anon cannot call the read function');

// The migration refuses to run where the lineup columns are readable table-wide
// (before 071): the new columns would be readable by the whole band.
await db.exec('GRANT SELECT ON public.event_members TO authenticated;');
const open = await db.exec(sql).then(() => null, (e) => e.message);
ok(!!open && /071/.test(open), 'refuses a database where event_members is readable table-wide');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
