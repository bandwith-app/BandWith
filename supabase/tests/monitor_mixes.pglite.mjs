// Local check of migration 209 (monitor mixes + the venue page in the band's
// units, plan R7 / decision D1) without Docker: PGlite with event_stage as
// 092 + 205 + 206 left it and band_stage as 208 made it.
// Failing first: with /dev/null as the migration there is no monitor_mixes
// column, the venue page gets neither the mixes nor the band's units, and a
// new gig starts without the band's mixes.
//
//   mkdir -p /tmp/pg209 && cd /tmp/pg209 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/monitor_mixes.pglite.mjs . && node monitor_mixes.pglite.mjs <repo>
//   node monitor_mixes.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/209_monitor_mixes.sql`;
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
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text, settings jsonb, pricing_settings jsonb, pricing_currency text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, event_type text, title text, event_date date, date date, start_time time, time time,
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
// 208 as it shipped (band_stage and the copy-on-create trigger).
await db.exec(`GRANT SELECT, INSERT ON public.events TO authenticated;`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/208_band_stage.sql`, 'utf8'));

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
const col = async (table, key, id_) => (await db.query(`SELECT monitor_mixes AS v FROM public.${table} WHERE ${key} = $1`, [id_]).catch(() => ({ rows: [{}] }))).rows[0]?.v;

// Existing rows get [] (the default).
ok(JSON.stringify(await col('event_stage', 'event_id', GIG)) === '[]', 'existing gigs get monitor_mixes []');

const mixes = [
  { id: 'm1', kind: 'wedge', who: 'Leo', wants: 'More vox, kick', items: ['w1'] },
  { id: 'm2', kind: 'iem', who: 'Marta', wants: 'Click, bass', items: ['iem1'] },
];

// The admin saves the gig's mixes; a member reads them and cannot change them.
const save = await fails_(ADMIN, `UPDATE public.event_stage SET monitor_mixes = $1 WHERE event_id = $2`, [JSON.stringify(mixes), GIG]);
ok(!save, `an admin saves a gig's mixes${save ? `: ${save}` : ''}`);
const read = await as(MEMBER, `SELECT monitor_mixes FROM public.event_stage WHERE event_id = $1`, [GIG]).catch(() => ({ rows: [] }));
ok(read.rows[0]?.monitor_mixes?.[1]?.who === 'Marta', 'a member reads them (column grant)');
await as(MEMBER, `UPDATE public.event_stage SET monitor_mixes = '[]' WHERE event_id = $1`, [GIG]).catch(() => null);
ok((await col('event_stage', 'event_id', GIG))?.length === 2, "a member cannot change a gig's mixes");
await as(OUTSIDER, `UPDATE public.event_stage SET monitor_mixes = '[]' WHERE event_id = $1`, [GIG]).catch(() => null);
ok((await col('event_stage', 'event_id', GIG))?.length === 2, 'nor can an admin of another band');
const out = await as(OUTSIDER, `SELECT monitor_mixes FROM public.event_stage WHERE event_id = $1`, [GIG]).catch(() => ({ rows: [] }));
ok(out.rows.length === 0, 'someone outside the band reads nothing');

// Shape: an array of at most 24, and not huge.
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET monitor_mixes = '{}' WHERE event_id = $1`, [GIG])), 'event_stage.monitor_mixes refuses an object');
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET monitor_mixes = $1 WHERE event_id = $2`, [JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ id: `m${i}` }))), GIG])), 'refuses more than 24 mixes');
ok(!!(await fails_(ADMIN, `UPDATE public.event_stage SET monitor_mixes = $1 WHERE event_id = $2`, [JSON.stringify([{ id: 'm', wants: 'y'.repeat(20000) }]), GIG])), 'refuses more than 16 KB');

// The band rider carries them too: admin writes, member reads, member cannot write.
const band = await fails_(ADMIN, `INSERT INTO public.band_stage (band_id, inputs, monitor_mixes) VALUES ($1, $2, $3)`, [BAND, JSON.stringify([{ id: 'ch-0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta' }]), JSON.stringify(mixes)]);
ok(!band, `an admin saves the band rider's mixes${band ? `: ${band}` : ''}`);
const bread = await as(MEMBER, `SELECT monitor_mixes FROM public.band_stage WHERE band_id = $1`, [BAND]).catch(() => ({ rows: [] }));
ok(bread.rows[0]?.monitor_mixes?.[0]?.wants === 'More vox, kick', 'a member reads the band rider mixes');
await as(MEMBER, `UPDATE public.band_stage SET monitor_mixes = '[]' WHERE band_id = $1`, [BAND]).catch(() => null);
ok((await col('band_stage', 'band_id', BAND))?.length === 2, 'a member cannot change the band rider mixes');
ok(!!(await fails_(ADMIN, `UPDATE public.band_stage SET monitor_mixes = '"x"' WHERE band_id = $1`, [BAND])), 'band_stage.monitor_mixes refuses a string');

// A new gig starts with the band's mixes (208's trigger, re-created).
await as(ADMIN, `INSERT INTO public.events (id, band_id, event_type, title, event_date) VALUES ($1, $2, 'gig', 'Brooklyn Bowl', '2026-12-12')`, [GIG2, BAND]).catch((e) => console.log('ERR', e.message));
const copied = (await db.query(`SELECT monitor_mixes, inputs FROM public.event_stage WHERE event_id = $1`, [GIG2]).catch(() => ({ rows: [] }))).rows[0];
ok(copied?.monitor_mixes?.[0]?.id === 'm1' && copied?.inputs?.[0]?.source === 'Kick', "a new gig copies the band rider's mixes with the rest");
// A band rider with only mixes is still copied.
await as(ADMIN, `UPDATE public.band_stage SET inputs = '[]' WHERE band_id = $1`, [BAND]);
await db.query(`INSERT INTO public.events (id, band_id, event_type, title) VALUES ($1, $2, 'gig', 'Mixes only')`, [GIG3, BAND]);
ok((await col('event_stage', 'event_id', GIG3))?.length === 2, 'a band rider with only mixes is copied too');

// 208's review fixes are still in the body 209 re-creates: the early return for a band
// without a rider (no subtransaction), and a warning with the error when the copy fails.
const fnSrc = (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'bw_trg_event_copy_band_stage'`)).rows[0]?.prosrc ?? '';
ok(fnSrc.includes('b.monitor_mixes'), "the live copy function is 209's (it copies monitor_mixes)");
const guard = fnSrc.indexOf('IF NOT EXISTS (SELECT 1 FROM public.band_stage');
ok(guard > -1 && guard < fnSrc.indexOf('INSERT INTO public.event_stage'), 'the copy still checks the band has a rider before its exception block');
await db.exec(`ALTER TABLE public.event_stage ADD CONSTRAINT test_copy_fails CHECK (jsonb_array_length(monitor_mixes) < 2) NOT VALID;`);
const warned = [];
const FAIL_GIG = id(13);
await db.query(`INSERT INTO public.events (id, band_id, event_type, title) VALUES ($1, $2, 'gig', 'Copy fails')`, [FAIL_GIG, BAND], { onNotice: (n) => warned.push(`${n.severity}: ${n.message}`) });
ok((await db.query(`SELECT 1 FROM public.events WHERE id = $1`, [FAIL_GIG])).rows.length === 1, 'a failing copy does not block the gig');
ok(warned.some((w) => /^WARNING: bw_trg_event_copy_band_stage: .*test_copy_fails/.test(w)), `and raises a warning with the error (${warned.join(' | ') || 'none'})`);
await db.exec(`ALTER TABLE public.event_stage DROP CONSTRAINT test_copy_fails;`);
// The hospitality text stays admin-only after 209 (it adds nothing to band_stage_terms).
const termsCols = (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'band_stage_terms' ORDER BY 1`)).rows.map((r) => r.column_name);
ok(termsCols.join(',') === 'band_id,terms,updated_at,updated_by', 'band_stage_terms is as 208 made it');

// The venue page (anon, by token): the mixes, the rest as before, the band's units.
const view = async () => (await as(null, `SELECT public.bw_rider_view($1) AS v`, [TOKEN])).rows[0].v;
let v = await view();
ok(v?.stage?.monitor_mixes?.[0]?.wants === 'More vox, kick', 'bw_rider_view returns monitor_mixes');
ok('plot_extras' in (v?.stage ?? {}) && 'show_info' in (v?.stage ?? {}) && 'input_details' in (v?.stage ?? {}) && Array.isArray(v?.stage?.inputs), 'and plot_extras, show_info, input_details and inputs, as before');
ok(v?.band_name === 'Velvet Static' && v?.event_title === 'Hudson Valley Wedding', 'and the header, as before');
ok((await db.query(`SELECT status FROM public.contracts WHERE id = $1`, [RIDER])).rows[0].status === 'viewed', 'an outside open still stamps "seen"');

// Units: metric with nothing set; the currency, then the country, then the band's own choice win in that order.
ok(v?.stage_units === 'metric', 'units: metric when the band has set nothing');
await db.query(`UPDATE public.bands SET pricing_currency = 'USD' WHERE id = $1`, [BAND]);
ok((await view())?.stage_units === 'imperial', 'units: a USD band reads in feet');
await db.query(`UPDATE public.bands SET pricing_settings = '{"country":"IT","bank_iban":"IT60X0542811101000000123456"}' WHERE id = $1`, [BAND]);
v = await view();
ok(v?.stage_units === 'metric', 'units: the country it invoices from wins over the currency');
await db.query(`UPDATE public.bands SET pricing_settings = '{"country":" us "}' WHERE id = $1`, [BAND]);
ok((await view())?.stage_units === 'imperial', 'units: a US band reads in feet');
await db.query(`UPDATE public.bands SET settings = '{"stage_units":"metric"}' WHERE id = $1`, [BAND]);
ok((await view())?.stage_units === 'metric', "units: the band's choice in Band settings wins");
await db.query(`UPDATE public.bands SET settings = '{"stage_units":"cubits"}' WHERE id = $1`, [BAND]);
ok((await view())?.stage_units === 'imperial', 'units: an unknown choice is ignored');
// Privacy: nothing else of the admin-only pricing settings leaves with it.
await db.query(`UPDATE public.bands SET pricing_settings = '{"country":"US","bank_iban":"US-SECRET-IBAN","tax_id":"SECRET-TAX"}' WHERE id = $1`, [BAND]);
const whole = JSON.stringify(await view());
ok(!whole.includes('SECRET') && !whole.includes('pricing_settings') && !whole.includes('bank_iban'), 'no pricing setting leaves the function, only the unit word');

// A wrong token still gets nothing.
const wrong = await as(null, `SELECT public.bw_rider_view($1) AS v`, ['b'.repeat(64)]);
ok(wrong.rows[0].v === null, 'a wrong token gets nothing');

for (const t of ['event_stage', 'band_stage']) {
  const anon = await db.query(`SELECT has_column_privilege('anon', 'public.${t}', 'monitor_mixes', 'SELECT') AS a`).catch(() => ({ rows: [{ a: true }] }));
  ok(anon.rows[0].a === false, `anon has no grant on ${t}.monitor_mixes`);
}
const trg = await db.query(`SELECT has_function_privilege('anon', 'public.bw_trg_event_copy_band_stage()', 'EXECUTE') AS a, has_function_privilege('authenticated', 'public.bw_trg_event_copy_band_stage()', 'EXECUTE') AS b`);
ok(trg.rows[0].a === false && trg.rows[0].b === false, 'the copy trigger function is still not callable');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
