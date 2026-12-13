// Migration 232 (external review 12-13, privacy P13 + P1): invitations stay
// private.
//
// P13: search masks an account's address, but after an invite from the search
// the Invited list (bw_band_invitations) and a direct read of band_invitations
// gave it in full. P1: the legacy policy "Users can join via invitation" let
// an invitee write their own band_members row (own fee, rejoin after removal).
//
// PGlite with the pieces as 052 / 073 / 166 left them, then the migration.
// Failing first: with /dev/null as the migration both leaks are there.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node invites_private.pglite.mjs <repo> [232-file]
//   node invites_private.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/232_invites_private.sql`;
const M166 = readFileSync(`${REPO}/supabase/migrations/166_band_invitations_admin.sql`, 'utf8');
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, NINA, MEMBER, OTHER_ADMIN] = [1, 2, 3, 4, 5].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
GRANT EXECUTE ON FUNCTION auth.uid(), auth.jwt() TO authenticated, anon;
CREATE TYPE public.user_role AS ENUM ('admin', 'member');

CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, full_name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, user_id uuid, role user_role DEFAULT 'member',
  is_active boolean DEFAULT true, left_at timestamptz, default_fee numeric, fee_percentage numeric);
CREATE TABLE public.band_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, email text, role text DEFAULT 'member',
  status text DEFAULT 'pending', invited_by uuid, token uuid DEFAULT gen_random_uuid(), created_at timestamptz DEFAULT now(),
  expires_at timestamptz DEFAULT now() + interval '7 days', email_sent_at timestamptz, accepted_at timestamptz, accepted_by uuid,
  UNIQUE (band_id, email));
ALTER TABLE public.band_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_invitations ENABLE ROW LEVEL SECURITY;
-- Supabase's default grants, as on prod (12-13).
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.band_members, public.band_invitations TO authenticated;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- 052
CREATE FUNCTION public.bw_has_pending_invite(p_band_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_invitations bi WHERE bi.band_id = p_band_id AND bi.status = 'pending'
    AND (bi.expires_at IS NULL OR bi.expires_at > now()) AND lower(bi.email) = lower(auth.jwt() ->> 'email')); $f$;
-- 073
CREATE POLICY "Users can join via invitation" ON public.band_members FOR INSERT TO authenticated
  WITH CHECK (((user_id = auth.uid()) AND (role = 'member'::user_role) AND bw_has_pending_invite(band_id)));
CREATE POLICY band_members_insert_admin ON public.band_members FOR INSERT TO authenticated WITH CHECK (bw_is_band_admin(band_id));
CREATE POLICY band_members_select_policy ON public.band_members FOR SELECT TO authenticated USING (true);
CREATE POLICY "Band admins can manage invitations" ON public.band_invitations FOR ALL TO authenticated
  USING (bw_is_band_admin(band_id)) WITH CHECK (bw_is_band_admin(band_id));
CREATE POLICY "Users can see their invitations" ON public.band_invitations FOR SELECT TO authenticated
  USING ((email = lower((auth.jwt() ->> 'email'::text))));
`);
await db.exec(M166);

await db.exec(`
INSERT INTO profiles VALUES ('${ADMIN}', 'ada@example.invalid', 'Ada Admin'), ('${NINA}', 'nina@example.invalid', 'Nina New'),
  ('${MEMBER}', 'marta@example.invalid', 'Marta Keys'), ('${OTHER_ADMIN}', 'otto@example.invalid', 'Otto Other');
INSERT INTO band_members (band_id, user_id, role) VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MEMBER}', 'member');
-- Nina was found by name (search shows ni•••@example.invalid) and invited; the
-- other invite went to an address with no account yet.
INSERT INTO band_invitations (band_id, email, invited_by) VALUES ('${BAND}', 'nina@example.invalid', '${ADMIN}'),
  ('${BAND}', 'new.drummer@example.invalid', '${ADMIN}');
`);

const as = async (uid, email, sql, params) => {
  try {
    const claims = JSON.stringify({ sub: uid, role: 'authenticated', email });
    await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows, n: r.affectedRows ?? r.rows.length };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};

await db.exec(readFileSync(MIG, 'utf8'));

// ── P13 ─────────────────────────────────────────────────────────────────────
let r = await as(ADMIN, 'ada@example.invalid', `SELECT * FROM bw_band_invitations($1) ORDER BY email`, [BAND]);
const nina = r.rows.find((x) => x.email?.startsWith('ni'));
const fresh = r.rows.find((x) => x.email?.startsWith('new.'));
ok(!r.error && r.rows.length === 2, `the admin still lists both invites (${r.error ?? r.rows.length})`);
ok(nina?.email === 'ni•••@example.invalid', `P13: an account's address is masked in the Invited list (${nina?.email})`);
ok(!JSON.stringify(r.rows).includes('nina@example.invalid'), 'P13: the full address is nowhere in the answer');
ok(nina?.email_hidden === true && nina?.invitee_name === 'Nina New' && nina?.has_account === true, `the hidden one says so and carries the name (${JSON.stringify({ h: nina?.email_hidden, n: nina?.invitee_name })})`);
ok(fresh?.email === 'new.drummer@example.invalid' && fresh?.email_hidden === false && fresh?.invitee_name == null,
  `an address with no account stays in full, for the invite e-mail (${fresh?.email})`);
r = await as(ADMIN, 'ada@example.invalid', `SELECT email FROM band_invitations WHERE band_id = $1`, [BAND]);
ok(!!r.error || r.rows.length === 0, `P13: no direct read of band_invitations (${r.error ?? JSON.stringify(r.rows)})`);
r = await as(ADMIN, 'ada@example.invalid', `INSERT INTO band_invitations (band_id, email) VALUES ($1, 'x@example.invalid')`, [BAND]);
ok(!!r.error, 'P13: no direct write either (invite-member, on the service role, writes it)');
r = await as(NINA, 'nina@example.invalid', `SELECT id FROM band_invitations`, []);
ok(!!r.error || r.rows.length === 0, 'the invitee reads no row directly either (bw_my_pending_invitations does that)');
r = await as(MEMBER, 'marta@example.invalid', `SELECT * FROM bw_band_invitations($1)`, [BAND]);
ok(!!r.error, 'a plain member gets no Invited list');
r = await as(OTHER_ADMIN, 'otto@example.invalid', `SELECT * FROM bw_band_invitations($1)`, [BAND]);
ok(!!r.error, "another band's admin gets no Invited list");

// ── P1 ──────────────────────────────────────────────────────────────────────
r = await as(NINA, 'nina@example.invalid', `INSERT INTO band_members (band_id, user_id, role, default_fee, fee_percentage) VALUES ($1, $2, 'member', 9999, 90)`, [BAND, NINA]);
ok(!!r.error, `P1: an invitee cannot write their own membership (own fee) (${r.error ?? 'inserted'})`);
const stray = (await db.query(`SELECT count(*)::int AS n FROM band_members WHERE user_id = $1`, [NINA])).rows[0].n;
ok(stray === 0, `P1: no membership row for the invitee (${stray})`);
r = await as(ADMIN, 'ada@example.invalid', `INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [BAND, OTHER_ADMIN]);
ok(!r.error, `the admin's own insert policy is untouched (${r.error ?? 'ok'})`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
