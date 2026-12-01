// Local check of migration 206 (plot extras + day-of-show details, plan
// R3/R4/R5) without Docker: PGlite with event_stage as 092 + 205 left it,
// contracts / events / bands enough for bw_rider_view (105, 205).
// Failing first: with /dev/null as the migration there are no plot_extras /
// show_info columns and the venue page gets neither.
//
//   mkdir -p /tmp/pg206 && cd /tmp/pg206 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/stage_plot_extras.pglite.mjs . && node stage_plot_extras.pglite.mjs <repo>
//   node stage_plot_extras.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/206_stage_plot_extras_show_info.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, GIG, RIDER] = [1, 2, 3, 4, 5].map(id);
const TOKEN = 'a'.repeat(64);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);

CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, event_date date, date date, start_time time, time time,
  end_time time, load_in_time time, soundcheck_time time, venue_name text, venue text, venue_city text);
CREATE TABLE public.contracts (id uuid PRIMARY KEY, band_id uuid, event_id uuid, type text, title text, version int, content text,
  event_name text, event_date date, view_token text, status text, sent_at timestamptz, viewed_at timestamptz, updated_at timestamptz);
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
-- As 073 has them: an event's band, and "may manage it" = an admin of that band.
CREATE FUNCTION public.bw_event_band_id(p_event_id uuid) RETURNS uuid
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT band_id FROM events WHERE id = p_event_id; $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.bw_is_band_admin(public.bw_event_band_id(p_event_id)); $f$;
GRANT EXECUTE ON FUNCTION public.bw_event_band_id(uuid), public.bw_can_manage_event(uuid), public.bw_is_band_admin(uuid, uuid), public.bw_is_band_member(uuid, uuid) TO authenticated, anon;
`);
// event_stage and its policies exactly as 092 made them.
const m092 = readFileSync(`${REPO}/supabase/migrations/092_event_stage.sql`, 'utf8');
await db.exec(m092);
// bw_rider_view as 105 left it (the part of 105 that defines it).
const m105 = readFileSync(`${REPO}/supabase/migrations/105_quote_link_outcome_rider_preview.sql`, 'utf8');
await db.exec(m105.slice(m105.indexOf('DROP FUNCTION IF EXISTS public.bw_rider_view(text);'), m105.lastIndexOf('COMMIT;')));

await db.exec(`
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}');
INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true);
INSERT INTO public.events (id, band_id, title, event_date) VALUES ('${GIG}', '${BAND}', 'Hudson Valley Wedding', '2026-12-06');
INSERT INTO public.contracts (id, band_id, event_id, type, title, version, view_token, status)
  VALUES ('${RIDER}', '${BAND}', '${GIG}', 'rider', 'Stage & tech rider', 1, '${TOKEN}', 'sent');
INSERT INTO public.event_stage (event_id, band_id, inputs) VALUES ('${GIG}', '${BAND}', '[{"id":"ch-0","source":"Kick","mic":"Beta 52","kind":"mic","who":"Marta"}]');
`);

// 205 as it shipped (input_details and the venue page reading them).
await db.exec(readFileSync(`${REPO}/supabase/migrations/205_stage_input_details.sql`, 'utf8'));

const sql = readFileSync(MIG, 'utf8');
const ran = await db.exec(sql).then(() => null, (e) => e.message);
ok(!ran, `runs${ran ? `: ${ran}` : ''}`);
const twice = await db.exec(sql).then(() => null, (e) => e.message);
ok(!twice, `runs twice${twice ? `: ${twice}` : ''}`);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE ${user ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${user ? `{"sub":"${user}"}` : ''}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const fails_ = async (user, q, params = []) => { try { await as(user, q, params); return null; } catch (e) { return e.message; } };
const col = async (c) => (await db.query(`SELECT ${c} AS v FROM public.event_stage WHERE event_id = $1`, [GIG]).catch(() => ({ rows: [{}] }))).rows[0]?.v;

// Existing rows get {} (the default): the app reads no extras, no contact.
ok(JSON.stringify(await col('plot_extras')) === '{}', 'existing rows get plot_extras {}');
ok(JSON.stringify(await col('show_info')) === '{}', 'existing rows get show_info {}');

// The admin saves a riser and the day-of-show contact; a member reads them.
const extras = { p1: [{ id: 'r1', kind: 'riser', x: 0.5, y: 0.3, width_m: 2.4, depth_m: 2.4, height_m: 0.4 }, { id: 'pw', kind: 'power', x: 0.1, y: 0.1, count: 2, amps: 20 }] };
const show = { contact_name: 'Leo Marino', contact_phone: '+1 914 555 0142', doors: '19:30', curfew: '23:45' };
const save = await fails_(ADMIN, `UPDATE public.event_stage SET plot_extras = $1, show_info = $2 WHERE event_id = $3`, [JSON.stringify(extras), JSON.stringify(show), GIG]);
ok(!save, `an admin saves them${save ? `: ${save}` : ''}`);
const read = await as(MEMBER, `SELECT plot_extras, show_info FROM public.event_stage WHERE event_id = $1`, [GIG]).catch(() => ({ rows: [] }));
ok(read.rows[0]?.plot_extras?.p1?.[0]?.kind === 'riser' && read.rows[0]?.show_info?.contact_name === 'Leo Marino', 'a member reads them (column grants)');

// A member cannot write them (092 policy).
await as(MEMBER, `UPDATE public.event_stage SET show_info = '{"contact_name":"Someone else"}' WHERE event_id = $1`, [GIG]).catch(() => null);
ok((await col('show_info'))?.contact_name === 'Leo Marino', 'a member cannot change them');

// Shape: objects, and not huge.
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET plot_extras = '[]' WHERE event_id = $1`, [GIG])), 'plot_extras refuses an array');
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET plot_extras = $1 WHERE event_id = $2`, [JSON.stringify({ x: 'y'.repeat(40000) }), GIG])), 'plot_extras refuses more than 32 KB');
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET show_info = '"Leo"' WHERE event_id = $1`, [GIG])), 'show_info refuses a string');
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET show_info = $1 WHERE event_id = $2`, [JSON.stringify({ contact_name: 'y'.repeat(4000) }), GIG])), 'show_info refuses more than 2 KB');

// The venue page (anon, by token) gets them, input details still there; the rider is marked seen as before.
const view = await as(null, `SELECT public.bw_rider_view($1) AS v`, [TOKEN]);
const stage = view.rows[0].v?.stage;
ok(stage?.plot_extras?.p1?.[1]?.amps === 20, 'bw_rider_view returns plot_extras');
ok(stage?.show_info?.contact_phone === '+1 914 555 0142', 'bw_rider_view returns show_info');
ok('input_details' in (stage ?? {}) && Array.isArray(stage?.inputs), 'and input_details and inputs, as before');
const seen = await db.query(`SELECT status FROM public.contracts WHERE id = $1`, [RIDER]);
ok(seen.rows[0].status === 'viewed', 'an outside open still stamps "seen"');

// A wrong token still gets nothing.
const wrong = await as(null, `SELECT public.bw_rider_view($1) AS v`, ['b'.repeat(64)]);
ok(wrong.rows[0].v === null, 'a wrong token gets nothing');

for (const c of ['plot_extras', 'show_info']) {
  const anon = await db.query(`SELECT has_column_privilege('anon', 'public.event_stage', $1, 'SELECT') AS a`, [c]).catch(() => ({ rows: [{ a: true }] }));
  ok(anon.rows[0].a === false, `anon has no grant on ${c}`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
