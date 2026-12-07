// Local check of migration 226 (public gigs: the link behind a gig's share
// card) without Docker: PGlite with stand-ins for events, bands, profiles,
// band_members and the bw_is_band_* helpers as production has them (events'
// status and event_type are free text there, and may be empty).
// Failing first: with /dev/null as the migration there is no table and no
// function, so every check fails.
//
//   mkdir -p /tmp/pg226 && cd /tmp/pg226 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/public_gigs.pglite.mjs . && node public_gigs.pglite.mjs <repo> <226>
//   node public_gigs.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/226_public_gigs.sql`;

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEMBER, OUTSIDER, BAND2, ADMIN2, GONE] = [1, 2, 3, 4, 5, 6, 7].map(id);
const [GIG, WEDDING, REHEARSAL, DRAFT, PERSONAL, THEIRS, OLD, DONE, DOOMED, MOVED, LOOSE] = [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40].map(id);

/** One value of `sql`, run as `uid` (authenticated) or as a visitor (role anon); { v, n } or { error, code }. */
async function run(role, uid, sql) {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role }) : '';
    await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql);
    await db.exec('COMMIT');
    return { v: Object.values(r.rows[0] ?? {})[0], n: r.affectedRows, rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, code: e.code };
  }
}
const as = (uid, sql) => run('authenticated', uid, sql);
const visitor = (sql) => run('anon', null, sql);
async function root(sql) {
  try {
    const r = await db.query(sql);
    return { v: Object.values(r.rows[0] ?? {})[0], n: r.affectedRows, rows: r.rows };
  } catch (e) {
    return { error: e.message, code: e.code };
  }
}
const json = (r) => (r.v == null ? null : typeof r.v === 'string' ? JSON.parse(r.v) : r.v);
const view = async (code, who = visitor) => json(await who(`SELECT public.bw_public_gig('${code}')::text`));
const codeOf = async (event) => (await root(`SELECT code FROM public_gigs WHERE event_id = '${event}'`)).v;

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon, service_role;
-- 101: nothing is granted to anon by default.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TYPE user_role AS ENUM ('admin', 'member');

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid, role user_role, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL, event_type varchar(50) DEFAULT 'gig', status varchar(50) DEFAULT 'confirmed',
  event_date date NOT NULL, start_time time, end_time time, load_in_time time,
  venue_name varchar(255), venue_address text, venue_city varchar(100),
  fee numeric, notes text, internal_notes text, client_name text, client_email text, dress_code text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL);
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
GRANT SELECT (id, band_id, title, status, event_type, event_date) ON public.events TO authenticated;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
GRANT EXECUTE ON FUNCTION public.bw_is_band_admin(uuid, uuid), public.bw_is_band_member(uuid, uuid) TO authenticated;
-- 180's write guard, as a stand-in: 226 attaches it to its author column.
CREATE FUNCTION public.bw_trg_deleting_account_writes() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NULL; END $f$;

INSERT INTO profiles (id, full_name) VALUES ('${ADMIN}','Leo M.'), ('${MEMBER}','Maya C.'), ('${OUTSIDER}','Sam O.'), ('${ADMIN2}','Ana R.'), ('${GONE}','Old Member');
INSERT INTO bands (id, name) VALUES ('${BAND}','Velvet Static'), ('${BAND2}','Brooklyn Brass');
INSERT INTO band_members (band_id, user_id, role, is_active) VALUES
  ('${BAND}','${ADMIN}','admin',true), ('${BAND}','${MEMBER}','member',true), ('${BAND}','${GONE}','admin',false),
  ('${BAND2}','${ADMIN2}','admin',true);
INSERT INTO events (id, band_id, title, event_type, status, event_date, start_time, end_time, load_in_time, venue_name, venue_address, venue_city, fee, notes, internal_notes, client_name, client_email, dress_code) VALUES
  ('${GIG}','${BAND}','Rooftop Session','gig','confirmed', current_date + 6, '21:00','23:30','17:00','Aurora Rooftop','212 Water St','Brooklyn',1800,'Parking in the back','Fee agreed by phone','Aurora Events','events@aurora.example','All black'),
  ('${WEDDING}','${BAND}','Hudson Valley Wedding','wedding','confirmed', current_date + 12, '20:30', NULL, '15:00','Glenwood Manor','14 Orchard Rd','Rhinebeck',3200,NULL,'Deposit paid','Emma Parker','emma@example.com','Suits'),
  ('${REHEARSAL}','${BAND}','Weekly rehearsal','rehearsal','confirmed', current_date + 2, '19:00','22:00',NULL,'Blackbox Studios','48 Ingraham St','Brooklyn',NULL,NULL,NULL,NULL,NULL,NULL),
  ('${DRAFT}','${BAND}','Jazz Club Night','gig','tentative', current_date + 20, '22:00','01:00',NULL,'Blue Lantern','88 Bleecker St','New York',1400,NULL,NULL,NULL,NULL,NULL),
  ('${PERSONAL}',NULL,'Vocal lesson','other','confirmed', current_date + 3, '11:00',NULL,NULL,NULL,NULL,'Queens',NULL,NULL,NULL,NULL,NULL,NULL),
  ('${THEIRS}','${BAND2}','Brass Night','gig','confirmed', current_date + 4, '20:00','23:00',NULL,'Bowery Ballroom',NULL,'New York',900,NULL,NULL,NULL,NULL,NULL),
  ('${OLD}','${BAND}','Summer Fest Opening','gig','confirmed', current_date - 6, '20:00','22:00',NULL,'Riverside Bandshell',NULL,'Hoboken',1500,NULL,NULL,NULL,NULL,NULL),
  ('${DONE}','${BAND}','Closed Night','gig','completed', current_date, '20:00','22:00',NULL,'Riverside Bandshell',NULL,'Hoboken',1500,NULL,NULL,NULL,NULL,NULL),
  ('${DOOMED}','${BAND}','To be deleted','gig','confirmed', current_date + 9, '20:00','22:00',NULL,'Somewhere',NULL,'Hoboken',100,NULL,NULL,NULL,NULL,NULL),
  ('${MOVED}','${BAND}','Shared Bill','gig','confirmed', current_date + 15, '20:00','22:00',NULL,'Union Hall',NULL,'Brooklyn',700,NULL,NULL,NULL,NULL,NULL),
  ('${LOOSE}','${BAND}','Loose Ends','gig',NULL, current_date + 16, '20:00','22:00',NULL,'Union Hall',NULL,'Brooklyn',700,NULL,NULL,NULL,NULL,NULL);
`);

// The migration, without its own transaction (PGlite runs the file as one script).
await db.exec(readFileSync(MIG, 'utf8').replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''));

// ── Who may create and change a public gig ──
{
  const member = await as(MEMBER, `INSERT INTO public_gigs (event_id) VALUES ('${GIG}') RETURNING code`);
  ok(!!member.error, `a member cannot make a gig public (${member.code ?? 'no error'})`);
  const outsider = await as(OUTSIDER, `INSERT INTO public_gigs (event_id) VALUES ('${GIG}') RETURNING code`);
  ok(!!outsider.error, 'someone outside the band cannot make its gig public');
  const other = await as(ADMIN2, `INSERT INTO public_gigs (event_id) VALUES ('${GIG}') RETURNING code`);
  ok(!!other.error, "another band's admin cannot make this gig public");
  const gone = await as(GONE, `INSERT INTO public_gigs (event_id) VALUES ('${GIG}') RETURNING code`);
  ok(!!gone.error, 'an admin who left the band cannot make its gig public');

  const made = await as(ADMIN, `INSERT INTO public_gigs (event_id, code, is_public, created_by, created_at) VALUES ('${GIG}', 'aaaaaaaaaaaaaaaa', true, '${MEMBER}', now() - interval '9 days') RETURNING code`);
  ok(!made.error && /^[0-9a-f]{16}$/.test(made.v ?? ''), `an admin makes the gig public and gets a 16-character code${made.error ? ` (${made.error})` : ''}`);
  ok(made.v !== 'aaaaaaaaaaaaaaaa', 'the code is the database\'s: the one the client sent is ignored');
  ok((await root(`SELECT created_by::text FROM public_gigs WHERE event_id = '${GIG}'`)).v === ADMIN, 'the row says who created it, whatever the client sent');
  ok((await root(`SELECT (created_at > now() - interval '1 hour')::text FROM public_gigs WHERE event_id = '${GIG}'`)).v === 'true', 'and when');
  await as(ADMIN, `UPDATE public_gigs SET created_by = '${MEMBER}', created_at = now() - interval '9 days' WHERE event_id = '${GIG}'`);
  ok((await root(`SELECT (created_by = '${ADMIN}' AND created_at > now() - interval '1 hour')::text FROM public_gigs WHERE event_id = '${GIG}'`)).v === 'true', 'an edit cannot hand it to someone else or backdate it');
  const trg = await root(`SELECT encode(tgargs, 'escape') FROM pg_trigger WHERE tgrelid = 'public.public_gigs'::regclass AND tgname = 'bw_deleting_account_writes'`);
  ok((trg.v ?? '').includes('created_by'), "180's account-deletion write guard watches the author column");

  const twice = await as(ADMIN, `INSERT INTO public_gigs (event_id) VALUES ('${GIG}')`);
  ok(!!twice.error, 'one link per gig');
  const personal = await as(ADMIN, `INSERT INTO public_gigs (event_id) VALUES ('${PERSONAL}')`);
  ok(!!personal.error, 'a personal gig (no band) cannot be public');

  const recode = await as(ADMIN, `UPDATE public_gigs SET code = 'bbbbbbbbbbbbbbbb' WHERE event_id = '${GIG}'`);
  ok(!!recode.error, 'the code cannot be changed');
  const move = await as(ADMIN, `UPDATE public_gigs SET event_id = '${WEDDING}' WHERE event_id = '${GIG}'`);
  ok(!!move.error, 'the link cannot be moved to another gig');
  const memberOff = await as(MEMBER, `UPDATE public_gigs SET is_public = false WHERE event_id = '${GIG}'`);
  ok(!memberOff.error && memberOff.n === 0, 'a member cannot switch it off');
  const theirsOff = await as(ADMIN2, `UPDATE public_gigs SET is_public = false WHERE event_id = '${GIG}'`);
  ok(!theirsOff.error && theirsOff.n === 0, "nor can another band's admin");
  const memberDel = await as(MEMBER, `DELETE FROM public_gigs WHERE event_id = '${GIG}'`);
  ok(!memberDel.error && memberDel.n === 0, 'a member cannot delete it');

  // The app saves with an upsert on the gig (src/lib/publicGig.ts).
  const before = await codeOf(GIG);
  const upsert = (uid, value) => as(uid, `INSERT INTO public_gigs (event_id, is_public) VALUES ('${GIG}', ${value})
    ON CONFLICT (event_id) DO UPDATE SET is_public = EXCLUDED.is_public RETURNING is_public::text`);
  const saved = await upsert(ADMIN, false);
  ok(!saved.error && saved.v === 'false' && (await codeOf(GIG)) === before, `an admin's upsert changes the row and keeps its code${saved.error ? ` (${saved.error})` : ''}`);
  ok(!!(await upsert(MEMBER, true)).error && !!(await upsert(ADMIN2, true)).error, "a member's upsert, or another band's admin's, is refused");
  await upsert(ADMIN, true);

  const mine = (uid, admin) => as(uid, `SELECT public.bw_public_gig_mine('${GIG}', ${admin})::text`);
  ok((await mine(ADMIN, true)).v === 'true' && (await mine(MEMBER, true)).v === 'false' && (await mine(MEMBER, false)).v === 'true' && (await mine(OUTSIDER, false)).v === 'false',
    'bw_public_gig_mine answers only about the caller and the gig\'s band');
  ok(!!(await visitor(`SELECT public.bw_public_gig_mine('${GIG}', false)`)).error, 'and a visitor cannot call it');

  ok((await as(MEMBER, `SELECT is_public::text FROM public_gigs WHERE event_id = '${GIG}'`)).v === 'true', 'a member of the band reads it (to share the card)');
  ok((await as(OUTSIDER, `SELECT count(*)::text FROM public_gigs`)).v === '0', 'someone outside the band reads nothing');
  ok((await as(ADMIN2, `SELECT count(*)::text FROM public_gigs`)).v === '0', "another band's admin reads nothing");
  ok(!!(await visitor(`SELECT count(*) FROM public_gigs`)).error, 'a visitor cannot read the table');
  ok(!!(await visitor(`SELECT count(*) FROM public_gig_hits`)).error, 'nor the counters');
  ok(!!(await as(ADMIN, `SELECT count(*) FROM public_gig_hits`)).error, 'a signed-in user cannot read the counters either');
  ok(!!(await visitor(`INSERT INTO public_gigs (event_id) VALUES ('${WEDDING}')`)).error, 'a visitor cannot create a link');
}

// ── What the public page gets ──
{
  const code = await codeOf(GIG);
  const g = await view(code);
  ok(g?.status === 'public', `a visitor reads a public gig by its code (${JSON.stringify(g)})`);
  ok(JSON.stringify(Object.keys(g ?? {}).sort()) === JSON.stringify(['band', 'city', 'date', 'end_time', 'start_time', 'status', 'title', 'venue']), `only the public fields come back (${Object.keys(g ?? {}).sort().join(', ')})`);
  ok(g?.title === 'Rooftop Session' && g?.band === 'Velvet Static' && g?.venue === 'Aurora Rooftop' && g?.city === 'Brooklyn', 'title, band, venue and town');
  ok(g?.start_time === '21:00' && g?.end_time === '23:30' && /^\d{4}-\d{2}-\d{2}$/.test(g?.date ?? ''), 'date, start and end time (never load-in)');
  const text = JSON.stringify(g);
  for (const secret of ['1800', 'Parking', 'Fee agreed', 'Aurora Events', 'events@aurora', '212 Water', 'All black', '17:00']) {
    ok(!text.includes(secret), `nothing private in the answer: no "${secret}"`);
  }
  ok((await view(code, (sql) => as(MEMBER, sql)))?.status === 'public', 'a signed-in user reads it the same way');

  await as(ADMIN, `UPDATE public_gigs SET title = '  Velvet Static live on the roof  ', show_venue = false WHERE event_id = '${GIG}'`);
  const hidden = await view(code);
  ok(hidden?.title === 'Velvet Static live on the roof', 'the public title replaces the event title (trimmed)');
  ok(hidden?.venue === null && hidden?.city === 'Brooklyn', 'venue hidden: the town only');
  await as(ADMIN, `UPDATE public_gigs SET title = '   ' WHERE event_id = '${GIG}'`);
  ok((await view(code))?.title === 'Rooftop Session', 'an empty public title falls back to the event title');
  const long = await as(ADMIN, `UPDATE public_gigs SET title = repeat('x', 81) WHERE event_id = '${GIG}'`);
  ok(!!long.error, 'a public title is 80 characters at most');
  ok((await root(`SELECT (code = '${code}')::text FROM public_gigs WHERE event_id = '${GIG}'`)).v === 'true', 'the code is still the same after the edits');

  await as(ADMIN, `UPDATE public_gigs SET is_public = false WHERE event_id = '${GIG}'`);
  const off = await view(code);
  ok(off?.status === 'closed' && Object.keys(off).length === 1, `switched off: the page learns only that it is closed (${JSON.stringify(off)})`);
  await as(ADMIN, `UPDATE public_gigs SET is_public = true, show_venue = true WHERE event_id = '${GIG}'`);
  ok((await view(code))?.status === 'public', 'switched on again: same code, public again');

  ok((await view('zzzz')) === null && (await view("x' OR '1'='1")) === null && (await view('AAAAAAAAAAAAAAAA')) === null, 'a malformed code gets nothing');
  ok((await view('0123456789abcdef')) === null, 'an unknown code gets nothing');
  ok((await visitor(`SELECT public.bw_public_gig(NULL)::text`)).v == null, 'no code gets nothing');
}

// ── Gigs that are never shown ──
{
  for (const [event, why] of [[REHEARSAL, 'a rehearsal'], [DRAFT, 'a gig that is not confirmed']]) {
    await as(ADMIN, `INSERT INTO public_gigs (event_id, is_public) VALUES ('${event}', true)`);
    const r = await view(await codeOf(event));
    ok(r?.status === 'closed' && Object.keys(r).length === 1, `${why} stays closed even if switched on (${JSON.stringify(r)})`);
  }
  await root(`UPDATE events SET status = 'confirmed' WHERE id = '${DRAFT}'`);
  ok((await view(await codeOf(DRAFT)))?.status === 'public', 'once confirmed, it opens');
  await root(`UPDATE events SET status = 'cancelled' WHERE id = '${DRAFT}'`);
  ok((await view(await codeOf(DRAFT)))?.status === 'closed', 'a cancelled gig closes');

  await as(ADMIN, `INSERT INTO public_gigs (event_id) VALUES ('${WEDDING}')`);
  ok((await view(await codeOf(WEDDING)))?.status === 'closed', 'a link is closed until an admin switches it on');

  // Production keeps status and event_type as free text, and either may be empty.
  await as(ADMIN, `INSERT INTO public_gigs (event_id, is_public) VALUES ('${LOOSE}', true)`);
  const loose = await codeOf(LOOSE);
  const withEvent = async (set) => { await root(`UPDATE events SET ${set} WHERE id = '${LOOSE}'`); return (await view(loose))?.status; };
  ok((await view(loose))?.status === 'closed', 'a gig with no status stays closed');
  ok((await withEvent(`status = 'pending'`)) === 'closed', 'and so does a status the page does not know');
  ok((await withEvent(`status = 'scheduled'`)) === 'closed', 'or "scheduled"');
  ok((await withEvent(`status = 'Confirmed'`)) === 'public', '"Confirmed" opens it, whatever its capitals');
  ok((await withEvent(`event_type = 'Rehearsal'`)) === 'closed', 'a "Rehearsal" stays closed, whatever its capitals');
  ok((await withEvent(`event_type = NULL`)) === 'public', 'a confirmed gig with no type is a gig');
  ok((await withEvent(`status = 'COMPLETED'`)) === 'past', '"COMPLETED" is past');

  for (const [event, why] of [[OLD, 'a gig from last week'], [DONE, 'a gig marked completed']]) {
    await as(ADMIN, `INSERT INTO public_gigs (event_id, is_public) VALUES ('${event}', true)`);
    const r = await view(await codeOf(event));
    ok(r?.status === 'past' && r?.band === 'Velvet Static' && Object.keys(r).length === 2, `${why}: only "past" and the band (${JSON.stringify(r)})`);
  }

  await as(ADMIN, `INSERT INTO public_gigs (event_id, is_public) VALUES ('${DOOMED}', true)`);
  const doomed = await codeOf(DOOMED);
  await root(`DELETE FROM events WHERE id = '${DOOMED}'`);
  ok((await view(doomed)) === null, 'a deleted gig takes its link with it');
}

// ── Too many reads ──
{
  await root(`DELETE FROM public_gig_hits`);
  const code = await codeOf(GIG);
  let last;
  for (let i = 0; i < 120; i++) last = await view(code);
  ok(last?.status === 'public' && (await root(`SELECT hits::text FROM public_gig_hits WHERE code = '${code}'`)).v === '120', 'every read of a code is counted in its minute');
  await root(`UPDATE public_gig_hits SET hits = 599 WHERE code = '${code}'`);
  ok((await view(code))?.status === 'public', '600 reads of one code in a minute go through');
  const over = await view(code);
  ok(over?.status === 'busy' && Object.keys(over).length === 1, `the 601st gets "busy" (${JSON.stringify(over)})`);
  ok((await view(await codeOf(DRAFT)))?.status === 'closed', 'another code is not slowed down by it');
  await root(`UPDATE public_gig_hits SET minute = minute - interval '2 minutes' WHERE code = '${code}'`);
  ok((await view(code))?.status === 'public', 'a minute later it reads again');

  await view('0123456789abcdef');
  await view('fedcba9876543210');
  ok((await root(`SELECT count(*)::text FROM public_gig_hits h WHERE NOT EXISTS (SELECT 1 FROM public_gigs g WHERE g.code = h.code)`)).v === '0', 'an unknown code writes nothing: no counter of its own, none shared');

  await root(`INSERT INTO public_gig_hits (code, minute, hits) VALUES ('${code}', now() - interval '3 days', 50)`);
  await root(`DELETE FROM public_gig_hits WHERE code = '${code}' AND minute > now() - interval '1 hour'`);
  await view(code);
  ok((await root(`SELECT count(*)::text FROM public_gig_hits WHERE minute < now() - interval '1 day'`)).v === '0', 'counters older than a day are cleared');
}

// ── The gig moves to another band (its admin is an admin of both) ──
{
  await as(ADMIN, `INSERT INTO public_gigs (event_id, is_public) VALUES ('${MOVED}', true)`);
  const code = await codeOf(MOVED);
  ok((await view(code))?.band === 'Velvet Static', 'before: the page names the band');
  await root(`UPDATE events SET band_id = '${BAND2}' WHERE id = '${MOVED}'`);
  ok((await view(code))?.band === 'Brooklyn Brass', 'after: it names the band the gig belongs to now');
  ok((await as(ADMIN2, `SELECT is_public::text FROM public_gigs WHERE event_id = '${MOVED}'`)).v === 'true', "the new band's admin reads the link");
  ok((await as(ADMIN, `SELECT count(*)::text FROM public_gigs WHERE event_id = '${MOVED}'`)).v === '0', "the old band's admin no longer does");
  const oldOff = await as(ADMIN, `UPDATE public_gigs SET is_public = false WHERE event_id = '${MOVED}'`);
  ok(!oldOff.error && oldOff.n === 0, 'nor changes it');
  const newOff = await as(ADMIN2, `UPDATE public_gigs SET is_public = false WHERE event_id = '${MOVED}'`);
  ok(!newOff.error && newOff.n === 1 && (await view(code))?.status === 'closed', `the new band's admin switches it off${newOff.error ? ` (${newOff.error})` : ''}`);
  const newDel = await as(ADMIN2, `DELETE FROM public_gigs WHERE event_id = '${MOVED}'`);
  ok(!newDel.error && newDel.n === 1, 'and can delete it');
}

// ── The author's account goes: the link stays, without them ──
{
  const gone = await root(`DELETE FROM profiles WHERE id = '${ADMIN}'`);
  const left = await root(`SELECT (created_by IS NULL)::text FROM public_gigs WHERE event_id = '${GIG}'`);
  ok(!gone.error && left.v === 'true', `the author's profile is deleted and the row stays without an author${gone.error ? ` (${gone.error})` : ` (${left.v})`}`);
  ok((await view(await codeOf(GIG)))?.status === 'public', 'and the gig stays public');
}

// ── The band goes: nothing blocks it ──
{
  const dropped = await root(`DELETE FROM bands WHERE id = '${BAND}'`);
  ok(!dropped.error && (await root(`SELECT count(*)::text FROM public_gigs`)).v === '0', `a band with public gigs is deleted with them (its gigs take their links)${dropped.error ? ` (${dropped.error})` : ''}`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
