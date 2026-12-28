// Migration 362: one rule for a band's stage units, the same for every member and for the venue: the admin's
// choice, else the band's country, else the place of bands.time_zone, else its currency.
//
// PGlite with stand-ins, then the live 209 and 297 venue functions and 362.
// Failing first: with /dev/null as the 362 file it FAILs.
//
//   node stage_units.pglite.mjs <repo> [362-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const file = (name) => `${REPO}/supabase/migrations/${name}.sql`;
const MIG = process.argv[3] ?? file('362_stage_units');
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [MEMBER, STRANGER, LEFT] = [901, 902, 903].map(id);

// name, settings, country, time zone, currency, units
const BANDS = [
  ['American band in EUR, no country', {}, null, 'America/New_York', 'EUR', 'imperial'],
  ['New Zealand band in USD', {}, null, 'Pacific/Auckland', 'USD', 'metric'],
  ['country US, currency EUR', {}, 'US', 'Europe/Rome', 'EUR', 'imperial'],
  ['country IT, American zone, USD', {}, 'IT', 'America/Chicago', 'USD', 'metric'],
  ['the admin chose meters', { stage_units: 'metric' }, 'US', 'America/New_York', 'USD', 'metric'],
  ['the admin chose feet', { stage_units: 'imperial' }, 'IT', 'Europe/Rome', 'EUR', 'imperial'],
  ['Sao Paulo, USD', {}, null, 'America/Sao_Paulo', 'USD', 'metric'],
  ['Toronto', {}, null, 'America/Toronto', 'CAD', 'metric'],
  ['London', {}, null, 'Europe/London', 'GBP', 'metric'],
  ['Hawaii', {}, null, 'Pacific/Honolulu', 'EUR', 'imperial'],
  ['Puerto Rico by country', {}, 'PR', null, 'EUR', 'imperial'],
  ['Indiana', {}, null, 'America/Indiana/Knox', 'EUR', 'imperial'],
  ['no zone, USD', {}, null, null, 'USD', 'imperial'],
  ['UTC names no place, EUR', {}, null, 'UTC', 'EUR', 'metric'],
  ['nothing at all', {}, null, null, null, 'metric'],
];

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, settings jsonb, pricing_settings jsonb, pricing_currency text, time_zone text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_is_band_member(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p AND user_id = auth.uid() AND is_active) $$;
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, event_id uuid, type text, view_token text,
  view_token_email text, client_email text, client_name text, title text, version int, content text, status text,
  event_name text, event_date date, expires_at timestamptz, sent_at timestamptz, signed_at timestamptz,
  updated_at timestamptz DEFAULT now(), viewed_at timestamptz);
CREATE TABLE public.events (id uuid PRIMARY KEY, title text, event_date date, date date, start_time time, time time, end_time time,
  load_in_time time, soundcheck_time time, venue_name text, venue text, venue_city text);
CREATE TABLE public.event_stage (event_id uuid, plots jsonb, inputs jsonb, input_details jsonb, plot_extras jsonb, show_info jsonb,
  monitor_mixes jsonb, mixer text, band_brings jsonb, venue_provides jsonb, venue_agreed boolean);
`);
const lit = (v) => (v === null ? 'NULL' : `'${typeof v === 'string' ? v : JSON.stringify(v)}'`);
const token = (n, c) => `${c}${String(n).padStart(63, '0')}`;
for (const [n, [name, settings, country, tz, cur]] of BANDS.entries()) {
  await db.exec(`INSERT INTO public.bands VALUES ('${id(n + 1)}', ${lit(name)}, ${lit(settings)}, ${lit(country ? { country } : {})}, ${lit(cur)}, ${lit(tz)});
    INSERT INTO public.band_members VALUES ('${id(n + 1)}', '${MEMBER}', 'member', true), ('${id(n + 1)}', '${LEFT}', 'member', false);
    INSERT INTO public.contracts (band_id, type, view_token, view_token_email, title, status) VALUES
      ('${id(n + 1)}', 'rider', '${token(n, 'a')}', '', 'Rider', 'sent'), ('${id(n + 1)}', 'contract', '${token(n, 'c')}', '', 'Deal', 'sent');`);
}
const body = (name, fn) => {
  const sql = readFileSync(file(name), 'utf8');
  const from = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
  return sql.slice(from, sql.indexOf('\n$$;', from) + 4);
};
await db.exec(body('209_monitor_mixes', 'bw_rider_view'));
await db.exec(body('297_contract_gig_date_kept', 'bw_contract_view'));
await db.exec(`REVOKE ALL ON FUNCTION public.bw_rider_view(text, boolean) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION public.bw_rider_view(text, boolean) TO anon, authenticated;
  REVOKE ALL ON FUNCTION public.bw_contract_view(text, boolean) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION public.bw_contract_view(text, boolean) TO anon, authenticated;`);

for (const run of ['362 runs', '362 runs again']) {
  try { await db.exec(readFileSync(MIG, 'utf8')); ok(true, run); } catch (e) { ok(false, `${run}: ${e.message}`); }
}

const as = async (role, who, sql) => {
  await db.exec(`SELECT set_config('request.jwt.claims', '${who ? JSON.stringify({ sub: who }) : ''}', false); SET ROLE ${role};`);
  try { return (await db.query(sql)).rows; } finally { await db.exec('RESET ROLE'); }
};
const mine = Object.fromEntries((await as('authenticated', MEMBER, 'SELECT * FROM public.bw_my_stage_units()')).map((r) => [r.band_id, r.units]));
for (const [n, [name, , , , , want]] of BANDS.entries()) {
  const venue = (await as('anon', null, `SELECT public.bw_rider_view('${token(n, 'a')}') ->> 'stage_units' AS u`))[0].u;
  const client = (await as('anon', null, `SELECT public.bw_contract_view('${token(n, 'c')}') ->> 'stage_units' AS u`))[0].u;
  ok(mine[id(n + 1)] === want && venue === want && client === want, `${name}: ${want} (member ${mine[id(n + 1)]}, venue ${venue}, contract ${client})`);
}
ok((await as('authenticated', STRANGER, 'SELECT * FROM public.bw_my_stage_units()')).length === 0, 'a stranger reads none');
ok((await as('authenticated', LEFT, 'SELECT * FROM public.bw_my_stage_units()')).length === 0, 'who left reads none');
for (const [role, fn] of [['anon', 'bw_my_stage_units()'], ['anon', 'bw_stage_units_of(uuid)'], ['authenticated', 'bw_stage_units_of(uuid)'], ['authenticated', 'bw_362_lines()']])
  ok(!(await db.query(`SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE') a`)).rows[0].a, `${role} can't call ${fn}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
