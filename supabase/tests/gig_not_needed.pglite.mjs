// Migration 307 (owner, Dec 22): what a gig doesn't need (events.not_needed).
//
// PGlite with an events table shaped like prod's for this: column SELECT grants
// (081), table INSERT/UPDATE grants, and 072's real policies.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node gig_not_needed.pglite.mjs <repo> <307-file>
//   node gig_not_needed.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/307_gig_not_needed.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, OUTSIDER, GIG] = [1, 2, 3, 4, 5].map(id);
const sql072 = readFileSync(`${REPO}/supabase/migrations/072_events_permissions.sql`, 'utf8');
const from = sql072.indexOf('DROP POLICY IF EXISTS events_select_policy');
const last = sql072.indexOf('CREATE POLICY events_delete_policy');
if (from < 0 || last < 0) throw new Error('072: the events policies');
const policies = sql072.slice(from, sql072.indexOf(';', last) + 1);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text);
CREATE FUNCTION public.bw_is_band_member(b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = b AND m.user_id = auth.uid()) $$;
CREATE FUNCTION public.bw_is_band_admin(b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = b AND m.user_id = auth.uid() AND m.role = 'admin') $$;
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text, fee numeric);
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
GRANT SELECT (id, band_id, title), INSERT, UPDATE, DELETE ON public.events TO authenticated;
${policies}
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MEMBER}', 'member');
INSERT INTO public.events (id, band_id, title) VALUES ('${GIG}', '${BAND}', 'Friday at Harbor Bar');
`);
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // twice: safe to run again

/** One statement as a signed-in person (or anon): its rows, or the error's code. */
const as = async (who, sql) => {
  await db.exec(who ? `SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${who}"}', false);` : 'SET ROLE anon;');
  try { return (await db.query(sql)).rows; } catch (e) { return e.code; } finally { await db.exec('RESET ROLE;'); }
};
const set = (who, v) => as(who, `UPDATE public.events SET not_needed = ${v} WHERE id = '${GIG}' RETURNING not_needed`);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

ok(same(await as(MEMBER, `SELECT not_needed FROM public.events WHERE id = '${GIG}'`), [{ not_needed: null }]), 'a gig from before: nobody chose, and a member can read it');
ok(same(await set(ADMIN, `ARRAY['rider', 'contract']`), [{ not_needed: ['rider', 'contract'] }]), 'an admin leaves the rider and the contract out');
ok(same(await as(MEMBER, `SELECT not_needed FROM public.events WHERE id = '${GIG}'`), [{ not_needed: ['rider', 'contract'] }]), 'a member reads the same');
ok(same(await set(MEMBER, `'{}'`), []), 'a member changes nothing');
ok(same(await as(OUTSIDER, `SELECT not_needed FROM public.events`), []), 'somebody from no band reads nothing');
ok((await as(null, 'SELECT not_needed FROM public.events')) === '42501', 'anon has no grant on it');
ok((await set(ADMIN, `ARRAY['deposit']`)) === '23514', 'a word it does not know is refused');
ok((await set(ADMIN, `ARRAY['rider', 'rider', 'rider', 'rider', 'rider']`)) === '23514', 'and a list longer than the four checks');
ok(same(await set(ADMIN, `'{}'`), [{ not_needed: [] }]), 'everything asked again');
ok(same(await as(ADMIN, `INSERT INTO public.events (band_id, title) VALUES ('${BAND}', 'From an older app') RETURNING not_needed`), [{ not_needed: null }]), 'an app that never names it still saves a gig');
ok(same(await as(ADMIN, `INSERT INTO public.events (band_id, title, not_needed) VALUES ('${BAND}', 'New', ARRAY['rider']) RETURNING not_needed`), [{ not_needed: ['rider'] }]), 'a new gig says it from the start');
ok((await as(MEMBER, 'SELECT fee FROM public.events')) === '42501', 'the fee stays closed to a plain read (081)');
ok(!/CREATE (OR REPLACE )?(FUNCTION|TRIGGER)|\bUPDATE public|\bDROP (?!CONSTRAINT IF EXISTS events_not_needed_check)/.test(mig.replace(/--.*$/gm, '')), 'additive: no function, no trigger, no row changed');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
