// Local check of migration 219 (the stage manager of one event, plans L4)
// without Docker: PGlite with the stage functions as production has them
// (087's table, 190 whole, 191's key and topic helpers with 178's quote
// rule), 085's Realtime policies on a stand-in realtime.messages, and the
// events UPDATE policy as it is live (band admins).
// Failing first: with /dev/null as the migration there is no column, and a
// member can lead nothing.
//
//   mkdir -p /tmp/pg219 && cd /tmp/pg219 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/event_stage_manager.pglite.mjs . && node event_stage_manager.pglite.mjs <repo> <219>
//   node event_stage_manager.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/219_event_stage_manager.sql`;
const migFile = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** One function's CREATE block from a migration, by name. */
const fnFrom = (n, name) => {
  const m = migFile(n).match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$[a-z_]*\\$)[\\s\\S]*?\\1;`));
  if (!m) throw new Error(`${name} not found in ${n}`);
  return m[0];
};
/** `from` must be there: the live body is the migration's with this replaced (191's DO block). */
const swap = (sql, from, to) => {
  if (!sql.includes(from)) throw new Error(`expected text not found: ${from}`);
  return sql.replace(from, to);
};

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, ANNA, BEN, OUT, GONE, ADMIN2, BAND2, OTHER_ADMIN] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const [GIG, GIG2, FRESH, QUOTE, PERSONAL, THEIRS] = [30, 31, 32, 33, 34, 35].map(id);
const claims = (uid) => JSON.stringify({ sub: uid, role: 'authenticated' });
/** One value of `sql`, run as `uid` (authenticated); { v, n } or { error, code }. */
async function as(uid, sql, topic = '') {
  try {
    await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '${claims(uid)}', true); SELECT set_config('realtime.topic', '${topic}', true);`);
    const r = await db.query(sql);
    await db.exec('COMMIT');
    return { v: Object.values(r.rows[0] ?? {})[0], n: r.affectedRows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, code: e.code };
  }
}
/** As the database owner (the app's server side, or a seed). */
async function root(sql) {
  try {
    const r = await db.query(sql);
    return { v: Object.values(r.rows[0] ?? {})[0], n: r.affectedRows };
  } catch (e) {
    return { error: e.message, code: e.code };
  }
}
const b64 = (buf) => Buffer.from(buf).toString('base64');
async function pair() {
  const k = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { public: b64(await webcrypto.subtle.exportKey('raw', k.publicKey)), private: b64(await webcrypto.subtle.exportKey('pkcs8', k.privateKey)) };
}
const json = (r) => (r.v == null ? null : JSON.parse(r.v));

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA realtime;
GRANT USAGE ON SCHEMA public, auth, realtime TO authenticated, anon, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon, service_role;
-- Supabase Realtime, enough for 085's policies: the topic of the channel being joined.
CREATE TABLE realtime.messages (topic text, extension text, event text, payload jsonb);
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON realtime.messages TO authenticated;
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS $rt$ SELECT nullif(current_setting('realtime.topic', true), '') $rt$;
CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void LANGUAGE sql AS $rt$
  INSERT INTO realtime.messages (topic, extension, event, payload) VALUES (topic, 'broadcast', event, payload)
$rt$;
CREATE TYPE user_role AS ENUM ('admin', 'member');

CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text);
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text);
CREATE TABLE public.band_members (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid, role user_role, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE,
  title text, status text, event_type text, quote_id uuid, created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_date date, "date" date, is_recurring boolean DEFAULT false, recurrence_rule jsonb, hidden_quote boolean DEFAULT false);
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
-- 081: members read events by column; writes by the live policies below.
GRANT SELECT (id, band_id, title, status, event_type, quote_id, created_by, event_date) ON public.events TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT SELECT ON public.band_members, public.bands, public.profiles TO authenticated;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
-- 178's rule, by a flag here: a quote is its admins' only (members never see it).
CREATE FUNCTION public.bw_event_quote_hidden(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND e.hidden_quote AND NOT public.bw_is_band_admin(e.band_id, p_user_id)); $f$;
CREATE FUNCTION public.bw_can_view_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (
    (e.band_id IS NOT NULL AND public.bw_is_band_member(e.band_id, p_user_id) AND (NOT e.hidden_quote OR public.bw_is_band_admin(e.band_id, p_user_id)))
    OR (e.band_id IS NULL AND e.created_by = p_user_id))); $f$;

-- The live events policies (read from production 12-05).
CREATE POLICY events_select_policy ON public.events FOR SELECT USING (band_id IS NOT NULL AND bw_is_band_member(band_id) AND NOT bw_event_quote_hidden(id));
CREATE POLICY events_update_policy ON public.events FOR UPDATE USING (band_id IS NOT NULL AND bw_is_band_admin(band_id)) WITH CHECK (band_id IS NOT NULL AND bw_is_band_admin(band_id));
CREATE POLICY events_insert_policy ON public.events FOR INSERT WITH CHECK (band_id IS NOT NULL AND bw_is_band_admin(band_id));
CREATE POLICY "Users can view own personal events" ON public.events FOR SELECT USING (auth.uid() IS NOT NULL AND band_id IS NULL AND created_by = auth.uid());
CREATE POLICY "Users can update own personal events" ON public.events FOR UPDATE USING (auth.uid() IS NOT NULL AND band_id IS NULL AND created_by = auth.uid())
  WITH CHECK (auth.uid() IS NOT NULL AND band_id IS NULL AND created_by = auth.uid());

-- 087's table (RLS on, no policies).
CREATE TABLE public.stage_keys (event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE, key text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.stage_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stage_keys FROM anon, authenticated;
`);

// The stage functions as production has them.
const quoteRule = ['OR NOT public.bw_can_view_event(p_event_id) THEN', 'OR NOT public.bw_can_view_event(p_event_id) OR public.bw_event_quote_hidden(p_event_id) THEN'];
await db.exec(swap(swap(fnFrom('191_stage_clock_topic.sql', 'bw_stage_key'), ...quoteRule), ...quoteRule)); // both checks of 191's body
await db.exec(migFile('190_stage_signing_keys.sql'));
await db.exec(
  swap(
    fnFrom('191_stage_clock_topic.sql', 'bw_stage_topic_allowed'),
    'RETURN public.bw_is_band_member(band) AND public.bw_can_view_event(ev::uuid);',
    'RETURN public.bw_is_band_member(band) AND public.bw_can_view_event(ev::uuid) AND NOT public.bw_event_quote_hidden(ev::uuid);',
  ),
);
await db.exec(`
REVOKE EXECUTE ON FUNCTION public.bw_stage_key(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_stage_key(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bw_stage_topic_allowed(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_stage_topic_allowed(text, boolean) TO authenticated;
-- 085's policies.
CREATE POLICY bw_stage_read ON realtime.messages FOR SELECT TO authenticated
  USING (realtime.messages.extension IN ('broadcast', 'presence') AND public.bw_stage_topic_allowed(realtime.topic(), false));
CREATE POLICY bw_stage_presence_write ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (realtime.messages.extension = 'presence' AND public.bw_stage_topic_allowed(realtime.topic(), false));
CREATE POLICY bw_stage_broadcast_write ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (realtime.messages.extension = 'broadcast' AND public.bw_stage_topic_allowed(realtime.topic(), true));
`);

// A band: two admins, Anna and Ben (members), someone who left; another band; someone outside.
await db.exec(`
INSERT INTO profiles (id, full_name) VALUES ('${ADMIN}','Maya'), ('${ANNA}','Anna'), ('${BEN}','Ben'), ('${OUT}','Sam'), ('${GONE}','Lou'), ('${ADMIN2}','Kai'), ('${OTHER_ADMIN}','Rae');
INSERT INTO bands VALUES ('${BAND}', 'Hudson Strings'), ('${BAND2}', 'Bronx Brass');
INSERT INTO band_members (band_id, user_id, role, is_active) VALUES ('${BAND}','${ADMIN}','admin',true), ('${BAND}','${ADMIN2}','admin',true),
  ('${BAND}','${ANNA}','member',true), ('${BAND}','${BEN}','member',true), ('${BAND}','${GONE}','member',false),
  ('${BAND2}','${OTHER_ADMIN}','admin',true);
INSERT INTO events (id, band_id, title, status, event_type, created_by, event_date, hidden_quote) VALUES
  ('${GIG}','${BAND}','Rooftop Session','confirmed','gig','${ADMIN}', current_date + 3, false),
  ('${GIG2}','${BAND}','Pier 17','confirmed','gig','${ADMIN}', current_date + 5, false),
  ('${FRESH}','${BAND}','Brooklyn Bowl','confirmed','gig','${ADMIN}', current_date + 7, false),
  ('${QUOTE}','${BAND}','Lee Wedding','tentative','gig','${ADMIN}', current_date + 9, true),
  ('${PERSONAL}',NULL,'Solo set','confirmed','gig','${ANNA}', current_date + 2, false),
  ('${THEIRS}','${BAND2}','Yankee Tavern','confirmed','gig','${OTHER_ADMIN}', current_date + 4, false);
`);

// 180's write guard as production has it on events (read 12-06): its
// function, its catalog of the columns that point at a person, and the
// trigger with the one column events had.
await db.exec(`
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.account_deletions_pending (user_id uuid PRIMARY KEY, committed_at timestamptz);
`);
await db.exec(fnFrom('180_account_deletion_safety.sql', 'bw_account_deletion_author_columns'));
await db.exec(fnFrom('180_account_deletion_safety.sql', 'bw_trg_deleting_account_writes'));
await db.exec(`CREATE TRIGGER bw_deleting_account_writes AFTER INSERT OR DELETE OR UPDATE ON public.events
  FOR EACH ROW WHEN ((auth.uid() IS NOT NULL)) EXECUTE FUNCTION public.bw_trg_deleting_account_writes('created_by')`);

const sql = readFileSync(MIG, 'utf8');
try {
  await db.exec(sql);
  await db.exec(sql);
  ok(true, '219 runs twice without an error');
} catch (e) {
  ok(false, `219 runs twice: ${e.message}`);
}

const topic = (ev) => `stage:event:${ev}`;
const lead = async (uid, ev) => (await as(uid, `SELECT public.bw_stage_topic_allowed('${topic(ev)}', true)::text`)).v === 'true';
const follow = async (uid, ev) => (await as(uid, `SELECT public.bw_stage_topic_allowed('${topic(ev)}', false)::text`)).v === 'true';
/** A broadcast on the event's channel, through 085's policy (what Realtime's probe does). */
const sends = async (uid, ev) => !(await as(uid, `INSERT INTO realtime.messages (topic, extension) VALUES ('${topic(ev)}', 'broadcast')`, topic(ev))).error;
const signer = (ev) => `SELECT public.bw_stage_signer('${ev}')::text`;
const verify = (ev) => `SELECT public.bw_stage_verify_key('${ev}')::text`;
const set = (ev, p, replace = null) =>
  `SELECT public.bw_stage_set_signer('${ev}', '${p.public}', '${p.private}'${replace ? `, '${replace}'` : ''})::text`;
const assign = (ev, uid) => `UPDATE public.events SET stage_manager_user_id = ${uid ? `'${uid}'` : 'NULL'} WHERE id = '${ev}'`;
const keyRow = async (ev) => (await db.query(`SELECT sign_public, sign_private, sign_version FROM stage_keys WHERE event_id = '${ev}'`)).rows[0] ?? {};
const named = async (ev) => (await root(`SELECT stage_manager_user_id::text FROM events WHERE id = '${ev}'`)).v ?? null;

// ── The column ──
{
  const col = await db.query(`SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name = 'events' AND column_name = 'stage_manager_user_id'`);
  ok(col.rows[0]?.data_type === 'uuid' && col.rows[0]?.is_nullable === 'YES', 'events.stage_manager_user_id is a nullable uuid');
  const priv = async (role) => (await root(`SELECT has_column_privilege('${role}', 'public.events', 'stage_manager_user_id', 'SELECT')::text`)).v;
  ok((await priv('authenticated')) === 'true', 'members can read who the stage manager is (column grant)');
  ok((await priv('anon')) === 'false', 'anon reads nothing');
  ok((await as(ANNA, `SELECT has_function_privilege('public.bw_is_stage_manager(uuid)', 'EXECUTE')::text`)).v === 'false', 'bw_is_stage_manager is not callable from the app');
}

// ── Before anyone is named: as today ──
ok(await lead(ADMIN, GIG), 'nobody named: an admin leads the gig');
ok(!(await lead(ANNA, GIG)) && !(await sends(ANNA, GIG)), 'nobody named: a member cannot lead, nor send on the channel');
ok(await follow(ANNA, GIG), 'nobody named: a member follows');

// The admin makes the pairs of two gigs.
const p1 = await pair();
const p2 = await pair();
ok(json(await as(ADMIN, set(GIG, p1)))?.public === p1.public, 'the admin stores the gig\'s pair');
ok(json(await as(ADMIN, set(GIG2, p2)))?.public === p2.public, 'the admin stores the second gig\'s pair');
ok(json(await as(ANNA, signer(GIG))) === null, 'nobody named: a member gets no private key');
ok(json(await as(ANNA, set(FRESH, await pair()))) === null && !(await keyRow(FRESH))?.sign_public, 'nobody named: a member cannot store a pair');

// ── Who can be named, and by whom ──
ok((await as(ANNA, assign(GIG, ANNA))).n === 0 && (await named(GIG)) === null, 'a member cannot name themselves (events UPDATE is the admins\')');
ok((await as(OTHER_ADMIN, assign(GIG, ANNA))).n === 0 && (await named(GIG)) === null, 'another band\'s admin cannot name anyone');
ok((await as(ADMIN, assign(GIG, OUT))).code === '23514', 'someone outside the band cannot be named');
ok((await as(ADMIN, assign(GIG, GONE))).code === '23514', 'a member who left cannot be named');
ok((await as(ANNA, assign(PERSONAL, ANNA))).code === '23514', 'no stage manager on a personal event');
ok((await as(ADMIN, assign(GIG, ANNA))).n === 1 && (await named(GIG)) === ANNA, 'an admin names Anna the stage manager of the gig');
ok((await as(BEN, `SELECT stage_manager_user_id::text FROM events WHERE id = '${GIG}'`)).v === ANNA, 'another member reads who it is');

// ── Named on one event: leads there, and only there ──
ok(await lead(ANNA, GIG), 'named: Anna leads the gig');
ok(await sends(ANNA, GIG), 'named: Anna sends on the gig\'s channel (085\'s policy)');
ok(!(await lead(ANNA, GIG2)) && !(await sends(ANNA, GIG2)), 'named on one gig: not on another');
ok(!(await lead(BEN, GIG)) && !(await sends(BEN, GIG)), 'the member not named cannot lead');
ok(await follow(BEN, GIG), 'the member not named still follows');
ok(await lead(ADMIN, GIG) && await lead(ADMIN2, GIG) && await sends(ADMIN2, GIG), 'the admins still lead');
ok(!(await lead(OUT, GIG)) && !(await follow(OUT, GIG)), 'someone outside the band: nothing');
ok(!(await lead(OTHER_ADMIN, GIG)), 'another band\'s admin: nothing');

// The Bluetooth signing key: the gig's, not the others'.
{
  const got = json(await as(ANNA, signer(GIG)));
  ok(got?.public === p1.public && got?.private === p1.private && got?.version === 1, 'named: Anna gets the gig\'s pair (private key included)');
  ok(json(await as(ANNA, signer(GIG2))) === null, 'named on one gig: no private key of another');
  ok(json(await as(BEN, signer(GIG))) === null, 'the member not named gets no private key');
  ok(json(await as(BEN, verify(GIG)))?.public === p1.public, 'the member not named gets the public key, as before');
  ok(json(await as(ANNA, set(GIG2, await pair(), p2.public))) === null && (await keyRow(GIG2)).sign_public === p2.public, 'named on one gig: cannot replace the pair of another');
}
// A gig with no pair yet: its stage manager makes it (an admin may never open it on a phone).
{
  await as(ADMIN, assign(FRESH, ANNA));
  const mine = await pair();
  const made = json(await as(ANNA, set(FRESH, mine)));
  ok(made?.public === mine.public && made?.version === 1, 'named: Anna stores the first pair of a gig that had none');
  ok(json(await as(ADMIN, signer(FRESH)))?.private === mine.private, 'the admin reads that pair');
  ok(json(await as(BEN, set(FRESH, await pair(), mine.public))) === null && (await keyRow(FRESH)).sign_public === mine.public, 'the member not named cannot replace it');
}

// ── A quote: never a member's ──
{
  const forced = await root(assign(QUOTE, ANNA));
  ok(!forced.error, 'a quote can carry the column (set by the owner here)');
  ok(!(await lead(ANNA, QUOTE)) && !(await sends(ANNA, QUOTE)), 'a quote is hidden from members: named or not, Anna leads nothing there');
  ok(json(await as(ANNA, signer(QUOTE))) === null, 'and gets no private key');
  await root(assign(QUOTE, null));
}

// ── Taken away, or given to someone else: the pair rotates ──
{
  // Given for the first time: nothing rotates.
  const before = await keyRow(GIG2);
  await as(ADMIN, assign(GIG2, BEN));
  const after = await keyRow(GIG2);
  ok(after.sign_public === before.sign_public && after.sign_version === before.sign_version, 'naming someone where nobody was: the pair stays');
  // Ben → Anna: Ben's phone may keep the private key.
  await as(ADMIN, assign(GIG2, ANNA));
  const rotated = await keyRow(GIG2);
  ok(rotated.sign_public === null && rotated.sign_private === null && rotated.sign_version === before.sign_version + 1, 'given to someone else: the pair is cleared and the version goes up');
  ok(json(await as(BEN, signer(GIG2))) === null && !(await lead(BEN, GIG2)), 'the one it was taken from: no key, no lead');
  const v = json(await as(BEN, verify(GIG2)));
  ok(v && v.public === null && v.version === rotated.sign_version, `members are told "pending" until a new pair is made, got ${JSON.stringify(v)}`);
  const fresh = await pair();
  ok(json(await as(ANNA, set(GIG2, fresh)))?.version === rotated.sign_version, 'the new stage manager makes the new pair (same version, now with a key)');
  // Taken away.
  await as(ADMIN, assign(GIG2, null));
  const cleared = await keyRow(GIG2);
  ok(cleared.sign_public === null && cleared.sign_version === rotated.sign_version + 1, 'taken away: the pair is cleared and the version goes up');
  ok(!(await lead(ANNA, GIG2)) && !(await sends(ANNA, GIG2)) && json(await as(ANNA, signer(GIG2))) === null, 'taken away: Anna leads nothing there any more');
  ok(json(await as(ANNA, set(GIG2, await pair()))) === null && (await keyRow(GIG2)).sign_public === null, 'taken away: Anna cannot store a pair');
  // An admin named (pointless, harmless) and un-named: they hold the key anyway, nothing rotates.
  const again = await pair();
  await as(ADMIN, set(GIG2, again));
  const held = await keyRow(GIG2);
  await as(ADMIN, assign(GIG2, ADMIN2));
  await as(ADMIN, assign(GIG2, null));
  ok((await keyRow(GIG2)).sign_public === held.sign_public, 'an admin named and un-named: the pair stays');
  // An edit that doesn't touch the column: nothing rotates.
  const gig = await keyRow(GIG);
  await as(ADMIN, `UPDATE public.events SET title = 'Rooftop Session II' WHERE id = '${GIG}'`);
  ok((await keyRow(GIG)).sign_public === gig.sign_public && (await named(GIG)) === ANNA, 'another edit of the gig: the stage manager and the pair stay');
}

// ── The stage manager leaves the band ──
{
  const before = await keyRow(GIG);
  await root(`UPDATE band_members SET is_active = false WHERE band_id = '${BAND}' AND user_id = '${ANNA}'`);
  const after = await keyRow(GIG);
  ok(after.sign_public === null && after.sign_version === before.sign_version + 1, 'made inactive: the pairs of the gigs they were named on are cleared');
  ok(!(await lead(ANNA, GIG)) && !(await sends(ANNA, GIG)) && !(await follow(ANNA, GIG)), 'made inactive: no lead, no channel');
  ok(json(await as(ANNA, signer(GIG))) === null && json(await as(ANNA, set(GIG, await pair()))) === null, 'made inactive: no key, and none stored');
  ok((await keyRow(GIG2)).sign_public !== null, 'a gig they were not named on keeps its pair');
  ok((await named(GIG)) === null && (await named(FRESH)) === null, 'made inactive: the gigs that named them name nobody (the admins again)');
  ok((await keyRow(FRESH)).sign_public === null, 'and each of those gigs changed its pair');
  // Back in the band: a member like any other until an admin names them again.
  await root(`UPDATE band_members SET is_active = true WHERE band_id = '${BAND}' AND user_id = '${ANNA}'`);
  ok(!(await lead(ANNA, GIG)) && !(await sends(ANNA, GIG)) && json(await as(ANNA, signer(GIG))) === null && json(await as(ANNA, set(GIG, await pair()))) === null,
    'back in the band: not the stage manager again by themselves (no lead, no key, none stored)');
  ok(await follow(ANNA, GIG), 'back in the band: follows like any member');
  ok((await as(ADMIN, assign(GIG, ANNA))).n === 1 && (await lead(ANNA, GIG)), 'an admin names them again: they lead again');
  const mine = await pair();
  ok(json(await as(ANNA, set(GIG, mine)))?.public === mine.public, 'and make the new pair');
  // Removed for good this time.
  const v = (await keyRow(GIG)).sign_version;
  await root(`DELETE FROM band_members WHERE band_id = '${BAND}' AND user_id = '${ANNA}'`);
  ok((await keyRow(GIG)).sign_public === null && (await keyRow(GIG)).sign_version === v + 1, 'removed from the band: the pair is cleared again');
  ok(!(await lead(ANNA, GIG)) && (await named(GIG)) === null, 'removed: no lead, and the gig names nobody');
  // An admin who was named (pointless, harmless) and leaves: not kept either,
  // so coming back as a member gives them nothing.
  await as(ADMIN, assign(GIG2, ADMIN2));
  await root(`UPDATE band_members SET is_active = false WHERE band_id = '${BAND}' AND user_id = '${ADMIN2}'`);
  ok((await named(GIG2)) === null, 'an admin who was named leaves: the gig names nobody');
  await root(`UPDATE band_members SET is_active = true, role = 'member' WHERE band_id = '${BAND}' AND user_id = '${ADMIN2}'`);
  ok(!(await lead(ADMIN2, GIG2)), 'back as a member: leads nothing there');
  await root(`UPDATE band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${ADMIN2}'`);
  // A member who was named nowhere leaves: nothing rotates.
  const g2 = await keyRow(GIG2);
  await root(`UPDATE band_members SET is_active = false WHERE band_id = '${BAND}' AND user_id = '${BEN}'`);
  ok((await keyRow(GIG2)).sign_version === g2.sign_version && (await keyRow(GIG2)).sign_public === g2.sign_public, 'a member named nowhere leaves: nothing rotates');
  await root(`UPDATE band_members SET is_active = true WHERE band_id = '${BAND}' AND user_id = '${BEN}'`);
}

// ── Someone deleting their account cannot be named (180's write guard, now with this column) ──
{
  const def = (await root(`SELECT pg_get_triggerdef(tg.oid) FROM pg_trigger tg
    WHERE tg.tgname = 'bw_deleting_account_writes' AND tg.tgrelid = 'public.events'::regclass`)).v ?? '';
  ok(/bw_trg_deleting_account_writes\('created_by', 'stage_manager_user_id'\)/.test(def)
     && ['INSERT', 'UPDATE', 'DELETE'].every((op) => (def.match(/AFTER (.*?) ON /)?.[1] ?? '').includes(op))
     && /WHEN \(+auth\.uid\(\) IS NOT NULL\)+/.test(def),
    `180's guard on events reads the new column too, the rest as it was (${def})`);
  await root(`INSERT INTO account_deletions_pending VALUES ('${BEN}', now())`);
  const refused = await as(ADMIN, assign(GIG2, BEN));
  ok(refused.code === 'P0001' && (await named(GIG2)) === null, `someone deleting their account cannot be named (${refused.code ?? 'no error'})`);
  await root(`DELETE FROM account_deletions_pending`);
}

// ── A gig copied from one that names someone (195 moves one date of a repeating rehearsal by copying its row whole) ──
{
  const copy = (from, title, who = 'stage_manager_user_id') => `INSERT INTO public.events (band_id, title, status, event_type, created_by, event_date, stage_manager_user_id)
    SELECT band_id, '${title}', status, event_type, created_by, event_date + 1, ${who} FROM public.events WHERE id = '${from}'`;
  const of = async (title) => (await root(`SELECT COALESCE(stage_manager_user_id::text, 'nobody') FROM events WHERE title = '${title}'`)).v;
  // Anna has left the band; a row that still carries her name (a copy made from an older read).
  const left = await as(ADMIN, copy(GIG, 'Rooftop, moved', `'${ANNA}'::uuid`));
  ok(!left.error && (await of('Rooftop, moved')) === 'nobody', `a copy that names someone who left is made, with nobody named${left.error ? ` (${left.error})` : ''}`);
  await as(ADMIN, assign(GIG2, BEN));
  const stays = await as(ADMIN, copy(GIG2, 'Pier 17, moved'));
  ok(!stays.error && (await of('Pier 17, moved')) === BEN, 'a copy of a gig whose stage manager is in the band keeps them');
  await as(ADMIN, assign(GIG2, null));
  ok((await as(ADMIN, `INSERT INTO public.events (band_id, title, stage_manager_user_id) VALUES ('${BAND}', 'New with an outsider', '${OUT}')`)).error === undefined
     && (await of('New with an outsider')) === 'nobody', 'a new gig never starts with someone outside the band named');
}

// ── The gig moves to another band (the server; 190 changes its pair): someone who is not in that band is not kept ──
{
  const MOVED = id(36);
  await root(`INSERT INTO events (id, band_id, title, status, event_type, created_by, event_date) VALUES ('${MOVED}','${BAND}','Moving gig','confirmed','gig','${ADMIN}', current_date + 6)`);
  await as(ADMIN, assign(MOVED, BEN));
  const moved = await root(`UPDATE events SET band_id = '${BAND2}' WHERE id = '${MOVED}'`);
  ok(!moved.error && (await named(MOVED)) === null, `moved to a band they are not in: the gig moves, with nobody named${moved.error ? ` (${moved.error})` : ''}`);
  const both = await root(`UPDATE events SET band_id = '${BAND}', stage_manager_user_id = '${OUT}' WHERE id = '${MOVED}'`);
  ok(both.code === '23514', 'moved and someone outside named in the same write: refused');
  await root(`DELETE FROM events WHERE id = '${MOVED}'`);
}

// ── The account goes: the column empties (foreign key), and the gig is the admins' again ──
{
  await as(ADMIN, assign(FRESH, BEN));
  const gone = await root(`DELETE FROM profiles WHERE id = '${BEN}'`);
  ok(!gone.error && (await named(FRESH)) === null, `the stage manager's account deleted: the column is emptied${gone.error ? ` (${gone.error})` : ''}`);
  ok(await lead(ADMIN, FRESH), 'and the admins lead it as before');
}

// ── The band goes: nothing blocks it ──
{
  await root(`INSERT INTO band_members (band_id, user_id, role) VALUES ('${BAND2}','${OUT}','member')`);
  await as(OTHER_ADMIN, assign(THEIRS, OUT));
  await as(OTHER_ADMIN, set(THEIRS, await pair()));
  const dropped = await root(`DELETE FROM bands WHERE id = '${BAND2}'`);
  ok(!dropped.error && (await root(`SELECT count(*)::text FROM events WHERE band_id = '${BAND2}'`)).v === '0', `a band with a stage manager named is deleted with its gigs${dropped.error ? ` (${dropped.error})` : ''}`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
