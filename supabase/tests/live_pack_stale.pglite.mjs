// Local check of migration 235 (live pack: a changed setlist makes the
// copies already reported "not ready", Codex review 12-13 A9) on top of 170
// and 198, without Docker: PGlite with the same stand-ins as
// live_pack.pglite.mjs.
//
//   mkdir -p /tmp/pg235 && cd /tmp/pg235 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/live_pack_stale.pglite.mjs . && node live_pack_stale.pglite.mjs <repo>/supabase/migrations/235_live_pack_stale.sql
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const MIG = process.argv[2];
const DIR = MIG.replace(/[^/]*$/, '');
const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA cron; CREATE SCHEMA net; CREATE SCHEMA extensions;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://x.supabase.co'), ('bw_push_dispatch_secret', 's3cret');
CREATE TABLE net.calls (id serial, url text, body jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint
  LANGUAGE sql AS $$ INSERT INTO net.calls (url, body) VALUES (url, body) RETURNING id $$;
CREATE TABLE cron.job (jobname text PRIMARY KEY, schedule text, command text);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job VALUES (n, s, c) RETURNING 1::bigint $$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = n RETURNING true $$;

CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, preferred_language varchar, notification_preferences jsonb);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, title text NOT NULL, event_type varchar,
  venue text, "date" date, event_date date, start_time time, venue_name text, status varchar, setlist_id uuid, created_by uuid, fee numeric);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status varchar);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int,
  set_number int DEFAULT 1, notes text, start_cue jsonb, arrangement jsonb, vocal_parts jsonb);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int, duration_seconds int,
  lyrics text, chord_chart jsonb, audio_url text, times_played int DEFAULT 0, updated_at timestamptz DEFAULT now(), tempo_map jsonb);
-- 002's update_songs_updated_at: every update moves updated_at.
CREATE FUNCTION public.bump_updated_at() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END $f$;
CREATE TRIGGER update_songs_updated_at BEFORE UPDATE ON public.songs FOR EACH ROW EXECUTE FUNCTION public.bump_updated_at();
CREATE TABLE public.push_tokens (user_id uuid, token text, platform text, is_active boolean DEFAULT true);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text,
  title varchar, body text, data jsonb, read boolean, reference_id uuid, reference_type varchar, created_at timestamptz DEFAULT now());
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.events, public.band_members, public.event_members TO authenticated;

CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)); $f$;
CREATE FUNCTION public.bw_is_event_participant(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (e.created_by = p_user_id
    OR (e.band_id IS NOT NULL AND public.bw_is_band_admin(e.band_id, p_user_id))
    OR EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = e.id AND em.user_id = p_user_id AND COALESCE(em.status, '') <> 'declined'))); $f$;
CREATE FUNCTION public.bw_active_band_member_ids(p_band_id uuid, p_admins_only boolean DEFAULT false) RETURNS uuid[]
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $f$
  SELECT coalesce(array_agg(DISTINCT user_id), '{}'::uuid[]) FROM public.band_members
  WHERE band_id = p_band_id AND coalesce(is_active, true) AND (NOT p_admins_only OR role = 'admin'); $f$;
CREATE FUNCTION public.bw_can_view_event(p_event_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event_id AND (public.bw_is_band_member(e.band_id, p_user_id)
    OR public.bw_is_event_participant(e.id, p_user_id))); $f$;
CREATE FUNCTION public.bw_trg_dispatch_push() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RETURN NEW; END $f$;
CREATE TRIGGER bw_dispatch_push AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_dispatch_push();
`);

// 235 before 198: refused, nothing half done.
const mig = readFileSync(MIG, 'utf8');
const early = await db.exec(mig).then(() => 'ran', (e) => e.message);
await db.exec('ROLLBACK').catch(() => {});
ok(/235 needs 170 and 198 first/.test(early), `235 before 198 is refused (${early.slice(0, 60)})`);
await db.exec(readFileSync(`${DIR}170_live_pack.sql`, 'utf8'));
await db.exec(readFileSync(`${DIR}198_live_pack_flags.sql`, 'utf8'));
await db.exec(mig);
await db.exec(mig);
ok(true, '235 runs twice on top of 170 + 198');

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MEM, MEM2] = [1, 2, 3, 4].map(id);
const SL = id(20), SL2 = id(21), SONG = id(30), SONG2 = id(31), SONG3 = id(32);
const EV = id(40), EV_PAST = id(41);
await db.exec(`
INSERT INTO auth.users SELECT unnest(ARRAY['${ADMIN}','${MEM}','${MEM2}']::uuid[]);
INSERT INTO profiles (id, preferred_language) VALUES ('${ADMIN}','en'),('${MEM}','en'),('${MEM2}','en');
INSERT INTO band_members VALUES ('${BAND}','${ADMIN}','admin',true),('${BAND}','${MEM}','member',true),('${BAND}','${MEM2}','member',true);
INSERT INTO push_tokens (user_id, token, platform) SELECT u, 't', 'ios' FROM unnest(ARRAY['${ADMIN}','${MEM}','${MEM2}']::uuid[]) u;
INSERT INTO songs (id, band_id, title) VALUES ('${SONG}','${BAND}','Empire State of Mind'),('${SONG2}','${BAND}','New York, New York'),('${SONG3}','${BAND}','Brooklyn Go Hard');
INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ('${SL}','${SONG}',1),('${SL}','${SONG2}',2),('${SL2}','${SONG3}',1);
INSERT INTO events (id, band_id, title, event_type, event_date, venue_name, status, setlist_id, created_by) VALUES
  ('${EV}','${BAND}','Rooftop Session','gig', current_date + 3, 'The Loft, Brooklyn','confirmed','${SL}','${ADMIN}'),
  ('${EV_PAST}','${BAND}','Last week','gig', current_date - 7, 'Hoboken','confirmed','${SL}','${ADMIN}');
INSERT INTO event_members (event_id, user_id, status) SELECT e, u, 'confirmed'
  FROM unnest(ARRAY['${EV}','${EV_PAST}']::uuid[]) e, unnest(ARRAY['${MEM}','${MEM2}']::uuid[]) u;
`);

const as = async (uid, sql, p) => {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${uid}"}', false);`);
  try { return await q(sql, p); } finally { await db.exec('RESET ROLE'); }
};
// Each member's phone reports its whole pack (v1) of both gigs.
const report = (uid, ev, version, at) => as(uid,
  `INSERT INTO live_pack_status (event_id, user_id, device_id, version, downloaded_at, partial) VALUES ($1, $2, 'phone', $3, $4, false)
   ON CONFLICT (event_id, user_id, device_id) DO UPDATE SET version = excluded.version, downloaded_at = excluded.downloaded_at, partial = excluded.partial`,
  [ev, uid, version, at]);
const resetReady = async () => {
  // Each case from the same start: the gig on its first setlist.
  await db.exec(`DELETE FROM live_pack_status; UPDATE events SET setlist_id = '${SL}' WHERE id = '${EV}'`);
  for (const u of [MEM, MEM2]) for (const e of [EV, EV_PAST]) await report(u, e, 'v1', new Date(Date.now() - 60_000).toISOString());
};
const partialOf = async (uid, ev = EV) =>
  (await q(`SELECT partial FROM live_pack_status WHERE user_id = $1 AND event_id = $2`, [uid, ev])).rows[0]?.partial;

await resetReady();
ok((await partialOf(MEM)) === false && (await partialOf(MEM2)) === false, 'seed: both members ready');

// 1. The setlist order changes: the copies already out are not ready any more.
await db.exec(`UPDATE setlist_songs SET position = 3 WHERE setlist_id = '${SL}' AND song_id = '${SONG}'`);
ok((await partialOf(MEM)) === true && (await partialOf(MEM2)) === true, 'a reordered setlist: the reported copies are not ready');
ok((await partialOf(MEM, EV_PAST)) === false, 'a past gig is left alone');
await db.exec(`UPDATE events SET event_date = current_date - 1 WHERE id = '${EV_PAST}'`);
await resetReady();
await db.exec(`UPDATE setlist_songs SET position = 4 WHERE setlist_id = '${SL}' AND song_id = '${SONG}'`);
ok((await partialOf(MEM, EV_PAST)) === true, "yesterday in UTC (tonight's gig in New York) still counts");
await db.exec(`UPDATE events SET event_date = current_date - 7 WHERE id = '${EV_PAST}'`);

// Remind is possible again for such a member (198 refused it while "ready").
await db.exec(`DELETE FROM notifications`);
const reminded = await as(ADMIN, `SELECT public.bw_live_pack_remind($1, $2) AS r`, [EV, MEM]);
ok(reminded.rows[0].r === true, 'Remind reaches a member whose copy is out of date');

// The phone saves the new setlist and reports its new version: ready again.
await report(MEM, EV, 'v2', new Date().toISOString());
ok((await partialOf(MEM)) === false, 'the new version reported: ready again');

// 2. Each kind of change.
const cases = [
  ['a song added', `INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ('${SL}','${SONG3}',9)`, true],
  ['a song removed', `DELETE FROM setlist_songs WHERE setlist_id = '${SL}' AND song_id = '${SONG3}'`, true],
  ['the gig note on a song', `UPDATE setlist_songs SET notes = 'Count in slow' WHERE setlist_id = '${SL}' AND song_id = '${SONG2}'`, true],
  ['the gig start cue', `UPDATE setlist_songs SET start_cue = '{"bars":2}' WHERE setlist_id = '${SL}' AND song_id = '${SONG2}'`, true],
  ['moved to another set', `UPDATE setlist_songs SET set_number = 2 WHERE setlist_id = '${SL}' AND song_id = '${SONG2}'`, true],
  ['lyrics edited', `UPDATE songs SET lyrics = 'Avenue lights at closing time' WHERE id = '${SONG}'`, true],
  ['another setlist on the gig', `UPDATE events SET setlist_id = '${SL2}' WHERE id = '${EV}'`, true],
  ['vocal parts for the gig (not in the version)', `UPDATE setlist_songs SET vocal_parts = '{"lead":"Ana"}' WHERE setlist_id = '${SL}'`, false],
  ['a play counted (not in the pack)', `UPDATE songs SET times_played = times_played + 1 WHERE id = '${SONG}'`, false],
  ['a tempo map edited (in the pack, not in 170\'s list)', `UPDATE songs SET tempo_map = '{"bpm":[96]}' WHERE id = '${SONG2}'`, true],
  ['a song of another setlist edited', `UPDATE songs SET lyrics = 'Other' WHERE id = '${SONG3}'`, false],
  ['the gig title (no new version)', `UPDATE events SET title = 'Rooftop Session II' WHERE id = '${EV}'`, false],
];
for (const [what, sql, stale] of cases) {
  await resetReady();
  await db.exec(sql);
  ok((await partialOf(MEM)) === stale, `${what}: ${stale ? 'not ready' : 'still ready'}`);
}

// 3. A song edit that does not move updated_at (no new version) leaves it ready.
await resetReady();
await db.exec(`ALTER TABLE songs DISABLE TRIGGER update_songs_updated_at`);
await db.exec(`UPDATE songs SET lyrics = 'Same stamp' WHERE id = '${SONG3}'`);
await db.exec(`ALTER TABLE songs ENABLE TRIGGER update_songs_updated_at`);
ok((await partialOf(MEM)) === false, 'a song edit with the same updated_at: still ready (the phone would have nothing new to report)');

// 4. Never blocks a save: with live_pack_status gone the edit still goes through.
await db.exec(`ALTER TABLE live_pack_status RENAME TO live_pack_status_away`);
const saved = await db.exec(`UPDATE setlist_songs SET position = 7 WHERE setlist_id = '${SL2}'`).then(() => true, (e) => e.message);
await db.exec(`ALTER TABLE live_pack_status_away RENAME TO live_pack_status`);
ok(saved === true, `a setlist save never fails because of 235 (${saved})`);

// 5. Nobody calls the marker directly.
const direct = await as(MEM, `SELECT public.bw_live_pack_mark_stale($1, NULL, NULL)`, [EV]).then(() => 'ran', (e) => e.message);
ok(/permission denied/.test(direct), 'bw_live_pack_mark_stale is server only');

console.log(fails ? `\n${fails} FAIL` : '\nall ok');
process.exit(fails ? 1 : 0);
