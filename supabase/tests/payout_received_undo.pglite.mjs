// Migration 281 (12-20 #176): "Received" can be undone. A member who tapped
// "Received" on their payout by mistake takes it back right after the tap
// (the app's "Marked as received · Undo"): the payout reads "sent" again and
// the admins' "received" notice goes. Only their own confirmation, only within
// 10 minutes; an admin's close and a payout closed before 221 stay closed.
//
// PGlite with event_members as 071 / 178 left it (the setup of
// payouts_confirmed.pglite.mjs), then 207 and 221, a notifications table with
// 254's "received" notice (a stand-in trigger writing the same row), then the
// migration under test (281 file or /dev/null).
// Failing first: with /dev/null as the migration the member has no undo.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node payout_received_undo.pglite.mjs <repo> <281-file>
//   node payout_received_undo.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/281_payout_received_undo.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, JONAH, FEST, OLD, OUTSIDER] = [1, 2, 3, 4, 5, 6, 7].map(id);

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
  ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MARTA}', 'member', true), ('${BAND}', '${JONAH}', 'member', true);
-- FEST: paid by the client in full. OLD: a payout an admin closed after 30 days.
INSERT INTO public.events VALUES
  ('${FEST}', '${BAND}', '${ADMIN}', 'Summer Fest Opening', 'gig', 'completed', '2026-07-04', NULL, 'Riverside Bandshell', 1500, 'paid'),
  ('${OLD}', '${BAND}', '${ADMIN}', 'Spring Gala', 'gig', 'completed', '2026-04-12', NULL, NULL, 1800, 'paid');
INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES
  ('${FEST}', '${ADMIN}', 'confirmed', 300), ('${FEST}', '${MARTA}', 'confirmed', 300), ('${FEST}', '${JONAH}', 'confirmed', 250),
  ('${OLD}', '${MARTA}', 'confirmed', 220);

-- 046's notifications, and 254's notice to the admin who sent a payout when it is received (its row, as 264 writes it).
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, created_at timestamptz DEFAULT now());
`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/207_payout_method_date.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/221_payouts_confirmed.sql`, 'utf8'));
await db.exec(`
CREATE FUNCTION public.bw_test_received_notice() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $f$
BEGIN
  IF NEW.confirmed_by IS NOT NULL AND NEW.confirmed_by = NEW.user_id THEN
    INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
    VALUES ('${ADMIN}', '${BAND}', 'payment_received', 'received', '',
            jsonb_build_object('server', true, 'kind', 'payout_received', 'event_id', NEW.event_id, 'user_id', NEW.user_id, 'band_id', '${BAND}'), false);
  END IF;
  RETURN NULL;
END; $f$;
CREATE TRIGGER bw_payout_received AFTER INSERT ON public.payout_receipts FOR EACH ROW EXECUTE FUNCTION public.bw_test_received_notice();
`);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message, code: e.code }; } };
const one = async (q, params = []) => (await db.query(q, params).catch(() => ({ rows: [] }))).rows[0];

// The admin sends the payouts (221); Marta and Jonah tap "Received".
await as(ADMIN, 'SELECT * FROM public.bw_pay_event_members($1, $2, $3, $4)', [FEST, 'zelle', '2026-07-06', null]);
await as(ADMIN, 'SELECT * FROM public.bw_pay_member($1, $2, $3, $4, $5)', [OLD, MARTA, 'cash', '2026-04-14', null]);
await db.exec(`UPDATE public.event_members SET paid_at = now() - interval '40 days' WHERE event_id = '${OLD}'`);
await as(ADMIN, 'SELECT * FROM public.bw_close_unconfirmed_payout($1, $2)', [OLD, MARTA]);
await as(MARTA, 'SELECT * FROM public.bw_confirm_payout_received($1)', [FEST]);
await as(JONAH, 'SELECT * FROM public.bw_confirm_payout_received($1)', [FEST]);

await db.exec(readFileSync(MIG, 'utf8'));

const UNDO = 'SELECT event_id, user_id, received_at, by_member FROM public.bw_undo_payout_received($1)';
const receipt = async (ev, u) => (await one('SELECT confirmed_by FROM public.payout_receipts WHERE event_id = $1 AND user_id = $2', [ev, u])) ?? null;
const paid = async (ev, u) => one('SELECT paid_at, paid_method FROM public.event_members WHERE event_id = $1 AND user_id = $2', [ev, u]);
const notices = async (u) => Number((await one(`SELECT count(*)::int AS n FROM public.notifications WHERE type = 'payment_received' AND data ->> 'user_id' = $1`, [u]))?.n ?? -1);

ok((await receipt(FEST, MARTA))?.confirmed_by === MARTA && (await notices(MARTA)) === 1, 'before: Marta’s “Received” closed her payout and told the admin');

// ── The member undoes their own "Received" ───────────────────────────────
const undone = await tryAs(MARTA, UNDO, [FEST]);
ok(!undone.error, `Marta can undo her “Received”${undone.error ? `: ${undone.error}` : ''}`);
ok(undone.rows?.[0]?.user_id === MARTA && undone.rows?.[0]?.received_at == null, 'the answer is her payout, not confirmed');
ok((await receipt(FEST, MARTA)) == null, 'her payout is open again (no receipt)');
const after = await paid(FEST, MARTA);
ok(after?.paid_at != null && after?.paid_method === 'zelle', 'it is still sent: date and method as the admin marked them');
ok((await notices(MARTA)) === 0, 'the admin’s “received” notice of that tap is gone');
ok((await receipt(FEST, JONAH))?.confirmed_by === JONAH && (await notices(JONAH)) === 1, 'Jonah’s “Received” and its notice stay');
const again = await tryAs(MARTA, 'SELECT * FROM public.bw_confirm_payout_received($1)', [FEST]);
ok(!again.error && (await receipt(FEST, MARTA))?.confirmed_by === MARTA, 'she can tap “Received” again');

// ── Narrow: only one's own, only one's own confirmation, only right after ──
const twice = await tryAs(MARTA, UNDO, [OLD]);
ok(twice.code === 'P0002' && (await receipt(OLD, MARTA)) != null, `a payout an admin closed is not hers to undo (${twice.code ?? 'accepted'})`);
const other = await tryAs(ADMIN, UNDO, [FEST]);
ok((other.rows ?? []).every((r) => r.user_id === ADMIN) && (await receipt(FEST, MARTA)) != null && (await receipt(FEST, JONAH)) != null,
  'an admin calling it touches only their own share, never a musician’s “Received”');
const outsider = await tryAs(OUTSIDER, UNDO, [FEST]);
ok(outsider.code === 'P0002', 'someone else gets nothing to undo');
await db.exec(`UPDATE public.payout_receipts SET received_at = now() - interval '11 minutes' WHERE event_id = '${FEST}' AND user_id = '${JONAH}'`);
const late = await tryAs(JONAH, UNDO, [FEST]);
ok(late.code === 'BW224' && (await receipt(FEST, JONAH)) != null, `after 10 minutes it is refused with BW224 (${late.code ?? 'accepted'})`);
await db.exec(`SELECT set_config('request.jwt.claims', '', false);`);
const anon = await db.query(`SET ROLE anon; SELECT public.bw_undo_payout_received('${FEST}')`).then(() => null, (e) => e.message);
await db.exec('RESET ROLE;');
ok(!!anon, 'not callable without signing in');

// ── Grants: a new function for signed-in users; nothing on the tables ─────
const g = await one(`SELECT has_function_privilege('authenticated', 'public.bw_undo_payout_received(uuid)', 'EXECUTE') AS auth,
                            has_function_privilege('anon', 'public.bw_undo_payout_received(uuid)', 'EXECUTE') AS anon,
                            has_table_privilege('authenticated', 'public.payout_receipts', 'DELETE') AS del`);
ok(g?.auth === true && g?.anon === false && g?.del === false, 'EXECUTE for signed-in users only; no table grant');
const rerun = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(rerun === null, `281 runs twice${rerun ? `: ${rerun}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
