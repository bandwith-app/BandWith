// Migration 254 (UX audit 12-15, D-3 D-4 D-9 E-1): a member can follow their
// pay (who sent it, "I haven't received this" telling the admins, a notice
// when a payout is sent) and an admin can hand the band over on a plan with
// one admin, with plans enforced, without the plan guard getting in the way.
//
// PGlite with band_members and event_members as 071 / 113 / 161 / 221 left
// them (the guards taken from their migrations), then the migration.
// Failing first: with /dev/null as the migration the RPCs are missing, no
// notice is written and a Free admin can't hand over.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node member_pay_handover.pglite.mjs <repo> [254-file]
//
// Then 261's bw_close_unconfirmed_payout over 221's (Codex audit 12-17, 02 #5):
// a payout the musician flagged as not arrived can't be closed as paid.
// With /dev/null as a fourth argument (after the 254 file) 261 is not loaded
// and that check fails.
//
// Then 264 (Codex delta 12-17): a payout notice is in its gig's currency
// (M1: a EUR gig of a USD band says €), and the admins' private notices
// (payout_flagged, payout_received, join_request) are read only by a current
// admin of their band (H5: after a hand-over the old admin reads them no
// more; their other notices stay; rev 2 #4: and rewriting a notice's kind,
// band, type or recipient is refused, marking it read is not). With /dev/null as a fifth argument 264 is
// not loaded and those checks fail.
//   node member_pay_handover.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/254_member_pay_and_admin_handover.sql`;
const F261 = process.argv[4] ?? `${REPO}/supabase/migrations/261_audit_1217_logic.sql`;
const F264 = process.argv[5] ?? `${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`;
const migration = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** One function's definition as its migration writes it ($$ or $function$ bodies). */
const fnFrom = (file, name) => {
  const src = migration(file);
  const start = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (start < 0) throw new Error(`${name} not in ${file}`);
  const tag = src.slice(start, start + 600).includes('$function$') ? '$function$;' : '\n$$;';
  const end = src.indexOf(tag, start);
  return src.slice(start, end + tag.length);
};

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, MIKE, MARTA, JONAH, WEDDING, AHEAD, OUTSIDER, OTHER_BAND, STRANGER, LISBON] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION auth.role() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, pricing_currency text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, user_id uuid, role text DEFAULT 'member',
  is_active boolean DEFAULT true, default_fee numeric, fee_percentage numeric);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, title text, event_type text, status text,
  event_date date, fee numeric, currency text);
CREATE TABLE public.event_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE, user_id uuid NOT NULL,
  status text DEFAULT 'pending', fee numeric(10,2), paid_at timestamptz, paid_method text, paid_on date, paid_note text, UNIQUE (event_id, user_id));
CREATE TABLE public.payout_receipts (event_id uuid NOT NULL, user_id uuid NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid, amount numeric(10,2), PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (event_id, user_id) REFERENCES public.event_members (event_id, user_id) ON DELETE CASCADE);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255),
  body text, data jsonb DEFAULT '{}', read boolean DEFAULT false, read_at timestamptz, created_at timestamptz DEFAULT now());
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.plan_limits (plan text, key text, value integer);
INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
INSERT INTO public.plan_limits VALUES ('free', 'admins', 1);
CREATE FUNCTION public.bw_band_effective_plan(p_band_id uuid, p_at timestamptz) RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'free' $$;
-- Supabase's default grants.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
-- As on Supabase: what a migration creates is granted to the API roles unless it revokes it.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
REVOKE ALL ON public.payout_receipts FROM authenticated;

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
-- A payout marked as the app does it (221's bw_pay_member, trimmed to the update).
CREATE FUNCTION public.bw_pay_member(p_event_id uuid, p_user_id uuid, p_method text DEFAULT NULL) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.bw_can_manage_event(p_event_id) THEN RAISE EXCEPTION 'Only band admins can mark payouts' USING ERRCODE = '42501'; END IF;
  UPDATE event_members em SET paid_at = coalesce(em.paid_at, now()), paid_method = p_method WHERE em.event_id = p_event_id AND em.user_id = p_user_id;
END; $f$;
CREATE FUNCTION public.bw_unpay_member(p_event_id uuid, p_user_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN UPDATE event_members em SET paid_at = NULL WHERE em.event_id = p_event_id AND em.user_id = p_user_id; END; $f$;
CREATE FUNCTION public.bw_confirm_payout_received(p_event_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  INSERT INTO payout_receipts (event_id, user_id, received_at, confirmed_by, amount)
  SELECT em.event_id, em.user_id, now(), auth.uid(), em.fee FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = auth.uid() AND em.paid_at IS NOT NULL
  ON CONFLICT DO NOTHING;
END; $f$;
GRANT EXECUTE ON FUNCTION public.bw_pay_member(uuid, uuid, text), public.bw_unpay_member(uuid, uuid), public.bw_confirm_payout_received(uuid) TO authenticated;
`);
// The live guards on band_members: 071 (only admins change roles), 113 (last
// admin, deferred), 161 (plan guard on admins).
await db.exec(fnFrom('071_member_permissions.sql', 'bw_guard_band_member_update'));
await db.exec(`CREATE TRIGGER bw_guard_band_member_update BEFORE UPDATE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_guard_band_member_update();`);
await db.exec(fnFrom('113_band_members_last_admin_and_instrument.sql', 'bw_guard_last_admin'));
await db.exec(`CREATE CONSTRAINT TRIGGER bw_guard_last_admin AFTER UPDATE OR DELETE ON public.band_members
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.bw_guard_last_admin();`);
await db.exec(fnFrom('161_plan_guards.sql', 'bw_plan_count').replace(/WHEN 'quotes_sent_month'[\s\S]*?WHEN 'admins'/, "WHEN 'admins'").replace(/WHEN 'custom_templates'[\s\S]*?ELSE 0/, 'ELSE 0'));
await db.exec(fnFrom('161_plan_guards.sql', 'bw_plan_guard'));
await db.exec(fnFrom('161_plan_guards.sql', 'bw_trg_plan_admins'));
await db.exec(`CREATE TRIGGER bw_plan_admins BEFORE INSERT OR UPDATE OF role, is_active, band_id ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_admins();`);

await db.exec(`
INSERT INTO auth.users VALUES ('${MIKE}'), ('${MARTA}'), ('${JONAH}'), ('${OUTSIDER}'), ('${STRANGER}');
INSERT INTO public.profiles VALUES ('${MIKE}', 'Mike Rivera', 'en'), ('${MARTA}', 'Marta Lopez', 'es'), ('${JONAH}', 'Jonah Park', 'en'),
  ('${OUTSIDER}', 'Olivia Out', 'en');
INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static', 'USD'), ('${OTHER_BAND}', 'Other', 'EUR');
INSERT INTO public.band_members (band_id, user_id, role) VALUES
  ('${BAND}', '${MIKE}', 'admin'), ('${BAND}', '${MARTA}', 'member'), ('${BAND}', '${JONAH}', 'member'),
  ('${OTHER_BAND}', '${OUTSIDER}', 'admin');
INSERT INTO public.events VALUES
  ('${WEDDING}', '${BAND}', '${MIKE}', 'Hoboken wedding', 'gig', 'confirmed', '2026-12-06', 2400),
  ('${AHEAD}', '${BAND}', '${MIKE}', 'New Year''s Eve', 'gig', 'confirmed', '2099-12-31', 3000);
INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES
  ('${WEDDING}', '${MIKE}', 'confirmed', 300), ('${WEDDING}', '${MARTA}', 'confirmed', 200), ('${WEDDING}', '${JONAH}', 'confirmed', 250),
  ('${AHEAD}', '${MARTA}', 'confirmed', 200);
`);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message, code: e.code }; } };
const notes = async (user) => (await db.query(`SELECT type, title, body, data FROM public.notifications WHERE user_id = $1 ORDER BY created_at, title`, [user])).rows;

// Before: a Free admin can't make anyone else admin (the guard counts them).
const before = await tryAs(MIKE, `UPDATE public.band_members SET role = 'admin' WHERE band_id = $1 AND user_id = $2`, [BAND, JONAH]);
ok(/BW_PLAN_LIMIT:admins/.test(before.error ?? ''), 'before 254: a Free band refuses a second admin (the trap E-1 is about)');

await db.exec(readFileSync(MIG, 'utf8'));

// ── Payout sent: the sender is kept, the member is told in their language ──
await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2, $3)', [WEDDING, MARTA, 'zelle']);
let marta = await notes(MARTA);
ok(marta.length === 1 && marta[0].type === 'fee_changed' && marta[0].data?.kind === 'payout_sent', 'a payout marked sent tells the member (fee_changed · payout_sent, pushed)');
ok(marta[0]?.title === 'Mike te ha enviado $200', `in their language, first name + band currency: "${marta[0]?.title}"`);
ok(/Hoboken wedding · Zelle/.test(marta[0]?.body ?? ''), `the body names the gig and the method: "${marta[0]?.body}"`);
ok(marta[0]?.data?.event_id === WEDDING, 'the notice opens the gig');

await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2)', [WEDDING, MIKE]);
ok((await notes(MIKE)).length === 0, 'an admin paying their own share is not told');

let r = await tryAs(MARTA, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.length === 1 && r.rows[0].user_id === MARTA && r.rows[0].paid_by_name === 'Mike Rivera', 'the member reads who sent it, only their own row');
r = await tryAs(MIKE, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.length === 2, 'the admin reads every row of the gig they manage');
r = await tryAs(JONAH, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.length === 0, "another member reads nothing of Marta's payout");
r = await tryAs(MARTA, 'SELECT * FROM public.payout_notes');
ok(!!r.error, 'the table itself has no grant');

// ── "I haven't received this" ──
r = await tryAs(MARTA, 'SELECT public.bw_flag_payout($1, $2)', [WEDDING, 'Nothing on Zelle yet']);
ok(!r.error && r.rows?.[0]?.bw_flag_payout, `the member flags a sent payout${r.error ? ': ' + r.error : ''}`);
let mike = await notes(MIKE);
ok(mike.length === 1 && mike[0].type === 'payment_due' && mike[0].data?.kind === 'payout_flagged', 'the admins are told (payment_due · payout_flagged, pushed)');
ok(mike[0]?.title === "Marta hasn't received $200", `in the admin's language: "${mike[0]?.title}"`);
ok(/Nothing on Zelle yet/.test(mike[0]?.body ?? ''), 'with the member\'s note');
await tryAs(MARTA, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
ok((await notes(MIKE)).length === 1, 'a second tap the same day does not tell the admins again');
r = await tryAs(MARTA, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.[0]?.flagged_at && r.rows[0].flag_note === 'Nothing on Zelle yet', 'the flag is kept (it pauses the 30-day close in the app)');

r = await tryAs(JONAH, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
ok(!r.error, 'an owed payout (never sent) can be flagged too');
r = await tryAs(MARTA, 'SELECT public.bw_flag_payout($1)', [AHEAD]);
ok(!!r.error, 'a gig not played yet cannot be flagged');
r = await tryAs(STRANGER, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
ok(!!r.error, 'someone not on the gig cannot flag it');
r = await tryAs(OUTSIDER, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
ok(!!r.error, 'another band\'s admin cannot flag it');

// ── "Received": the flag goes, the sender is told quietly ──
await tryAs(MARTA, 'SELECT public.bw_confirm_payout_received($1)', [WEDDING]);
r = await tryAs(MARTA, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.[0] && r.rows[0].flagged_at === null, '"Received" clears the flag');
mike = await notes(MIKE);
ok(mike.some((n) => n.type === 'payment_received' && n.title === 'Marta received $200'), 'the admin who sent it gets a quiet "received" (not pushed)');
r = await tryAs(MARTA, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
ok(!!r.error, 'a payout already received cannot be flagged');

// Unmarking forgets the sender; marking again clears a flag.
await tryAs(JONAH, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2)', [WEDDING, JONAH]);
r = await tryAs(JONAH, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.[0]?.flagged_at === null && r.rows[0].paid_by === MIKE, 'a payout marked after a flag clears it');
await tryAs(MIKE, 'SELECT public.bw_unpay_member($1, $2)', [WEDDING, JONAH]);
r = await tryAs(JONAH, 'SELECT * FROM public.bw_payout_notes($1)', [[WEDDING]]);
ok(r.rows?.[0]?.paid_by === null, 'unmarked: the sender goes');

// ── 261: a flagged payout can't be closed as paid ──
{
  await db.exec('RESET ROLE;');
  await db.exec(fnFrom('221_payouts_confirmed.sql', 'bw_close_unconfirmed_payout'));
  const src = readFileSync(F261, 'utf8');
  const at = src.indexOf('CREATE OR REPLACE FUNCTION public.bw_close_unconfirmed_payout(');
  if (at >= 0) await db.exec(src.slice(at, src.indexOf('\n$$;', at) + 4));
  await db.exec('GRANT EXECUTE ON FUNCTION public.bw_close_unconfirmed_payout(uuid, uuid) TO authenticated;');
  const receipt = async () => (await db.query(`SELECT confirmed_by FROM public.payout_receipts WHERE event_id = $1 AND user_id = $2`, [WEDDING, JONAH])).rows;
  // Mike sent Jonah's share 40 days ago; Jonah says it never arrived.
  await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2)', [WEDDING, JONAH]);
  await db.exec(`RESET ROLE; UPDATE public.event_members SET paid_at = now() - interval '40 days' WHERE event_id = '${WEDDING}' AND user_id = '${JONAH}';`);
  await tryAs(JONAH, 'SELECT public.bw_flag_payout($1)', [WEDDING]);
  r = await tryAs(MIKE, 'SELECT * FROM public.bw_close_unconfirmed_payout($1, $2)', [WEDDING, JONAH]);
  await db.exec('RESET ROLE;');
  ok(/has not arrived/.test(r.error ?? '') && (await receipt()).length === 0,
    `261: a payout flagged as not arrived is not closed (${r.error ?? 'closed'}, receipts ${(await receipt()).length})`);
  // A new payout clears the flag (254); 30 days on, it can be closed.
  await tryAs(MIKE, 'SELECT public.bw_unpay_member($1, $2)', [WEDDING, JONAH]);
  await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2)', [WEDDING, JONAH]);
  await db.exec(`RESET ROLE; UPDATE public.event_members SET paid_at = now() - interval '40 days' WHERE event_id = '${WEDDING}' AND user_id = '${JONAH}';`);
  r = await tryAs(MIKE, 'SELECT * FROM public.bw_close_unconfirmed_payout($1, $2)', [WEDDING, JONAH]);
  await db.exec('RESET ROLE;');
  const closed = await receipt();
  ok(!r.error && closed.length === 1 && closed[0].confirmed_by === MIKE, `261: with no flag it closes as before (${r.error ?? 'ok'})`);
  r = await tryAs(MARTA, 'SELECT * FROM public.bw_close_unconfirmed_payout($1, $2)', [WEDDING, JONAH]);
  await db.exec('RESET ROLE;');
  ok(!!r.error, '261: still admins only');
  // Back as it was for the checks below.
  await db.exec(`DELETE FROM public.payout_receipts WHERE event_id = '${WEDDING}' AND user_id = '${JONAH}';`);
  await tryAs(MIKE, 'SELECT public.bw_unpay_member($1, $2)', [WEDDING, JONAH]);
  await db.exec('RESET ROLE;');
}

// ── 264: the gig's currency (M1); the admins' private notices for current admins only (H5) ──
const kindsAs = async (user) => (await as(user, `SELECT coalesce(data ->> 'kind', type) AS k FROM public.notifications ORDER BY 1`)).rows.map((x) => x.k);
{
  await db.exec('RESET ROLE;');
  // 073's read and update policies, as live before 264.
  await db.exec(`ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "notifications_select_own" ON public.notifications AS PERMISSIVE FOR SELECT TO public USING ((user_id = auth.uid()));
    CREATE POLICY "notifications_update_own" ON public.notifications AS PERMISSIVE FOR UPDATE TO public
      USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));`);
  const src = readFileSync(F264, 'utf8');
  for (const name of ['bw_payout_note_money', 'bw_trg_payout_sent', 'bw_trg_payout_received', 'bw_flag_payout']) {
    const at = src.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
    if (at >= 0) await db.exec(src.slice(at, src.indexOf('\n$$;', at) + 4));
  }
  const pol = src.indexOf('DROP POLICY IF EXISTS "notifications_select_own"');
  // The policy and (rev 2 #4) the UPDATE grant narrowed to the read state.
  const polEnd = src.indexOf('-- end of 3.', pol);
  if (pol >= 0) await db.exec(src.slice(pol, polEnd >= 0 ? polEnd : src.indexOf('\n\n', pol)));

  // M1: a gig in Lisbon, in euros, for a USD band.
  await db.exec(`INSERT INTO public.events VALUES ('${LISBON}', '${BAND}', '${MIKE}', 'Lisbon festival', 'gig', 'confirmed', '2026-12-05', 1800, 'EUR');
    INSERT INTO public.event_members (event_id, user_id, status, fee) VALUES ('${LISBON}', '${MARTA}', 'confirmed', 150);`);
  await tryAs(MIKE, 'SELECT public.bw_pay_member($1, $2, $3)', [LISBON, MARTA, 'wise']);
  await db.exec('RESET ROLE;');
  const sent = (await notes(MARTA)).find((n) => n.data?.kind === 'payout_sent' && n.data?.event_id === LISBON);
  ok(sent?.title === 'Mike te ha enviado €150', `264 (M1): the payout notice is in the gig's currency: "${sent?.title}"`);
  await tryAs(MARTA, 'SELECT public.bw_flag_payout($1)', [LISBON]);
  await db.exec('RESET ROLE;');
  const flagged = (await notes(MIKE)).find((n) => n.data?.kind === 'payout_flagged' && n.data?.event_id === LISBON);
  ok(flagged?.title === "Marta hasn't received €150", `264 (M1): so is the admins' "not received": "${flagged?.title}"`);
  await tryAs(MARTA, 'SELECT public.bw_confirm_payout_received($1)', [LISBON]);
  await db.exec('RESET ROLE;');
  const got = (await notes(MIKE)).find((n) => n.data?.kind === 'payout_received' && n.data?.event_id === LISBON);
  ok(got?.title === 'Marta received €150', `264 (M1): and the "received": "${got?.title}"`);
  ok((await notes(MARTA)).some((n) => n.data?.kind === 'payout_sent' && n.data?.event_id === WEDDING && n.title === 'Mike te ha enviado $200'),
    '264 (M1): a gig in the band\'s currency reads as before');

  // H5: an applicant's join request to Mike, and an ordinary notice.
  await db.exec(`INSERT INTO public.notifications (user_id, band_id, type, title, body, data) VALUES
    ('${MIKE}', '${BAND}', 'system', 'Sam Lee wants to join Velvet Static', 'sam.lee@example.com',
     '{"kind": "join_request", "email": "sam.lee@example.com", "invited_email": "sam@example.com"}'),
    ('${MIKE}', '${BAND}', 'event_update', 'Soundcheck moved', '', '{}');`);
  const k = await kindsAs(MIKE);
  ok(['join_request', 'payout_flagged', 'payout_received', 'event_update'].every((x) => k.includes(x)),
    `264 (H5): an admin reads the admins' notices (${k.join(', ')})`);
  await db.exec('RESET ROLE;');
}

// A client's own transaction, several statements (BEGIN … COMMIT), as that user.
const txAs = async (user, sql) => {
  try {
    await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}","role":"authenticated"}', false);`);
    await db.exec(sql);
    return { error: null };
  } catch (e) {
    try { await db.exec('ROLLBACK;'); } catch { /* none open */ }
    return { error: e.message };
  } finally {
    await db.exec('RESET ROLE;');
  }
};
const adminsOf = async (band) => Number((await db.query(`SELECT count(*)::int AS n FROM public.band_members WHERE band_id = $1 AND role = 'admin' AND coalesce(is_active, true)`, [band])).rows[0].n);
const marksLeft = async () => Number((await db.query('SELECT count(*)::int AS n FROM public.band_admin_handover_marks')).rows[0]?.n ?? -1);

// ── The hand-over bypass cannot be forged (hub 12-15: the pattern of 250's bulk marks, #615) ──
// A client that sets the old session setting, for this transaction or the session, bypasses nothing.
r = await txAs(MIKE, `BEGIN; SELECT set_config('bw.admin_handover', '${BAND}:${JONAH}', true);
  UPDATE public.band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${JONAH}'; COMMIT;`);
ok(/BW_PLAN_LIMIT:admins/.test(r.error ?? ''), 'a client-set transaction setting does not bypass the plan guard');
r = await txAs(MIKE, `SELECT set_config('bw.admin_handover', '${BAND}:${JONAH}', false);
  UPDATE public.band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${JONAH}';`);
ok(/BW_PLAN_LIMIT:admins/.test(r.error ?? ''), 'a client-set session setting does not bypass the plan guard');
await db.exec(`SELECT set_config('bw.admin_handover', '', false);`);
// Nor can a client write the mark, read it, or call the helper that writes it.
r = await tryAs(MIKE, `INSERT INTO public.band_admin_handover_marks (txid, band_id, user_id) VALUES (txid_current(), $1, $2)`, [BAND, JONAH]);
ok(!!r.error, 'a client cannot write a hand-over mark');
r = await tryAs(MIKE, `SELECT * FROM public.band_admin_handover_marks`);
ok(!!r.error, 'a client cannot read the marks');
r = await tryAs(MIKE, `SELECT public.bw_admin_handover_mark($1, $2, true)`, [BAND, JONAH]);
ok(!!r.error, 'a client cannot call the helper that writes the mark');
r = await txAs(MIKE, `BEGIN; SELECT public.bw_admin_handover_mark('${BAND}', '${JONAH}', true);
  UPDATE public.band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${JONAH}'; COMMIT;`);
ok(!!r.error, 'not even inside its own transaction');
ok((await adminsOf(BAND)) === 1, 'after every try the band still has its one admin');

// ── Hand over the band (Free, plans enforced, one admin) ──
r = await tryAs(OUTSIDER, 'SELECT public.bw_hand_over_admin($1, $2)', [BAND, JONAH]);
ok(!!r.error, 'the admin of another band cannot hand this one over');
r = await tryAs(MARTA, 'SELECT public.bw_hand_over_admin($1, $2)', [BAND, JONAH]);
ok(!!r.error, 'a member cannot hand the band over');
r = await tryAs(MIKE, 'SELECT public.bw_hand_over_admin($1, $2)', [BAND, STRANGER]);
ok(!!r.error, 'only to an active member of the band');
r = await tryAs(MIKE, 'SELECT public.bw_hand_over_admin($1, $2)', [BAND, JONAH]);
ok(!r.error, `a Free admin hands the band over${r.error ? ': ' + r.error : ''}`);
const roles = Object.fromEntries((await db.query('SELECT user_id, role FROM public.band_members WHERE band_id = $1', [BAND])).rows.map((x) => [x.user_id, x.role]));
ok(roles[JONAH] === 'admin' && roles[MIKE] === 'member', 'Jonah is the admin, Mike a member');
{
  const k = await kindsAs(MIKE);
  await db.exec('RESET ROLE;');
  ok(!k.some((x) => ['join_request', 'payout_flagged', 'payout_received'].includes(x)) && k.includes('event_update'),
    `264 (H5): after the hand-over Mike reads no payout or join-request notice of the band, his others stay (${k.join(', ')})`);
  const rows = Number((await db.query(`SELECT count(*)::int AS n FROM public.notifications WHERE user_id = $1 AND data ->> 'kind' IN ('join_request', 'payout_flagged', 'payout_received')`, [MIKE])).rows[0].n);
  ok(rows >= 3, `264 (H5): the rows stay (${rows})`);
  // Rev 2 #4: rewriting his own rows' kind or band doesn't make them readable again.
  for (const [what, set] of [['the kind', `data = '{}'::jsonb`], ['the band', 'band_id = NULL'], ['the type', `type = 'event_update'`], ['the recipient', `user_id = '${MIKE}'`]]) {
    const w = await tryAs(MIKE, `UPDATE public.notifications SET ${set}`);
    await db.exec('RESET ROLE;');
    const after = await kindsAs(MIKE);
    await db.exec('RESET ROLE;');
    ok(!!w.error && !after.some((x) => ['join_request', 'payout_flagged', 'payout_received'].includes(x)),
      `264 rev 2 (#4): Mike can't rewrite ${what} of his notices (${w.error || 'updated'}; reads ${after.join(', ')})`);
  }
  const markRead = await tryAs(MIKE, `UPDATE public.notifications SET read = true, read_at = now() WHERE type = 'event_update'`);
  await db.exec('RESET ROLE;');
  const readNow = Number((await db.query(`SELECT count(*)::int AS n FROM public.notifications WHERE user_id = $1 AND type = 'event_update' AND read`, [MIKE])).rows[0].n);
  ok(!markRead.error && readNow > 0, `264 rev 2 (#4): marking his notices read still works (${markRead.error || readNow})`);
}
ok((await adminsOf(BAND)) === 1, 'one admin at commit, never zero');
ok((await marksLeft()) === 0, 'no hand-over mark is left after the call');
r = await tryAs(JONAH, 'SELECT public.bw_hand_over_admin($1, $2)', [BAND, MIKE]);
ok(!r.error && (await adminsOf(BAND)) === 1, 'and back again: still one admin');
r = await tryAs(MIKE, 'SELECT public.bw_hand_over_admin($1, $2)', [BAND, JONAH]);
ok(!r.error, 'and to Jonah again');
// The mark lived only in that transaction: a later plain promotion in a new one is refused.
r = await txAs(JONAH, `BEGIN; UPDATE public.band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${MIKE}'; COMMIT;`);
ok(/BW_PLAN_LIMIT:admins/.test(r.error ?? ''), 'the bypass does not outlive the hand-over transaction');
ok((await notes(JONAH)).some((n) => n.type === 'member_role_changed' && n.title === "You're the admin of Velvet Static"), 'the new admin is told');
r = await tryAs(MIKE, `DELETE FROM public.band_members WHERE band_id = $1 AND user_id = $2`, [BAND, MIKE]);
ok(!r.error, 'then Mike can leave the band');
// The bypass is for that one swap: a plain promotion is still refused.
r = await tryAs(JONAH, `UPDATE public.band_members SET role = 'admin' WHERE band_id = $1 AND user_id = $2`, [BAND, MARTA]);
ok(/BW_PLAN_LIMIT:admins/.test(r.error ?? ''), 'a second admin is still refused on Free (plan_limits untouched)');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
