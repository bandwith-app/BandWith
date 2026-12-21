// Migration 297 (12-20 review M3, contracts #170): "Keep this date". When a
// contract's gig moves, the admin can keep the date the client agreed: the
// gig date the warning was shown for is stored in contracts.gig_date_kept and
// the app stops warning until the gig moves again.
//
// PGlite with contracts as 006 / 075 / 093 left it (admin-only policies,
// authenticated with table privileges), then the migration under test (297
// file or /dev/null). Only a band admin writes and reads the column; a member,
// an outsider and anon don't; the migration runs twice.
// Failing first: with /dev/null as the migration there is no column to keep.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node contract_gig_date_kept.pglite.mjs <repo> <297-file>
//   node contract_gig_date_kept.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/297_contract_gig_date_kept.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, OUTSIDER, GIG, WEDDING] = [1, 2, 3, 4, 5, 6].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, event_date date);
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;

-- 006's table (with 093's columns), 075's admin-only policies.
CREATE TABLE public.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  title varchar(255) NOT NULL,
  type varchar(20) NOT NULL CHECK (type IN ('contract', 'rider')),
  status varchar(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'viewed', 'signed', 'expired')),
  event_name varchar(255), event_date date, client_name varchar(255), client_email varchar(255),
  content text, file_url text, sent_at timestamptz, viewed_at timestamptz, signed_at timestamptz, expires_at timestamptz,
  created_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
  version integer NOT NULL DEFAULT 1, view_token text);
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY contracts_select ON public.contracts FOR SELECT TO authenticated USING (public.bw_is_band_admin(band_id));
CREATE POLICY contracts_update ON public.contracts FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contracts TO authenticated;

INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}'), ('${OUTSIDER}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true);
-- The Hudson Valley wedding moved from Nov 21 to Nov 28; the signed contract still says Nov 21.
INSERT INTO public.events VALUES ('${GIG}', '${BAND}', '2026-11-28');
INSERT INTO public.contracts (id, band_id, event_id, title, type, status, event_date, client_name, signed_at)
VALUES ('${WEDDING}', '${BAND}', '${GIG}', 'Wedding performance agreement', 'contract', 'signed', '2026-11-21', 'Emma Parker', now());
`);

await db.exec(readFileSync(MIG, 'utf8'));

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${user}"}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const tryAs = async (user, q, params = []) => { try { return await as(user, q, params); } catch (e) { return { rows: [], error: e.message }; } };
const kept = async () => (await db.query(`SELECT gig_date_kept::text AS d FROM public.contracts WHERE id = $1`, [WEDDING]).catch(() => ({ rows: [] }))).rows[0]?.d;

const col = (await db.query(`SELECT data_type, is_nullable, column_default FROM information_schema.columns
                             WHERE table_schema = 'public' AND table_name = 'contracts' AND column_name = 'gig_date_kept'`)).rows[0];
ok(col?.data_type === 'date' && col?.is_nullable === 'YES' && col?.column_default == null, 'contracts.gig_date_kept: a nullable date, no default');
ok((await kept()) === null, 'no row changed by the migration (the contract keeps no date yet)');

// The admin taps "Keep this date" on the move to Nov 28.
const set = await tryAs(ADMIN, `UPDATE public.contracts SET gig_date_kept = '2026-11-28' WHERE id = $1 RETURNING gig_date_kept::text AS d`, [WEDDING]);
ok(!set.error && set.rows[0]?.d === '2026-11-28', `the admin keeps the date${set.error ? `: ${set.error}` : ''}`);
const read = await tryAs(ADMIN, `SELECT gig_date_kept::text AS d, status, event_date::text AS e FROM public.contracts WHERE id = $1`, [WEDDING]);
ok(read.rows[0]?.d === '2026-11-28' && read.rows[0]?.status === 'signed' && read.rows[0]?.e === '2026-11-21',
  'the admin reads it back; the contract stays signed, with its own date');

// Undo: back to none.
const undo = await tryAs(ADMIN, `UPDATE public.contracts SET gig_date_kept = NULL WHERE id = $1 RETURNING id`, [WEDDING]);
ok(!undo.error && undo.rows.length === 1 && (await kept()) === null, 'Undo clears it');

// A member (contracts are admin-only, 075) and an outsider neither read nor write it.
const memberRead = await tryAs(MEMBER, `SELECT gig_date_kept FROM public.contracts WHERE id = $1`, [WEDDING]);
ok(memberRead.rows.length === 0, 'a member does not see the contract');
const memberSet = await tryAs(MEMBER, `UPDATE public.contracts SET gig_date_kept = '2026-11-28' WHERE id = $1 RETURNING id`, [WEDDING]);
ok(memberSet.rows.length === 0 && (await kept()) === null, 'a member cannot keep a date');
const outsiderSet = await tryAs(OUTSIDER, `UPDATE public.contracts SET gig_date_kept = '2026-11-28' WHERE id = $1 RETURNING id`, [WEDDING]);
ok(outsiderSet.rows.length === 0 && (await kept()) === null, 'an outsider cannot keep a date');

const g = (await db.query(`SELECT has_column_privilege('authenticated', 'public.contracts', 'gig_date_kept', 'SELECT') AS sel,
                                  has_column_privilege('authenticated', 'public.contracts', 'gig_date_kept', 'UPDATE') AS upd,
                                  has_column_privilege('anon', 'public.contracts', 'gig_date_kept', 'SELECT') AS anon`)
  .catch(() => ({ rows: [] }))).rows[0];
ok(g?.sel === true && g?.upd === true && g?.anon === false, 'signed-in users may read and write the column (RLS decides whose); anon may not');

const rerun = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(rerun === null, `297 runs twice${rerun ? `: ${rerun}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
