// Migration 270 (urgent 12-20 #296, X-sub-slot): a sub deleted from Subs
// frees every spot they held, and the next yes takes it.
//
// Before (real 084 FK + 253's reply): Nina says yes for Marta's spot; the
// admin deletes Nina from Subs; her request stays 'available' with no sub
// attached (ON DELETE SET NULL); Sam, asked for the same spot, says yes and
// is closed as covered ("Already covered"). Nothing frees the spot.
//
// PGlite with 233's reply, then 253, then the migration under test (270 file
// or /dev/null). Failing first: with /dev/null as the migration Sam is refused.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node deleted_sub_frees_spot.pglite.mjs <repo> <270-file>
//   node deleted_sub_frees_spot.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/270_deleted_sub_frees_spot.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [BAND, ADMIN, MARTA, GIG, NINA, SAM, USER_NINA, USER_SAM, GIG2, KEYS, LEFT_SUB, OTHER_BAND, OTHER_SUB, OTHER_GIG, GIG3, PAST_GIG, GIG5, GIG4, OLD_SUB, PIA, USER_PIA] =
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22].map(id);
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
CREATE TABLE public.band_members (band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid REFERENCES public.bands(id) ON DELETE CASCADE, title text, event_date date, date date,
  setlist_id uuid, venue_name text, venue text, venue_city text);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, fee numeric);
CREATE TABLE public.songs (id uuid PRIMARY KEY, band_id uuid, title text, artist text, key text, bpm int);
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), setlist_id uuid, song_id uuid, position int, set_number int);
-- 069 / 084: the real keys (a sub's requests keep their row, deputy_id set null).
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY, band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  name text, instrument text, user_id uuid);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, band_id uuid, type text, title text,
  body text, data jsonb, read boolean DEFAULT false, reference_id uuid, reference_type text, created_at timestamptz DEFAULT now());
CREATE TABLE public.deputy_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token text UNIQUE,
  calendar_token text, gig_calendar_token text,
  -- Test only: the first token, to find a row after 182 changed its links.
  ref text,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  deputy_id uuid REFERENCES public.band_deputies(id) ON DELETE SET NULL,
  deputy_name text, replaces_user_id uuid, role text, fee_offered numeric, status text DEFAULT 'pending',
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
-- 182's view, small: closed when withdrawn, else the status. (182 also
-- closes a request with no sub; left out here so the reply's own check is
-- what the leftover case proves.)
CREATE FUNCTION public.bw_deputy_request_view(p_token text) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('closed', r.status = 'cancelled', 'status', r.status, 'changes', '[]'::jsonb, 'fee', r.fee_offered)
    FROM public.deputy_requests r WHERE r.token = p_token; $f$;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_view(text) TO anon, authenticated;
`);
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_i18n_short_date'));
// 088: deputy pushes rewritten in the reader's language (270's notice runs after it).
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_deputy_text'));
await db.exec(fnFrom('088_deputy_push_i18n.sql', 'bw_trg_deputy_notification_text'));
await db.exec(`CREATE TRIGGER bw_notifications_deputy_text BEFORE INSERT ON public.notifications FOR EACH ROW
  WHEN (NEW.type IN ('deputy_request', 'deputy_gig_changed', 'deputy_joined', 'deputy_reply'))
  EXECUTE FUNCTION public.bw_trg_deputy_notification_text();`);
// 086: the push to a sub on BandWith, and the trigger that sends "withdrawn" on a cancel.
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_deputy_notify'));
await db.exec(fnFrom('086_deputy_in_app.sql', 'bw_trg_deputy_request_cancelled'));
await db.exec(`CREATE TRIGGER bw_deputy_request_cancelled_notify AFTER UPDATE OF status ON public.deputy_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_request_cancelled();`);
// 182: deleting a sub rotates their links, a BEFORE DELETE trigger on band_deputies too.
await db.exec(`CREATE FUNCTION public.test_ref() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN NEW.ref := NEW.token; RETURN NEW; END; $f$;
CREATE TRIGGER test_ref BEFORE INSERT ON public.deputy_requests FOR EACH ROW EXECUTE FUNCTION public.test_ref();`);
await db.exec(fnFrom('182_calendar_link_tokens.sql', 'bw_trg_band_deputy_delete_rotate'));
await db.exec(`CREATE TRIGGER bw_band_deputy_delete_rotate BEFORE DELETE ON public.band_deputies
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_deputy_delete_rotate();`);
await db.exec(fnFrom('233_privacy_small_guards.sql', 'bw_deputy_request_reply'));
await db.exec(`GRANT EXECUTE ON FUNCTION public.bw_deputy_request_reply(text, text, text) TO anon, authenticated;`);
await db.exec(readFileSync(`${REPO}/supabase/migrations/253_subs_first_yes_booked.sql`, 'utf8'));

await db.exec(`
INSERT INTO bands VALUES ('${BAND}', 'The Hudson Line'), ('${OTHER_BAND}', 'Jersey Shore Brass');
INSERT INTO profiles VALUES ('${ADMIN}', 'en'), ('${MARTA}', 'en'), ('${USER_NINA}', 'en'), ('${USER_SAM}', 'en'), ('${USER_PIA}', 'it');
INSERT INTO band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${MARTA}', 'member');
INSERT INTO events (id, band_id, title, event_date, date, venue_name, venue_city) VALUES
  ('${GIG}', '${BAND}', 'Brooklyn Bowl', '2027-01-15', '2027-01-15', 'Brooklyn Bowl', 'Brooklyn'),
  ('${GIG2}', '${BAND}', 'Asbury Lanes', '2027-02-05', '2027-02-05', 'Asbury Lanes', 'Asbury Park'),
  ('${GIG3}', '${BAND}', 'Mercury Lounge', '2027-02-20', '2027-02-20', 'Mercury Lounge', 'New York'),
  ('${GIG4}', '${BAND}', 'Rockwood Music Hall', '2027-03-12', '2027-03-12', 'Rockwood Music Hall', 'New York'),
  ('${GIG5}', '${BAND}', 'Union Pool', '2027-04-02', '2027-04-02', 'Union Pool', 'Brooklyn'),
  -- Played already: its booking is history (fees, profit).
  ('${PAST_GIG}', '${BAND}', 'Pianos', '2025-06-07', '2025-06-07', 'Pianos', 'New York'),
  ('${OTHER_GIG}', '${OTHER_BAND}', 'Hoboken Pier', '2027-03-01', '2027-03-01', 'Pier A', 'Hoboken');
INSERT INTO band_deputies VALUES ('${NINA}', '${BAND}', 'Nina Alvarez', 'Bass', '${USER_NINA}'), ('${SAM}', '${BAND}', 'Sam Okafor', 'Bass', '${USER_SAM}'),
  ('${KEYS}', '${BAND}', 'Kim Park', 'Keys', null), ('${LEFT_SUB}', '${BAND}', 'Lou Bennett', 'Bass', null),
  ('${OTHER_SUB}', '${OTHER_BAND}', 'Omar Diaz', 'Bass', null), ('${OLD_SUB}', '${BAND}', 'Ola Grant', 'Bass', null),
  ('${PIA}', '${BAND}', 'Pia Russo', 'Bass', '${USER_PIA}');
INSERT INTO deputy_requests (token, band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered) VALUES
  ('tok-nina', '${BAND}', '${GIG}', '${NINA}', 'Nina Alvarez', '${MARTA}', 'Bass', 150),
  -- Nina, also asked (no answer yet) for Marta's spot on another night.
  ('tok-nina-2', '${BAND}', '${GIG3}', '${NINA}', 'Nina Alvarez', '${MARTA}', 'Bass', 150),
  ('tok-nina-3', '${BAND}', '${GIG5}', '${NINA}', 'Nina Alvarez', '${MARTA}', 'Bass', 150),
  -- Nina played the past gig as a sub: booked, kept when she is deleted.
  ('tok-nina-past', '${BAND}', '${PAST_GIG}', '${NINA}', 'Nina Alvarez', '${MARTA}', 'Bass', 150),
  -- Ola, asked for GIG4 and deleted before 270 with no answer: a leftover still pending.
  ('tok-ola', '${BAND}', '${GIG4}', '${OLD_SUB}', 'Ola Grant', '${MARTA}', 'Bass', 150),
  ('tok-pia', '${BAND}', '${GIG4}', '${PIA}', 'Pia Russo', null, 'Keys', 100),
  ('tok-pia-2', '${BAND}', '${GIG5}', '${PIA}', 'Pia Russo', null, 'Keys', 100),
  ('tok-keys', '${BAND}', '${GIG}', '${KEYS}', 'Kim Park', null, 'Keys', 120),
  ('tok-lou', '${BAND}', '${GIG2}', '${LEFT_SUB}', 'Lou Bennett', '${MARTA}', 'Bass', 140),
  ('tok-omar', '${OTHER_BAND}', '${OTHER_GIG}', '${OTHER_SUB}', 'Omar Diaz', null, 'Bass', 100);
`);

// By the first token: 182 gives a deleted sub's requests new links.
const reply = async (ref, answer) => (await db.query(`SELECT bw_deputy_request_reply((SELECT token FROM deputy_requests WHERE ref = $1), $2) AS v`, [ref, answer])).rows[0].v;
const row = async (ref) => (await db.query(`SELECT status, closed_reason, deputy_id FROM deputy_requests WHERE ref = $1`, [ref])).rows[0];
const ask = (tok, deputy, name, gig) => db.exec(`INSERT INTO deputy_requests (token, band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered)
  VALUES ('${tok}', '${BAND}', '${gig}', '${deputy}', '${name}', '${MARTA}', 'Bass', 150)`);

// A sub deleted before 270: Lou said yes for Marta's spot on GIG2, then was
// deleted with 253 only (the stuck row the case found in production).
await reply('tok-lou', 'available');
await db.exec(`DELETE FROM band_deputies WHERE id = '${LEFT_SUB}'`);
await db.exec(`UPDATE deputy_requests SET status = 'available' WHERE token = 'tok-nina-past'`);
await db.exec(`DELETE FROM band_deputies WHERE id = '${OLD_SUB}'`);
const stuck = await row('tok-lou');
ok(stuck.status === 'available' && stuck.deputy_id === null, `setup: a stuck row, available with no sub (${JSON.stringify(stuck)})`);

const migSql = readFileSync(MIG, 'utf8');
try {
  await db.exec(migSql);
} catch (e) {
  console.log('ERROR applying migration:', e.message);
  process.exit(2);
}
// Twice: safe to run more than once.
if (migSql.trim()) await db.exec(migSql);
ok((await row('tok-lou')).status === 'available', 'the migration itself changes no row');

// The case: Nina says yes, the admin deletes Nina, Sam is asked and says yes.
const vn = await reply('tok-nina', 'available');
ok(vn?.status === 'available', `Nina's yes books the spot (${vn?.status})`);
const before = (await db.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1`, [USER_NINA])).rows[0].n;
await db.exec(`DELETE FROM band_deputies WHERE id = '${NINA}'`);
const nina = await row('tok-nina');
ok(nina.status === 'cancelled' && nina.closed_reason === null, `deleting Nina frees her spot: her request is withdrawn (${JSON.stringify(nina)})`);
const nina2 = await row('tok-nina-2');
ok(nina2.status === 'cancelled' && nina2.closed_reason === null, `and every other spot she was asked for (${JSON.stringify(nina2)})`);
const toNina = (await db.query(`SELECT type, data FROM notifications WHERE user_id = $1 ORDER BY created_at`, [USER_NINA])).rows.slice(before);
ok(toNina.length === 1 && toNina[0].type === 'deputy_gig_changed' && toNina[0].data?.kind === 'sub_removed' && toNina[0].data?.count === 3,
  `Nina on BandWith (3 upcoming requests) gets one notice, not one per request (${JSON.stringify(toNina.map((n) => n.data?.kind))})`);
const nina3 = await row('tok-nina-3');
ok(nina3.status === 'cancelled', `her third upcoming request is withdrawn too (${JSON.stringify(nina3)})`);
const past = await row('tok-nina-past');
ok(past.status === 'available', `a gig already played keeps her booking (${JSON.stringify(past)})`);
ok((await row('tok-keys')).status === 'pending', 'another sub of the same gig is untouched');
ok((await row('tok-omar')).status === 'pending', "another band's sub is untouched");

await ask('tok-sam', SAM, 'Sam Okafor', GIG);
const vs = await reply('tok-sam', 'available');
ok(vs?.status === 'available' && vs?.covered === false, `Sam's yes takes the freed spot (${JSON.stringify({ s: vs?.status, c: vs?.covered })})`);
const sam = await row('tok-sam');
ok(sam.status === 'available' && sam.closed_reason === null, `Sam's request is booked, not "Already covered" (${JSON.stringify(sam)})`);
const booked = (await db.query(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1 AND replaces_user_id = $2 AND status = 'available'`, [GIG, MARTA])).rows[0].n;
ok(booked === 1, `one sub booked for Marta's spot (${booked})`);

// The stuck row from before 270 (Lou, deleted with no trigger): no longer blocks.
await ask('tok-sam-2', SAM, 'Sam Okafor', GIG2);
const vs2 = await reply('tok-sam-2', 'available');
ok(vs2?.status === 'available' && vs2?.covered === false, `a spot held by a sub deleted before 270 takes the next yes (${JSON.stringify({ s: vs2?.status, c: vs2?.covered })})`);
const lou = await row('tok-lou');
ok(lou.status === 'cancelled' && lou.closed_reason === null, `and the leftover closes, so the gig lists one sub (${JSON.stringify(lou)})`);
const booked2 = (await db.query(`SELECT count(*)::int AS n FROM deputy_requests WHERE event_id = $1 AND replaces_user_id = $2 AND status = 'available'`, [GIG2, MARTA])).rows[0].n;
ok(booked2 === 1, `one sub booked for that spot too (${booked2})`);

// A leftover from before 270 (Ola, deleted with no answer): its link says withdrawn, never "You're in".
const vo = await reply('tok-ola', 'available');
const ola = await row('tok-ola');
ok(ola.status === 'pending' && vo?.closed === true && vo?.status !== 'available', `a leftover's yes is withdrawn, nothing written (${JSON.stringify({ row: ola.status, v: vo?.status, closed: vo?.closed })})`);

// Pia (Italian, 2 upcoming requests): one notice, in her language.
await db.exec(`DELETE FROM band_deputies WHERE id = '${PIA}'`);
const toPia = (await db.query(`SELECT title, body, data FROM notifications WHERE user_id = $1`, [USER_PIA])).rows;
ok(toPia.length === 1 && /non ha più bisogno di te/.test(toPia[0].title) && /2 date/.test(toPia[0].body), `in the sub's language (${JSON.stringify(toPia.map((n) => [n.title, n.body]))})`);

// Final audit 12-20, LOW: pt is Brazilian Portuguese (você), not European (ti/teus).
const [BIA, USER_BIA] = [40, 41].map(id);
await db.exec(`INSERT INTO profiles VALUES ('${USER_BIA}', 'pt');
INSERT INTO band_deputies VALUES ('${BIA}', '${BAND}', 'Bia Santos', 'Keys', '${USER_BIA}');
INSERT INTO deputy_requests (token, band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered)
  VALUES ('tok-bia', '${BAND}', '${GIG5}', '${BIA}', 'Bia Santos', null, 'Keys', 100), ('tok-bia-2', '${BAND}', '${GIG4}', '${BIA}', 'Bia Santos', null, 'Keys', 100);
DELETE FROM band_deputies WHERE id = '${BIA}';`);
const toBia = (await db.query(`SELECT title, body FROM notifications WHERE user_id = $1`, [USER_BIA])).rows;
ok(toBia.length === 1 && toBia[0].title === 'The Hudson Line não precisa mais de você' && toBia[0].body === 'Seus pedidos para 2 datas foram retirados.',
  `in Brazilian Portuguese (${JSON.stringify(toBia.map((n) => [n.title, n.body]))})`);

// Second review, MEDIUM: 182's rotate trigger row-locks the sub's requests.
// 270's must fire first (BEFORE triggers fire by name), so the delete takes
// the spot locks before any row, in the reply's order: no deadlock.
const order = (await db.query(`SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.band_deputies'::regclass AND NOT tgisinternal ORDER BY tgname`)).rows.map((x) => x.tgname);
ok(JSON.stringify(order) === JSON.stringify(['bw_band_deputy_delete_free_spots', 'bw_band_deputy_delete_rotate']),
  `270's delete trigger fires before 182's rotate, and alone (${JSON.stringify(order)})`);
const rotated = (await db.query(`SELECT count(*)::int AS n FROM deputy_requests WHERE token = 'tok-nina'`)).rows[0].n;
ok(rotated === 0, `182's rotate still runs with it: the deleted sub's links changed (${rotated})`);

// Second review, LOW: a notice that fails never blocks deleting the sub.
const [TESS, USER_TESS, UMA, USER_UMA, VIC, USER_VIC, WES, USER_WES] = [30, 31, 32, 33, 34, 35, 36, 37].map(id);
await db.exec(`INSERT INTO profiles VALUES ('${USER_TESS}', 'en'), ('${USER_UMA}', 'en'), ('${USER_VIC}', 'en'), ('${USER_WES}', 'en');
INSERT INTO band_deputies VALUES ('${TESS}', '${BAND}', 'Tess Rivera', 'Bass', '${USER_TESS}'), ('${UMA}', '${BAND}', 'Uma Shah', 'Bass', '${USER_UMA}'),
  ('${VIC}', '${BAND}', 'Vic Lowe', 'Bass', '${USER_VIC}'), ('${WES}', '${BAND}', 'Wes Hart', 'Bass', '${USER_WES}');`);
await ask('tok-tess-1', TESS, 'Tess Rivera', GIG4);
await ask('tok-tess-2', TESS, 'Tess Rivera', GIG5);
await ask('tok-uma', UMA, 'Uma Shah', GIG4);
await db.exec(`ALTER FUNCTION public.bw_notify(uuid[], uuid, text, text, text, jsonb, uuid, text, interval) RENAME TO bw_notify_real;
CREATE FUNCTION public.bw_notify(p_user_ids uuid[], p_band_id uuid, p_type text, p_title text, p_body text, p_data jsonb DEFAULT '{}'::jsonb,
  p_reference_id uuid DEFAULT NULL, p_reference_type text DEFAULT NULL, p_throttle interval DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'push service down'; END; $f$;`);
let notifyErr = null;
try {
  await db.exec(`DELETE FROM band_deputies WHERE id IN ('${TESS}', '${UMA}')`);
} catch (e) {
  notifyErr = e.message;
}
await db.exec(`DROP FUNCTION public.bw_notify(uuid[], uuid, text, text, text, jsonb, uuid, text, interval);
ALTER FUNCTION public.bw_notify_real(uuid[], uuid, text, text, text, jsonb, uuid, text, interval) RENAME TO bw_notify;`);
const tessLeft = (await db.query(`SELECT count(*)::int AS n FROM band_deputies WHERE id IN ('${TESS}', '${UMA}')`)).rows[0].n;
const tessOpen = (await db.query(`SELECT count(*)::int AS n FROM deputy_requests WHERE deputy_name IN ('Tess Rivera', 'Uma Shah') AND status <> 'cancelled'`)).rows[0].n;
ok(notifyErr === null && tessLeft === 0 && tessOpen === 0, `the notice failing (one or several requests) still deletes the subs and frees their spots (${notifyErr ?? 'ok'}, left ${tessLeft}, open ${tessOpen})`);

// Second review, LOW: the notice counts only the rows the delete changed (a
// row another writer changed meanwhile is not counted; nothing changed, no notice).
// Simulated by a test trigger that skips the cancel of some rows.
await db.exec(`CREATE FUNCTION public.test_skip_cancel() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF NEW.ref LIKE 'tok-skip%' AND NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN RETURN NULL; END IF;
  RETURN NEW;
END; $f$;
CREATE TRIGGER test_skip_cancel BEFORE UPDATE ON public.deputy_requests FOR EACH ROW EXECUTE FUNCTION public.test_skip_cancel();`);
await ask('tok-vic', VIC, 'Vic Lowe', GIG4);
await ask('tok-skip-vic', VIC, 'Vic Lowe', GIG5);
await ask('tok-skip-wes', WES, 'Wes Hart', GIG4);
await db.exec(`DELETE FROM band_deputies WHERE id IN ('${VIC}', '${WES}')`);
await db.exec(`DROP TRIGGER test_skip_cancel ON public.deputy_requests; DROP FUNCTION public.test_skip_cancel();`);
const toVic = (await db.query(`SELECT data FROM notifications WHERE user_id = $1`, [USER_VIC])).rows;
ok(toVic.length === 1 && toVic[0].data?.kind === 'withdrawn' && toVic[0].data?.deputy_request_id,
  `one request changed: one "withdrawn" for it, not "2 gigs" (${JSON.stringify(toVic.map((n) => [n.data?.kind, n.data?.count]))})`);
const toWes = (await db.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1`, [USER_WES])).rows[0].n;
ok(toWes === 0, `nothing changed: no notice (${toWes})`);

// Third review, LOW: a request answered "can't" may still turn to yes (253's
// reply allows unavailable -> available), so its spot is locked too: a yes
// pressed during the delete waits, then finds the sub gone.
const XAN = id(38);
await db.exec(`INSERT INTO band_deputies VALUES ('${XAN}', '${BAND}', 'Xan Moore', 'Bass', null);`);
await ask('tok-xan', XAN, 'Xan Moore', GIG4);
await db.exec(`UPDATE deputy_requests SET status = 'unavailable' WHERE ref = 'tok-xan'`);
const spotKey = (await db.query(`SELECT hashtextextended('bw_deputy_spot:' || event_id::text || ':' || coalesce(replaces_user_id::text, lower(btrim(coalesce(role, '')))), 0) AS k
  FROM deputy_requests WHERE ref = 'tok-xan'`)).rows[0].k;
await db.exec(`BEGIN; DELETE FROM band_deputies WHERE id = '${XAN}';`);
const held = (await db.query(`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()
  AND ((classid::bigint << 32) | objid::bigint) = ($1::bigint & x'FFFFFFFFFFFFFFFF'::bigint)`, [spotKey])).rows[0].n;
await db.exec('COMMIT;');
const xan = await row('tok-xan');
ok(held === 1 && xan.status === 'unavailable', `an upcoming "can't" request: its spot is locked by the delete, the row is left as answered (held ${held}, ${xan.status})`);

// The delete takes 253's lock of each spot before writing (the reply takes it first too).
const trgSrc = (await db.query(`SELECT coalesce((SELECT prosrc FROM pg_proc WHERE proname = 'bw_trg_deputy_deleted_free_spots'), '') AS s`)).rows[0].s;
ok(/pg_advisory_xact_lock\(hashtextextended\(v_spot, 0\)\)/.test(trgSrc) && trgSrc.includes("'bw_deputy_spot:'"), 'the delete locks each spot it frees, with 253\'s key');

// 253 unchanged: a live holder still covers the next yes.
await db.exec(`INSERT INTO band_deputies VALUES ('${id(20)}', '${BAND}', 'Rae Chen', 'Bass', null)`);
await ask('tok-rae', id(20), 'Rae Chen', GIG);
const vr = await reply('tok-rae', 'available');
ok(vr?.covered === true && (await row('tok-rae')).closed_reason === 'covered', `a yes while a sub who exists holds the spot is still "Already covered" (${JSON.stringify({ s: vr?.status, c: vr?.covered })})`);

// A whole band deleted (its subs and requests go with it): no error.
let bandErr = null;
try {
  await db.exec(`DELETE FROM bands WHERE id = '${BAND}'`);
} catch (e) {
  bandErr = e.message;
}
ok(bandErr === null, `deleting a band with subs and requests still works (${bandErr ?? 'ok'})`);
const leftRows = (await db.query(`SELECT count(*)::int AS n FROM deputy_requests WHERE band_id = $1`, [BAND])).rows[0].n;
ok(leftRows === 0, `its requests are gone with it (${leftRows})`);

// The reply keeps 253's grants; the trigger function is not callable by clients.
const grants = (await db.query(`SELECT has_function_privilege('anon', 'public.bw_deputy_request_reply(text, text, text)', 'EXECUTE') AS a,
  has_function_privilege('authenticated', 'public.bw_trg_deputy_deleted_free_spots()', 'EXECUTE') AS t`).catch(() => ({ rows: [{ a: true, t: true }] }))).rows[0];
ok(grants.a === true && grants.t === false, `grants: reply for the page, the trigger function for no client (${JSON.stringify(grants)})`);

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
