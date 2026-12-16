// Local check of migration 210 (the venue answers the rider on its page, plan
// R8) without Docker: PGlite with event_stage as 092 made it and contracts /
// events / bands / notifications / profiles enough for the answer RPCs.
// Failing first: with /dev/null as the migration there is no table and no RPC.
//
//   mkdir -p /tmp/pg210 && cd /tmp/pg210 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/rider_venue_answer.pglite.mjs . && node rider_venue_answer.pglite.mjs <repo>
//   node rider_venue_answer.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/210_rider_venue_answer.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, ADMIN_IT, MEMBER, OUTSIDER, GIG, RIDER, GIG2, RIDER2, GIG_OLD, RIDER_OLD, GIG_YDAY, RIDER_YDAY, GIG_HAND, RIDER_HAND, DOC] =
  Array.from({ length: 16 }, (_, i) => id(i + 1));
const TOKEN = 'a'.repeat(64);
const TOKEN2 = 'c'.repeat(64);
const TOKEN_OLD = 'd'.repeat(64);
const TOKEN_YDAY = 'e'.repeat(64);
const TOKEN_DOC = 'f'.repeat(64);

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
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, event_date date, date date);
CREATE TABLE public.contracts (id uuid PRIMARY KEY, band_id uuid, event_id uuid, type text, title varchar(255), version int NOT NULL DEFAULT 1, content text,
  event_name varchar(255), event_date date, view_token text, status varchar(20) DEFAULT 'draft', sent_at timestamptz, viewed_at timestamptz,
  created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title varchar(255), body text, data jsonb,
  created_at timestamptz DEFAULT now());
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_event_band_id(p_event_id uuid) RETURNS uuid
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ SELECT band_id FROM events WHERE id = p_event_id; $f$;
CREATE FUNCTION public.bw_can_manage_event(p_event_id uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.bw_is_band_admin(public.bw_event_band_id(p_event_id)); $f$;
GRANT EXECUTE ON FUNCTION public.bw_event_band_id(uuid), public.bw_can_manage_event(uuid), public.bw_is_band_admin(uuid, uuid), public.bw_is_band_member(uuid, uuid) TO authenticated, anon;
`);
// event_stage and its policies exactly as 092 made them.
await db.exec(readFileSync(`${REPO}/supabase/migrations/092_event_stage.sql`, 'utf8'));

await db.exec(`
INSERT INTO auth.users VALUES ('${ADMIN}'), ('${ADMIN_IT}'), ('${MEMBER}'), ('${OUTSIDER}');
INSERT INTO public.profiles VALUES ('${ADMIN}', 'en'), ('${ADMIN_IT}', 'it-IT'), ('${MEMBER}', 'en');
INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin', true), ('${BAND}', '${ADMIN_IT}', 'admin', true), ('${BAND}', '${MEMBER}', 'member', true);
INSERT INTO public.events (id, band_id, title, event_date) VALUES
  ('${GIG}', '${BAND}', 'Hudson Valley Wedding', current_date + 20),
  ('${GIG2}', '${BAND}', 'Brooklyn Rooftop Party', current_date + 30),
  ('${GIG_OLD}', '${BAND}', 'Jersey City Block Party', current_date - 3),
  ('${GIG_YDAY}', '${BAND}', 'Hoboken Late Show', current_date - 1),
  ('${GIG_HAND}', '${BAND}', 'Montclair Jazz Night', current_date + 40);
INSERT INTO public.contracts (id, band_id, event_id, type, title, version, view_token, status) VALUES
  ('${RIDER}', '${BAND}', '${GIG}', 'rider', 'Technical rider', 1, '${TOKEN}', 'sent'),
  ('${RIDER2}', '${BAND}', '${GIG2}', 'rider', 'Technical rider', 1, '${TOKEN2}', 'sent'),
  ('${RIDER_OLD}', '${BAND}', '${GIG_OLD}', 'rider', 'Technical rider', 1, '${TOKEN_OLD}', 'sent'),
  ('${RIDER_YDAY}', '${BAND}', '${GIG_YDAY}', 'rider', 'Technical rider', 1, '${TOKEN_YDAY}', 'sent'),
  ('${RIDER_HAND}', '${BAND}', '${GIG_HAND}', 'rider', 'Technical rider', 1, NULL, 'sent'),
  ('${DOC}', '${BAND}', '${GIG}', 'contract', 'Performance agreement', 1, '${TOKEN_DOC}', 'sent');
INSERT INTO public.event_stage (event_id, band_id) VALUES ('${GIG}', '${BAND}'), ('${GIG2}', '${BAND}'), ('${GIG_OLD}', '${BAND}'), ('${GIG_YDAY}', '${BAND}');
INSERT INTO public.event_stage (event_id, band_id, venue_agreed) VALUES ('${GIG_HAND}', '${BAND}', true);
`);

// The test's clock. PGlite's now() reads Date.now, in whole milliseconds: on a
// fast runner two answers can land in the same one, share a created_at, and
// "the latest answer" (created_at, then a random id) becomes a coin toss.
// `frozen` holds it still, as the fastest runner would; every answer moves it
// 10 ms on (`ahead`), so no two answers ever share a millisecond.
const realNow = Date.now.bind(Date);
const clock = { frozen: null, ahead: 0 };
Date.now = () => (clock.frozen ?? realNow()) + clock.ahead;

const sql = readFileSync(MIG, 'utf8');
const ran = await db.exec(sql).then(() => null, (e) => e.message);
ok(!ran, `runs${ran ? `: ${ran}` : ''}`);
const twice = await db.exec(sql).then(() => null, (e) => e.message);
ok(!twice, `runs twice${twice ? `: ${twice}` : ''}`);

const as = async (user, q, params = []) => {
  await db.exec(`SET ROLE ${user ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${user ? `{"sub":"${user}"}` : ''}', false);`);
  try { return await db.query(q, params); } finally { await db.exec('RESET ROLE;'); }
};
/** The error of a query (null when it went through). */
const err = async (user, q, params = []) => { try { await as(user, q, params); return null; } catch (e) { return e; } };
const one = async (q, params = []) => (await db.query(q, params).catch(() => ({ rows: [{}] }))).rows[0]?.v;
const agreed = (gig) => one(`SELECT venue_agreed AS v FROM public.event_stage WHERE event_id = $1`, [gig]);
const rows = (rider) => one(`SELECT count(*)::int AS v FROM public.rider_answers WHERE contract_id = $1`, [rider]);
const notes = () => one(`SELECT count(*)::int AS v FROM public.notifications`);
const ANSWER = `SELECT public.bw_rider_answer($1, $2, $3, $4, $5, $6) AS v`;
/** The venue (anon) answers; returns the reply, or { error }. */
const answer = async (token, a, name = 'Jane Doyle', role = 'Production manager', note = null, version = null) => {
  clock.ahead += 10;
  try { return (await as(null, ANSWER, [token, a, name, role, note, version])).rows[0].v; } catch (e) { return { error: e }; }
};

// ── The token: wrong, malformed, or another document's ──
ok((await answer('b'.repeat(64), 'ok')) === null, 'a wrong token gets NULL and records nothing');
ok((await answer('not-a-token', 'ok')) === null, 'a malformed token gets NULL');
ok((await answer(TOKEN_DOC, 'ok')) === null, "a contract's token is not a rider link");
ok((await as(null, `SELECT public.bw_rider_answer_view($1) AS v`, ['b'.repeat(64)]).catch(() => ({ rows: [{ v: 'x' }] }))).rows[0].v === null, 'the view: a wrong token gets NULL');
ok((await one(`SELECT count(*)::int AS v FROM public.rider_answers`)) === 0 && (await notes()) === 0, 'nothing written, nobody notified');

// ── Before any answer ──
const before = (await as(null, `SELECT public.bw_rider_answer_view($1) AS v`, [TOKEN]).catch(() => ({ rows: [{}] }))).rows[0].v;
ok(before?.open === true && before?.answer === null && before?.version === 1, 'the page: open, no answer yet');

// ── What the venue must fill in ──
ok((await answer(TOKEN, 'maybe'))?.error?.code === '22023', 'an answer other than ok / changes is refused');
ok((await answer(TOKEN, 'ok', ' '))?.error?.code === '22023', 'no name: refused');
ok((await answer(TOKEN, 'ok', 'Jane Doyle', ''))?.error?.code === '22023', 'no role: refused');
ok((await answer(TOKEN, 'changes', 'Jane Doyle', 'Production manager', '  '))?.error?.code === '22023', '"Needs changes" without a note: refused');
ok((await rows(RIDER)) === 0, 'none of them recorded');

// ── Looks good ──
const good = await answer(TOKEN, 'ok', '  Jane   Doyle ', 'Production manager', null, 1);
ok(good?.answer?.answer === 'ok' && good.answer.name === 'Jane Doyle' && good.answer.role === 'Production manager' && good.answer.version === 1,
  '"Looks good" is recorded with the name, the role and the version');
ok((await agreed(GIG)) === true, 'and sets venue agreed on the gig');
ok((await one(`SELECT status AS v FROM public.contracts WHERE id = $1`, [RIDER])) === 'viewed', 'the rider counts as seen');
const sent = (await db.query(`SELECT user_id, type, title, body, data FROM public.notifications ORDER BY user_id`).catch(() => ({ rows: [] }))).rows;
ok(sent.length === 2 && sent.every((n) => [ADMIN, ADMIN_IT].includes(n.user_id)), 'both admins are notified, the member is not');
ok(sent.every((n) => n.type === 'event_update' && n.data?.kind === 'rider_answer' && n.data?.event_id === GIG && n.data?.answer === 'ok'),
  'as an event_update of kind rider_answer that opens the gig');
ok(sent.find((n) => n.user_id === ADMIN)?.title === 'The venue says the rider looks good', 'in English for an English admin');
ok(sent.find((n) => n.user_id === ADMIN_IT)?.title === 'Il locale conferma: il rider va bene', 'in Italian for an Italian admin');
ok(sent[0]?.body === 'Hudson Valley Wedding · Jane Doyle, Production manager', 'the body names the gig and who answered');

// ── The same answer again: once ──
await answer(TOKEN, 'ok', 'Jane Doyle', 'Production manager', null, 1);
ok((await rows(RIDER)) === 1 && (await notes()) === 2, 'the same answer twice is recorded and notified once');

// ── The venue changes its mind ──
const change = await answer(TOKEN, 'changes', 'Jane Doyle', 'Production manager', 'We only have two wedges.', 1);
ok(change?.answer?.answer === 'changes' && change.answer.note === 'We only have two wedges.', 'the venue can change its answer to "Needs changes"');
ok((await agreed(GIG)) === false, 'which clears venue agreed');
ok((await one(`SELECT body AS v FROM public.notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, [ADMIN]))?.includes('"We only have two wedges."'),
  'and the admins read the note');

// ── Who reads what ──
const anonTable = await err(null, `SELECT * FROM public.rider_answers`);
ok(anonTable?.code === '42501', 'anon cannot read the table');
for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
  const has = await one(`SELECT has_table_privilege('anon', 'public.rider_answers', '${p}') AS v`);
  ok(has === false, `anon has no ${p} on rider_answers`);
}
ok((await err(ADMIN, `INSERT INTO public.rider_answers (contract_id, band_id, version, answer, name, role) VALUES ($1, $2, 1, 'ok', 'Me', 'Admin')`, [RIDER, BAND]))?.code === '42501',
  'an admin cannot write an answer by hand');
ok((await err(ADMIN, `DELETE FROM public.rider_answers`))?.code === '42501', 'nor delete one');
const adminRows = await as(ADMIN, `SELECT name FROM public.rider_answers WHERE contract_id = $1`, [RIDER]).catch(() => ({ rows: [] }));
ok(adminRows.rows.length === 2, 'an admin reads the answers');
const memberRows = await as(MEMBER, `SELECT name FROM public.rider_answers`).catch(() => ({ rows: [{}] }));
ok(memberRows.rows.length === 0, 'a member reads no row of the table');
const outsiderRows = await as(OUTSIDER, `SELECT name FROM public.rider_answers`).catch(() => ({ rows: [{}] }));
ok(outsiderRows.rows.length === 0, 'someone outside the band reads no row');

const APP = `SELECT public.bw_event_rider_answer($1) AS v`;
const forAdmin = (await as(ADMIN, APP, [GIG]).catch(() => ({ rows: [{}] }))).rows[0].v;
ok(forAdmin?.answer === 'changes' && forAdmin.name === 'Jane Doyle' && forAdmin.role === 'Production manager' && forAdmin.note === 'We only have two wedges.',
  'the app, admin: the answer with who wrote it and the note');
const forMember = (await as(MEMBER, APP, [GIG]).catch(() => ({ rows: [{}] }))).rows[0].v;
ok(forMember?.answer === 'changes' && forMember.version === 1 && !!forMember.at, 'the app, member: the outcome, its date and version');
ok(forMember && !('name' in forMember) && !('role' in forMember) && !('note' in forMember), 'the app, member: no name, role or note');
ok((await as(OUTSIDER, APP, [GIG]).catch(() => ({ rows: [{ v: 'x' }] }))).rows[0].v === null, 'the app, outside the band: nothing');
ok((await err(null, APP, [GIG]))?.code === '42501', 'anon cannot call the app function');

// ── A new version: back to waiting ──
await answer(TOKEN, 'ok', 'Jane Doyle', 'Production manager', 'Two wedges are fine after all.', 1);
ok((await agreed(GIG)) === true, 'agreed again');
await db.exec(`UPDATE public.contracts SET version = 2, status = 'draft', sent_at = NULL, viewed_at = NULL WHERE id = '${RIDER}'`).catch(() => null);
ok((await agreed(GIG)) === false, 'a new rider version clears the venue\'s "Looks good"');
const v2 = (await as(null, `SELECT public.bw_rider_answer_view($1) AS v`, [TOKEN]).catch(() => ({ rows: [{}] }))).rows[0].v;
ok(v2?.answer === null && v2?.answered_version === 1 && v2?.version === 2, 'the page: no answer on v2, v1 was answered');
ok((await as(ADMIN, APP, [GIG]).catch(() => ({ rows: [{ v: 'x' }] }))).rows[0].v === null, 'the app: waiting for the venue again');
const count = await rows(RIDER);
const stale = await answer(TOKEN, 'ok', 'Jane Doyle', 'Production manager', null, 1);
ok(stale?.stale === true && (await rows(RIDER)) === count && (await agreed(GIG)) === false, 'an answer to the replaced version records nothing ("stale")');
const onV2 = await answer(TOKEN, 'ok', 'Jane Doyle', 'Production manager', null, 2);
ok(onV2?.answer?.version === 2 && (await agreed(GIG)) === true, 'the venue answers the new version');
// A tick made by hand, no answer from the venue: a new version leaves it.
await db.exec(`UPDATE public.contracts SET version = 2 WHERE id = '${RIDER_HAND}'`).catch(() => null);
ok((await agreed(GIG_HAND)) === true, 'a venue agreed ticked by hand survives a new version');

// ── Until the gig ──
const late = await answer(TOKEN_OLD, 'ok');
ok(late?.closed === true && late?.open === false && (await rows(RIDER_OLD)) === 0 && (await agreed(GIG_OLD)) === false, 'after the gig the link no longer takes answers');
ok((await answer(TOKEN_YDAY, 'ok'))?.answer?.answer === 'ok', 'the day after a late show it still does');

// ── Rate limit: 6 an hour, 20 a day per rider ──
let last = null;
clock.frozen = realNow(); // all six in the same millisecond
for (let i = 0; i < 6; i++) last = await answer(TOKEN2, i % 2 ? 'ok' : 'changes', 'Sam Ortiz', 'Sound engineer', `Round ${i}`);
clock.frozen = null;
ok(last?.answer?.note === 'Round 5' && (await rows(RIDER2)) === 6, 'six answers in an hour go through');
const seventh = await answer(TOKEN2, 'changes', 'Sam Ortiz', 'Sound engineer', 'Round 6');
ok(seventh?.error?.code === '54000' && (await rows(RIDER2)) === 6, 'the seventh is refused (54000)');
const other = await answer(TOKEN_YDAY, 'changes', 'Jane Doyle', 'Production manager', 'Another rider is not held back.');
ok(other?.answer?.answer === 'changes', 'the limit is per rider');
await db.exec(`UPDATE public.rider_answers SET created_at = created_at - interval '2 hours' WHERE contract_id = '${RIDER2}'`).catch(() => null);
ok((await answer(TOKEN2, 'changes', 'Sam Ortiz', 'Sound engineer', 'An hour later'))?.answer?.note === 'An hour later', 'an hour later the venue can answer again');
await db.exec(`INSERT INTO public.rider_answers (contract_id, band_id, event_id, version, answer, name, role, note, created_at)
  SELECT '${RIDER2}', '${BAND}', '${GIG2}', 1, 'changes', 'Sam Ortiz', 'Sound engineer', 'Day ' || g, now() - interval '3 hours' FROM generate_series(1, 13) g`).catch(() => null);
const daily = await answer(TOKEN2, 'ok', 'Sam Ortiz', 'Sound engineer', 'One more');
ok(daily?.error?.code === '54000', 'twenty in a day: refused (54000)');

// ── Only the two page functions are open to anon ──
const fn = async (role, sig) => one(`SELECT has_function_privilege('${role}', '${sig}', 'EXECUTE') AS v`);
ok((await fn('anon', 'public.bw_rider_answer(text, text, text, text, text, int)')) === true, 'anon may call bw_rider_answer');
ok((await fn('anon', 'public.bw_rider_answer_view(text)')) === true, 'anon may call bw_rider_answer_view');
for (const sig of ['public.bw_rider_answer_state(uuid)', 'public.bw_rider_answer_notify(uuid, text, text, text, text)', 'public.bw_trg_rider_version_reset()', 'public.bw_event_rider_answer(uuid)']) {
  ok((await fn('anon', sig)) === false, `anon may not call ${sig}`);
}
for (const sig of ['public.bw_rider_answer_state(uuid)', 'public.bw_rider_answer_notify(uuid, text, text, text, text)']) {
  ok((await fn('authenticated', sig)) === false, `a signed-in user may not call ${sig}`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
