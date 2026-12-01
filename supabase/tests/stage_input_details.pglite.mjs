// Local check of migration 205 (pro input list, plan R2) without Docker:
// PGlite with event_stage as 092 left it, contracts / events / bands enough
// for bw_rider_view (105).
// Failing first: with /dev/null as the migration there is no input_details
// column and the venue page gets no details.
//
//   mkdir -p /tmp/pg205 && cd /tmp/pg205 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/stage_input_details.pglite.mjs . && node stage_input_details.pglite.mjs <repo>
//   node stage_input_details.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/205_stage_input_details.sql`;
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

const sql = readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'runs (twice)');

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE ${user ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${user ? `{"sub":"${user}"}` : ''}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
const fails_ = async (user, q, params = []) => { try { await as(user, q, params); return null; } catch (e) { return e.message; } };

// An old row has {} (the default), so the app reads no details.
const old = await db.query(`SELECT input_details FROM public.event_stage WHERE event_id = $1`, [GIG]);
ok(JSON.stringify(old.rows[0].input_details) === '{}', 'existing rows get {}');

// The admin saves details; a member reads them.
const details = { 'ch-0': { stand: 'short', phantom: false, notes: 'Inside the kick, port side' } };
const save = await fails_(ADMIN, `UPDATE public.event_stage SET input_details = $1 WHERE event_id = $2`, [JSON.stringify(details), GIG]);
ok(!save, `an admin saves input details${save ? `: ${save}` : ''}`);
const read = await as(MEMBER, `SELECT input_details FROM public.event_stage WHERE event_id = $1`, [GIG]);
ok(read.rows[0]?.input_details?.['ch-0']?.stand === 'short', 'a member reads them (column grant)');

// A member cannot write them (092 policy).
await as(MEMBER, `UPDATE public.event_stage SET input_details = '{"ch-0":{"stand":"tall"}}' WHERE event_id = $1`, [GIG]).catch(() => null);
const after = await db.query(`SELECT input_details FROM public.event_stage WHERE event_id = $1`, [GIG]);
ok(after.rows[0].input_details['ch-0'].stand === 'short', 'a member cannot change them');

// Shape: an object, and not huge.
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET input_details = '[]' WHERE event_id = $1`, [GIG])), 'refuses an array');
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET input_details = $1 WHERE event_id = $2`, [JSON.stringify({ x: 'y'.repeat(40000) }), GIG])), 'refuses more than 32 KB');

// The venue page (anon, by token) gets them; the rider is marked seen as before.
const view = await as(null, `SELECT public.bw_rider_view($1) AS v`, [TOKEN]);
ok(view.rows[0].v?.stage?.input_details?.['ch-0']?.notes === 'Inside the kick, port side', 'bw_rider_view returns input_details');
ok(Array.isArray(view.rows[0].v?.stage?.inputs) && view.rows[0].v.stage.inputs.length === 1, 'and the inputs, as before');
const seen = await db.query(`SELECT status FROM public.contracts WHERE id = $1`, [RIDER]);
ok(seen.rows[0].status === 'viewed', 'an outside open still stamps "seen"');

const anon = await db.query(`SELECT has_column_privilege('anon', 'public.event_stage', 'input_details', 'SELECT') AS a`);
ok(anon.rows[0].a === false, 'anon has no grant on the column');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
