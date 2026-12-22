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
// Review 3 H1: the plan guard is 161's REAL bw_plan_guard (read from its migration file), which
// returns at once unless auth.role() = 'authenticated'; send-email's service role is never that, so
// only 297's own core function (the same counting without the role test) can refuse a send there.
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
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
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
-- Supabase's auth.role(): the JWT's role claim, else the connection's role.
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', current_user) $$;
-- 161's tables and helpers around bw_plan_guard, stubbed (the guard itself is loaded from 161 below):
-- plan_usage is what bw_plan_count counts (the band's client events this month); the Free limit is 3.
CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
CREATE TABLE public.plan_limits (plan text, key text, value integer);
INSERT INTO public.plan_limits VALUES ('free', 'client_events_month', 3);
CREATE TABLE public.plan_usage (band_id uuid, key text, n integer);
CREATE FUNCTION public.bw_band_effective_plan(b uuid, t timestamptz) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT 'free'::text $f$;
CREATE FUNCTION public.bw_plan_count(b uuid, k text) RETURNS bigint LANGUAGE sql STABLE AS $f$
  SELECT coalesce(max(n), 0)::bigint FROM public.plan_usage WHERE band_id = b AND key = k $f$;
CREATE FUNCTION public.bw_client_send_lock(b uuid) RETURNS void LANGUAGE sql AS $f$ SELECT 1 $f$;
CREATE FUNCTION public.bw_client_engagement_sent(b uuid, k text) RETURNS boolean LANGUAGE sql AS $f$ SELECT false $f$;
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
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON public.contracts, public.bands, public.events, public.band_members TO service_role;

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

// The real bw_plan_guard, as merged in 161 (its latest definition: no later migration redefines it).
const guardSql = readFileSync(`${REPO}/supabase/migrations/161_plan_guards.sql`, 'utf8')
  .match(/CREATE OR REPLACE FUNCTION public\.bw_plan_guard\(p_band_id uuid[\s\S]*?\$function\$;/)?.[0];
if (!guardSql) throw new Error('bw_plan_guard not found in 161');
await db.exec(guardSql);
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

// ── Review 2 ───────────────────────────────────────────────────────────────
const svc = async (q, params = []) => {
  await db.exec(`SET ROLE service_role;`);
  try { return await db.query(q, params); } catch (e) { return { rows: [], error: e.message }; } finally { await db.exec('RESET ROLE;'); }
};
const row = async (cid) => (await db.query(`SELECT status, sent_at, emailed_at, view_token, view_token_email FROM public.contracts WHERE id = $1`, [cid])).rows[0];
const begin = async (cid, user = ADMIN) => {
  const r = await svc('SELECT public.bw_contract_email_begin($1, $2) AS v', [cid, user]);
  return r.error ? { error: r.error } : r.rows[0].v;
};
const reset = (cid) => db.exec(`UPDATE public.contracts SET emailed_at = NULL WHERE id = '${cid}'`);
const NEWC = id(20);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email)
               VALUES ('${NEWC}', '${BAND}', 'Fall fundraiser agreement', 'contract', 'draft', 'Maple Hill PTA', 'pta@maplehill.example')`);

// H1 · emailed_at (and view_token_email) are the server's: a signed-in admin cannot write them,
// and still edits every normal field of the contract.
const wEmailed = await tryAs(ADMIN, `UPDATE public.contracts SET emailed_at = now() WHERE id = $1`, [NEWC]);
const wTokenEmail = await tryAs(ADMIN, `UPDATE public.contracts SET view_token_email = 'x@y.example' WHERE id = $1`, [NEWC]);
const wInsert = await tryAs(ADMIN, `INSERT INTO public.contracts (band_id, title, type, emailed_at) VALUES ($1, 'x', 'contract', now())`, [BAND]);
ok(/server only/.test(wEmailed.error ?? '') && /server only/.test(wTokenEmail.error ?? '') && /server only/.test(wInsert.error ?? ''),
  `an admin cannot write emailed_at or view_token_email (update, insert)${wEmailed.error ? '' : ': it was allowed'}`);
const edit = await tryAs(ADMIN, `UPDATE public.contracts SET title = 'Fall fundraiser agreement v2', status = 'draft', event_name = 'Fall Fundraiser',
    event_date = '2026-10-17', client_name = 'Maple Hill PTA', client_email = 'office@maplehill.example', content = 'Fee: $900.', file_url = NULL,
    sent_at = NULL, viewed_at = NULL, signed_at = NULL, expires_at = '2026-09-30', version = 2, event_id = $2, gig_date_kept = '2026-10-17', updated_at = now()
  WHERE id = $1 RETURNING title`, [NEWC, GIG]);
ok(!edit.error && edit.rows.length === 1, `an admin still edits every normal contract field${edit.error ? `: ${edit.error}` : ''}`);
await db.exec(`UPDATE public.contracts SET client_email = 'pta@maplehill.example', event_id = NULL, gig_date_kept = NULL WHERE id = '${NEWC}'`);
const touch = await tryAs(ADMIN, `UPDATE public.contracts SET status = 'sent' WHERE id = $1 RETURNING status`, [NEWC]);
await db.exec(`UPDATE public.contracts SET status = 'draft' WHERE id = '${NEWC}'`);
ok(!touch.error, 'an update that leaves emailed_at as it is passes the trigger');
const beginPriv = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_contract_email_begin(uuid, uuid)', 'EXECUTE') AS a,
    has_function_privilege('anon', 'public.bw_contract_email_begin(uuid, uuid)', 'EXECUTE') AS n,
    has_function_privilege('service_role', 'public.bw_contract_email_begin(uuid, uuid)', 'EXECUTE') AS s`).catch(() => ({ rows: [{}] }))).rows[0];
ok(beginPriv.s === true && beginPriv.a === false && beginPriv.n === false, 'the email gate is for the server (service role) only');

// H1 · who, what, how many.
for (const [who, name] of [[MEMBER, 'a member'], [OUTSIDER, 'an outsider'], [OTHER_ADMIN, 'another band\'s admin']]) {
  const r = await begin(NEWC, who);
  ok(/Not allowed/.test(r.error ?? ''), `${name} cannot start a contract email`);
}
ok(/Not allowed/.test((await begin(id(99))).error ?? ''), 'an unknown contract gets the same answer');
ok((await begin(RIDER)).code === 'rider', 'a rider is refused');
const signedTry = await begin(WEDDING);
ok(signedTry.code === 'contract_signed' && (await row(WEDDING)).emailed_at == null, 'a signed contract is never emailed (nothing recorded)');
await db.exec(`UPDATE public.contracts SET client_email = NULL WHERE id = '${NEWC}'`);
ok((await begin(NEWC)).code === 'no_client_email', 'no client email: refused');
await db.exec(`UPDATE public.contracts SET client_email = 'not-an-address' WHERE id = '${NEWC}'`);
ok((await begin(NEWC)).code === 'no_client_email', 'a malformed address: refused');
await db.exec(`UPDATE public.contracts SET client_email = 'pta@maplehill.example' WHERE id = '${NEWC}'`);
await db.exec(`INSERT INTO public.plan_usage VALUES ('${BAND}', 'client_events_month', 3)`);
const planned = await begin(NEWC);
ok(planned.code === 'plan_limit' && (await row(NEWC)).emailed_at == null
   && (await db.query(`SELECT count(*)::int AS n FROM public.contract_email_daily`)).rows[0].n === 0,
  'the plan guard runs on the server (the service role skips 161\'s own guard): a first send over the allowance is refused, nothing recorded');
ok((await tryAs(ADMIN, `SELECT public.bw_plan_guard_core($1, 'client_events_month', 1)`, [BAND])).error?.includes('permission denied') === true
   && (await svc(`SELECT public.bw_plan_guard_core($1, 'client_events_month', 1)`, [BAND])).error?.includes('permission denied') === true,
  'bw_plan_guard_core is internal: neither a signed-in user nor the service role may call it');
await db.exec(`DELETE FROM public.plan_usage`);
const first = await begin(NEWC);
const mine = await row(NEWC);
ok(first.ok === true && /^[0-9a-f]{64}$/.test(first.token) && first.to === 'pta@maplehill.example' && mine.emailed_at != null && mine.view_token === first.token,
  `a first send is allowed: the link is made and the minute taken${first.error ? `: ${first.error}` : ''}`);
const soon = await begin(NEWC);
ok(soon.code === 'too_soon' && soon.retry_after > 0 && soon.retry_after <= 60, 'again at once: one a minute (too_soon)');

// The daily cap: 30 a band a day; 31st refused; another band has its own; a release gives one back.
let sentOk = 1, capHit = null;
for (let i = 0; i < 40 && !capHit; i++) {
  await reset(NEWC);
  const r = await begin(NEWC);
  if (r.ok) sentOk++; else capHit = r;
}
ok(sentOk === 30 && capHit?.code === 'daily_limit' && capHit?.limit === 30, `the band's 31st contract email in a day is refused (${sentOk} sent, ${capHit?.code})`);
const cap2 = await begin(GALA);
ok(cap2.code === 'daily_limit', 'the cap is the band\'s, not the contract\'s');
await db.exec(`UPDATE public.contracts SET client_email = 'hall@hoboken.example' WHERE id = '${OTHER}'`);
const otherCap = await begin(OTHER, OTHER_ADMIN);
ok(otherCap.ok === true, 'another band is not affected by it');
// Failed-send release: the minute, the count and the link go back.
await db.exec(`UPDATE public.contract_email_daily SET n = 29 WHERE band_id = '${BAND}'`);
await reset(NEWC);
const pre = await row(NEWC);
const b1 = await begin(NEWC);
ok(b1.ok === true, 'one send left in the day');
const rel = await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [NEWC, b1.at, b1.prev_emailed_at, b1.prev_token, b1.prev_token_email, b1.token, ADMIN]);
const post = await row(NEWC);
const cnt = (await db.query(`SELECT n FROM public.contract_email_daily WHERE band_id = $1`, [BAND])).rows[0].n;
ok(!rel.error && post.emailed_at == null && cnt === 29, `a refused send gives back the minute and the day's count${rel.error ? `: ${rel.error}` : ''}`);
const b2 = await begin(NEWC);
ok(b2.ok === true, 'and the send can be tried again');
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [NEWC, '2020-01-01T00:00:00Z', null, null, null, null, ADMIN]);
ok((await row(NEWC)).emailed_at != null, 'a release for an older slot changes nothing');

// M1 · the link follows the address.
await db.exec(`DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily; UPDATE public.contracts SET emailed_at = NULL WHERE id = '${NEWC}'`);
const tokA = (await row(NEWC)).view_token;
ok((await view(tokA)).rows[0]?.v?.title === 'Fall fundraiser agreement v2' || (await view(tokA)).rows[0]?.v?.title != null, 'the link emailed to the first address opens the contract');
const same = await begin(NEWC);
ok(same.ok === true && same.token === tokA, 'the same address again keeps the same token');
await reset(NEWC);
await db.exec(`UPDATE public.contracts SET client_email = 'new.treasurer@maplehill.example' WHERE id = '${NEWC}'`);
const moved = await begin(NEWC);
ok(moved.ok === true && moved.token !== tokA && /^[0-9a-f]{64}$/.test(moved.token) && (await row(NEWC)).view_token_email === 'new.treasurer@maplehill.example',
  'emailed to another address: a new token');
ok(((await view(tokA)).rows[0]?.v ?? null) === null, 'the old link stops working');
ok((await view(moved.token)).rows[0]?.v?.title != null, 'the new link opens the contract');
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [NEWC, moved.at, moved.prev_emailed_at, moved.prev_token, moved.prev_token_email, moved.token, ADMIN]);
ok((await row(NEWC)).view_token === tokA && ((await view(tokA)).rows[0]?.v ?? null) === null,
  'a refused send puts the old link back, which stays off while the address is another one (S5)');
await db.exec(`UPDATE public.contracts SET client_email = '${moved.prev_token_email}' WHERE id = '${NEWC}'`);
ok((await view(tokA)).rows[0]?.v?.title != null, 'with the first address back, that link works again');

// M3 · Resend accepted it: Draft becomes Sent on the server.
await db.exec(`UPDATE public.contracts SET status = 'draft', sent_at = NULL WHERE id = '${NEWC}'`);
const done = await svc('SELECT public.bw_contract_email_done($1) AS d', [NEWC]);
const sentRow = await row(NEWC);
ok(!done.error && sentRow.status === 'sent' && sentRow.sent_at != null, `after the email, a Draft contract is Sent with its send date${done.error ? `: ${done.error}` : ''}`);
const firstSent = sentRow.sent_at;
await db.exec(`UPDATE public.contracts SET status = 'draft' WHERE id = '${NEWC}'`);
await svc('SELECT public.bw_contract_email_done($1)', [NEWC]);
ok((await row(NEWC)).status === 'sent' && String((await row(NEWC)).sent_at) === String(firstSent), 'changed after sending (Draft again): Sent again, the first send date kept');
await db.exec(`UPDATE public.contracts SET status = 'viewed' WHERE id = '${NEWC}'`);
await svc('SELECT public.bw_contract_email_done($1)', [NEWC]);
ok((await row(NEWC)).status === 'viewed', 'a Viewed contract stays Viewed');
await svc('SELECT public.bw_contract_email_done($1)', [RIDER]);
ok((await row(RIDER)).status === 'sent' && (await row(WEDDING)).status === 'signed', 'riders and signed contracts are not touched');
const doneApp = await tryAs(ADMIN, 'SELECT public.bw_contract_email_done($1)', [NEWC]);
ok(!!doneApp.error, 'the app cannot call the server-only functions');

// L2 · only the first open writes.
await db.exec(`UPDATE public.contracts SET status = 'sent', viewed_at = NULL WHERE id = '${NEWC}'`);
await view(tokA);
const x1 = (await db.query(`SELECT xmin::text AS x, status FROM public.contracts WHERE id = $1`, [NEWC])).rows[0];
await view(tokA); await view(tokA);
const x2 = (await db.query(`SELECT xmin::text AS x, status FROM public.contracts WHERE id = $1`, [NEWC])).rows[0];
ok(x1.status === 'viewed' && x1.x === x2.x, 'the second and later opens write nothing');
await db.exec(`UPDATE public.contracts SET status = 'sent' WHERE id = '${NEWC}'`);
await view(tokA);
ok((await row(NEWC)).status === 'viewed', 'a Sent contract (sent again) goes to Viewed on the next open');

// Review 3 H1 · Done checks the plan again: two first sends both passed begin, the other landed first.
const RACE = id(21);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email)
               VALUES ('${RACE}', '${BAND}', 'Race agreement', 'contract', 'draft', 'Maple Hill PTA', 'race@maplehill.example')`);
await db.exec(`DELETE FROM public.plan_usage; DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily`);
const raceBegin = await begin(RACE);
ok(raceBegin.ok === true, 'a first send passes begin while the band is under its allowance');
await db.exec(`INSERT INTO public.plan_usage VALUES ('${BAND}', 'client_events_month', 3)`);
const raceDone = await svc('SELECT public.bw_contract_email_done($1) AS d', [RACE]);
const raceRow = await row(RACE);
ok(!raceDone.error && raceDone.rows[0]?.d?.ok === false && raceDone.rows[0]?.d?.code === 'plan_limit' && raceRow.status === 'draft' && raceRow.sent_at == null,
  `done refuses when the allowance ran out meanwhile: no Sent mark, answers plan_limit${raceDone.error ? `: ${raceDone.error}` : ''}`);
await db.exec(`DELETE FROM public.plan_usage`);
const raceDone2 = await svc('SELECT public.bw_contract_email_done($1) AS d', [RACE]);
ok(raceDone2.rows[0]?.d?.ok === true && (await row(RACE)).status === 'sent', 'with room left, done marks it Sent');

// Review 4 M1 · parallel first sends at limit-1: begin counts the other first sends still in flight.
await db.exec(`DELETE FROM public.plan_usage; DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily`);
const PA = id(23), PB = id(24);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email)
               VALUES ('${PA}', '${BAND}', 'Parallel A', 'contract', 'draft', 'A', 'a@parallel.example'),
                      ('${PB}', '${BAND}', 'Parallel B', 'contract', 'draft', 'B', 'b@parallel.example')`);
await db.exec(`INSERT INTO public.plan_usage VALUES ('${BAND}', 'client_events_month', 2)`);
const pa = await begin(PA);
const pb = await begin(PB);
ok(pa.ok === true && pb.code === 'plan_limit' && (await row(PB)).emailed_at == null,
  `two first sends back to back at limit-1: the second is refused (plan_limit), nothing recorded (${pa.ok}, ${pb.code ?? pb.error})`);
// Once the first is marked Sent (and counted), it is no longer "in flight"; a send that began long ago does not count either.
await db.exec(`UPDATE public.contracts SET emailed_at = now() - interval '3 minutes' WHERE id = '${PA}'`);
const pb2 = await begin(PB);
ok(pb2.ok === true, 'a first send that began over 2 minutes ago is not counted as in flight');
await db.exec(`DELETE FROM public.plan_usage; DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily; DELETE FROM public.contracts WHERE id IN ('${PA}', '${PB}')`);

// Review 5 L1 · the plan counts engagements, not contracts (217's bw_plan_count): the in-flight count does too.
const [G1, G2, C1A, C1B, CX, RD] = [50, 51, 52, 53, 54, 55].map(id);
const gigCase = async (used) => {
  await db.exec(`DELETE FROM public.plan_usage; DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily;
    DELETE FROM public.contracts WHERE id IN ('${C1A}', '${C1B}', '${CX}', '${RD}')`);
  await db.exec(`INSERT INTO public.plan_usage VALUES ('${BAND}', 'client_events_month', ${used});
    INSERT INTO public.contracts (id, band_id, event_id, title, type, status, client_name, client_email)
    VALUES ('${C1A}', '${BAND}', '${G1}', 'Gig one, fee', 'contract', 'draft', 'Maple Hill PTA', 'a@maplehill.example'),
           ('${C1B}', '${BAND}', '${G1}', 'Gig one, extras', 'contract', 'draft', 'Maple Hill PTA', 'b@maplehill.example'),
           ('${CX}', '${BAND}', '${G2}', 'Gig two', 'contract', 'draft', 'Hudson Loft', 'x@hudsonloft.example')`);
};
await db.exec(`INSERT INTO public.events VALUES ('${G1}', '${BAND}', '2027-05-01'), ('${G2}', '${BAND}', '2027-05-08')`);
await gigCase(2);
const s1 = await begin(C1A);
const s2 = await begin(C1B);
ok(s1.ok === true && s2.ok === true, `two contracts on one gig at limit-1 both pass (${s1.code ?? s1.ok}, ${s2.code ?? s2.ok})`);
await gigCase(1);
await begin(C1A);
await begin(C1B);
const s3 = await begin(CX);
ok(s3.ok === true, `two contracts in flight on one gig count once: another gig still passes at limit-2 (${s3.code ?? s3.ok})`);
await gigCase(2);
const r1 = await begin(C1A);
const r2 = await begin(CX);
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [C1A, r1.at, r1.prev_emailed_at, r1.prev_token, r1.prev_token_email, r1.token, ADMIN]);
const r3 = await begin(CX);
ok(r2.code === 'plan_limit' && r3.ok === true, `a released send frees its slot (${r2.code ?? r2.ok}, then ${r3.code ?? r3.ok})`);
await gigCase(2);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, emailed_at) VALUES ('${RD}', '${BAND}', 'Venue rider', 'rider', 'draft', now())`);
const rd = await begin(CX);
ok(rd.ok === true, `a rider in the last 2 minutes is not counted (${rd.code ?? rd.ok})`);
await gigCase(0);
await db.exec(`DELETE FROM public.plan_usage; DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily;
  DELETE FROM public.contracts WHERE id IN ('${C1A}', '${C1B}', '${CX}')`);

// Review 4 L3 · the core guard is 161's guard minus the role test (so the two cannot drift).
// Note: the auth.role() stub here cannot be 'authenticated', so the signed-in path of 161's own guard is not exercised.
const norm = (sql) => sql.replace(/\s+/g, ' ').replace(/bw_plan_guard_core|bw_plan_guard/g, 'GUARD').replace(/ OR COALESCE\(auth\.role\(\), ''\) <> 'authenticated'/g, '').trim();
const coreSql = readFileSync(MIG, 'utf8').match(/CREATE OR REPLACE FUNCTION public\.bw_plan_guard_core\(p_band_id uuid[\s\S]*?\$function\$;/)?.[0] ?? '';
ok(coreSql !== '' && norm(coreSql) === norm(guardSql), 'bw_plan_guard_core is 161\'s bw_plan_guard minus the role test (normalized bodies equal)');

// Review 3 L3 · a refused send puts the link back only while it is still the one begin made, and a link that did not exist before stays.
const LK = id(22);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email)
               VALUES ('${LK}', '${BAND}', 'Link agreement', 'contract', 'draft', 'Maple Hill PTA', 'link@maplehill.example')`);
const l1 = await begin(LK);
ok(l1.ok === true && l1.prev_token == null, 'a contract with no link yet: begin makes one');
const copiedLink = await tryAs(ADMIN, 'SELECT public.bw_contract_share_link($1) AS t', [LK]);
ok(copiedLink.rows[0]?.t === l1.token, 'the admin copies the link meanwhile');
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [LK, l1.at, l1.prev_emailed_at, l1.prev_token, l1.prev_token_email, l1.token, ADMIN]);
ok((await row(LK)).view_token === l1.token && (await row(LK)).emailed_at == null && (await view(l1.token)).rows[0]?.v?.title != null,
  'the email was refused: the minute is back, and the link that was copied still works (it was not set back to nothing)');
const LK2 = id(23);
const OLD_TOKEN = 'd'.repeat(64), NEWER_TOKEN = 'e'.repeat(64);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email, view_token, view_token_email)
               VALUES ('${LK2}', '${BAND}', 'Second link agreement', 'contract', 'draft', 'Maple Hill PTA', 'second@maplehill.example', '${OLD_TOKEN}', 'first@maplehill.example')`);
const k1 = await begin(LK2);
ok(k1.ok === true && k1.token !== OLD_TOKEN && k1.prev_token === OLD_TOKEN, 'another address: begin makes a new link');
await db.exec(`UPDATE public.contracts SET view_token = '${NEWER_TOKEN}' WHERE id = '${LK2}'`);
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [LK2, k1.at, k1.prev_emailed_at, k1.prev_token, k1.prev_token_email, k1.token, ADMIN]);
ok((await row(LK2)).view_token === NEWER_TOKEN && (await row(LK2)).emailed_at == null,
  'a link that is no longer the one begin made is left alone by the release');

// Audit of the release, S5 · the address changes after the link was emailed: the first client's link stops at once.
const S5 = id(24);
await db.exec(`INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email, content)
               VALUES ('${S5}', '${BAND}', 'Spring agreement', 'contract', 'draft', 'Client One', 'one@client.example', 'Terms one')`);
const editS5 = (set) => tryAs(ADMIN, `UPDATE public.contracts SET ${set} WHERE id = $1 RETURNING id`, [S5]);
const copy = async () => (await tryAs(ADMIN, 'SELECT public.bw_contract_share_link($1) AS t', [S5])).rows[0]?.t;
const opens = async (t) => (await view(t)).rows[0]?.v ?? null;
// Copied only: nobody knows who has it, so a new address leaves it working (a typo fixed after the link was pasted in a chat).
const c1 = await copy();
await editS5(`client_email = 'one.fixed@client.example'`);
ok((await opens(c1))?.content === 'Terms one' && (await copy()) === c1, 'S5: a link only copied keeps working when the address is corrected');
await reset(S5);
const e1 = await begin(S5);
ok(e1.ok === true && e1.token === c1, 'S5: the same link is emailed');
await editS5(`client_email = ' ONE.fixed@Client.example '`);
ok((await opens(c1))?.title != null && (await copy()) === c1, 'S5: capitals or spaces are not another address');
await editS5(`client_email = 'two@client.example', client_name = 'Client Two', content = 'Terms two', status = 'sent'`);
ok((await opens(c1)) === null, `S5: another address: the first client's link opens nothing (${JSON.stringify((await opens(c1))?.content)})`);
ok((await tryAs(ADMIN, 'SELECT public.bw_contract_view($1, true) AS v', [c1])).rows[0]?.v == null, 'S5: not as a preview either');
await editS5(`status = 'draft', sent_at = now()`);
ok((await opens(c1)) === null, 'S5: nor its title while the band changes it');
await editS5(`status = 'sent'`);
// The address back as it was: the link is theirs again.
await editS5(`client_email = 'one.fixed@client.example'`);
ok((await opens(c1)) != null, 'S5: put back, the link works again');
await editS5(`client_email = 'two@client.example'`);
// Copied for the second client before any email: a new link, that works.
const c2 = await copy();
ok(/^[0-9a-f]{64}$/.test(c2 ?? '') && c2 !== c1 && (await opens(c2))?.content === 'Terms two' && (await opens(c1)) === null,
  'S5: copying the link for the new address makes another one, which works; the first stays off');
ok((await copy()) === c2 && (await row(S5)).view_token_email == null, 'S5: asked again, the same one; it is not marked as emailed');
await reset(S5);
const e2 = await begin(S5);
ok(e2.ok === true && e2.token === c2, 'S5: then emailed, it stays that one');
await editS5(`client_email = NULL`);
ok((await opens(c2)) === null, 'S5: an address taken away turns the emailed link off too');
// The admin's change lands between the page's read and its write (one connection here: a hook in between).
{
  const def = (await db.query(`SELECT pg_get_functiondef('public.bw_contract_view(text, boolean)'::regprocedure) AS d`)).rows[0].d;
  const at = '    UPDATE public.contracts c\n       SET viewed_at';
  ok(def.split(at).length === 2, 'S5: the hook finds its place');
  for (const [what, link] of [['the address', ''], ['the address and the link', `, view_token = '${'5e'.repeat(32)}', view_token_email = NULL`]]) {
    await db.exec(`UPDATE public.contracts SET view_token = '${'5d'.repeat(32)}', view_token_email = 'one@client.example', client_email = 'one@client.example', content = 'Terms one', status = 'sent', viewed_at = NULL WHERE id = '${S5}'`);
    await db.exec(def.replace(at, `    PERFORM public.s5_between();\n${at}`).replace('CREATE OR REPLACE', `CREATE OR REPLACE FUNCTION public.s5_between() RETURNS void LANGUAGE sql AS $h$
      UPDATE public.contracts SET client_email = 'two@client.example', content = 'Terms two'${link} WHERE id = '${S5}' $h$;\nCREATE OR REPLACE`));
    const answer = await view('5d'.repeat(32));
    const got = answer.rows[0]?.v?.content ?? answer.error;
    ok(got === 'Terms one' && (await db.query(`SELECT viewed_at FROM public.contracts WHERE id = '${S5}'`)).rows[0].viewed_at === null, `S5: ${what} changed meanwhile: the first client never reads the new text (${got})`);
  }
  await db.exec(def);
}
// The first send ever, refused by the email service: the link stays, and nobody got it by email.
await reset(S5);
await db.exec(`UPDATE public.contracts SET view_token = NULL, view_token_email = NULL, emailed_at = NULL, client_email = 'typo@client.example' WHERE id = '${S5}'`);
const e3 = await begin(S5);
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [S5, e3.at, e3.prev_emailed_at, e3.prev_token, e3.prev_token_email, e3.token, ADMIN]);
await editS5(`client_email = 'right@client.example'`);
ok((await copy()) === e3.token && (await opens(e3.token)) != null, 'S5: a link whose only email was refused counts as copied: it keeps working when the address is corrected');
await db.exec(`DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily; DELETE FROM public.contracts WHERE id = '${S5}'`);

// Review 3 L4 · 60 contract emails a person a day across bands.
const [B2, B3, C2, C3] = [30, 31, 32, 33].map(id);
await db.exec(`INSERT INTO public.bands (id, name) VALUES ('${B2}', 'Second Band'), ('${B3}', 'Third Band');
  INSERT INTO public.band_members VALUES ('${B2}', '${ADMIN}', 'admin', true), ('${B3}', '${ADMIN}', 'admin', true);
  INSERT INTO public.contracts (id, band_id, title, type, status, client_name, client_email) VALUES
    ('${C2}', '${B2}', 'Second band agreement', 'contract', 'draft', 'A Client', 'a@client.example'),
    ('${C3}', '${B3}', 'Third band agreement', 'contract', 'draft', 'B Client', 'b@client.example');
  DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily;`);
let first30 = 0, second30 = 0;
for (let i = 0; i < 30; i++) { await reset(NEWC); if ((await begin(NEWC)).ok) first30++; }
for (let i = 0; i < 30; i++) { await reset(C2); if ((await begin(C2)).ok) second30++; }
const perUser = await begin(C3);
const b3Count = (await db.query(`SELECT coalesce(max(n), 0)::int AS n FROM public.contract_email_daily WHERE band_id = $1`, [B3])).rows[0].n;
ok(first30 === 30 && second30 === 30 && perUser.code === 'user_daily_limit' && perUser.limit === 60 && (await row(C3)).emailed_at == null && b3Count === 0,
  `the person's 61st contract email of the day is refused across bands, nothing recorded (${first30}+${second30}, ${perUser.code ?? perUser.error})`);
const rel2 = await db.query(`SELECT emailed_at FROM public.contracts WHERE id = $1`, [C2]);
await svc('SELECT public.bw_contract_email_release($1, $2, $3, $4, $5, $6, $7)', [C2, rel2.rows[0].emailed_at.toISOString(), null, (await row(C2)).view_token, (await row(C2)).view_token_email, (await row(C2)).view_token, ADMIN]);
const afterGive = await begin(C3);
ok(afterGive.ok === true, 'a refused send gives the person\'s count back too');
await db.exec(`DELETE FROM public.contract_email_daily; DELETE FROM public.contract_email_user_daily`);
const userCapPriv = (await db.query(`SELECT has_table_privilege('authenticated', 'public.contract_email_user_daily', 'SELECT') AS a,
    has_function_privilege('authenticated', 'public.bw_plan_guard_core(uuid, text, integer)', 'EXECUTE') AS g,
    has_function_privilege('anon', 'public.bw_plan_guard_core(uuid, text, integer)', 'EXECUTE') AS g2,
    has_function_privilege('service_role', 'public.bw_plan_guard_core(uuid, text, integer)', 'EXECUTE') AS g3`)).rows[0];
ok(userCapPriv.a === false && userCapPriv.g === false && userCapPriv.g2 === false && userCapPriv.g3 === false, 'the per-person table and the core guard are server-internal (no grants)');

const rerun = await db.exec(readFileSync(MIG, 'utf8')).then(() => null, (e) => e.message);
ok(rerun === null, `297 runs twice${rerun ? `: ${rerun}` : ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
