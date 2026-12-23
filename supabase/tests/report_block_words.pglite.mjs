// Migration 314: report, block and the word filter in the chat.
//
// PGlite with the pieces it needs: the real notice writers (192, 194) and the
// real icon number (309), stand-ins for the rest, then the migration under
// test. Failing first: with /dev/null as the migration the cases FAIL.
//
//   cd <dir with @electric-sql/pglite> && node report_block_words.pglite.mjs <repo> [314-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/314_report_block_words.sql`;
const file = (n) => readFileSync(`${REPO}/supabase/migrations/${n}`, 'utf8');
/** One function of a migration, as it is written there. */
const fn = (n, name) => {
  const sql = file(n);
  const p = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (p < 0) throw new Error(`${name} not in ${n}`);
  const tag = sql.slice(p).match(/\bAS\s+(\$[A-Za-z_]*\$)/);
  const from = p + tag.index + tag[0].length;
  return sql.slice(p, sql.indexOf(';', sql.indexOf(tag[1], from)) + 1);
};
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [MARTA, LEO, NINA, STRANGER, GONE] = [1, 2, 3, 4, 5].map(id);
const [BAND, OTHER] = [20, 21].map(id);
const [GROUP, DIRECT, QUOTE, FAR] = [30, 31, 32, 33].map(id);
const [FILE, NOTE, SONG] = [50, 51, 52].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions; CREATE SCHEMA cron;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $f$ SELECT 1::bigint $f$;
CREATE TABLE cron.job (jobid serial, jobname text, schedule text, command text);
CREATE TABLE cron.job_run_details (jobid int, end_time timestamptz);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $f$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid::bigint $f$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = n RETURNING true $f$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('test.me', true), '')::uuid $f$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, full_name text, avatar_url text, preferred_language text);
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  band_id uuid, type text, title text, body text, data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, read_at timestamptz, action_url text, created_at timestamptz DEFAULT now());
CREATE UNIQUE INDEX ON public.notifications (user_id, ((data->>'message_id'))) WHERE type IN ('chat_message', 'chat_mention') AND data ? 'message_id';
CREATE TABLE public.chats (id uuid PRIMARY KEY, type text DEFAULT 'group', band_id uuid, event_id uuid);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text);
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, private_periods tstzmultirange);
CREATE FUNCTION public.bw_is_band_admin(b uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u AND role = 'admin' AND coalesce(is_active, true)) $f$;
CREATE FUNCTION public.bw_is_band_member(b uuid, u uuid DEFAULT auth.uid()) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u AND coalesce(is_active, true)) $f$;
CREATE TABLE public.chat_participants (chat_id uuid REFERENCES public.chats(id) ON DELETE CASCADE, user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz, cleared_at timestamptz, last_delivered_at timestamptz);
CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chat_id uuid REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL, content text, message_type text DEFAULT 'text', deleted boolean DEFAULT false,
  file_path text, file_name text, created_at timestamptz DEFAULT now());
GRANT ALL ON public.messages TO authenticated;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.bw_my_chat_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER AS $f$ SELECT coalesce(array_agg(chat_id), '{}') FROM public.chat_participants WHERE user_id = auth.uid() $f$;
CREATE FUNCTION public.bw_hidden_quote_chat_ids() RETURNS uuid[] LANGUAGE sql STABLE AS $f$ SELECT ARRAY['${QUOTE}']::uuid[] $f$;
CREATE POLICY m_read ON public.messages FOR SELECT TO authenticated USING (chat_id = ANY ((SELECT public.bw_my_chat_ids())::uuid[]));
CREATE POLICY m_send ON public.messages FOR INSERT TO authenticated WITH CHECK (sender_id = auth.uid() AND chat_id = ANY ((SELECT public.bw_my_chat_ids())::uuid[]));
CREATE POLICY m_edit ON public.messages FOR UPDATE TO authenticated USING (sender_id = auth.uid());
CREATE TABLE public.push_tokens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, token text UNIQUE, platform text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_chat_scope_ok_for(p_chat_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT true $f$;
CREATE FUNCTION public.bw_live_pack_on() RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT true $f$;
CREATE FUNCTION public.bw_chat_preview_in(p_text text, p_lang text) RETURNS text LANGUAGE sql STABLE AS $f$ SELECT left(p_text, 80) $f$;
CREATE FUNCTION public.bw_chat_push_claim_free(p_at timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT p_at IS NULL $f$;
CREATE FUNCTION public.bw_try_timestamptz(p text) RETURNS timestamptz LANGUAGE sql STABLE AS $f$ SELECT p::timestamptz $f$;
CREATE TABLE public.chat_push_only_log (message_id uuid REFERENCES public.messages(id) ON DELETE CASCADE, user_id uuid, claimed_at timestamptz, pushed_at timestamptz, PRIMARY KEY (message_id, user_id));
CREATE FUNCTION public.bw_quote_chat_cutoffs() RETURNS jsonb LANGUAGE sql STABLE AS $f$ SELECT CASE WHEN auth.uid() = '${NINA}' THEN jsonb_build_object('${GROUP}', '{[2020-01-01,2020-02-01)}') ELSE '{}'::jsonb END $f$;
CREATE SCHEMA storage; CREATE TABLE storage.objects (id uuid DEFAULT gen_random_uuid(), bucket_id text, name text, created_at timestamptz DEFAULT now());
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $f$ SELECT (string_to_array(name, '/'))[1:2] $f$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO authenticated; GRANT SELECT, DELETE ON storage.objects TO authenticated;
CREATE FUNCTION public.bw_storage_live_filter() RETURNS text LANGUAGE sql AS $f$ SELECT ''::text $f$;
CREATE TABLE public.band_files (id uuid PRIMARY KEY, band_id uuid, name text, ref text, uploaded_by uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.rehearsal_notes (id uuid PRIMARY KEY, band_id uuid, body text, created_by uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.song_suggestions (id uuid PRIMARY KEY, band_id uuid, song_title text, message text, proposed jsonb DEFAULT '{}', created_by uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.test_emails (type text, data jsonb);
CREATE TABLE public.test_down (on_ boolean); INSERT INTO public.test_down VALUES (false);
CREATE FUNCTION public.bw_dispatch_email(p_type text, p_data jsonb) RETURNS void LANGUAGE plpgsql AS $f$ BEGIN
  IF (SELECT on_ FROM public.test_down) THEN RAISE EXCEPTION 'no network'; END IF;
  INSERT INTO public.test_emails VALUES (p_type, p_data); END $f$;

INSERT INTO auth.users SELECT unnest(ARRAY['${MARTA}','${LEO}','${NINA}','${STRANGER}','${GONE}']::uuid[]);
INSERT INTO public.profiles (id, full_name) VALUES ('${MARTA}', 'Marta Ruiz'), ('${LEO}', 'Leo Park'), ('${NINA}', 'nina@example.com'), ('${STRANGER}', 'Sam Stone'), ('${GONE}', 'Old Bass');
INSERT INTO public.band_members VALUES ('${BAND}', '${MARTA}', 'admin'), ('${BAND}', '${LEO}', 'member'), ('${BAND}', '${NINA}', 'member'), ('${OTHER}', '${STRANGER}', 'admin');
INSERT INTO public.chats (id, type, band_id) VALUES ('${GROUP}', 'group', '${BAND}'), ('${DIRECT}', 'direct', NULL), ('${QUOTE}', 'event', '${BAND}'), ('${FAR}', 'group', '${OTHER}');
INSERT INTO public.chat_participants (chat_id, user_id) VALUES ('${GROUP}', '${MARTA}'), ('${GROUP}', '${LEO}'), ('${GROUP}', '${NINA}'),
  ('${DIRECT}', '${MARTA}'), ('${DIRECT}', '${LEO}'), ('${QUOTE}', '${MARTA}'), ('${QUOTE}', '${LEO}'), ('${FAR}', '${STRANGER}');
INSERT INTO public.push_tokens (user_id, token, platform) VALUES ('${MARTA}', 'm', 'ios');
INSERT INTO public.band_files VALUES ('${FILE}', '${BAND}', 'Rider.pdf', 'band/rider.pdf', '${LEO}');
INSERT INTO public.rehearsal_notes VALUES ('${NOTE}', '${BAND}', 'Play the bridge softer', '${LEO}');
INSERT INTO public.song_suggestions VALUES ('${SONG}', '${BAND}', 'Mirage', 'Try this one', '{}', '${LEO}');
`);
await db.exec(fn('073_baseline_live_policies.sql', 'bw_shares_band'));
await db.exec(file('309_icon_number.sql'));
for (const f of ['bw_chat_file_used', 'bw_chat_files_orphans']) await db.exec(fn('299_chat_files.sql', f));
await db.exec(fn('192_chat_notification_purge.sql', 'bw_write_chat_notices'));
await db.exec(fn('192_chat_notification_purge.sql', 'bw_claim_chat_push_only'));
// Twice: it can be run again.
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));

const q = async (sql, p = []) => {
  try { return (await db.query(sql, p)).rows; } catch (e) { return [{ error: e.message, code: e.code, hint: e.hint }]; }
};
/** As that person, through the grants and the policies. */
const as = async (who, sql, p = [], role = 'authenticated') => {
  await q(`SELECT set_config('test.me', $1, false)`, [who ?? '']);
  await db.exec(`SET ROLE ${role}`);
  const rows = await q(sql, p);
  await db.exec('RESET ROLE');
  await q(`SELECT set_config('test.me', '', false)`);
  return rows;
};
let mid = 1000;
const say = async (who, chat, text, extra = {}) => {
  const m = id(mid++);
  const r = await as(who, 'INSERT INTO public.messages (id, chat_id, sender_id, content, file_name, file_path) VALUES ($1,$2,$3,$4,$5,$6)', [m, chat, who, text, extra.file ?? null, extra.path ?? null]);
  return { id: m, error: r[0]?.error, code: r[0]?.code, hint: r[0]?.hint };
};
const reads = async (who, chat) => (await as(who, 'SELECT content FROM public.messages WHERE chat_id = $1 ORDER BY created_at, id', [chat])).map((r) => r.content ?? r.error);
const told = async (m, users) => (await q('SELECT user_id FROM public.bw_write_chat_notices($1, $2::jsonb)', [m, JSON.stringify(users.map((u) => ({ user_id: u, type: 'chat_message', title: 'Chat' })))])).map((r) => r.user_id ?? r.error);
const rung = async (m, users) => (await q('SELECT u::text AS u FROM public.bw_claim_chat_push_only($1, $2::uuid[]) u', [m, users])).map((r) => r.u ?? r.error);
const inbox = async (who) => (await q(`SELECT count(*)::int AS n FROM public.notifications WHERE user_id = $1 AND type LIKE 'chat%'`, [who]))[0].n;
const block = (who, whom) => as(who, 'SELECT public.bw_block_user($1)', [whom]);
const report = (who, kind, what, o = {}) => as(who, 'SELECT public.bw_report_content($1,$2,$3,$4,$5,$6) AS r', [o.id ?? id(mid++), kind, what, o.reason ?? 'harassment', o.note ?? null, o.block ?? false]);
const reports = () => q('SELECT * FROM public.content_reports ORDER BY created_at, id');

// 1 · A block ------------------------------------------------------------------
const g1 = await say(LEO, GROUP, 'Leo in the band chat');
await say(NINA, GROUP, 'Nina in the band chat');
await q(`INSERT INTO public.messages (chat_id, sender_id, content, created_at) VALUES ($1, NULL, 'Former member', now() - interval '1 day')`, [GROUP]);
const d1 = await say(LEO, DIRECT, 'Leo in private');
await told(g1.id, [MARTA, NINA]);
await told(d1.id, [MARTA]);
await q(`INSERT INTO public.notifications (user_id, type, title, data) VALUES ($1, 'event_update', 'Gig moved', '{}'), ($1, 'chat_message', 'Broken', '{"message_id":"nope"}')`, [MARTA]);
await q('DELETE FROM public.icon_number_changes').catch(() => {});
let r = await block(MARTA, LEO);
ok(!r[0]?.error, `Marta blocks Leo (${r[0]?.error ?? 'done'})`);
ok((await block(MARTA, LEO))[0]?.error === undefined, 'twice is one block');
ok((await reads(MARTA, GROUP)).join('|') === 'Former member|Nina in the band chat', "Leo's messages are not read any more, the others' are, a former member's too");
ok((await reads(MARTA, DIRECT)).length === 0, 'nor the ones in private');
ok((await reads(NINA, GROUP)).length === 3 && (await reads(LEO, GROUP)).length === 3, 'for everyone else nothing changes');
ok((await inbox(MARTA)) === 1 && (await inbox(NINA)) === 1, "his chat notices left Marta's inbox, not Nina's; one that names no message stays");
ok((await q(`SELECT count(*)::int AS n FROM public.notifications WHERE type = 'event_update'`))[0].n === 1, "the band's notices stay");
ok((await q('SELECT count(*)::int AS n FROM public.icon_number_changes WHERE user_id = $1', [MARTA]))[0].n >= 1, 'the number on her phone is counted again');

const g2 = await say(LEO, GROUP, 'Leo again');
const d2 = await say(LEO, DIRECT, 'Can you read me?');
ok(!g2.error && !d2.error, 'Leo writes as always: nothing tells him');
ok((await reads(LEO, DIRECT)).length === 2, 'and reads his own');
ok((await told(g2.id, [MARTA, NINA])).join() === NINA, 'no notice and no push for Marta, one for Nina');
ok((await told(d2.id, [MARTA])).length === 0, 'none for a private message');
ok((await rung(d2.id, [MARTA])).length === 0 && (await rung(g2.id, [MARTA, NINA])).join() === NINA, 'nor a push alone');
const n = async (who, chat) => (await q('SELECT * FROM public.bw_icon_unread($1, $2) AS n', [who, chat]))[0];
ok(Number(Object.values(await n(MARTA, DIRECT))[0]) === 0, `the icon doesn't count them (${JSON.stringify(await n(MARTA, DIRECT))})`);
ok(Number(Object.values(await n(MARTA, GROUP))[0]) === 2, `and counts the others (${JSON.stringify(await n(MARTA, GROUP))})`);

r = await as(MARTA, 'SELECT * FROM public.bw_my_blocks()');
ok(r.length === 1 && r[0].user_id === LEO && r[0].full_name === 'Leo Park', 'Marta has him in her list');
ok((await as(LEO, 'SELECT * FROM public.bw_my_blocks()')).length === 0, "Leo's list says nothing");
await block(MARTA, NINA);
ok((await as(MARTA, 'SELECT * FROM public.bw_my_blocks()')).find((x) => x.user_id === NINA)?.full_name === null, 'a name that is an email address is not given');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [NINA]);
for (const who of [MARTA, LEO]) ok(/permission denied/.test((await as(who, 'SELECT * FROM public.user_blocks'))[0]?.error ?? ''), `the table is closed (${who === LEO ? 'Leo' : 'Marta'})`);
ok(/permission denied/.test((await as(null, 'SELECT * FROM public.bw_my_blocks()', [], 'anon'))[0]?.error ?? ''), 'and to who is not signed in');
ok(/permission denied/.test((await as(LEO, 'SELECT public.bw_block_apply($1, $2)', [MARTA, NINA]))[0]?.error ?? ''), 'nobody blocks in the name of someone else');
ok((await block(MARTA, STRANGER))[0]?.code === '42501', 'nor somebody they never met');
ok((await block(MARTA, MARTA))[0]?.error !== undefined, 'nor themselves');

// Waiting for another try when the block came.
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
ok((await reads(MARTA, GROUP)).length === 4 && (await reads(MARTA, DIRECT)).length === 2, 'unblocked: every message is back');
const d3 = await say(LEO, DIRECT, 'On my way');
ok((await rung(d3.id, [MARTA])).join() === MARTA, 'and pushes ring again');
await block(MARTA, LEO);
ok((await q('SELECT count(*)::int AS n FROM public.chat_push_only_log WHERE user_id = $1', [MARTA]))[0].n === 0, 'a push waiting for another try does not go');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);

// A block on its own tells us too, once a day for the same two people.
const told314 = () => q(`SELECT * FROM public.content_reports WHERE reason = 'block' ORDER BY created_at, id`);
const mailed = async () => (await q(`SELECT data FROM public.test_emails WHERE type = 'content_report'`)).map((x) => x.data.reportId);
const blockFrom = (who, whom, from, band, chat) => as(who, 'SELECT public.bw_block_user($1, $2, $3, $4)', [whom, from, band, chat]);
let tell = (await told314()).filter((x) => x.reported_id === LEO);
ok(tell.length === 1 && tell[0].reporter_id === MARTA && tell[0].kind === 'person' && tell[0].reported_name === 'Leo Park' && tell[0].also_blocked, 'a block tells us: who and whom');
ok((await mailed()).filter((x) => x === tell[0]?.id).length === 1, 'blocked, unblocked, blocked again the same day: one row, one email');
ok(tell[0]?.content === null && tell[0]?.file_name === null && tell[0]?.file_ref === null && tell[0]?.note === null, 'and no message with it');
await q('DELETE FROM public.content_reports'); await q('DELETE FROM public.test_emails');
await blockFrom(MARTA, LEO, 'card', BAND, FAR);
tell = await told314();
ok(tell.length === 1 && tell[0].came_from === 'card' && tell[0].band_id === BAND && tell[0].chat_id === null, "from the band's card: where is said; a chat that is not theirs is not");
await q(`UPDATE public.content_reports SET created_at = now() - interval '25 hours'`);
await blockFrom(MARTA, LEO, 'chat', OTHER, DIRECT);
tell = await told314();
ok(tell.length === 2 && tell[1].came_from === 'chat' && tell[1].chat_id === DIRECT && tell[1].band_id === null, 'the day after: told again, from their chat');
await q('DELETE FROM public.content_reports'); await q('DELETE FROM public.test_emails');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
await q('UPDATE public.test_down SET on_ = true');
r = await block(MARTA, LEO);
ok(!r[0]?.error && (await reads(MARTA, DIRECT)).length === 0 && (await told314()).length === 1, 'the email down: blocked all the same, and the row waits for the next try');
await q('UPDATE public.test_down SET on_ = false');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
await q('DELETE FROM public.content_reports');
await q(`INSERT INTO public.content_reports (id, reporter_id, kind, content_id, reason) SELECT gen_random_uuid(), $1, 'person', $2, 'spam' FROM generate_series(1, 50)`, [MARTA, NINA]);
r = await block(MARTA, LEO);
ok(!r[0]?.error && (await reads(MARTA, DIRECT)).length === 0 && (await told314()).length === 0, 'after 50 reports in a day: blocked, and no more emails');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
await q('DELETE FROM public.content_reports'); await q('DELETE FROM public.test_emails');
await db.exec('ALTER TABLE public.content_reports ADD CONSTRAINT test_no CHECK (false) NOT VALID');
r = await block(MARTA, LEO);
ok(!r[0]?.error && (await reads(MARTA, DIRECT)).length === 0, 'the report can not be written: blocked all the same');
await db.exec('ALTER TABLE public.content_reports DROP CONSTRAINT test_no');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
ok(/permission denied/.test((await as(LEO, `SELECT public.bw_block_tell($1, $2, 'card', NULL, NULL)`, [MARTA, NINA]))[0]?.error ?? ''), 'nobody tells us in the name of someone else');

// 2 · Reports --------------------------------------------------------------------
const bad = await say(LEO, GROUP, 'Something nasty', { file: 'photo.jpg', path: `${GROUP}/${LEO}/photo.jpg` });
const RID = id(900);
r = await report(MARTA, 'message', bad.id, { id: RID, note: '  He keeps doing it  ' });
ok(r[0]?.r?.id === RID && r[0]?.r?.blocked === false, `a message is reported (${r[0]?.error ?? 'done'})`);
let row = (await reports())[0] ?? {};
ok(row.reporter_id === MARTA && row.reported_id === LEO && row.reported_name === 'Leo Park' && row.chat_id === GROUP && row.band_id === BAND && row.content_id === bad.id, 'with who, where and which');
ok(row.content === 'Something nasty' && row.file_name === 'photo.jpg' && row.file_ref?.endsWith('photo.jpg') && row.reason === 'harassment' && row.note === 'He keeps doing it', 'a copy of the text, the file, the reason and the note');
let mails = await q('SELECT * FROM public.test_emails');
ok(mails.length === 1 && mails[0].type === 'content_report' && JSON.stringify(mails[0].data) === JSON.stringify({ reportId: RID }), 'an email is asked for, with the id only');
r = await report(MARTA, 'message', bad.id, { id: RID, note: 'He keeps doing it' });
ok(r[0]?.r?.id === RID && (await reports()).length === 1 && (await q('SELECT * FROM public.test_emails')).length === 1, 'sent again after a lost answer: one report, one email');
r = await report(MARTA, 'message', bad.id, { id: RID, reason: 'sexual_violent', note: 'And a photo', block: true });
row = (await reports())[0] ?? {};
ok(r[0]?.r?.blocked === true && row.also_blocked && row.reason === 'sexual_violent' && row.note === 'And a photo' && !(await reads(MARTA, GROUP)).includes('Something nasty'), 'and what was changed before sending it again counts, "Also block" too');
ok((await q('SELECT * FROM public.test_emails')).length === 2 && row.revision === 2 && row.emailed_at === null, 'and we get the changed one by email');
for (let i = 0; i < 9; i++) await report(MARTA, 'message', bad.id, { id: RID, reason: 'sexual_violent', note: `And a photo ${i}`, block: true });
ok((await q('SELECT * FROM public.test_emails')).length === 5, 'changed again and again: five emails, no flood');
await q('DELETE FROM public.test_emails');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
const PHOTO = `${GROUP}/${LEO}/photo.jpg`;
await q(`INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-files', $1), ('chat-files', $2)`, [PHOTO, `${GROUP}/${LEO}/other.jpg`]);
const other = await say(LEO, GROUP, 'Another', { file: 'other.jpg', path: `${GROUP}/${LEO}/other.jpg` });
await q('UPDATE public.messages SET deleted = true WHERE id = ANY ($1::uuid[])', [[bad.id, other.id]]);
const PLAIN = `${GROUP}/${LEO}/other.jpg`;
const LOOSE = `${GROUP}/${LEO}/never-sent.jpg`;
await q(`INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-files', $1)`, [LOOSE]);
const sees = async (who) => (await as(who, 'SELECT name FROM storage.objects ORDER BY name')).map((x) => x.name ?? x.error);
const swept = async () => (await q('SELECT n FROM public.bw_chat_files_orphans(10) AS n')).map((x) => x.n ?? x.error);
ok((await swept()).join() === PLAIN, 'deleted for everyone: the job takes another photo, not the reported one');
ok((await sees(LEO)).join() === LOOSE && (await sees(NINA)).length === 0, 'and its sender sees no difference between the two');
await as(LEO, 'DELETE FROM storage.objects');
ok((await q('SELECT name FROM storage.objects ORDER BY name')).map((x) => x.name).join() === [PLAIN, PHOTO].join(), 'nor by removing them; a file never sent goes at once');
const old = id(mid++);
// Their messages erased for good, not only marked (an earlier app's "Delete chat"; an event deleted).
await q(`INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-files', $1)`, [LOOSE]);
await db.exec('BEGIN');
await q('DELETE FROM public.messages WHERE file_path IS NOT NULL');
ok(!(await sees(LEO)).includes(PHOTO), 'the messages erased for good: the reported photo is not back in his hands');
await as(LEO, 'DELETE FROM storage.objects');
ok((await q('SELECT name FROM storage.objects')).map((x) => x.name).includes(PHOTO), 'and he can not remove it');
await db.exec('ROLLBACK');
await q(`DELETE FROM storage.objects WHERE name = $1`, [LOOSE]);
await q('UPDATE public.content_reports SET handled_at = now() WHERE id = $1', [RID]);
ok((await swept()).includes(PHOTO), 'dealt with: it goes as well');
await q('UPDATE public.messages SET deleted = false WHERE id = $1', [bad.id]);
ok((await sees(LEO)).includes(PHOTO) && (await sees(NINA)).includes(PHOTO), 'a photo that is still in the chat is read as before');
await q(`INSERT INTO public.messages (id, chat_id, sender_id, content, created_at) VALUES ($1, $2, $3, 'The client pays 900', '2020-01-15')`, [old, GROUP, LEO]);
ok((await report(NINA, 'message', old))[0]?.code === 'P0002', "nor what was written while the gig was a private quote: as if it weren't there");
await q('DELETE FROM public.messages WHERE id = ANY ($1::uuid[])', [[old, other.id]]);
r = await report(NINA, 'message', bad.id, { id: RID });
ok(r[0]?.error !== undefined && (await reports()).length === 1, "with somebody else's id: nothing, and nothing is said about it");
ok((await reads(MARTA, GROUP)).includes('Something nasty'), 'a report alone hides nothing');

r = await report(MARTA, 'message', d3.id, { block: true });
ok(r[0]?.r?.blocked === true && (await reads(MARTA, DIRECT)).length === 0, 'with "Also block": he is blocked too');
ok((await reports()).at(-1)?.also_blocked === true, 'and the report says so');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);
await block(MARTA, LEO);
ok((await told314()).length === 0, 'blocked again after that report, the same day: we know already');
await as(MARTA, 'SELECT public.bw_unblock_user($1)', [LEO]);

for (const [kind, what, text] of [['band_file', FILE, 'Rider.pdf'], ['rehearsal_note', NOTE, 'Play the bridge softer'], ['song_suggestion', SONG, 'Try this one'], ['person', LEO, 'Leo Park']]) {
  r = await report(MARTA, kind, what);
  const last = (await q('SELECT * FROM public.content_reports WHERE content_id = $1', [what]))[0];
  ok(!r[0]?.error && last?.reported_id === LEO && `${last.content} ${last.file_name}`.includes(text), `reported: ${kind} (${r[0]?.error ?? 'done'})`);
}
const before = (await reports()).length;
const far = await say(STRANGER, FAR, 'Another band');
const hidden = await say(LEO, QUOTE, 'About the client');
const mine = await say(MARTA, GROUP, 'My own');
for (const [who, kind, what, why] of [
  [MARTA, 'message', far.id, 'a message of a chat they are not in'], [MARTA, 'message', hidden.id, "a private quote's message"],
  [MARTA, 'message', id(999999), 'a message that is not there'], [MARTA, 'message', mine.id, 'their own message'],
  [STRANGER, 'band_file', FILE, "another band's file"], [STRANGER, 'rehearsal_note', NOTE, "another band's note"],
  [NINA, 'song_suggestion', SONG, 'a suggestion only the admins read'], [MARTA, 'person', STRANGER, 'somebody they never met'], [MARTA, 'gig', FILE, 'an unknown kind'],
]) ok((await report(who, kind, what))[0]?.error !== undefined, `not reported: ${why}`);
ok((await report(MARTA, 'message', bad.id, { reason: 'boring' }))[0]?.error !== undefined, 'nor for an unknown reason');
ok((await report(MARTA, 'message', bad.id, { reason: 'block' }))[0]?.error !== undefined, 'nor as a block, which only a block is');
ok((await reports()).length === before, 'and nothing was written');
for (const who of [MARTA, LEO]) ok(/permission denied/.test((await as(who, 'SELECT * FROM public.content_reports'))[0]?.error ?? ''), 'no signed-in user reads the reports');
ok(/permission denied/.test((await as(LEO, `INSERT INTO public.content_reports (id, kind, content_id, reason) VALUES ($1, 'person', $1, 'spam')`, [id(1)]))[0]?.error ?? ''), 'nor writes them');
ok(/permission denied/.test((await as(null, `SELECT public.bw_report_content($1, 'person', $1, 'spam')`, [id(1)], 'anon'))[0]?.error ?? ''), 'nor who is not signed in');

// The email down: the report is kept, and tried again.
await q('UPDATE public.test_down SET on_ = true');
r = await report(NINA, 'message', bad.id);
ok(!r[0]?.error, 'the email service down: the report is saved all the same');
await q('UPDATE public.test_down SET on_ = false');
await q('DELETE FROM public.test_emails');
await q(`UPDATE public.content_reports SET emailed_at = now() WHERE id <> $1`, [r[0]?.r?.id ?? id(0)]);
await q('SELECT public.bw_report_email_flush()');
ok((await q('SELECT * FROM public.test_emails')).length === 1, 'and its email goes with the next round');
await q('SELECT public.bw_report_email_flush()');
ok((await q('SELECT * FROM public.test_emails')).length === 1, 'not twice in a minute');
await q(`UPDATE public.content_reports SET email_tried_at = now() - interval '5 minutes'`);
await q('SELECT public.bw_report_email_flush()');
ok((await q('SELECT * FROM public.test_emails')).length === 2, 'again five minutes later, until it is marked sent');
ok((await q(`SELECT count(*)::int AS n FROM cron.job WHERE jobname = 'bw-report-emails'`))[0].n === 1, 'one job');

await q(`INSERT INTO public.content_reports (id, reporter_id, kind, content_id, reason) SELECT gen_random_uuid(), $1, 'person', $2, 'spam' FROM generate_series(1, 50)`, [NINA, LEO]);
ok((await report(NINA, 'person', LEO))[0]?.code === '54000', 'fifty in a day are enough');
await q('DELETE FROM auth.users WHERE id = $1', [LEO]);
row = (await q('SELECT * FROM public.content_reports WHERE id = $1', [RID]))[0] ?? {};
ok(row.reported_id === null && row.reported_name === 'Leo Park' && row.content === 'Something nasty', 'his account deleted: the report stays, with the name it had');

// 3 · Words ----------------------------------------------------------------------
const words = JSON.parse(readFileSync(`${REPO}/supabase/tests/chat_words.fixture.json`, 'utf8'));
for (const text of words.refused) {
  const m = await say(MARTA, GROUP, text);
  ok(m.code === '23514' && m.hint === 'bw_message_words' && m.error === 'message_words', `refused: ${JSON.stringify(text)}`);
}
for (const text of words.fine) ok(!(await say(MARTA, GROUP, text)).error, `goes: ${JSON.stringify(text)}`);
ok((await say(MARTA, GROUP, '', { file: `${words.refused[0]}.pdf` })).hint === 'bw_message_words', 'the name of a file counts too');
ok(!(await say(MARTA, GROUP, null, { file: 'Fagott part.pdf' })).error, 'a file with a plain name goes');
r = await as(MARTA, 'UPDATE public.messages SET content = $2 WHERE id = $1', [mine.id, words.refused[0]]);
ok(r[0]?.hint === 'bw_message_words', 'nor by editing a message');
ok(!(await as(MARTA, 'UPDATE public.messages SET deleted = true, content = $2 WHERE id = $1', [mine.id, '']))[0]?.error, 'deleting one works');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
