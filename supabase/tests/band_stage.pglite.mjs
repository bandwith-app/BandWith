// Local check of migration 208 (the band rider, plan R6) without Docker:
// PGlite with event_stage as 092 + 205 + 206 left it.
// Failing first: with /dev/null as the migration there is no band_stage and
// a new gig starts with no stage.
//
//   mkdir -p /tmp/pg208 && cd /tmp/pg208 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/band_stage.pglite.mjs . && node band_stage.pglite.mjs <repo>
//   node band_stage.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/208_band_stage.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, GIG, RIDER, OTHER_BAND, OUTSIDER, GIG2, REH, GIG3, GIG4] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(id);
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
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, event_type text, title text, event_date date, date date, start_time time, time time,
  end_time time, load_in_time time, soundcheck_time time, venue_name text, venue text, venue_city text, created_at timestamptz DEFAULT now());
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
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${MEMBER}'), ('${OUTSIDER}');
INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static'), ('${OTHER_BAND}', 'Other Band');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true), ('${OTHER_BAND}', '${OUTSIDER}', 'admin', true);
INSERT INTO public.events (id, band_id, title, event_date) VALUES ('${GIG}', '${BAND}', 'Hudson Valley Wedding', '2026-12-06');
INSERT INTO public.contracts (id, band_id, event_id, type, title, version, view_token, status)
  VALUES ('${RIDER}', '${BAND}', '${GIG}', 'rider', 'Stage & tech rider', 1, '${TOKEN}', 'sent');
INSERT INTO public.event_stage (event_id, band_id, inputs) VALUES ('${GIG}', '${BAND}', '[{"id":"ch-0","source":"Kick","mic":"Beta 52","kind":"mic","who":"Marta"}]');
`);

// 205 and 206 as they shipped (input_details, plot_extras, show_info).
await db.exec(readFileSync(`${REPO}/supabase/migrations/205_stage_input_details.sql`, 'utf8'));
await db.exec(readFileSync(`${REPO}/supabase/migrations/206_stage_plot_extras_show_info.sql`, 'utf8'));

// The gig is created by a signed-in admin (events has its own RLS in production; open here).
await db.exec(`GRANT SELECT, INSERT ON public.events TO authenticated;`);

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
const band = async () => (await db.query(`SELECT * FROM public.band_stage WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }))).rows[0];
const stageOf = async (ev) => (await db.query(`SELECT * FROM public.event_stage WHERE event_id = $1`, [ev]).catch(() => ({ rows: [] }))).rows[0];

const plots = [{ id: 'p1', name: 'Full band', width_m: 6, depth_m: 4, items: [{ id: 'dr', kind: 'player', code: 'DR', x: 0.5, y: 0.2 }] }];
const inputs = [{ id: 'ch-0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' }];
const details = { 'ch-0': { notes: 'Inside the kick' } };
const extras = { p1: [{ id: 'r1', kind: 'riser', x: 0.5, y: 0.3, width_m: 2.4, depth_m: 2.4, height_m: 0.4 }] };
const INSERT = `INSERT INTO public.band_stage (band_id, plots, inputs, input_details, plot_extras, mixer, band_brings, venue_provides)
  VALUES ($1, $2, $3, $4, $5, 'XR18', '["Backline"]', '["PA"]')`;
const args = (b) => [b, JSON.stringify(plots), JSON.stringify(inputs), JSON.stringify(details), JSON.stringify(extras)];

// Before any band rider: a new gig has no stage (the app suggests one from the lineup).
await db.query(`INSERT INTO public.events (id, band_id, event_type, title, event_date) VALUES ($1, $2, 'gig', 'No band rider yet', '2026-12-20')`, [GIG4, BAND]);
ok(!(await stageOf(GIG4)), 'without a band rider a new gig gets no stage row');

// Privacy: a member, an outsider and anon cannot write it.
ok(!!(await fails_(MEMBER, INSERT, args(BAND))), 'a member cannot create the band rider');
ok(!!(await fails_(OUTSIDER, INSERT, args(BAND))), "an admin of another band cannot create this band's rider");
ok(!!(await fails_(null, INSERT, args(BAND))), 'anon cannot create it');
ok(!(await band()), 'and nothing was written');

// The admin saves it; who and when are stamped by the server.
const made = await fails_(ADMIN, INSERT, args(BAND));
ok(!made, `an admin creates the band rider${made ? `: ${made}` : ''}`);
ok((await band())?.updated_by === ADMIN, 'updated_by is the admin (server side)');

// Members read it; outsiders and anon do not.
const mine = await as(MEMBER, `SELECT mixer, plots FROM public.band_stage WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }));
ok(mine.rows[0]?.mixer === 'XR18' && mine.rows[0]?.plots?.[0]?.id === 'p1', 'a member reads it');
const theirs = await as(OUTSIDER, `SELECT mixer FROM public.band_stage WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }));
ok(theirs.rows.length === 0, 'someone outside the band reads nothing');
ok(!!(await fails_(null, `SELECT mixer FROM public.band_stage`)), 'anon cannot read the table');
const anonGrant = await db.query(`SELECT has_table_privilege('anon', 'public.band_stage', 'SELECT') AS a`).catch(() => ({ rows: [{ a: true }] }));
ok(anonGrant.rows[0].a === false, 'anon has no grant on band_stage');

// A member cannot change or delete it.
await as(MEMBER, `UPDATE public.band_stage SET mixer = 'Hacked' WHERE band_id = $1`, [BAND]).catch(() => null);
ok((await band())?.mixer === 'XR18', 'a member cannot change it');
await as(MEMBER, `DELETE FROM public.band_stage WHERE band_id = $1`, [BAND]).catch(() => null);
ok(!!(await band()), 'a member cannot delete it');
await as(OUTSIDER, `UPDATE public.band_stage SET mixer = 'Hacked' WHERE band_id = $1`, [BAND]).catch(() => null);
ok((await band())?.mixer === 'XR18', 'an admin of another band cannot change it');

// It stays on its band.
await as(ADMIN, `UPDATE public.band_stage SET band_id = $2 WHERE band_id = $1`, [BAND, OTHER_BAND]).catch(() => null);
ok(!!(await band()), 'the row cannot move to another band');

// Shapes, as on event_stage.
ok(!!(await fails_(ADMIN, `UPDATE public.band_stage SET plots = '{}' WHERE band_id = $1`, [BAND])), 'plots refuses an object');
ok(!!(await fails_(ADMIN, `UPDATE public.band_stage SET plot_extras = '[]' WHERE band_id = $1`, [BAND])), 'plot_extras refuses an array');

// Hospitality & notes (S2): admin-only, like the text of a contract. They are not in band_stage…
const termsCol = await db.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'band_stage' AND column_name = 'terms'`);
ok(termsCol.rows.length === 0, 'band_stage has no terms column');
// …but in band_stage_terms, which only band admins read and write.
const TERMS = `INSERT INTO public.band_stage_terms (band_id, terms) VALUES ($1, $2)`;
ok(!!(await fails_(MEMBER, TERMS, [BAND, 'Member text'])), 'a member cannot create the hospitality text');
ok(!!(await fails_(OUTSIDER, TERMS, [BAND, 'Outsider text'])), "nor can an admin of another band");
ok(!!(await fails_(null, TERMS, [BAND, 'Anon text'])), 'nor can anon');
const termsMade = await fails_(ADMIN, TERMS, [BAND, 'Hot meal for 5']);
ok(!termsMade, `an admin saves the hospitality text${termsMade ? `: ${termsMade}` : ''}`);
const termsRow = async () => (await db.query(`SELECT * FROM public.band_stage_terms WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }))).rows[0];
ok((await termsRow())?.updated_by === ADMIN, 'updated_by is the admin (server side)');
const adminReads = await as(ADMIN, `SELECT terms FROM public.band_stage_terms WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }));
ok(adminReads.rows[0]?.terms === 'Hot meal for 5', 'an admin reads it');
const memberReads = await as(MEMBER, `SELECT terms FROM public.band_stage_terms WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [{ terms: 'error' }] }));
ok(memberReads.rows.length === 0, 'a member gets 0 rows from band_stage_terms');
const memberStill = await as(MEMBER, `SELECT mixer FROM public.band_stage WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }));
ok(memberStill.rows.length === 1, 'while still reading band_stage');
const outsiderReads = await as(OUTSIDER, `SELECT terms FROM public.band_stage_terms WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [{ terms: 'error' }] }));
ok(outsiderReads.rows.length === 0, 'an admin of another band gets 0 rows');
ok(!!(await fails_(null, `SELECT terms FROM public.band_stage_terms`)), 'anon cannot read band_stage_terms');
await as(MEMBER, `UPDATE public.band_stage_terms SET terms = 'Hacked' WHERE band_id = $1`, [BAND]).catch(() => null);
await as(MEMBER, `DELETE FROM public.band_stage_terms WHERE band_id = $1`, [BAND]).catch(() => null);
ok((await termsRow())?.terms === 'Hot meal for 5', 'a member cannot change or delete it');
const termsUp = await fails_(ADMIN, `UPDATE public.band_stage_terms SET terms = 'Dinner for 6' WHERE band_id = $1`, [BAND]);
ok(!termsUp && (await termsRow())?.terms === 'Dinner for 6', 'an admin changes it');
await as(ADMIN, `UPDATE public.band_stage_terms SET band_id = $2 WHERE band_id = $1`, [BAND, OTHER_BAND]).catch(() => null);
ok(!!(await termsRow()), 'the row cannot move to another band');
ok(!!(await fails_(ADMIN, `UPDATE public.band_stage_terms SET terms = $2 WHERE band_id = $1`, [BAND, 'x'.repeat(9000)])), 'terms refuses more than 8000 characters');
const anonTerms = await db.query(`SELECT has_table_privilege('anon', 'public.band_stage_terms', 'SELECT') AS a`).catch(() => ({ rows: [{ a: true }] }));
ok(anonTerms.rows[0].a === false, 'anon has no grant on band_stage_terms');

// Copy on create: a new band gig starts from the band rider…
await as(ADMIN, `INSERT INTO public.events (id, band_id, event_type, title, event_date) VALUES ($1, $2, 'gig', 'Brooklyn Bowl', '2026-12-12')`, [GIG2, BAND]).catch((e) => console.log('ERR', e.message));
const copy = await stageOf(GIG2);
ok(copy?.plots?.[0]?.id === 'p1' && copy?.inputs?.[0]?.source === 'Kick', 'a new gig copies the plot and the input list');
ok(copy?.input_details?.['ch-0']?.notes === 'Inside the kick' && copy?.plot_extras?.p1?.[0]?.kind === 'riser', 'and the input details and plot extras');
ok(copy?.mixer === 'XR18' && copy?.band_brings?.[0] === 'Backline' && copy?.venue_provides?.[0] === 'PA', 'and the mixer and who brings what');
ok(copy?.venue_agreed === false && JSON.stringify(copy?.show_info) === '{}', "but nothing of one gig (venue agreed, day of show)");
ok(copy?.band_id === BAND, 'on the same band');
// The app's Try again replaces the copy only while it has the gig's creation time (#742 T1).
const madeTogether = await db.query(`SELECT s.updated_at = e.created_at AS same FROM public.event_stage s JOIN public.events e ON e.id = s.event_id WHERE e.id = $1`, [GIG2]);
ok(madeTogether.rows[0]?.same === true, "an untouched copy has the gig's creation time");

// …a rehearsal and a personal gig do not.
await db.query(`INSERT INTO public.events (id, band_id, event_type, title) VALUES ($1, $2, 'rehearsal', 'Rehearsal')`, [REH, BAND]);
ok(!(await stageOf(REH)), 'a rehearsal gets no stage');
await db.query(`INSERT INTO public.events (id, band_id, event_type, title) VALUES ($1, NULL, 'gig', 'Solo gig')`, [GIG3]);
ok(!(await stageOf(GIG3)), 'a personal gig gets no stage');

// A copy, not a link: changing the band rider leaves the gig's copy alone.
await as(ADMIN, `UPDATE public.band_stage SET mixer = 'X32' WHERE band_id = $1`, [BAND]);
ok((await stageOf(GIG2))?.mixer === 'XR18', "changing the band rider does not change a gig's copy");
// The gig that already had a stage keeps it.
ok((await stageOf(GIG))?.inputs?.length === 1 && (await stageOf(GIG))?.mixer == null, 'a gig that had its own stage is untouched');

// An empty band rider copies nothing.
await as(ADMIN, `UPDATE public.band_stage SET plots = '[]', inputs = '[]', band_brings = '[]', venue_provides = '[]' WHERE band_id = $1`, [BAND]);
const EMPTY_GIG = id(12);
await db.query(`INSERT INTO public.events (id, band_id, event_type, title) VALUES ($1, $2, 'gig', 'After emptying')`, [EMPTY_GIG, BAND]);
ok(!(await stageOf(EMPTY_GIG)), 'an empty band rider copies nothing');

// M7: a gig of a band without a rider never enters the copy block (no subtransaction).
const fnSrc = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'bw_trg_event_copy_band_stage'`)).rows[0]?.prosrc ?? '';
const guard = fnSrc.indexOf('IF NOT EXISTS (SELECT 1 FROM public.band_stage');
ok(guard > -1 && guard < fnSrc.indexOf('INSERT INTO public.event_stage'), 'the copy checks the band has a rider before its exception block');
// M6: a copy that fails says so (a warning with the error), and the gig is still created.
await as(ADMIN, `UPDATE public.band_stage SET inputs = $2 WHERE band_id = $1`, [BAND, JSON.stringify(inputs)]);
await db.exec(`ALTER TABLE public.event_stage ADD CONSTRAINT test_copy_fails CHECK (mixer IS DISTINCT FROM 'X32') NOT VALID;`);
const warned = [];
const FAIL_GIG = id(13);
await db.query(`INSERT INTO public.events (id, band_id, event_type, title) VALUES ($1, $2, 'gig', 'Copy fails')`, [FAIL_GIG, BAND], { onNotice: (n) => warned.push(`${n.severity}: ${n.message}`) });
ok((await db.query(`SELECT 1 FROM public.events WHERE id = $1`, [FAIL_GIG])).rows.length === 1, 'a failing copy does not block the gig');
ok(!(await stageOf(FAIL_GIG)), 'and leaves no stage row');
ok(warned.some((w) => /^WARNING: bw_trg_event_copy_band_stage: .*test_copy_fails/.test(w)), `and raises a warning with the error (${warned.join(' | ') || 'none'})`);
await db.exec(`ALTER TABLE public.event_stage DROP CONSTRAINT test_copy_fails;`);

for (const f of ['bw_trg_band_stage_touch()', 'bw_trg_band_stage_terms_touch()', 'bw_trg_event_copy_band_stage()']) {
  const r = await db.query(`SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') AS a, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') AS b`).catch(() => ({ rows: [{ a: true, b: true }] }));
  ok(r.rows[0].a === false && r.rows[0].b === false, `${f} is not callable by anon or authenticated`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
