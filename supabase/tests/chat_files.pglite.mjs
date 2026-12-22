// Migration 299 (feedback 12-20, cases 223 225): files in the chat.
// A file sits in the private bucket chat-files at <chat id>/<sender id>/<file>.
// Only people who can read the message that carries it can read it (the
// messages' own read rules decide, the quote-history ones included); a
// file no message points at, or whose message was deleted for everyone, is
// read by nobody. Senders upload only into their own folder of a chat they
// are in. The server checks the size, not only the app: documents up to
// 5 MB, audio and video up to 25 MB (the bucket's limit), measured from the
// stored object, never from what the app says.
//
// PGlite with stand-ins for Supabase's auth and storage, the chat tables and
// 175's read rule on messages, then the migration. Failing first: with
// /dev/null as the migration nothing is there and the checks FAIL.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node chat_files.pglite.mjs <repo> [299-file]
//   node chat_files.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/299_chat_files.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [CHAT, OTHER_CHAT, ANNA, BEN, OUTSIDER, LEFT] = [1, 2, 3, 4, 5, 6].map(id);
const MB = 1024 * 1024;

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
-- pg_cron, pg_net and Vault as stand-ins (the clean-up job, as in 180's test).
CREATE SCHEMA cron; CREATE TABLE cron.job (jobid serial, jobname text, schedule text, command text);
CREATE FUNCTION cron.schedule(p_name text, p_sched text, p_cmd text) RETURNS bigint LANGUAGE sql AS
  $f$ INSERT INTO cron.job (jobname, schedule, command) VALUES (p_name, p_sched, p_cmd) RETURNING jobid::bigint $f$;
CREATE FUNCTION cron.unschedule(p_name text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = p_name RETURNING true $f$;
CREATE SCHEMA net; CREATE TABLE net.calls (url text, headers jsonb, body jsonb);
CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 5000)
  RETURNS bigint LANGUAGE sql AS $f$ INSERT INTO net.calls VALUES (url, headers, body) RETURNING 1::bigint $f$;
CREATE SCHEMA vault; CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://example.supabase.co'), ('bw_push_dispatch_secret', repeat('a', 64));
CREATE SCHEMA auth; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated, anon;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text,
  owner uuid DEFAULT auth.uid(), owner_id text DEFAULT auth.uid()::text, metadata jsonb,
  -- prod storage keeps archived versions and delete markers (197)
  archived_at timestamptz, is_delete_marker boolean DEFAULT false, created_at timestamptz DEFAULT now());
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
GRANT EXECUTE ON FUNCTION storage.foldername(text) TO authenticated;

CREATE TABLE public.profiles (id uuid PRIMARY KEY);
CREATE TABLE public.chats (id uuid PRIMARY KEY, type text, band_id uuid, event_id uuid);
CREATE TABLE public.chat_participants (chat_id uuid, user_id uuid, PRIMARY KEY (chat_id, user_id));
CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id uuid NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  content text NOT NULL,
  message_type varchar(20) DEFAULT 'text',
  attachments jsonb DEFAULT '[]'::jsonb,
  metadata jsonb DEFAULT '{}'::jsonb,
  edited boolean DEFAULT false,
  deleted boolean DEFAULT false,
  deleted_at timestamptz,
  client_id uuid,
  created_at timestamptz DEFAULT now()
);
-- 175's rule, reduced: the chats someone is in (people who left are out).
CREATE TABLE public.gone (user_id uuid);
CREATE FUNCTION public.bw_my_chat_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(array_agg(cp.chat_id), '{}') FROM chat_participants cp
   WHERE cp.user_id = auth.uid() AND NOT EXISTS (SELECT 1 FROM gone g WHERE g.user_id = cp.user_id) $f$;
-- 178's rule, reduced: a quote's private chat someone is kept out of.
CREATE TABLE public.hidden (user_id uuid, chat_id uuid);
CREATE FUNCTION public.bw_hidden_quote_chat_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(array_agg(h.chat_id), '{}') FROM hidden h WHERE h.user_id = auth.uid() $f$;
GRANT EXECUTE ON FUNCTION public.bw_my_chat_ids(), public.bw_hidden_quote_chat_ids() TO authenticated;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.messages TO authenticated;
CREATE POLICY messages_select_participant ON public.messages FOR SELECT TO authenticated
  USING (chat_id = ANY ((SELECT public.bw_my_chat_ids())::uuid[]));
CREATE POLICY messages_insert_participant ON public.messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND chat_id = ANY ((SELECT public.bw_my_chat_ids())::uuid[]));
CREATE POLICY messages_update_own ON public.messages FOR UPDATE TO authenticated
  USING (sender_id = auth.uid()) WITH CHECK (sender_id = auth.uid() AND chat_id = ANY ((SELECT public.bw_my_chat_ids())::uuid[]));

INSERT INTO public.profiles (id) VALUES ('${ANNA}'), ('${BEN}'), ('${OUTSIDER}'), ('${LEFT}');
INSERT INTO public.chats (id, type) VALUES ('${CHAT}', 'band'), ('${OTHER_CHAT}', 'band');
INSERT INTO public.chat_participants (chat_id, user_id) VALUES
  ('${CHAT}', '${ANNA}'), ('${CHAT}', '${BEN}'), ('${CHAT}', '${LEFT}'), ('${OTHER_CHAT}', '${OUTSIDER}');
`);

// 180's own live-version filter, which the clean-up reads.
const m180 = readFileSync(`${REPO}/supabase/migrations/180_account_deletion_safety.sql`, 'utf8');
await db.exec(m180.match(/CREATE OR REPLACE FUNCTION public\.bw_storage_live_filter\(\)[\s\S]*?\n\$\$;/)[0]);
try {
  await db.exec(readFileSync(MIG, 'utf8'));
} catch (e) {
  console.log('FAIL migration does not run:', e.message);
  fails++;
}

const as = async (user, sql) => {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claims', '${user ? JSON.stringify({ sub: user }) : ''}', false);`);
  await db.exec(user ? 'SET ROLE authenticated' : 'SET ROLE anon');
  try {
    return { rows: (await db.query(sql)).rows, error: null };
  } catch (e) {
    return { rows: [], error: e.message };
  } finally {
    await db.exec('RESET ROLE');
  }
};
const put = (user, name, size, mime) =>
  as(user, `INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('chat-files', '${name}', '${JSON.stringify({ size, mimetype: mime })}') RETURNING name`);
const send = (user, chat, path, name, size, mime) =>
  as(user, `INSERT INTO public.messages (chat_id, sender_id, content, file_path, file_name, file_size, file_mime)
            VALUES ('${chat}', '${user}', 'Sent a file: ${name}', '${path}', '${name}', ${size}, '${mime}') RETURNING id, message_type, file_size, file_mime`);
const canRead = async (user, name) => (await as(user, `SELECT name FROM storage.objects WHERE bucket_id = 'chat-files' AND name = '${name}'`)).rows.length === 1;

// The bucket: private, 25 MB, the owner's file types, nothing a browser runs.
let r;
const bucket = (await db.query(`SELECT public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'chat-files'`)).rows[0];
ok(!!bucket && bucket.public === false, 'the bucket chat-files exists and is private');
ok(Number(bucket?.file_size_limit) === 25 * MB, `its limit is 25 MB (${bucket?.file_size_limit})`);
const types = bucket?.allowed_mime_types ?? [];
for (const m of [
  'application/pdf', 'text/plain',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'video/mp4', 'video/quicktime',
]) ok(types.includes(m), `it takes ${m}`);
for (const m of ['text/html', 'image/svg+xml', 'application/javascript']) ok(!types.includes(m), `it refuses ${m}`);

// Columns on messages, readable and writable by the app.
const cols = (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'messages' AND column_name LIKE 'file\\_%'`)).rows.map((x) => x.column_name).sort();
ok(JSON.stringify(cols) === JSON.stringify(['file_mime', 'file_name', 'file_path', 'file_size']), `messages has file_path, file_name, file_size, file_mime (${cols})`);

// Uploads: only into my own folder of a chat I am in.
const RIDER = `${CHAT}/${ANNA}/rider.pdf`;
r = await put(ANNA, RIDER, 1200, 'application/pdf');
ok(!r.error && r.rows.length === 1, `a member uploads into their folder of the chat (${r.error ?? ''})`);
r = await put(ANNA, `${CHAT}/${BEN}/fake.pdf`, 10, 'application/pdf');
ok(!!r.error, "nobody uploads into someone else's folder");
r = await put(ANNA, `${OTHER_CHAT}/${ANNA}/x.pdf`, 10, 'application/pdf');
ok(!!r.error, 'nobody uploads into a chat they are not in');
r = await put(OUTSIDER, `${CHAT}/${OUTSIDER}/x.pdf`, 10, 'application/pdf');
ok(!!r.error, 'an outsider cannot upload into the chat');
r = await as(null, `INSERT INTO storage.objects (bucket_id, name) VALUES ('chat-files', '${CHAT}/${ANNA}/anon.pdf')`);
ok(!!r.error, 'anon cannot upload');

// Not sent yet: nobody reads it (no message carries it).
ok(!(await canRead(BEN, RIDER)), 'a file no message points at is read by nobody');

// Sent: the size and type come from the stored object, not from the app.
r = await send(ANNA, CHAT, RIDER, 'Rider.pdf', 5, 'application/pdf');
ok(!r.error && r.rows[0]?.message_type === 'file' && Number(r.rows[0]?.file_size) === 1200,
  `the message carries the file, its size as stored (${r.error ?? JSON.stringify(r.rows[0])})`);
const riderMsg = r.rows[0]?.id;
ok(await canRead(BEN, RIDER), 'another member of the chat reads the file');
ok(await canRead(ANNA, RIDER), 'the sender reads it');
ok(!(await canRead(OUTSIDER, RIDER)), 'an outsider cannot read it');
ok(!(await canRead(null, RIDER)), 'anon cannot read it');
await db.exec(`INSERT INTO public.gone (user_id) VALUES ('${LEFT}')`);
ok(!(await canRead(LEFT, RIDER)), 'someone who left the chat cannot read it');

// Server-side limits: documents 5 MB, audio and video 25 MB.
const BIG_DOC = `${CHAT}/${ANNA}/stage-plan.pptx`;
await put(ANNA, BIG_DOC, 8 * MB, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
r = await send(ANNA, CHAT, BIG_DOC, 'Stage plan.pptx', 1000, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
ok(!!r.error && /chat_file_too_large/.test(r.error), `an 8 MB document is refused by the server, whatever the app says (${r.error ?? 'saved'})`);
const DOC5 = `${CHAT}/${ANNA}/five.pdf`;
await put(ANNA, DOC5, 5 * MB, 'application/pdf');
r = await send(ANNA, CHAT, DOC5, 'Five.pdf', 5 * MB, 'application/pdf');
ok(!r.error, `a 5 MB document goes (${r.error ?? ''})`);
const DEMO = `${CHAT}/${ANNA}/intro.mp3`;
await put(ANNA, DEMO, 20 * MB, 'audio/mpeg');
r = await send(ANNA, CHAT, DEMO, 'Intro idea.mp3', 20 * MB, 'audio/mpeg');
ok(!r.error, `a 20 MB recording goes (${r.error ?? ''})`);
const CLIP = `${CHAT}/${ANNA}/clip.mp4`;
await put(ANNA, CLIP, 26 * MB, 'video/mp4');
r = await send(ANNA, CHAT, CLIP, 'Clip.mp4', 1, 'video/mp4');
ok(!!r.error && /chat_file_too_large/.test(r.error), 'a 26 MB video is refused');

// A message can only carry the sender's own upload in that chat.
r = await send(ANNA, CHAT, `${CHAT}/${ANNA}/never-uploaded.pdf`, 'Ghost.pdf', 10, 'application/pdf');
ok(!!r.error, 'a message cannot point at a file that was never uploaded');
await put(OUTSIDER, `${OTHER_CHAT}/${OUTSIDER}/secret.pdf`, 10, 'application/pdf');
r = await send(OUTSIDER, OTHER_CHAT, `${OTHER_CHAT}/${OUTSIDER}/secret.pdf`, 'Secret.pdf', 10, 'application/pdf');
ok(!r.error, `the outsider sends a file in their own chat (${r.error ?? ''})`);
await db.exec(`INSERT INTO public.chat_participants (chat_id, user_id) VALUES ('${OTHER_CHAT}', '${ANNA}')`);
r = await send(ANNA, CHAT, `${OTHER_CHAT}/${OUTSIDER}/secret.pdf`, 'Secret.pdf', 10, 'application/pdf');
ok(!!r.error, "a message cannot carry another chat's file into this chat");
r = await send(BEN, CHAT, RIDER, 'Rider.pdf', 1200, 'application/pdf');
ok(!!r.error, "a message cannot carry someone else's upload");
await db.exec(`DELETE FROM public.chat_participants WHERE chat_id = '${OTHER_CHAT}' AND user_id = '${ANNA}'`);

// The file stays what it was sent as: an edit can't repoint it.
r = await as(ANNA, `UPDATE public.messages SET file_path = '${DOC5}', file_size = 1, file_name = 'Other.pdf' WHERE id = '${riderMsg}' RETURNING file_path, file_size, file_name`);
ok(!r.error && r.rows[0]?.file_path === RIDER && Number(r.rows[0]?.file_size) === 1200 && r.rows[0]?.file_name === 'Rider.pdf',
  `an update keeps the file as sent (${r.error ?? JSON.stringify(r.rows[0])})`);

// Nor move it to another chat: the file stays where its folder says.
await db.exec(`INSERT INTO public.chat_participants (chat_id, user_id) VALUES ('${OTHER_CHAT}', '${ANNA}')`);
r = await as(ANNA, `UPDATE public.messages SET chat_id = '${OTHER_CHAT}' WHERE id = '${riderMsg}' RETURNING chat_id`);
ok(!r.error && r.rows[0]?.chat_id === CHAT, `a file message can't move to another chat (${r.error ?? JSON.stringify(r.rows[0])})`);
await db.exec(`DELETE FROM public.chat_participants WHERE chat_id = '${OTHER_CHAT}' AND user_id = '${ANNA}'`);
// Whether a name was sent is told only for one's own folder.
r = await as(BEN, `SELECT public.bw_chat_file_used('${CHAT}/${ANNA}/never.pdf', false) AS used`);
ok(!r.error && r.rows[0]?.used === true, "someone else's path reads as taken, never as free");
r = await as(ANNA, `SELECT public.bw_chat_file_used('${CHAT}/${ANNA}/never.pdf', false) AS used`);
ok(!r.error && r.rows[0]?.used === false, 'one of my own unsent names reads as free');

// A plain message has no file fields, whatever the app sends.
r = await as(BEN, `INSERT INTO public.messages (chat_id, sender_id, content, file_size, file_name) VALUES ('${CHAT}', '${BEN}', 'Got it', 99, 'x.pdf') RETURNING message_type, file_size, file_name`);
ok(!r.error && r.rows[0]?.file_size === null && r.rows[0]?.file_name === null && r.rows[0]?.message_type === 'text',
  `a text message stays text (${r.error ?? JSON.stringify(r.rows[0])})`);

// Deleted for everyone: the file goes with it.
r = await as(ANNA, `UPDATE public.messages SET deleted = true, content = '' WHERE id = '${riderMsg}' RETURNING id`);
ok(!r.error && r.rows.length === 1, 'the sender deletes the message for everyone');
ok(!(await canRead(BEN, RIDER)), 'once deleted for everyone, nobody reads the file');
r = await as(BEN, `SELECT file_path, file_name, file_size, file_mime FROM public.messages WHERE id = '${riderMsg}'`);
ok(r.rows[0]?.file_path === RIDER && r.rows[0]?.file_name === null && r.rows[0]?.file_size === null && r.rows[0]?.file_mime === null,
  `deleted for everyone: no name, size or type left to read; the path stays (${JSON.stringify(r.rows[0])})`);
r = await as(ANNA, `UPDATE public.messages SET file_name = 'Back.pdf' WHERE id = '${riderMsg}' RETURNING file_name`);
ok(!r.error && r.rows[0]?.file_name === null, 'its name never comes back');

// Removing a stored file: only its uploader.
r = await as(BEN, `DELETE FROM storage.objects WHERE bucket_id = 'chat-files' AND name = '${DEMO}' RETURNING name`);
ok(!r.error && r.rows.length === 0, "a member cannot remove someone else's file");
// A sent file can't be swapped: not removed while its message stands, and its
// name never takes another upload.
r = await as(ANNA, `DELETE FROM storage.objects WHERE bucket_id = 'chat-files' AND name = '${DEMO}' RETURNING name`);
ok(!r.error && r.rows.length === 0, 'the uploader cannot remove a file a message still carries');
r = await as(ANNA, `DELETE FROM storage.objects WHERE bucket_id = 'chat-files' AND name = '${RIDER}' RETURNING name`);
ok(!r.error && r.rows.length === 1, 'the uploader removes their own file');
r = await as(ANNA, `UPDATE storage.objects SET name = '${CHAT}/${ANNA}/renamed.mp3' WHERE bucket_id = 'chat-files' AND name = '${DEMO}' RETURNING name`);
ok(!r.error && r.rows.length === 0, 'a stored file cannot be renamed or moved');
r = await put(ANNA, RIDER, 20 * MB, 'application/pdf');
ok(!!r.error, 'a removed file of a sent message takes no new upload under its name');

// Measured from the live object only, never from the app.
const MARKED = `${CHAT}/${ANNA}/marked.pdf`;
await put(ANNA, MARKED, 1000, 'application/pdf');
await db.exec(`UPDATE storage.objects SET is_delete_marker = true WHERE name = '${MARKED}'`);
r = await send(ANNA, CHAT, MARKED, 'Marked.pdf', 1000, 'application/pdf');
ok(!!r.error && /chat_file_missing/.test(r.error), `a deleted object (delete marker) can't be sent (${r.error ?? 'saved'})`);
const VERSIONED = `${CHAT}/${ANNA}/versioned.pdf`;
await db.exec(`INSERT INTO storage.objects (bucket_id, name, metadata, archived_at) VALUES ('chat-files', '${VERSIONED}', '{"size": 1000, "mimetype": "application/pdf"}', now())`);
await put(ANNA, VERSIONED, 9 * MB, 'application/pdf');
r = await send(ANNA, CHAT, VERSIONED, 'Versioned.pdf', 1000, 'application/pdf');
ok(!!r.error && /chat_file_too_large/.test(r.error), `the size is the live version's, not an archived one (${r.error ?? 'saved'})`);
const NOSIZE = `${CHAT}/${ANNA}/nosize.pdf`;
await as(ANNA, `INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('chat-files', '${NOSIZE}', '{"mimetype": "application/pdf"}')`);
r = await send(ANNA, CHAT, NOSIZE, 'Nosize.pdf', 10, 'application/pdf');
ok(!!r.error && /chat_file_missing/.test(r.error), `no stored size: refused, the app's size never trusted (${r.error ?? 'saved'})`);

// A quote's private chat someone is kept out of (178): no upload there.
await db.exec(`INSERT INTO public.hidden (user_id, chat_id) VALUES ('${BEN}', '${CHAT}')`);
r = await put(BEN, `${CHAT}/${BEN}/quote.pdf`, 10, 'application/pdf');
ok(!!r.error, "nobody uploads into a quote's chat they are kept out of");
await db.exec(`DELETE FROM public.hidden`);
r = await put(BEN, `${CHAT}/${BEN}/quote.pdf`, 10, 'application/pdf');
ok(!r.error, `once back in, they upload again (${r.error ?? ''})`);

// Deleting means deleted (hub decision 12-21): a file no live message
// carries any more is listed for delete-account, which removes it through
// the Storage API. What a chat others still read stays.
await db.exec(`DELETE FROM public.messages; DELETE FROM storage.objects; DELETE FROM net.calls`);
const [BAND_CHAT, GONE_CHAT, DM] = [21, 22, 23].map(id);
await db.exec(`INSERT INTO public.chats (id, type) VALUES ('${BAND_CHAT}', 'band'), ('${GONE_CHAT}', 'band'), ('${DM}', 'direct');
  INSERT INTO public.chat_participants (chat_id, user_id) SELECT c.id::uuid, u.id::uuid
    FROM (VALUES ('${BAND_CHAT}'), ('${GONE_CHAT}'), ('${DM}')) c(id), (VALUES ('${ANNA}'), ('${BEN}')) u(id);`);
const sent = async (user, chat, file) => {
  const path = `${chat}/${user}/${file}`;
  const a = await put(user, path, 100, 'application/pdf');
  const b = await send(user, chat, path, file, 100, 'application/pdf');
  if (a.error || b.error) throw new Error(a.error ?? b.error);
  return path;
};
const orphans = async (limit = 1000) => {
  try {
    return (await db.query(`SELECT * FROM public.bw_chat_files_orphans(${limit}) AS n`)).rows.map((x) => x.n);
  } catch (e) {
    return [`ERROR ${e.message}`];
  }
};
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const dispatch = async () => {
  try {
    return (await db.query(`SELECT public.bw_chat_files_cleanup_dispatch() AS r`)).rows[0].r;
  } catch (e) {
    return `ERROR ${e.message}`;
  }
};
const bandFile = await sent(ANNA, BAND_CHAT, 'band.pdf');
const goneFile = await sent(BEN, GONE_CHAT, 'gone.pdf');
const dmAnna = await sent(ANNA, DM, 'dm-anna.pdf');
const dmBen = await sent(BEN, DM, 'dm-ben.pdf');
const wiped = await sent(BEN, BAND_CHAT, 'wiped.pdf');
const justUp = `${BAND_CHAT}/${BEN}/just-up.pdf`;
await put(BEN, justUp, 100, 'application/pdf');
await db.exec(`INSERT INTO storage.objects (bucket_id, name, metadata, created_at) VALUES ('band-files', 'x/other-bucket.pdf', '{}', now() - interval '9 days')`);
r = await orphans();
ok(same(r, []), `every file a message carries stays, and so does one just uploaded (${JSON.stringify(r)})`);
r = await dispatch();
ok(r === false && (await db.query(`SELECT 1 FROM net.calls`)).rows.length === 0, `nothing to remove: the job calls nothing (${r})`);
// Hidden from the reader's own view never counts as gone; deleted for everyone does.
await db.exec(`UPDATE public.messages SET deleted = true, content = '' WHERE file_path = '${wiped}'`);
r = await orphans();
ok(same(r, [wiped]), `deleted for everyone and still stored (the app's own removal failed): it goes (${JSON.stringify(r)})`);
// A band deleted takes its chats, and their messages, by cascade.
await db.exec(`DELETE FROM public.chats WHERE id = '${GONE_CHAT}'`);
r = await orphans();
ok(same(r, [wiped, goneFile]), `the band is deleted: its chat's files go, at once (${JSON.stringify(r)})`);
// Anna deletes her account: her direct messages go, Ben's stay (180); band chat messages stay as a former member's (180).
await db.exec(`DELETE FROM public.messages WHERE chat_id = '${DM}' AND sender_id = '${ANNA}';
  UPDATE public.messages SET sender_id = NULL WHERE sender_id = '${ANNA}'; DELETE FROM public.profiles WHERE id = '${ANNA}'`);
r = await orphans();
ok(same(r, [wiped, goneFile, dmAnna]), `the account is deleted: its direct chats' files go, at once (${JSON.stringify(r)})`);
ok(!r.includes(bandFile) && (await canRead(BEN, bandFile)), 'its file in a band chat others still read stays, as the message does');
ok(!r.includes(dmBen) && (await canRead(BEN, dmBen)), 'and so does the file Ben sent in their direct chat');
// An upload never sent: a day after the upload.
await db.exec(`UPDATE storage.objects SET created_at = now() - interval '23 hours' WHERE name = '${justUp}'`);
ok(!(await orphans()).includes(justUp), 'an upload not sent yet has a day for its Try again');
await db.exec(`UPDATE storage.objects SET created_at = now() - interval '25 hours' WHERE name IN ('${dmBen}', '${justUp}', '${bandFile}')`);
r = await orphans();
ok(same(r, [wiped, goneFile, dmAnna, justUp]), `after a day it goes, and only it (${JSON.stringify(r)})`);
await db.exec(`UPDATE storage.objects SET created_at = NULL WHERE name = '${justUp}'`);
ok(!(await orphans()).includes(justUp), 'an upload of unknown age is never listed');
ok((await orphans(2)).length === 2, 'it is listed in pages');
{
  const all = await orphans();
  const next = (await db.query(`SELECT * FROM public.bw_chat_files_orphans(1000, $1) AS n`, [all[0]]).catch((e) => ({ rows: [{ n: `ERROR ${e.message}` }] }))).rows.map((x) => x.n);
  ok(same(next, all.slice(1)), `and a page starts after a name, so one that can't be removed never holds the rest (${JSON.stringify(next)})`);
}
// A message with no "deleted" set is a live one.
await db.exec(`UPDATE public.messages SET deleted = NULL WHERE file_path = '${bandFile}'`);
ok(!(await orphans()).includes(bandFile), 'a message whose "deleted" is empty keeps its file');
// A file that may be on the list never starts a new message (listed, sent, then removed).
const old = `${BAND_CHAT}/${BEN}/old.pdf`;
await put(BEN, old, 100, 'application/pdf');
await db.exec(`UPDATE storage.objects SET created_at = now() - interval '23 hours 30 minutes' WHERE name = '${old}'`);
r = await send(BEN, BAND_CHAT, old, 'old.pdf', 100, 'application/pdf');
ok(/chat_file_missing/.test(r.error ?? ''), `an upload about to be cleaned up can't be sent any more: the app uploads it again (${r.error ?? 'saved'})`);
await db.exec(`UPDATE storage.objects SET created_at = now() - interval '22 hours' WHERE name = '${old}'`);
r = await send(BEN, BAND_CHAT, old, 'old.pdf', 100, 'application/pdf');
ok(!r.error, `one of the last 22 hours can (${r.error ?? ''})`);
await db.exec(`UPDATE storage.objects SET created_at = now() - interval '3 days' WHERE name = '${old}'`);
r = await send(BEN, BAND_CHAT, old, 'old.pdf', 100, 'application/pdf');
ok(!r.error, `Try again of a message already saved is not refused for its age (${r.error ?? ''})`);
await db.exec(`UPDATE public.messages SET deleted = true WHERE file_path = '${old}'; UPDATE storage.objects SET created_at = now() WHERE name = '${old}'`);
r = await send(BEN, BAND_CHAT, old, 'old.pdf', 100, 'application/pdf');
ok(/chat_file_missing/.test(r.error ?? ''), `a file whose message was deleted for everyone is not sent again (${r.error ?? 'saved'})`);
await db.exec(`UPDATE storage.objects SET archived_at = now() WHERE name = '${wiped}'`);
ok(!(await orphans()).includes(wiped), 'an archived version is not a file to remove');
// The job: delete-account's sweep, with the dispatch secret, only when there is something.
r = await dispatch();
const call = (await db.query(`SELECT url, headers, body FROM net.calls`)).rows;
ok(r === true && call.length === 1 && /\/functions\/v1\/delete-account$/.test(call[0].url) && call[0].body.sweep === true
  && call[0].headers['x-bw-dispatch-secret'] === 'a'.repeat(64), `the job asks delete-account to sweep (${r}, ${JSON.stringify(call)})`);
const job = (await db.query(`SELECT schedule, command FROM cron.job WHERE jobname = 'bw-chat-files-cleanup'`)).rows;
ok(job.length === 1 && job[0].schedule === '*/10 * * * *' && /bw_chat_files_cleanup_dispatch/.test(job[0].command), `it runs every 10 minutes (${JSON.stringify(job)})`);
// Server only: a list of paths tells who sent files where.
r = await as(BEN, `SELECT * FROM public.bw_chat_files_orphans(10)`);
ok(/permission denied/.test(r.error ?? ''), `the app can't list them (${r.error ?? 'listed'})`);
r = await as(BEN, `SELECT public.bw_chat_files_cleanup_dispatch()`);
ok(/permission denied/.test(r.error ?? ''), `nor start the job (${r.error ?? 'started'})`);
const svc = (await db.query(`SELECT to_regprocedure('public.bw_chat_files_orphans(integer,text)') IS NOT NULL
  AND has_function_privilege('service_role', to_regprocedure('public.bw_chat_files_orphans(integer,text)'), 'EXECUTE')
  AND (SELECT bool_and(prosecdef) FROM pg_proc WHERE proname IN ('bw_chat_files_orphans', 'bw_chat_files_cleanup_dispatch')) AS ok`)).rows[0].ok;
ok(svc === true, 'delete-account (service role) can');

// Safe to run twice.
try {
  await db.exec(readFileSync(MIG, 'utf8'));
  ok(true, 'the migration runs a second time');
  const jobs = (await db.query(`SELECT 1 FROM cron.job WHERE jobname = 'bw-chat-files-cleanup'`)).rows.length;
  ok(jobs === 1, `and keeps one clean-up job (${jobs})`);
} catch (e) {
  ok(false, `the migration runs a second time (${e.message})`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
