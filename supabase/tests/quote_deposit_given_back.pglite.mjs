// Local check of migration 302 (follow-up of 12-20 #118: a deposit given back
// after the gig was cancelled) without Docker: PGlite with the stand-ins of
// quote_lineup_once.pglite.mjs and the quote link as live (099, 105, 120, 168,
// 183), then 302 twice. Checks:
//   1. on a cancelled gig a deposit received can be marked as not received:
//      the gig, the client's page and the quote's history say so, the gig
//      stays cancelled and a gig paid in full stays paid;
//   2. none is recorded on it, and only the band's admin may do either;
//   3. a gig that is on works as before.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_deposit_given_back.pglite.mjs <repo> [302-file]
//   node quote_deposit_given_back.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { pageinspect } from '@electric-sql/pglite/contrib/pageinspect';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const ONLY = process.argv[3];
const mig = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
const db = new PGlite({ extensions: { pageinspect } });
const q = (sql, p) => db.query(sql, p);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint
  LANGUAGE sql AS $$ SELECT 1::bigint $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language varchar, notification_preferences jsonb);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, client_name text, client_email varchar(255), client_phone varchar(50),
  status varchar(50) DEFAULT 'draft', sent_at timestamptz, viewed_at timestamptz, responded_at timestamptz, accepted_at timestamptz,
  response_type varchar(20), rejection_reason text, converted_to_event_id uuid, currency varchar(3) DEFAULT 'USD', updated_at timestamptz DEFAULT now());
CREATE TABLE public.quote_musicians (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  user_id uuid, name varchar(255) NOT NULL, instrument varchar(100), fee numeric(10,2) DEFAULT 0, is_external boolean DEFAULT false,
  is_available boolean DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, quote_id uuid, status varchar, payment_status varchar,
  deposit_paid boolean DEFAULT false, deposit_amount numeric, currency varchar(3), created_at timestamptz DEFAULT now());
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text, fee numeric, paid_at timestamptz, role text, PRIMARY KEY (event_id, user_id));
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar, body text, data jsonb, created_at timestamptz DEFAULT now());
GRANT SELECT, UPDATE ON public.quotes TO authenticated;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND public.bw_is_band_admin(e.band_id)); $f$;

-- 161's plan guard (plans off): never blocks.
CREATE FUNCTION public.bw_plan_guard(p_band_id uuid, p_key text, p_add integer DEFAULT 1) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
-- 163's mark, here also the stand-in for "the admin, at the same moment": when
-- a race is armed and the link row is not locked or written by this
-- transaction, the admin's revoke commits first (as it would while the
-- client's call waited for the row lock).
CREATE TABLE public.race (token text);
CREATE FUNCTION public.bw_band_shows_mark(p_band_id uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER AS $f$
BEGIN
  UPDATE public.quote_links l SET revoked_at = now()
   WHERE l.token IN (SELECT token FROM public.race)
     AND l.xmax::text <> pg_current_xact_id()::xid::text
     AND l.xmin::text <> pg_current_xact_id()::xid::text;
  IF FOUND THEN DELETE FROM public.race; END IF;
  RETURN false;
END $f$;
`);

// The quote link before these migrations: 099, 105 (publish + outcome), 120, 168, 183.
await db.exec(mig('099_quote_client_link.sql'));
const m105 = mig('105_quote_link_outcome_rider_preview.sql');
await db.exec(m105.slice(0, m105.indexOf('-- 3. The rider page')) + '\nCOMMIT;');
await db.exec(mig('120_quote_decline_once.sql'));
await db.exec(mig('168_quote_balance.sql'));
await db.exec(mig('183_quote_page_fixes.sql'));
// 071's "mark all paid", as live.
const m071 = mig('071_member_permissions.sql');
const a = m071.indexOf('CREATE OR REPLACE FUNCTION public.bw_mark_event_paid');
await db.exec(m071.slice(a, m071.indexOf('$$;', m071.indexOf('$$', m071.indexOf('AS $$', a) + 5)) + 3));
await db.exec(`GRANT EXECUTE ON FUNCTION public.bw_mark_event_paid(uuid) TO authenticated;`);
ok(true, 'live quote link and payouts loaded (099, 105, 120, 168, 183, 071)');

const m302 = readFileSync(ONLY ?? `${REPO}/supabase/migrations/302_deposit_given_back.sql`, 'utf8');
await db.exec(m302);
await db.exec(m302);
ok(true, '302 run twice');

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, SUB, OTHER] = [1, 2, 3, 4, 5].map(id);
await db.exec(`
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}'), ('${SUB}'), ('${OTHER}');
INSERT INTO profiles (id, preferred_language) VALUES ('${ADMIN}', 'en'), ('${MEMBER}', 'en'), ('${SUB}', 'en');
INSERT INTO bands VALUES ('${BAND}', 'The Night Shift');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true), ('${BAND}', '${SUB}', 'member', true);
`);

const as = (who) => async (fn) => {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claims', '{"sub":"${who}","role":"authenticated"}', true); SET LOCAL ROLE authenticated;`);
  try { const r = await fn(); await db.exec('COMMIT'); return r; } catch (e) { await db.exec('ROLLBACK'); throw e; }
};
const asAdmin = as(ADMIN);
const asMember = as(MEMBER);
async function asAnon(fn) {
  await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
  try { const r = await fn(); await db.exec('COMMIT'); return r; } catch (e) { await db.exec('ROLLBACK'); throw e; }
}
const tryIt = (p) => p.then((r) => ({ r }), (e) => ({ e: e.message }));
let n = 100;
async function quote({ gig = false } = {}) {
  const Q = id(n++);
  const E = id(n++);
  await db.exec(`INSERT INTO quotes (id, band_id, client_name, client_email, status) VALUES ('${Q}', '${BAND}', 'Rachel Kim', 'rachel.kim@example.com', 'draft')`);
  if (gig) await db.exec(`INSERT INTO events (id, band_id, quote_id, status) VALUES ('${E}', '${BAND}', '${Q}', 'tentative')`);
  return { Q, E };
}

const deposit = (Q, received, amount = null) => q(`SELECT public.bw_quote_deposit_received($1, 'transfer', $2, $3) AS r`, [Q, amount, received]).then((r) => r.rows[0].r);
const gigOf = (E) => q(`SELECT status, payment_status, deposit_paid FROM events WHERE id = $1`, [E]).then((r) => r.rows[0]);
const linkOf = (Q) => q(`SELECT deposit_received_amount AS amount, deposit_received_currency AS currency FROM quote_links WHERE quote_id = $1`, [Q]).then((r) => r.rows[0]);
const history = (Q) => q(`SELECT kind FROM quote_activity WHERE quote_id = $1 AND kind LIKE 'deposit_%' ORDER BY created_at`, [Q]).then((r) => r.rows.map((x) => x.kind).join(','));
async function accepted() {
  const { Q, E } = await quote({ gig: true });
  await db.exec(`UPDATE quotes SET status = 'accepted' WHERE id = '${Q}'; INSERT INTO quote_links (quote_id, band_id, status) VALUES ('${Q}', '${BAND}', 'accepted') ON CONFLICT (quote_id) DO UPDATE SET status = 'accepted';`);
  return { Q, E };
}

// ---------------------------------------------------------------- 1. given back
{
  const { Q, E } = await accepted();
  await asAdmin(() => deposit(Q, true, 900));
  await db.exec(`UPDATE events SET status = 'cancelled' WHERE id = '${E}'`);
  const member = await tryIt(asMember(() => deposit(Q, false)));
  ok(!!member.e && (await gigOf(E)).deposit_paid === true, `a member cannot take it off (${member.e})`);
  const back = await tryIt(asAdmin(() => deposit(Q, false)));
  const g = await gigOf(E);
  const l = await linkOf(Q);
  ok(!back.e && back.r?.received === false && back.r?.confirmed === false, `the admin marks it as not received (${back.e || 'ok'})`);
  ok(g.deposit_paid === false && g.payment_status === 'pending', `the gig has no deposit any more (${g.deposit_paid}, ${g.payment_status})`);
  ok(g.status === 'cancelled', `the gig stays cancelled (${g.status})`);
  ok(l.amount === null && l.currency === null, `the client's page has no amount (${l.amount} ${l.currency})`);
  ok((await history(Q)) === 'deposit_received,deposit_reopened', `the quote's history says so (${await history(Q)})`);

  // -------------------------------------------------------------- 2. none recorded on it
  const again = await tryIt(asAdmin(() => deposit(Q, true, 900)));
  ok(/cancelled/.test(again.e || '') && (await gigOf(E)).deposit_paid === false, `none is recorded on a cancelled gig (${again.e || 'recorded'})`);
}
{
  const { Q, E } = await accepted();
  await db.exec(`UPDATE events SET status = 'cancelled', payment_status = 'paid', deposit_paid = true WHERE id = '${E}'`);
  await tryIt(asAdmin(() => deposit(Q, false)));
  ok((await gigOf(E)).payment_status === 'paid', 'a gig paid in full stays paid: only its deposit is taken off');
}
// ---------------------------------------------------------------- 3. a gig that is on
{
  const { Q, E } = await accepted();
  const on = await asAdmin(() => deposit(Q, true, 900));
  ok(on.confirmed === true && (await gigOf(E)).payment_status === 'partial', 'a deposit received confirms the gig, as before');
  await asAdmin(() => deposit(Q, false));
  ok((await gigOf(E)).status === 'confirmed' && (await gigOf(E)).deposit_paid === false, 'and comes off, the gig still confirmed');
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
