// Local check of migration 221 (payouts really paid: locked shares, "Pay",
// the member's preferred method, "Received", the admin's close after 30 days;
// plans 12-05, M1) without Docker: PGlite with event_members as 071 / 178 /
// 207 left it.
// Failing first: with /dev/null as the migration there are no receipts, no
// preferences, no lock, no admin close and the new methods are refused.
//
//   mkdir -p /tmp/pg221 && cd /tmp/pg221 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/payouts_confirmed.pglite.mjs . && node payouts_confirmed.pglite.mjs <repo>
//   node payouts_confirmed.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/221_payouts_confirmed.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, JONAH, WEDDING, FEST, FREE, OTHER_BAND, OUTSIDER, OTHER_GIG, SOLO, OLD] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, event_type text, status text,
  event_date date, venue_name text, venue text, fee numeric, payment_status varchar(20) DEFAULT 'pending');
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid NOT NULL, status text DEFAULT 'pending',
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
CREATE FUNCTION public.bw_event_quote_hidden(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT false; $f$;

CREATE POLICY event_members_select ON public.event_members FOR SELECT TO authenticated
  USING ((user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id)) OR public.bw_can_view_event(event_id));
CREATE POLICY event_members_update_manager ON public.event_members FOR UPDATE TO authenticated
  USING (public.bw_can_manage_event(event_id)) WITH CHECK (public.bw_can_manage_event(event_id));
CREATE POLICY event_members_update_own ON public.event_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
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
CREATE FUNCTION public.bw_set_member_paid(p_event_id uuid, p_user_id uuid, p_paid boolean)
RETURNS TABLE (user_id uuid, paid_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NOT public.bw_can_manage_event(p_event_id) THEN RAISE EXCEPTION 'Only band admins can mark payouts' USING ERRCODE = '42501'; END IF;
  RETURN QUERY UPDATE event_members em SET paid_at = CASE WHEN p_paid THEN coalesce(em.paid_at, now()) ELSE NULL END
    WHERE em.event_id = p_event_id AND em.user_id = p_user_id AND COALESCE(em.status, '') <> 'declined' RETURNING em.user_id, em.paid_at;
END; $f$;
GRANT EXECUTE ON FUNCTION public.bw_set_member_paid(uuid, uuid, boolean) TO authenticated;

INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MARTA}'), ('${JONAH}'), ('${OUTSIDER}');
INSERT INTO public.band_members VALUES
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${JONAH}', 'member', true),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true), ('${OTHER_BAND}', '${MARTA}', 'member', true);
-- WEDDING: the client still owes. FEST: paid in full. FREE: nothing to collect. OLD: paid before 221.
INSERT INTO public.events VALUES
  ('${WEDDING}', '${BAND}', '${ADMIN}', 'Hudson Valley Wedding', 'wedding', 'confirmed', '2026-12-06', 'Glenwood Manor', NULL, 2400, 'partial'),
  ('${FEST}', '${BAND}', '${ADMIN}', 'Summer Fest Opening', 'gig', 'completed', '2026-07-04', NULL, 'Riverside Bandshell', 1500, 'paid'),
  ('${FREE}', '${BAND}', '${ADMIN}', 'Benefit night', 'gig', 'completed', '2026-08-01', NULL, NULL, 0, 'pending'),
  ('${OLD}', '${BAND}', '${ADMIN}', 'Spring Gala', 'gig', 'completed', '2026-04-12', NULL, NULL, 1800, 'pending'),
  ('${OTHER_GIG}', '${OTHER_BAND}', '${OUTSIDER}', 'Other band gig', 'gig', 'confirmed', '2026-10-10', 'Elsewhere', NULL, 900, 'paid'),
  ('${SOLO}', NULL, '${MARTA}', 'Solo brunch', 'gig', 'confirmed', '2026-10-11', NULL, NULL, 200, 'pending');
INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES
  ('${WEDDING}', '${ADMIN}', 'confirmed', 300), ('${WEDDING}', '${MARTA}', 'confirmed', 250), ('${WEDDING}', '${JONAH}', 'confirmed', 250),
  ('${FEST}', '${ADMIN}', 'confirmed', 300), ('${FEST}', '${MARTA}', 'confirmed', 200), ('${FEST}', '${JONAH}', 'confirmed', 200),
  ('${FREE}', '${MARTA}', 'confirmed', 50),
  ('${OLD}', '${MARTA}', 'confirmed', 220), ('${OLD}', '${JONAH}', 'confirmed', 220),
  ('${OTHER_GIG}', '${MARTA}', 'confirmed', 90), ('${SOLO}', '${MARTA}', 'confirmed', 200);
`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/207_payout_method_date.sql`, 'utf8'));

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message, code: e.code }; } };
// The service role (no signed-in user): the guard lets it through.
const svc = async (q) => { await db.exec(`SELECT set_config('request.jwt.claims', '', false);`); return db.exec(q); };
const one = async (q, params = []) => (await db.query(q, params).catch(() => ({ rows: [] }))).rows[0];

// Before 221: Marta's Spring Gala fee was marked paid (207), Jonah's was not.
await as(ADMIN, 'SELECT * FROM public.bw_set_member_payout($1, $2, true, $3, $4, NULL)', [OLD, MARTA, 'zelle', '2026-04-14']);

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);

const PAY = 'SELECT user_id, paid_at, paid_method, paid_on::text AS paid_on, paid_note FROM public.bw_pay_member($1, $2, $3, $4, $5)';
const PAY_ALL = 'SELECT user_id, paid_method FROM public.bw_pay_event_members($1, $2, $3, $4)';
const RECEIPTS = 'SELECT event_id, user_id, received_at, by_member FROM public.bw_payout_receipts($1)';
const CONFIRM = 'SELECT event_id, user_id, received_at, by_member FROM public.bw_confirm_payout_received($1)';
const PREF = 'SELECT method, handle FROM public.bw_set_my_payout_pref($1, $2)';
const PREFS = 'SELECT user_id, method, handle FROM public.bw_event_payout_prefs($1)';
const paidAt = async (ev, u) => (await one('SELECT paid_at FROM public.event_members WHERE event_id = $1 AND user_id = $2', [ev, u]))?.paid_at ?? null;
const receipt = async (ev, u) => (await one('SELECT confirmed_by, amount::float AS amount FROM public.payout_receipts WHERE event_id = $1 AND user_id = $2', [ev, u])) ?? null;

// ── Payouts from before 221 stay closed ──────────────────────────────────
const legacy = await receipt(OLD, MARTA);
ok(!!legacy && legacy.confirmed_by == null && legacy.amount === 220, 'a payout marked paid before 221 is closed, not "by the member"');
ok((await receipt(OLD, JONAH)) == null, 'an unpaid one has no receipt');

// ── Client not settled → locked ──────────────────────────────────────────
const locked = await tryAs(ADMIN, PAY, [WEDDING, MARTA, 'venmo', '2026-12-05', null]);
ok(locked.code === 'BW221' && (await paidAt(WEDDING, MARTA)) == null, `the client still owes: paying a musician is refused with BW221${locked.error ? '' : ' (it was accepted)'}`);
const lockedAll = await tryAs(ADMIN, PAY_ALL, [WEDDING, 'cash', null, null]);
ok(lockedAll.code === 'BW221' && (await paidAt(WEDDING, JONAH)) == null, 'and so is paying everyone');
await db.exec(`UPDATE public.events SET payment_status = 'paid' WHERE id = '${WEDDING}'`);
const unlocked = await tryAs(ADMIN, PAY, [WEDDING, MARTA, 'venmo', '2026-12-05', '  Sent after the gig ']);
ok(!unlocked.error && unlocked.rows[0]?.paid_method === 'venmo' && unlocked.rows[0]?.paid_on === '2026-12-05' && unlocked.rows[0]?.paid_note === 'Sent after the gig' && !!unlocked.rows[0]?.paid_at,
  `once the client has paid in full the share unlocks${unlocked.error ? `: ${unlocked.error}` : ''}`);
const free = await tryAs(ADMIN, PAY, [FREE, MARTA, 'cash', null, null]);
ok(!free.error && !!free.rows[0]?.paid_at, 'a gig with nothing to collect is never locked');
// A correction of a payout already sent is not locked, even if the client's payment is reopened.
await db.exec(`UPDATE public.events SET payment_status = 'pending' WHERE id = '${WEDDING}'`);
const fixed = await tryAs(ADMIN, PAY, [WEDDING, MARTA, 'cashapp', '2026-12-04', null]);
ok(!fixed.error && fixed.rows[0]?.paid_method === 'cashapp' && String(fixed.rows[0]?.paid_at) === String(unlocked.rows[0]?.paid_at), 'correcting a payout already sent is not locked and keeps paid_at');
await db.exec(`UPDATE public.events SET payment_status = 'paid' WHERE id = '${WEDDING}'`);

// ── The new methods ──────────────────────────────────────────────────────
for (const m of ['cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other', 'zelle', 'bank']) {
  const r = await tryAs(ADMIN, PAY, [FEST, JONAH, m, '2026-07-05', null]);
  ok(!r.error && r.rows[0]?.paid_method === m, `pays by ${m}${r.error ? `: ${r.error}` : ''}`);
}
for (const [m, d, n, why] of [['bitcoin', '2026-07-05', null, 'an unknown method'], ['zelle', '2026-07-05', 'x'.repeat(121), 'a note over 120 characters'], ['zelle', '2999-01-01', null, 'a date far in the future']])
  ok(!!(await tryAs(ADMIN, PAY, [FEST, MARTA, m, d, n])).error, `refuses ${why}`);
ok((await paidAt(FEST, MARTA)) == null, 'and nothing was stamped by the refused calls');
ok(!!(await db.query(`UPDATE public.event_members SET paid_method = 'gold' WHERE event_id = '${FEST}' AND user_id = '${JONAH}'`).then(() => null, (e) => e.message)), 'the table still refuses an unknown method (CHECK)');
const all = await tryAs(ADMIN, PAY_ALL, [FEST, 'check', '2026-07-06', null]);
ok(!all.error && all.rows.length === 2 && all.rows.every((r) => r.paid_method === 'check') && !all.rows.some((r) => r.user_id === JONAH), 'pay everyone: who is still owed, not who was already sent');
const ownShare = await receipt(FEST, ADMIN);
ok(ownShare?.confirmed_by === ADMIN && ownShare?.amount === 300, 'the admin who pays their own share has nothing to confirm: it is closed');
ok((await receipt(FEST, MARTA)) == null, "while the others' payouts wait for them");
await as(ADMIN, 'SELECT * FROM public.bw_set_member_payout($1, $2, false, NULL, NULL, NULL)', [FEST, ADMIN]);
await as(ADMIN, PAY, [FEST, ADMIN, 'cash', null, null]);
ok((await receipt(FEST, ADMIN))?.confirmed_by === ADMIN, 'the same paying only themselves');
ok(/admins/i.test((await tryAs(JONAH, PAY, [FEST, JONAH, 'cash', null, null])).error || ''), 'a member cannot pay (themselves or anyone)');
ok(/admins/i.test((await tryAs(OUTSIDER, PAY_ALL, [FEST, 'cash', null, null])).error || ''), "nor another band's admin");
// Apps already installed: 207 as it was (no lock, the six old methods).
await db.exec(`UPDATE public.events SET payment_status = 'pending' WHERE id = '${WEDDING}'`);
const oldApp = await tryAs(ADMIN, 'SELECT * FROM public.bw_set_member_payout($1, $2, true, $3, NULL, NULL)', [WEDDING, JONAH, 'zelle']);
ok(!oldApp.error && (await paidAt(WEDDING, JONAH)) != null, 'an app already installed still marks a payout (207, unchanged)');
await db.exec(`UPDATE public.events SET payment_status = 'paid' WHERE id = '${WEDDING}'`);

// ── Paid but not confirmed → open ────────────────────────────────────────
ok((await receipt(WEDDING, MARTA)) == null, 'sent is not received: no receipt until the member says so');
const openForAdmin = await tryAs(ADMIN, RECEIPTS, [[WEDDING]]);
ok(!openForAdmin.error && openForAdmin.rows.length === 0, 'the admin reads no receipt for it');

// ── "Received": the member, their own payout, once ───────────────────────
ok((await tryAs(MARTA, CONFIRM, [OLD + ''])).rows[0]?.by_member === false, 'confirming a payout closed before 221 leaves it as it was');
const notYet = await tryAs(JONAH, CONFIRM, [OLD]);
ok(!!notYet.error && (await receipt(OLD, JONAH)) == null, 'a payout not sent cannot be confirmed');
const got = await tryAs(MARTA, CONFIRM, [WEDDING]);
ok(!got.error && got.rows.length === 1 && got.rows[0].user_id === MARTA && got.rows[0].by_member === true && !!got.rows[0].received_at, `the member confirms${got.error ? `: ${got.error}` : ''}`);
const kept = await receipt(WEDDING, MARTA);
ok(kept?.confirmed_by === MARTA && kept?.amount === 250, 'the receipt keeps who confirmed and the amount');
const again = await tryAs(MARTA, CONFIRM, [WEDDING]);
ok(!again.error && String(again.rows[0]?.received_at) === String(got.rows[0]?.received_at), 'confirming twice changes nothing');
ok(!!(await tryAs(OUTSIDER, CONFIRM, [WEDDING])).error, 'someone not on the gig has nothing to confirm');
// Nobody confirms for someone else: the function takes no user.
ok((await receipt(WEDDING, JONAH)) == null, "and Jonah's payout is still open");

// ── A member sees only their own data ────────────────────────────────────
const jonahSees = await tryAs(JONAH, RECEIPTS, [[WEDDING, OLD, FEST]]);
ok(!jonahSees.error && jonahSees.rows.every((r) => r.user_id === JONAH), "a member reads no one else's receipt");
const martaAll = await tryAs(MARTA, RECEIPTS, [null]);
ok(!martaAll.error && martaAll.rows.length === 2 && martaAll.rows.every((r) => r.user_id === MARTA), 'and all of their own when asking for everything');
const adminSees = await tryAs(ADMIN, RECEIPTS, [[WEDDING, OLD]]);
ok(!adminSees.error && adminSees.rows.length === 2, 'an admin reads the receipts of the gigs they manage');
ok((await tryAs(OUTSIDER, RECEIPTS, [[WEDDING, OLD]])).rows.length === 0, "another band's admin reads none");
for (const [who, name] of [[MARTA, 'a member'], [ADMIN, 'an admin']]) {
  ok(!!(await tryAs(who, 'SELECT * FROM public.payout_receipts')).error, `${name} cannot read the receipts table`);
  ok(!!(await tryAs(who, `INSERT INTO public.payout_receipts (event_id, user_id) VALUES ('${WEDDING}', '${JONAH}')`)).error, `${name} cannot write it`);
}
ok(!!(await tryAs(MARTA, `DELETE FROM public.payout_receipts`)).error, 'nor delete from it');

// ── The receipt follows the payout ───────────────────────────────────────
await as(ADMIN, 'SELECT * FROM public.bw_set_member_payout($1, $2, false, NULL, NULL, NULL)', [WEDDING, MARTA]);
ok((await receipt(WEDDING, MARTA)) == null, 'a payout unmarked loses its receipt');
await as(ADMIN, PAY, [WEDDING, MARTA, 'venmo', '2026-12-05', null]);
ok((await receipt(WEDDING, MARTA)) == null, 'and marked again it waits for a new "Received"');
await as(MARTA, CONFIRM, [WEDDING]);
await svc(`UPDATE public.event_members SET notes = 'x' WHERE event_id = '${WEDDING}' AND user_id = '${MARTA}'`);
ok((await receipt(WEDDING, MARTA)) != null, 'another change to the row leaves the receipt');
await svc(`UPDATE public.event_members SET fee = 275 WHERE event_id = '${WEDDING}' AND user_id = '${MARTA}'`);
ok((await receipt(WEDDING, MARTA)) == null, 'the amount changed after the member confirmed: they confirm the new one');
await svc(`UPDATE public.event_members SET fee = 230 WHERE event_id = '${OLD}' AND user_id = '${MARTA}'`);
ok((await receipt(OLD, MARTA)) != null, 'a payout from before 221 stays closed when its amount is corrected');
await svc(`DELETE FROM public.event_members WHERE event_id = '${FREE}' AND user_id = '${MARTA}'`);
ok(true, 'a musician removed from a gig: no error');

// ── Preferred method: own row; admins only for the lineup of their gig ───
const set = await tryAs(MARTA, PREF, ['venmo', '  @marta-c  ']);
ok(!set.error && set.rows[0]?.method === 'venmo' && set.rows[0]?.handle === '@marta-c', `a member says how they want to be paid (trimmed)${set.error ? `: ${set.error}` : ''}`);
await as(MARTA, PREF, ['paypal', 'martac']);
const own = await tryAs(MARTA, 'SELECT user_id, method, handle FROM public.member_payout_prefs');
ok(!own.error && own.rows.length === 1 && own.rows[0].method === 'paypal' && own.rows[0].handle === 'martac', 'once: saving again replaces it; they read their own row');
await as(JONAH, PREF, ['cash', 'ignored']);
ok((await one(`SELECT handle FROM public.member_payout_prefs WHERE user_id = '${JONAH}'`))?.handle == null, 'cash keeps no handle');
for (const [m, h, why] of [['bitcoin', 'x', 'an unknown method'], ['zelle', '   ', 'no handle'], ['bank', 'x'.repeat(141), 'a handle over 140 characters']])
  ok(!!(await tryAs(JONAH, PREF, [m, h])).error, `refuses ${why}`);
const peek = await tryAs(JONAH, 'SELECT user_id FROM public.member_payout_prefs');
ok(!peek.error && peek.rows.length === 1 && peek.rows[0].user_id === JONAH, "a member reads no one else's preference");
const adminTable = await tryAs(ADMIN, 'SELECT user_id FROM public.member_payout_prefs');
ok(!adminTable.error && adminTable.rows.length === 0, 'an admin reads nothing from the table either');
for (const q of [
  `INSERT INTO public.member_payout_prefs (user_id, method, handle) VALUES ('${JONAH}', 'zelle', 'x')`,
  `UPDATE public.member_payout_prefs SET handle = 'mine' WHERE user_id = '${MARTA}'`,
  `DELETE FROM public.member_payout_prefs WHERE user_id = '${JONAH}'`,
]) ok(!!(await tryAs(JONAH, q)).error, `no direct write: ${q.split(' ')[0]}`);
const forGig = await tryAs(ADMIN, PREFS, [WEDDING]);
ok(!forGig.error && forGig.rows.length === 2 && forGig.rows.find((r) => r.user_id === MARTA)?.handle === 'martac', `who manages the gig reads how its lineup wants to be paid${forGig.error ? `: ${forGig.error}` : ''}`);
ok((await tryAs(JONAH, PREFS, [WEDDING])).rows.length === 0, 'a member of the gig does not');
ok((await tryAs(OUTSIDER, PREFS, [WEDDING])).rows.length === 0, "nor another band's admin");
ok((await tryAs(ADMIN, PREFS, [OTHER_GIG])).rows.length === 0, "an admin reads nothing for another band's gig, even for a musician they share");
ok((await tryAs(MARTA, PREFS, [SOLO])).rows.length === 0, 'a personal gig gives no rows');
await as(JONAH, PREF, [null, null]);
ok((await one(`SELECT 1 AS x FROM public.member_payout_prefs WHERE user_id = '${JONAH}'`)) == null, 'no method: the preference is removed');
await db.exec(`DELETE FROM auth.users WHERE id = '${MARTA}'`);
ok((await one(`SELECT 1 AS x FROM public.member_payout_prefs WHERE user_id = '${MARTA}'`)) == null, 'an account deleted takes its preference with it');

// ── An admin closes a payout nobody confirmed, 30 days after it was sent ──
const CLOSE = 'SELECT event_id, user_id, received_at, by_member, by_admin FROM public.bw_close_unconfirmed_payout($1, $2)';
const READ_CLOSED = 'SELECT event_id, user_id, by_member, by_admin FROM public.bw_payout_receipts($1)';
const sentAgo = (ev, u, ago) => svc(`UPDATE public.event_members SET paid_at = now() - interval '${ago}' WHERE event_id = '${ev}' AND user_id = '${u}'`);
const early = await tryAs(ADMIN, CLOSE, [FEST, MARTA]);
ok(early.code === 'BW222' && (await receipt(FEST, MARTA)) == null, `a payout sent today cannot be closed by an admin (BW222)${early.error ? '' : ' (it was accepted)'}`);
await sentAgo(FEST, MARTA, '29 days 23 hours');
ok((await tryAs(ADMIN, CLOSE, [FEST, MARTA])).code === 'BW222', 'nor one sent 29 days ago');
await sentAgo(FEST, MARTA, '30 days 1 minute');
await sentAgo(FEST, JONAH, '45 days');
ok((await receipt(FEST, MARTA)) == null, 'time alone closes nothing');
for (const [who, name] of [[MARTA, 'the musician'], [JONAH, 'another member'], [OUTSIDER, "another band's admin"]]) {
  const r = await tryAs(who, CLOSE, [FEST, MARTA]);
  ok(/admins/i.test(r.error || '') && (await receipt(FEST, MARTA)) == null, `${name} cannot close it for the admin`);
}
ok(!!(await tryAs(ADMIN, CLOSE, [OLD, JONAH])).error && (await receipt(OLD, JONAH)) == null, 'a payout not sent cannot be closed');
const closed = await tryAs(ADMIN, CLOSE, [FEST, MARTA]);
ok(!closed.error && closed.rows.length === 1 && closed.rows[0].user_id === MARTA && closed.rows[0].by_member === false && closed.rows[0].by_admin === true && !!closed.rows[0].received_at,
  `after 30 days the admin closes it${closed.error ? `: ${closed.error}` : ''}`);
const closedRow = await receipt(FEST, MARTA);
ok(closedRow?.confirmed_by === ADMIN && closedRow?.amount === 200, 'the receipt says an admin closed it, not the musician, and for how much');
const closedAgain = await tryAs(ADMIN, CLOSE, [FEST, MARTA]);
ok(!closedAgain.error && String(closedAgain.rows[0]?.received_at) === String(closed.rows[0]?.received_at), 'closing twice changes nothing');
await as(MARTA, CONFIRM, [FEST]);
ok((await receipt(FEST, MARTA))?.confirmed_by === ADMIN, 'a "Received" after that does not rewrite who closed it');
const martaReads = (await tryAs(MARTA, READ_CLOSED, [[FEST, OLD]])).rows;
ok(martaReads.find((r) => r.event_id === FEST)?.by_admin === true && martaReads.find((r) => r.event_id === FEST)?.by_member === false, 'the musician reads that an admin closed it');
ok(martaReads.find((r) => r.event_id === OLD)?.by_admin === false && martaReads.find((r) => r.event_id === OLD)?.by_member === false, 'a payout from before 221 is neither');
// The musician was first: the admin's close leaves their confirmation.
await as(JONAH, CONFIRM, [FEST]);
const late = await tryAs(ADMIN, CLOSE, [FEST, JONAH]);
ok(!late.error && late.rows[0]?.by_member === true && late.rows[0]?.by_admin === false && (await receipt(FEST, JONAH))?.confirmed_by === JONAH, 'a payout the musician confirmed stays confirmed by them');
// Unmarked and sent again: the 30 days start over.
await as(ADMIN, 'SELECT * FROM public.bw_set_member_payout($1, $2, false, NULL, NULL, NULL)', [FEST, MARTA]);
ok((await receipt(FEST, MARTA)) == null, 'a closed payout unmarked loses its receipt');
await as(ADMIN, PAY, [FEST, MARTA, 'check', null, null]);
ok((await tryAs(ADMIN, CLOSE, [FEST, MARTA])).code === 'BW222', 'and sent again it waits 30 days again');
await sentAgo(FEST, MARTA, '31 days');
await as(ADMIN, CLOSE, [FEST, MARTA]);
await svc(`UPDATE public.event_members SET fee = 210 WHERE event_id = '${FEST}' AND user_id = '${MARTA}'`);
ok((await receipt(FEST, MARTA)) == null, 'the amount changed after an admin closed it: it is open again');

// ── Nothing to anon; internals not callable ──────────────────────────────
for (const t of ['payout_receipts', 'member_payout_prefs']) {
  const g = await one(`SELECT has_table_privilege('anon', 'public.${t}', 'SELECT') AS a, has_table_privilege('authenticated', 'public.${t}', 'INSERT') AS i, has_table_privilege('authenticated', 'public.${t}', 'UPDATE') AS u, has_table_privilege('authenticated', 'public.${t}', 'DELETE') AS d,
    (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.${t}'::regclass) AS rls`);
  ok(!!g && g.a === false && g.i === false && g.u === false && g.d === false && g.rls === true, `${t}: RLS on, nothing to anon, no direct write`);
}
for (const fn of ['bw_pay_member(uuid, uuid, text, date, text)', 'bw_pay_event_members(uuid, text, date, text)', 'bw_payout_receipts(uuid[])', 'bw_confirm_payout_received(uuid)', 'bw_close_unconfirmed_payout(uuid, uuid)', 'bw_set_my_payout_pref(text, text)', 'bw_event_payout_prefs(uuid)']) {
  const g = await one(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE') AS a, has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') AS u`);
  ok(!!g && g.a === false && g.u === true, `${fn.split('(')[0]}: authenticated only`);
}
for (const fn of ['bw_event_shares_locked(uuid)', 'bw_check_payout_details_v2(text, date, text)', 'bw_payout_receipt_follows_payout()', 'bw_receipt_for_own_payout(uuid)']) {
  const g = await one(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE') AS a, has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') AS u`);
  ok(!!g && g.a === false && g.u === false, `${fn.split('(')[0]}: not callable by the app`);
}
ok(!!(await one(`SELECT 1 AS x FROM pg_proc WHERE proname = 'bw_set_member_payout'`)), '207 is still there');

// ── A second run: no error, and it does not close payouts still waiting ──
ok((await receipt(WEDDING, JONAH)) == null, "before the second run Jonah's payout is open");
const second = await db.exec(sql).then(() => null, (e) => e.message);
ok(second === null, `221 runs twice${second ? `: ${second}` : ''}`);
ok((await paidAt(WEDDING, JONAH)) != null && (await receipt(WEDDING, JONAH)) == null, 'a second run does not close a payout that is waiting');
ok(Number((await one(`SELECT count(*)::int AS n FROM pg_constraint WHERE conname = 'event_members_paid_method_known'`))?.n) === 1, 'one method check, not two');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
