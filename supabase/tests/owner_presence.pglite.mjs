// Local check of migration 228 (which app each person opens, and the client
// events of the month per band, both read only by owner-stats) without
// Docker: PGlite with stand-ins for auth, profiles, bands, quotes, contracts
// and 217's bw_plan_count.
//
//   mkdir -p /tmp/pg228 && cd /tmp/pg228 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/owner_presence.pglite.mjs . && node owner_presence.pglite.mjs <repo>/supabase/migrations/228_owner_app_presence.sql
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const U = (n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; -- as on Supabase
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.quotes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid);
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid);
CREATE TABLE public.plan_count_calls (band_id uuid, key text);
-- 217's counter, stood in: 2 for band 1, 0 for band 2; records each call.
CREATE FUNCTION public.bw_plan_count(p_band_id uuid, p_key text) RETURNS bigint LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.plan_count_calls VALUES (p_band_id, p_key);
  RETURN CASE WHEN p_band_id = '${U(1)}' THEN 2 ELSE 0 END;
END $$;
INSERT INTO public.profiles VALUES ('${U(1)}'), ('${U(2)}');
INSERT INTO public.bands VALUES ('${U(1)}', 'One'), ('${U(2)}', 'Two'), ('${U(3)}', 'Three');
INSERT INTO public.quotes (band_id) VALUES ('${U(1)}');
INSERT INTO public.contracts (band_id) VALUES ('${U(2)}');
`);
const mig = readFileSync(process.argv[2], 'utf8');
await db.exec(mig);
await db.exec(mig);
ok(true, 'migration runs twice');

const as = async (role, user) => {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '${user ? JSON.stringify({ sub: user }) : ''}', false)`);
  if (role) await db.exec(`SET ROLE ${role}`);
};
const seen = async (platform, version) => (await q(`SELECT public.bw_app_seen($1, $2)`, [platform, version]));
const rows = async () => { await db.exec('RESET ROLE'); return (await q(`SELECT user_id::text, platform, app_version, first_seen_at, last_seen_at FROM public.app_presence ORDER BY user_id, platform`)).rows; };

// ---- a signed-in person records the app they opened
await as('authenticated', U(1));
await seen('ios', '202612071643');
await as('authenticated', U(1));
await seen('web', null);
let r = await rows();
ok(r.length === 2 && r[0].platform === 'ios' && r[0].app_version === '202612071643' && r[1].platform === 'web' && r[1].app_version === null,
  `one row per person and platform: ${r.map((x) => `${x.platform}/${x.app_version}`).join(', ')}`);

// ---- the same app again within the hour: no write
await db.exec(`UPDATE public.app_presence SET last_seen_at = now() - interval '10 minutes' WHERE platform = 'ios'`);
const before = (await rows()).find((x) => x.platform === 'ios').last_seen_at.getTime();
await as('authenticated', U(1));
await seen('ios', '202612071643');
ok((await rows()).find((x) => x.platform === 'ios').last_seen_at.getTime() === before, 'same app within the hour: last seen unchanged');

// ---- a new version is written at once; an old row moves its last seen
await as('authenticated', U(1));
await seen('ios', '202612101200');
ok((await rows()).find((x) => x.platform === 'ios').app_version === '202612101200', 'a new version is recorded at once');
await db.exec(`UPDATE public.app_presence SET last_seen_at = now() - interval '2 hours', first_seen_at = now() - interval '3 days' WHERE platform = 'web'`);
await as('authenticated', U(1));
await seen('web', null);
const web = (await rows()).find((x) => x.platform === 'web');
ok(Date.now() - web.last_seen_at.getTime() < 60_000 && Date.now() - web.first_seen_at.getTime() > 2 * 86_400_000, 'after an hour: last seen moves, first seen stays');

// ---- refused quietly: signed out, an unknown platform, no profile; versions cut to 40
await as('anon', null);
let refused = '';
try { await seen('ios', 'x'); } catch (e) { refused = e.message; }
ok(/permission denied/i.test(refused), `signed out (anon) cannot call it: ${refused}`);
await as('authenticated', U(2));
await seen('windows', '1');
await as('authenticated', U(9));
await seen('android', '1.0.23');
await as('authenticated', U(2));
await seen('android', '  ' + 'v'.repeat(60) + '  ');
r = await rows();
ok(!r.some((x) => x.platform === 'windows') && !r.some((x) => x.user_id === U(9)), 'unknown platform and unknown person: nothing written');
ok(r.find((x) => x.user_id === U(2))?.app_version?.length === 40, 'version trimmed and cut to 40 characters');

// ---- nobody but the service role reads the table
await as('authenticated', U(1));
let read = '';
try { await q('SELECT * FROM public.app_presence'); } catch (e) { read = e.message; }
ok(/permission denied/i.test(read), `members cannot read app_presence: ${read}`);
await as('service_role', null);
ok((await q('SELECT count(*)::int n FROM public.app_presence')).rows[0].n === 3, 'the service role reads it');

// ---- client events of the month: only bands with a quote or a contract, service role only
await as('service_role', null);
const ce = (await q(`SELECT band_id::text, client_events::int FROM public.bw_owner_client_events() ORDER BY band_id`)).rows;
ok(ce.length === 2 && ce[0].band_id === U(1) && ce[0].client_events === 2 && ce[1].band_id === U(2) && ce[1].client_events === 0,
  `per band, from bw_plan_count: ${JSON.stringify(ce)}`);
await db.exec('RESET ROLE');
const calls = (await q(`SELECT DISTINCT key FROM public.plan_count_calls`)).rows.map((x) => x.key);
ok(calls.length === 1 && calls[0] === 'client_events_month', `asks only client_events_month: ${calls.join()}`);
ok(!(await q(`SELECT 1 FROM public.plan_count_calls WHERE band_id = '${U(3)}'`)).rows.length, 'a band with no quote or contract is not counted');
await as('authenticated', U(1));
let denied = '';
try { await q('SELECT * FROM public.bw_owner_client_events()'); } catch (e) { denied = e.message; }
ok(/permission denied/i.test(denied), `members cannot call bw_owner_client_events: ${denied}`);

await db.exec('RESET ROLE');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
