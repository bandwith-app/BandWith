// Migration 253 (audit 12-15 D-13, D-16, D-17): the first sub to say yes is
// booked, the others get "Already covered"; the booked sub sees that gig's
// setlist; the band sees who covers whom; the replaced member is told.
//
// PGlite with the reply as 233 left it and a small stand-in for 182's view
// (status + closed, left unchanged by 253), then the migration. Failing first: with /dev/null as the
// migration two subs both get the spot.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node subs_first_yes_booked.pglite.mjs <repo> [253-file] [264-file]
//   node subs_first_yes_booked.pglite.mjs <repo> /dev/null    # before: FAILs expected
//
// Then 264 (Codex delta 12-17 H4), its bw_event_booked_subs on top: a member
// who left the band keeps their lineup row (231) but no longer reads who
// covers whom; the admins and the current lineup still do. With /dev/null as
// the 264 file (fourth argument) that section fails.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/253_subs_first_yes_booked.sql`;
const F264 = process.argv[4] ?? `${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, BASSIST, DRUMMER, GIG, SUB_A, SUB_B, SUB_C, USER_A, USER_B, OUTSIDER, LIST, SONG1, SONG2, OTHER_SONG, SUB_D] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map(id);
const fnFrom = (file, name) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const end = sql.indexOf('$$;', sql.indexOf('AS $$', start)) + 3;
  if (start < 0 || end < 3) throw new Error(`${name} not found in ${file}`);
  return sql.slice(start, end);
};

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, title text, event_date date, date date, setlist_id uuid, fee numeric, client_price numeric);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, fee numeric);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int, set_number int);
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid, name text, instrument text, user_id uuid);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token text UNIQUE, band_id uuid, event_id uuid,
  deputy_id uuid, deputy_name text, replaces_user_id uuid, role text, fee_offered numeric, status text DEFAULT 'pending',
  reply_note text, answer_snapshot jsonb, responded_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz);

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_event_deputy_hidden(p_event_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT false; $f$;
CREATE FUNCTION public.bw_deputy_event_snapshot(p_event_id uuid) RETURNS jsonb LANGUAGE sql STABLE AS $f$ SELECT '{}'::jsonb; $f$;
CREATE FUNCTION public.bw_notify(p_user_ids uuid[], p_band_id uuid, p_type text, p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb,
  p_reference_id uuid DEFAULT NULL, p_reference_type text DEFAULT NULL, p_throttle interval DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v integer;
BEGIN
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, reference_id, reference_type)
  SELECT u, p_band_id, p_type, left(p_title, 255), p_body, coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', true), p_reference_id, p_reference_type
    FROM unnest(p_user_ids) u WHERE u IS NOT NULL;
  GET DIAGNOSTICS v = ROW_COUNT; RETURN v;
END; $f$;
-- 182's view, small: closed when withdrawn, else the status.
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('closed', r.status = 'cancelled', 'status', r.status, 'changes', '[]'::jsonb, 'fee', r.fee_offered)
    FROM public.deputy_requests r WHERE r.token = p_token; $f$;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_view(text) TO anon, authenticated;
`);
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
await db.exec(fnFrom('233_privacy_small_guards.sql', 'bw_deputy_request_reply'));
await db.exec(`GRANT EXECUTE ON FUNCTION public.bw_deputy_request_reply(text, text, text) TO anon, authenticated;`);

await db.exec(`
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Line');
INSERT INTO profiles VALUES ('${ADMIN}', 'en'), ('${BASSIST}', 'it'), ('${DRUMMER}', 'en'), ('${USER_A}', 'en'), ('${USER_B}', 'it'), ('${OUTSIDER}', 'en');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${BASSIST}', 'member'), ('${BAND}', '${DRUMMER}', 'member');
-- The band's fee, the client's price and the members' fees: never on a sub's page (hub condition for 253).
INSERT INTO events VALUES ('${GIG}', '${BAND}', 'Brooklyn Bowl', '2027-01-15', '2027-01-15', '${LIST}', 4321, 8765);
INSERT INTO event_members VALUES ('${GIG}', '${ADMIN}', 911), ('${GIG}', '${DRUMMER}', 777);
INSERT INTO songs VALUES ('${SONG1}', '${BAND}', 'Superstition', 'Stevie Wonder', 'Ebm', 100), ('${SONG2}', '${BAND}', 'September', 'EW&F', 'A', 126),
  ('${OTHER_SONG}', '${BAND}', 'Not on this gig', null, null, null);
INSERT INTO setlist_songs (setlist_id, song_id, position, set_number) VALUES ('${LIST}', '${SONG2}', 2, 1), ('${LIST}', '${SONG1}', 1, 1);
INSERT INTO band_deputies VALUES ('${SUB_A}', '${BAND}', 'Alex Rivera', 'Bass', '${USER_A}'), ('${SUB_B}', '${BAND}', 'Bea Kim', 'Bass', '${USER_B}'),
  ('${SUB_C}', '${BAND}', 'Cal Ortiz', 'Bass', null), ('${SUB_D}', '${BAND}', 'Dee Park', 'Keys', null);
INSERT INTO deputy_requests (token, band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered) VALUES
  ('tok-a', '${BAND}', '${GIG}', '${SUB_A}', 'Alex Rivera', '${BASSIST}', 'Bass', 150),
  ('tok-b', '${BAND}', '${GIG}', '${SUB_B}', 'Bea Kim', '${BASSIST}', 'Bass', 150),
  ('tok-c', '${BAND}', '${GIG}', '${SUB_C}', 'Cal Ortiz', '${BASSIST}', 'Bass', 150),
  -- Another spot of the same gig (keys, nobody replaced): not touched by the bass yes.
  ('tok-d', '${BAND}', '${GIG}', '${SUB_D}', 'Dee Park', null, 'Keys', 120);
`);

const migSql = readFileSync(MIG, 'utf8');
try {
  await db.exec(migSql);
} catch (e) {
  console.log('ERROR applying migration:', e.message);
  process.exit(2);
}
// Twice: safe to run more than once.
if (migSql.trim()) await db.exec(migSql);

const reply = async (tok, answer) => (await db.query(`SELECT bw_deputy_request_reply($1, $2) AS v`, [tok, answer])).rows[0].v;
const status = async (tok) => (await db.query(`SELECT status, closed_reason FROM deputy_requests WHERE token = $1`, [tok]).catch(() => db.query(`SELECT status, null AS closed_reason FROM deputy_requests WHERE token = $1`, [tok]))).rows[0];

// Cal will confirm later, then Alex says yes first.
await reply('tok-c', 'maybe');
const va = await reply('tok-a', 'available');
ok(va?.status === 'available' && va?.covered === false, `the first yes is booked (${JSON.stringify({ s: va?.status, c: va?.covered })})`);
const sb = await status('tok-b');
ok(sb.status === 'cancelled' && sb.closed_reason === 'covered', `the other open request of the spot closes as covered (${JSON.stringify(sb)})`);
const sc = await status('tok-c');
ok(sc.status === 'cancelled' && sc.closed_reason === 'covered', `"will confirm later" closes as covered too (${JSON.stringify(sc)})`);
const sd = await status('tok-d');
ok(sd.status === 'pending', `another spot of the same gig stays open (${sd.status})`);

// Bea's page says "Already covered"; her yes now changes nothing.
const vb = await reply('tok-b', 'available');
ok(vb?.covered === true && vb?.status !== 'available', `a late yes reads "Already covered" (${JSON.stringify({ s: vb?.status, c: vb?.covered })})`);
const both = (await db.query(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1 AND replaces_user_id = $2 AND status = 'available'`, [GIG, BASSIST])).rows[0].n;
ok(both === 1, `one sub booked for the spot, never two (${both})`);

// A yes that arrives on a covered request after an admin reopened it while the spot is held: covered.
await db.exec(`UPDATE deputy_requests SET status = 'pending' WHERE token = 'tok-c'`);
const reopened = await status('tok-c');
ok(reopened.closed_reason == null, `an admin reopening a request clears "covered" (${JSON.stringify(reopened)})`);
const vc = await reply('tok-c', 'available');
ok(vc?.covered === true, `a yes while the spot is held is "Already covered" (${JSON.stringify({ s: vc?.status, c: vc?.covered })})`);

// The covered sub on BandWith hears it (in their language); Cal has no account.
const toB = (await db.query(`SELECT title, body, data FROM notifications WHERE user_id = $1 AND type = 'deputy_gig_changed'`, [USER_B])).rows;
ok(toB.length === 1 && toB[0].data?.kind === 'covered', `the covered sub on BandWith gets one push (${toB.length})`);
ok(/sostituto/.test(toB[0]?.title ?? '') && /coperto/.test(toB[0]?.body ?? ''), `in their language (${toB[0]?.title} · ${toB[0]?.body})`);

// The replaced member is told who covers for them, in their language, with no fee.
const toBass = (await db.query(`SELECT title, body, data FROM notifications WHERE user_id = $1`, [BASSIST])).rows;
ok(toBass.length === 1 && /Alex Rivera suonerà al posto tuo/.test(toBass[0].title), `the replaced member hears who covers (${JSON.stringify(toBass.map((n) => n.title))})`);
ok(toBass.length === 1 && !JSON.stringify(toBass[0]).includes('150'), 'and never the sub\'s fee');
ok(toBass[0]?.data?.server !== true, 'not flagged server (089 would rewrite it as "Gig updated")');

// The admins hear "booked".
const toAdmin = (await db.query(`SELECT title FROM notifications WHERE user_id = $1 AND type = 'deputy_reply'`, [ADMIN])).rows.map((r) => r.title);
ok(toAdmin.includes('Alex Rivera said yes: booked'), `the admins hear the booking (${JSON.stringify(toAdmin)})`);

// D-16: the booked sub sees that gig's setlist, in order, and nothing else.
const extras = async (tok) => (await db.query(`SELECT bw_deputy_request_extras($1) AS v`, [tok]).catch(() => ({ rows: [{ v: null }] }))).rows[0].v;
const viewA = await extras('tok-a');
const titles = (viewA?.setlist ?? []).map((s) => s.title);
ok(JSON.stringify(titles) === JSON.stringify(['Superstition', 'September']), `the booked sub sees the gig's setlist in order (${JSON.stringify(titles)})`);
ok(viewA?.setlist?.[0]?.key === 'Ebm' && viewA?.setlist?.[0]?.bpm === 100, 'with key and BPM');
const viewB = await extras('tok-b');
ok(viewB?.covered === true && !('setlist' in viewB), `a covered sub: "covered", no setlist (${JSON.stringify(viewB)})`);
const viewD = await extras('tok-d');
ok(viewD?.covered === false && !('setlist' in viewD), `a sub not booked yet sees no setlist (${JSON.stringify(viewD)})`);
ok((await extras('no-such-token')) === null, 'a wrong token reads nothing');
ok((await extras(null)) === null && (await extras('')) === null, 'a missing or empty token reads nothing');
// Token A reads request A only: nothing of the other subs' requests (names, fees, notes).
const aText = JSON.stringify(viewA);
ok(!/Bea Kim|Cal Ortiz|Dee Park|tok-b|tok-c|tok-d/.test(aText), `token A carries nothing of request B (${aText.slice(0, 120)})`);
ok(JSON.stringify(await extras('tok-b')) !== aText, 'and token B reads its own request, not A');
// Privacy: only "covered" and the gig's setlist (title, artist, key, BPM, set), never money.
ok(Object.keys(viewA ?? {}).every((k) => ['covered', 'setlist'].includes(k)), `extras holds only covered + setlist (${Object.keys(viewA ?? {})})`);
ok((viewA?.setlist ?? []).every((x) => Object.keys(x).every((k) => ['title', 'artist', 'key', 'bpm', 'set'].includes(k))), 'each song: title, artist, key, BPM, set only');
ok(!/4321|8765|911|777|\b120\b/.test(aText), 'no band fee, client price, member fee or other sub fee');
ok(!(viewA?.setlist ?? []).some((x) => x.title === 'Not on this gig'), 'only that gig\'s setlist, not the repertoire');

// The page (anon) reads both.
const as = async (uid, sql, params) => {
  try {
    const claims = uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : JSON.stringify({ role: 'anon' });
    await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SELECT set_config('request.jwt.claims', '${claims}', true);`);
    const r = await db.query(sql, params);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};
let r = await as(null, `SELECT bw_deputy_request_view('tok-a') AS v`);
ok(!r.error && r.rows[0]?.v?.status === 'available', 'the page still reads its request');
r = await as(null, `SELECT bw_deputy_request_extras('tok-a') AS v`);
ok(!r.error && r.rows[0]?.v?.setlist?.length === 2, `and its extras (${r.error ?? 'ok'})`);

// D-17: who covers whom, for the gig's lineup and the admins only.
r = await as(DRUMMER, `SELECT deputy_name, instrument, replaces_user_id FROM bw_event_booked_subs($1)`, [GIG]);
ok(!r.error && r.rows.length === 1 && r.rows[0].deputy_name === 'Alex Rivera' && r.rows[0].instrument === 'Bass' && r.rows[0].replaces_user_id === BASSIST,
  `a member on the gig sees who covers whom (${r.error ?? JSON.stringify(r.rows)})`);
ok(!r.error && r.rows.length === 1 && !('fee_offered' in r.rows[0]), 'no fee in it');
r = await as(ADMIN, `SELECT deputy_name FROM bw_event_booked_subs($1)`, [GIG]);
ok(!r.error && r.rows.length === 1, 'an admin too');
r = await as(OUTSIDER, `SELECT deputy_name FROM bw_event_booked_subs($1)`, [GIG]);
ok(!r.error && r.rows.length === 0, `someone outside the band sees nothing (${r.error ?? r.rows.length})`);
r = await as(null, `SELECT deputy_name FROM bw_event_booked_subs($1)`, [GIG]);
ok(!!r.error, 'anon cannot call it');

// 264 (Codex delta 12-17 H4): the drummer leaves the band; their lineup row stays (231).
{
  const src = readFileSync(F264, 'utf8');
  const start = src.indexOf('CREATE OR REPLACE FUNCTION public.bw_event_booked_subs(');
  if (start >= 0) await db.exec(src.slice(start, src.indexOf('\n$$;', start) + 4));
  await db.exec(`UPDATE band_members SET is_active = false WHERE user_id = '${DRUMMER}'`);
  r = await as(DRUMMER, `SELECT deputy_name FROM bw_event_booked_subs($1)`, [GIG]);
  ok(!r.error && r.rows.length === 0, `264: a former member on the gig's old lineup sees nothing (${r.error ?? JSON.stringify(r.rows)})`);
  r = await as(ADMIN, `SELECT deputy_name FROM bw_event_booked_subs($1)`, [GIG]);
  ok(!r.error && r.rows.length === 1, `264: an admin still does (${r.error ?? r.rows.length})`);
  await db.exec(`UPDATE band_members SET is_active = true WHERE user_id = '${DRUMMER}'`);
  r = await as(DRUMMER, `SELECT deputy_name FROM bw_event_booked_subs($1)`, [GIG]);
  ok(!r.error && r.rows.length === 1, `264: and a current member on the lineup too (${r.error ?? r.rows.length})`);
  const grants = (await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_event_booked_subs(uuid)', 'EXECUTE') a,
                                         has_function_privilege('anon', 'public.bw_event_booked_subs(uuid)', 'EXECUTE') n`)).rows[0];
  ok(grants.a === true && grants.n === false, `264: grants as 253 (${JSON.stringify(grants)})`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
