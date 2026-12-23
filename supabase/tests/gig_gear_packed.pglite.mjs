// Migration 310 (owner, Dec 22): what is already packed for a gig.
//
// PGlite with the tables 310 names, shaped like prod's for this, and 178's real
// bw_is_on_event_lineup.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node gig_gear_packed.pglite.mjs <repo> <310-file>
//   node gig_gear_packed.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/310_gig_gear_packed.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, OTHER, ADMIN, SAM, LENA, BENCH, LEFT, OUTSIDER, GIG, GIG2, MIC, AMP, THEIRS] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(id);
const sql178 = readFileSync(`${REPO}/supabase/migrations/178_date_on_hold.sql`, 'utf8');
const from = sql178.indexOf('CREATE OR REPLACE FUNCTION public.bw_is_on_event_lineup');
if (from < 0) throw new Error('178: bw_is_on_event_lineup');
const lineupFn = sql178.slice(from, sql178.indexOf('$$;', from) + 3);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text);
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p_band_id AND m.user_id = p_user_id) $$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = p_band_id AND m.user_id = p_user_id AND m.role = 'admin') $$;
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, status text, event_type text, quote_id uuid, created_by uuid);
CREATE FUNCTION public.bw_event_quote_private(uuid, text, text, uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $3 = 'quote' $$;
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text);
CREATE TABLE public.inventory (id uuid PRIMARY KEY, band_id uuid, name text);
CREATE TABLE public.gear_kits (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, name text, notes text);
ALTER TABLE public.gear_kits ENABLE ROW LEVEL SECURITY;
CREATE POLICY r ON public.gear_kits FOR SELECT USING (true);
CREATE POLICY i ON public.gear_kits FOR INSERT WITH CHECK (public.bw_is_band_admin(band_id));
GRANT SELECT (id, band_id, name, notes), INSERT (band_id, name, notes) ON public.gear_kits TO authenticated;
CREATE PUBLICATION supabase_realtime;
${lineupFn}
INSERT INTO auth.users SELECT unnest(ARRAY['${ADMIN}','${SAM}','${LENA}','${BENCH}','${LEFT}','${OUTSIDER}']::uuid[]);
INSERT INTO public.profiles VALUES ('${ADMIN}', 'Jonah Reed'), ('${SAM}', 'Sam Ortiz'), ('${LENA}', 'lena@example.com');
INSERT INTO public.band_members VALUES ('${BAND}','${ADMIN}','admin'), ('${BAND}','${SAM}','member'), ('${BAND}','${LENA}','member'), ('${BAND}','${BENCH}','member'), ('${OTHER}','${OUTSIDER}','admin');
INSERT INTO public.events (id, band_id, title, event_type) VALUES ('${GIG}','${BAND}','Harbor Bar','gig'), ('${GIG2}','${BAND}','Dockside','gig');
INSERT INTO public.event_members VALUES ('${GIG}','${SAM}','confirmed'), ('${GIG}','${LENA}','confirmed'), ('${GIG}','${LEFT}','confirmed');
INSERT INTO public.inventory VALUES ('${MIC}','${BAND}','SM58'), ('${AMP}','${BAND}','Bass amp'), ('${THEIRS}','${OTHER}','Their amp');
`);
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // twice: safe to run again

/** One statement as a signed-in person (or anon): its rows, or the error's code. */
const as = async (who, sql) => {
  await db.exec(who ? `SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${who}"}', false);` : 'SET ROLE anon;');
  try { return (await db.query(sql)).rows; } catch (e) { return e.code; } finally { await db.exec('RESET ROLE;'); }
};
const pack = async (who, item, on = true, ago = 0, gig = GIG, tap = 0) => {
  const r = await as(who, `SELECT public.bw_pack_gear('${gig}', '${item}', ${on}, ${ago}, ${tap}) AS r`);
  return Array.isArray(r) ? r[0].r : r;
};
const read = async (who, gig = GIG) => { const r = await as(who, `SELECT public.bw_gear_packed('${gig}') AS r`); return Array.isArray(r) ? r[0].r : r; };
const count = async () => Number((await db.query('SELECT count(*) AS n FROM public.event_gear_packed').catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n);

ok(JSON.stringify(await read(SAM)) === '{"may": true, "rows": []}' || (await read(SAM))?.may === true, 'somebody on the lineup may tick; nothing is packed yet');
const first = await pack(SAM, MIC);
ok(first?.packed === true && first.changed_by === SAM && first.by_name === 'Sam Ortiz' && !!first.changed_at, 'they tick an item: packed, who and when');
const second = await pack(ADMIN, MIC);
ok(second?.packed === true && second.changed_by === SAM && (await count()) === 1, 'the admin ticks the same item: no error, still one row, still the first one');
ok((await read(LENA))?.rows?.length === 1, 'the rest of the lineup sees it');
ok((await pack(LENA, AMP))?.by_name === null, 'a name that is an e-mail address is never given');
ok(((await read(ADMIN))?.rows ?? []).length === 2, 'an admin who is not on the lineup sees them all');

ok((await pack(BENCH, MIC, false)) === '42501', 'a member who is not on this gig cannot tick');
ok(JSON.stringify(await read(BENCH)) === JSON.stringify({ may: false, rows: [] }), 'nor read');
ok(JSON.stringify(await as(BENCH, 'SELECT event_id FROM public.event_gear_packed')) === '[]', 'nor read the table');
ok((await pack(LEFT, MIC, false)) === '42501', 'on the lineup, but no longer in the band: no');
ok((await pack(OUTSIDER, MIC, false)) === '42501', 'another band: no');
ok((await pack(null, MIC)) === '42501' && (await as(null, 'SELECT event_id FROM public.event_gear_packed')) === '42501', 'signed out: neither');
ok((await pack(SAM, MIC, true, 0, GIG2)) === '42501', 'nor for a gig they are not on');
ok((await pack(SAM, THEIRS)) === '23503', 'an item of another band is refused');
ok((await as(SAM, `INSERT INTO public.event_gear_packed (event_id, inventory_id, changed_by) VALUES ('${GIG}', '${AMP}', '${SAM}')`)) === '42501', 'no writing past the function');
ok((await as(SAM, `UPDATE public.event_gear_packed SET changed_by = '${ADMIN}'`)) === '42501', 'nor changing whose tick it is');
ok((await as(SAM, 'DELETE FROM public.event_gear_packed')) === '42501', 'nor deleting');
ok((await as(SAM, `SELECT packed, changed_by FROM public.event_gear_packed WHERE inventory_id = '${MIC}'`))?.length === 1, 'the lineup may read the table (live updates)');

const off = await pack(LENA, MIC, false);
ok(off?.packed === false && off.changed_by === LENA && (await count()) === 2, 'unticked: the row stays, not packed');
const late = await pack(SAM, MIC, true, 60_000);
ok(late?.packed === false && late.changed_by === LENA, 'a tick tapped a minute ago with no signal does not undo it, and says how things are');
ok((await pack(SAM, MIC, true))?.packed === true, 'ticked again now: packed');
const future = await pack(SAM, MIC, false, -3_600_000);
ok(future?.packed === false && new Date(future.changed_at) <= new Date(Date.now() + 1000), 'a phone set to the future counts as now');
ok((await pack(SAM, MIC, 'NULL')) === '22004', 'neither yes nor no is refused');

// The time on the way is not in `ago`: the same person's own taps are in the order they were made.
await db.exec(`DELETE FROM public.event_gear_packed WHERE inventory_id = '${AMP}'`);
await pack(SAM, AMP, true, 0, GIG, 100);
await db.exec(`UPDATE public.event_gear_packed SET changed_at = now() + interval '5 seconds' WHERE inventory_id = '${AMP}'`);
ok((await pack(SAM, AMP, false, 0, GIG, 101))?.packed === false, 'a slow tick does not beat the same person\'s untick that got here with an earlier time');
ok((await pack(SAM, AMP, true, 0, GIG, 100))?.packed === false, 'nor when it gets here after it');
ok((await pack(SAM, AMP, false, 0, GIG, 103))?.tap === 103 && (await pack(SAM, AMP, true, 0, GIG, 102))?.packed === false, 'nor an old one after the same again');
await db.exec(`UPDATE public.event_gear_packed SET changed_at = now() - interval '1 second' WHERE inventory_id = '${AMP}'`);
ok((await pack(ADMIN, AMP, true, 0, GIG, 1))?.packed === true, 'somebody else\'s tap goes by the time, whatever their phone counts');
for (const off of ['declined', 'dropped_out', ' Removed ']) {
  await db.exec(`UPDATE public.event_members SET status = '${off}' WHERE user_id = '${LENA}'`);
  ok((await pack(LENA, MIC, false)) === '42501' && (await read(LENA))?.may === false && JSON.stringify(await as(LENA, 'SELECT event_id FROM public.event_gear_packed')) === '[]', `${off.trim()}: off the gig, neither reads nor ticks`);
}
await db.exec(`UPDATE public.event_members SET status = NULL WHERE user_id = '${LENA}'`);
ok((await read(LENA))?.may === true, 'not answered yet: on the lineup');

await db.exec(`DELETE FROM public.inventory WHERE id = '${AMP}'`);
ok((await count()) === 1, 'the item goes: its tick goes');
await db.exec(`DELETE FROM auth.users WHERE id = '${SAM}'`);
ok((await count()) === 0, 'the account goes: its ticks go');
await pack(ADMIN, MIC);
await db.exec(`DELETE FROM public.events WHERE id = '${GIG}'`);
ok((await count()) === 0, 'the gig goes: they all go');
const priv = async (role, what) => (await db.query(`SELECT has_column_privilege('${role}', 'public.gear_kits', 'id', '${what}') AS v`)).rows[0].v;
ok((await priv('authenticated', 'INSERT')) && !(await priv('authenticated', 'UPDATE')) && !(await priv('anon', 'INSERT')), 'a new kit may bring its id; nobody changes one, anon nothing');
ok((await db.query(`SELECT 1 FROM pg_publication_tables WHERE tablename = 'event_gear_packed'`)).rows.length === 1, 'live updates are on');
ok(!/\b(ALTER TABLE (?!public\.event_gear_packed)|UPDATE public|DELETE FROM|DROP (?!POLICY IF EXISTS "Lineup and admins))/.test(mig.replace(/--.*$/gm, '')), 'additive: nothing that was there is changed');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
