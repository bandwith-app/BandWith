// Local check of migration 271 (urgent 12-20 #294: a quote's lineup has
// nobody twice) without Docker: PGlite with the stand-ins of
// money_fixes.pglite.mjs, the quote link as live (099, 105, 120, 168, 183)
// and 185's lineup saves, then 271 twice. Checks:
//   1. bw_quote_save_musicians keeps one row per band member sent twice (the
//      first, in the order sent); externals and names without a profile stay
//      as sent; the checks of 185 (admins only, a valid fee) still hold;
//   2. bw_quote_save_with_lineup (the app's save of an edited quote) stores
//      the member once, and the gig on hold gets them once;
//   3. a quote stored with someone twice (before 271) is saved again with its
//      base as stored (no BW_LINEUP_CHANGED), now with them once.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node quote_lineup_once.pglite.mjs <repo> [271-file]
//   node quote_lineup_once.pglite.mjs <repo> /dev/null    # before: FAILs expected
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

await db.exec(mig('185_quote_money_fixes.sql'));
const under = ONLY ?? `${REPO}/supabase/migrations/271_quote_lineup_once.sql`;
const m271 = readFileSync(under, 'utf8');
await db.exec(m271);
await db.exec(m271);
ok(true, '185 loaded, 271 run twice');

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
const row = (user_id, name, fee = 250, extra = {}) => ({ user_id, name, instrument: 'Drums', fee, is_external: false, is_available: true, ...extra });
const stored = (Q) => q(`SELECT name, user_id, fee::float AS fee FROM quote_musicians WHERE quote_id = $1 ORDER BY created_at, id`, [Q]).then((r) => r.rows);

// ---------------------------------------------------------------- 1. the lineup save
{
  const { Q } = await quote();
  const rows = [row(MEMBER, 'Marta C.'), row(ADMIN, 'Leo M.', 300), row(MEMBER, 'Marta C.', 275), row(null, 'Ava Kim', 200, { is_external: true }), row(null, 'Ava Kim', 200, { is_external: true }), row(OTHER, 'Stranger')];
  const r = await tryIt(asAdmin(() => q(`SELECT name, fee::float AS fee FROM public.bw_quote_save_musicians($1, $2::jsonb)`, [Q, JSON.stringify(rows)])));
  ok(!r.e, `save: the admin saves the lineup (${r.e || 'ok'})`);
  const s = await stored(Q);
  ok(s.filter((m) => m.user_id === MEMBER).length === 1, `save: Marta sent twice is stored once (${s.filter((m) => m.user_id === MEMBER).length} rows)`);
  ok(s.find((m) => m.user_id === MEMBER)?.fee === 250, 'save: her first entry is the one kept (fee 250)');
  ok(r.r?.rows.map((m) => m.name).join(',') === 'Marta C.,Leo M.,Ava Kim,Ava Kim,Stranger', `save: the rows come back in the order sent (${r.r?.rows.map((m) => m.name).join(',')})`);
  ok(s.filter((m) => m.name === 'Ava Kim').length === 2, 'save: two externals with one name stay two');
  ok(s.find((m) => m.name === 'Stranger')?.user_id === null, 'save: someone outside the band keeps no profile link (185)');
  const member = await tryIt(asMember(() => q(`SELECT * FROM public.bw_quote_save_musicians($1, '[]'::jsonb)`, [Q])));
  const bad = await tryIt(asAdmin(() => q(`SELECT * FROM public.bw_quote_save_musicians($1, '[{"name":"X","fee":"-5"}]'::jsonb)`, [Q])));
  ok(!!member.e && !!bad.e && (await stored(Q)).length === 5, 'save: a member cannot, a bad fee changes nothing (185)');
}

// ---------------------------------------------------------------- 2. the edited quote's save
{
  const { Q, E } = await quote({ gig: true });
  const rows = [row(MEMBER, 'Marta C.'), row(SUB, 'Sam O.'), row(MEMBER, 'Marta C.')];
  const r = await tryIt(asAdmin(() => q(`SELECT public.bw_quote_save_with_lineup($1, '{"client_name":"Rachel Kim"}'::jsonb, $2::jsonb, '[]'::jsonb) AS r`, [Q, JSON.stringify(rows)])));
  ok(!r.e, `edit: the quote and its lineup save in one call (${r.e || 'ok'})`);
  const s = await stored(Q);
  ok(s.length === 2 && s.filter((m) => m.user_id === MEMBER).length === 1, `edit: Marta once in the quote (${s.map((m) => m.name).join(', ')})`);
  ok((r.r?.rows[0].r.lineup.musicians || []).length === 2, 'edit: the lineup returned is the one stored');
  const lineup = (await q(`SELECT user_id FROM event_members WHERE event_id = $1`, [E])).rows;
  ok(lineup.length === 2, `edit: the gig on hold has each of them once (${lineup.length})`);
}

// ---------------------------------------------------------------- 3. a quote stored with someone twice
{
  const { Q } = await quote();
  await db.exec(`INSERT INTO quote_musicians (quote_id, user_id, name, instrument, fee) VALUES ('${Q}', '${MEMBER}', 'Marta C.', 'Drums', 250), ('${Q}', '${MEMBER}', 'Marta C.', 'Drums', 250)`);
  const base = [row(MEMBER, 'Marta C.'), row(MEMBER, 'Marta C.')];
  const r = await tryIt(asAdmin(() => q(`SELECT public.bw_quote_save_with_lineup($1, '{}'::jsonb, $2::jsonb, $3::jsonb) AS r`, [Q, JSON.stringify([row(MEMBER, 'Marta C.')]), JSON.stringify(base)])));
  ok(!r.e, `stored twice: saved again with its base as stored (${r.e || 'ok'})`);
  ok((await stored(Q)).length === 1, 'stored twice: now once');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
