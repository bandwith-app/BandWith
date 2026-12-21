// Migration 297 (12-20 block 6 review):
// M3 (#170) "Keep this date". When a contract's gig moves, the admin can keep
// the date the client agreed: the gig date the warning was shown for is
// stored in contracts.gig_date_kept and the app stops warning until the gig
// moves again. Only a band admin writes and reads the column.
// M1 (#167) the client's contract link: bw_contract_share_link (admins only)
// gives the contract its token; bw_contract_view (anyone with the token)
// returns only that contract's printable fields, never a rider's or another
// contract's; a contract changed after sending shows "updating" only; the
// client's first open marks it Viewed (not the band's, not a preview).
// contracts.emailed_at is there for send-email's one-a-minute rule.
//
// PGlite with contracts as 006 / 075 / 093 left it (admin-only policies,
// authenticated with table privileges, view_token checked and unique), then
// the migration under test (297 file or /dev/null); the migration runs twice.
// Failing first: with /dev/null there is no column, no link and no page.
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
const [BAND, ADMIN, MEMBER, OUTSIDER, GIG, WEDDING, GALA, RIDER, OTHER_BAND, OTHER_ADMIN, OTHER] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(id);
const RIDER_TOKEN = 'a'.repeat(64);
const OTHER_TOKEN = 'c'.repeat(64);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, settings jsonb DEFAULT '{}', pricing_settings jsonb DEFAULT '{}', pricing_currency text, owner_notes text);
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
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
  version integer NOT NULL DEFAULT 1, view_token text CHECK (view_token IS NULL OR view_token ~ '^[0-9a-f]{64}$'));
CREATE UNIQUE INDEX idx_contracts_view_token ON public.contracts(view_token) WHERE view_token IS NOT NULL;
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY contracts_select ON public.contracts FOR SELECT TO authenticated USING (public.bw_is_band_admin(band_id));
CREATE POLICY contracts_update ON public.contracts FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contracts TO authenticated;

INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}'), ('${OUTSIDER}'), ('${OTHER_ADMIN}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true), ('${OTHER_BAND}', '${OTHER_ADMIN}', 'admin', true);
INSERT INTO public.bands (id, name, pricing_currency, owner_notes) VALUES ('${BAND}', 'Velvet Static', 'USD', 'private'), ('${OTHER_BAND}', 'Brass Lanterns', 'EUR', NULL);
-- The Hudson Valley wedding moved from Nov 21 to Nov 28; the signed contract still says Nov 21.
INSERT INTO public.events VALUES ('${GIG}', '${BAND}', '2026-11-28');
INSERT INTO public.contracts (id, band_id, event_id, title, type, status, event_date, client_name, signed_at)
VALUES ('${WEDDING}', '${BAND}', '${GIG}', 'Wedding performance agreement', 'contract', 'signed', '2026-11-21', 'Emma Parker', now());
-- Sent to Northwind; a rider with its venue link; another band's contract with a link.
INSERT INTO public.contracts (id, band_id, title, type, status, event_name, event_date, client_name, client_email, content, sent_at)
VALUES ('${GALA}', '${BAND}', 'Year-end gala agreement', 'contract', 'sent', 'Year-End Gala', '2026-12-12', 'Northwind Conferences', 'events@northwind.example',
        'Fee & payment: the fee is $3,600.', now() - interval '2 days');
INSERT INTO public.contracts (id, band_id, title, type, status, client_name, view_token)
VALUES ('${RIDER}', '${BAND}', 'Stage & tech rider', 'rider', 'sent', 'Glenwood Manor', '${RIDER_TOKEN}'),
       ('${OTHER}', '${OTHER_BAND}', 'Spring dance agreement', 'contract', 'sent', 'Hoboken Hall', '${OTHER_TOKEN}');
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

// ── M1: the client's contract link ─────────────────────────────────────────
const anon = async (q, params = []) => {
  await db.exec(`SET ROLE anon; SELECT set_config('request.jwt.claims', '', false);`);
  try { return await db.query(q, params); } catch (e) { return { rows: [], error: e.message }; } finally { await db.exec('RESET ROLE;'); }
};
const link = await tryAs(ADMIN, 'SELECT public.bw_contract_share_link($1) AS t', [GALA]);
const token = link.rows[0]?.t;
ok(/^[0-9a-f]{64}$/.test(token ?? ''), `the admin gets the gala contract a 64-hex token${link.error ? `: ${link.error}` : ''}`);
const again = await tryAs(ADMIN, 'SELECT public.bw_contract_share_link($1) AS t', [GALA]);
ok(!!token && again.rows[0]?.t === token, 'asked again, the same token (the link already sent keeps working)');
const byMember = await tryAs(MEMBER, 'SELECT public.bw_contract_share_link($1) AS t', [WEDDING]);
const byOutsider = await tryAs(OUTSIDER, 'SELECT public.bw_contract_share_link($1) AS t', [WEDDING]);
const byOtherAdmin = await tryAs(OTHER_ADMIN, 'SELECT public.bw_contract_share_link($1) AS t', [WEDDING]);
const wedToken = (await db.query(`SELECT view_token FROM public.contracts WHERE id = $1`, [WEDDING])).rows[0]?.view_token;
ok(/Not allowed/.test(byMember.error ?? '') && /Not allowed/.test(byOutsider.error ?? '') && /Not allowed/.test(byOtherAdmin.error ?? '') && wedToken == null,
  'a member, an outsider and another band\'s admin cannot make a link (and none is made)');
const byAnon = await anon('SELECT public.bw_contract_share_link($1) AS t', [WEDDING]);
ok(!!byAnon.error && /permission denied|does not exist/.test(byAnon.error), 'anon cannot call bw_contract_share_link');
const forRider = await tryAs(ADMIN, 'SELECT public.bw_contract_share_link($1) AS t', [RIDER]);
ok(!!forRider.error, 'a rider keeps its own link (bw_rider_share_link)');

const view = async (t, preview) => anon(preview === undefined ? 'SELECT public.bw_contract_view($1) AS v' : 'SELECT public.bw_contract_view($1, $2) AS v', preview === undefined ? [t] : [t, preview]);
const seen = async () => (await db.query(`SELECT status, viewed_at FROM public.contracts WHERE id = $1`, [GALA])).rows[0];
const pv = await view(token, true);
ok(pv.rows[0]?.v?.title === 'Year-end gala agreement' && (await seen())?.viewed_at == null && (await seen())?.status === 'sent',
  `the band's preview shows it and marks nothing${pv.error ? `: ${pv.error}` : ''}`);
const asBand = await tryAs(ADMIN, 'SELECT public.bw_contract_view($1) AS v', [token]);
ok(asBand.rows[0]?.v?.title === 'Year-end gala agreement' && (await seen())?.viewed_at == null, 'a band member opening it marks nothing');
const v1 = await view(token);
const got = v1.rows[0]?.v ?? {};
ok(got.title === 'Year-end gala agreement' && got.client_name === 'Northwind Conferences' && got.event_name === 'Year-End Gala'
   && got.event_date === '2026-12-12' && got.content === 'Fee & payment: the fee is $3,600.' && got.band_name === 'Velvet Static'
   && got.stage_units === 'imperial' && got.type === 'contract',
  `anon with the token reads the contract's printable fields${v1.error ? `: ${v1.error}` : ''}`);
const keys = Object.keys(got).sort().join(',');
ok(keys === 'band_name,client_name,content,event_date,event_name,expires_at,sent_at,signed_at,stage_units,status,title,type,updated_at',
  `only printable fields, not the client's email (${keys})`);
const after = await seen();
ok(after?.status === 'viewed' && after?.viewed_at != null, 'the client\'s first open marks it Viewed');

const none = async (t, why) => { const r = await view(t); ok(!r.error && (r.rows[0]?.v ?? null) === null, why); };
await none(RIDER_TOKEN, 'a rider\'s token returns nothing here (its page is rider.html)');
await none('f'.repeat(64), 'an unknown token returns nothing');
await none('NOT-A-TOKEN', 'a malformed token returns nothing');
await none(null, 'no token returns nothing');
const other = await view(OTHER_TOKEN);
ok(other.rows[0]?.v?.title === 'Spring dance agreement' && other.rows[0]?.v?.band_name === 'Brass Lanterns',
  'each token opens its own contract only (another band\'s token, that band\'s contract)');

await db.exec(`UPDATE public.contracts SET status = 'draft' WHERE id = '${GALA}'`);
const upd = (await view(token)).rows[0]?.v;
ok(upd?.updating === true && upd?.title === 'Year-end gala agreement' && upd?.content === undefined && upd?.client_name === undefined,
  'changed after sending (Draft): "updating", none of its text');
await db.exec(`UPDATE public.contracts SET status = 'draft', sent_at = NULL WHERE id = '${GALA}'`);
const fresh = (await view(token)).rows[0]?.v;
ok(fresh?.updating === undefined && fresh?.content === 'Fee & payment: the fee is $3,600.' && fresh?.status === 'draft',
  'a draft never sent (the link made, the email still going) shows the contract');
await db.exec(`UPDATE public.contracts SET status = 'viewed', sent_at = now() WHERE id = '${GALA}'`);

const em = (await db.query(`SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'contracts' AND column_name = 'emailed_at'`)
  .catch(() => ({ rows: [] }))).rows[0];
ok(em?.data_type === 'timestamp with time zone', 'contracts.emailed_at for send-email\'s one-a-minute rule');
const fx = (await db.query(`SELECT has_function_privilege('anon', 'public.bw_contract_view(text, boolean)', 'EXECUTE') AS view_anon,
                                   has_function_privilege('anon', 'public.bw_contract_share_link(uuid)', 'EXECUTE') AS link_anon,
                                   has_function_privilege('authenticated', 'public.bw_contract_share_link(uuid)', 'EXECUTE') AS link_auth`)
  .catch(() => ({ rows: [] }))).rows[0];
ok(fx?.view_anon === true && fx?.link_anon === false && fx?.link_auth === true, 'EXECUTE: the page for anyone, the link for signed-in users (admins inside)');

const rerun = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(rerun === null, `297 runs twice${rerun ? `: ${rerun}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
