// Migration 309: the number on the app icon is the one inside the app, and
// goes down by itself.
//
// PGlite with the pieces it needs (073's admin rule, 175's chat scope as a
// stand-in, vault and pg_net recorded), then the migration under test. Failing
// first: with /dev/null as the migration every case FAILs.
//
//   cd <dir with @electric-sql/pglite> && node icon_number.pglite.mjs <repo> [309-file]
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/309_icon_number.sql`;
const { cases } = JSON.parse(readFileSync(`${REPO}/supabase/tests/icon_number.fixture.json`, 'utf8'));
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const [MARTA, LEO, ADMIN, MEMBER, LEFT, HIDDEN] = [1, 2, 11, 12, 13, 90].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA vault; CREATE SCHEMA net; CREATE SCHEMA extensions; CREATE SCHEMA cron;
GRANT USAGE ON SCHEMA public, auth TO authenticated, anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://x.supabase.co'), ('bw_push_dispatch_secret', 's');
CREATE TABLE public.test_pushes (body jsonb);
CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql AS $f$
  INSERT INTO public.test_pushes VALUES (body) RETURNING 1::bigint $f$;
CREATE TABLE cron.job (jobid serial, jobname text, schedule text, command text);
CREATE TABLE cron.job_run_details (jobid int, end_time timestamptz);
CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $f$ INSERT INTO cron.job (jobname, schedule, command) VALUES (n, s, c) RETURNING jobid::bigint $f$;
CREATE FUNCTION cron.unschedule(n text) RETURNS boolean LANGUAGE sql AS $f$ DELETE FROM cron.job WHERE jobname = n RETURNING true $f$;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  band_id uuid, type text, title text, body text, data jsonb DEFAULT '{}'::jsonb, read boolean DEFAULT false, read_at timestamptz);
CREATE TABLE public.chats (id uuid PRIMARY KEY);
CREATE TABLE public.chat_participants (chat_id uuid REFERENCES public.chats(id) ON DELETE CASCADE, user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz, cleared_at timestamptz, last_delivered_at timestamptz);
CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chat_id uuid REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.push_tokens (user_id uuid, token text, platform text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_chat_scope_ok_for(p_chat_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT p_chat_id <> '${HIDDEN}' $f$;
CREATE TABLE public.test_flag (on_ boolean); INSERT INTO public.test_flag VALUES (true);
CREATE FUNCTION public.bw_live_pack_on() RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT on_ FROM public.test_flag $f$;
INSERT INTO auth.users VALUES ('${MARTA}'), ('${LEO}');
INSERT INTO public.band_members VALUES ('${ADMIN}', '${MARTA}', 'admin', true), ('${MEMBER}', '${MARTA}', 'member', true), ('${LEFT}', '${MARTA}', 'admin', false);
INSERT INTO public.push_tokens VALUES ('${MARTA}', 'm', 'ios', true), ('${LEO}', 'l', 'android', true);
`);
// Twice: it can be run again.
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));

const q = async (sql, p = []) => {
  try { return (await db.query(sql, p)).rows; } catch (e) { return [{ error: e.message }]; }
};
const number = async (who = MARTA) => (await q('SELECT public.bw_icon_number($1) AS n', [who]))[0].n;
const reset = () => db.exec(`DELETE FROM public.notifications; DELETE FROM public.chats; DELETE FROM public.test_pushes;
  DO $$ BEGIN IF to_regclass('public.icon_numbers') IS NOT NULL THEN DELETE FROM public.icon_numbers; DELETE FROM public.icon_number_changes; END IF; END $$;`);
const notice = async (n = {}) => (await q(
  `INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, read_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
  [n.user ?? MARTA, { $ADMIN: ADMIN, $MEMBER: MEMBER, $LEFT: LEFT }[n.band] ?? null, n.type ?? 'event_update', n.title ?? 'News', n.body ?? null, JSON.stringify(n.data ?? {}), n.read ?? false, n.read_at ?? null]))[0].id;
let chatNo = 100;
const chat = async (unread, chatId = id(chatNo++)) => {
  await q('INSERT INTO public.chats VALUES ($1)', [chatId]);
  await q(`INSERT INTO public.chat_participants VALUES ($1, $2, now() - interval '1 hour'), ($1, $3, now() - interval '20 minutes')`, [chatId, MARTA, LEO]);
  await q(`INSERT INTO public.messages (chat_id, sender_id, created_at) VALUES ($1, $2, now() - interval '2 hours'), ($1, $3, now() - interval '10 minutes')`, [chatId, LEO, MARTA]);
  for (let i = 0; i < unread; i++) await q(`INSERT INTO public.messages (chat_id, sender_id, created_at) VALUES ($1, $2, now() - interval '10 minutes')`, [chatId, i % 2 ? null : LEO]);
  return chatId;
};
const send = () => q('SELECT * FROM public.bw_icon_number_send($1)', [[MARTA, LEO]]);
/** The next minute: what changed is a little old by then. */
const flush = async (age = '15 seconds') => {
  await q(`UPDATE public.icon_number_changes SET at = at - $1::interval`, [age]);
  await db.exec('DELETE FROM public.test_pushes');
  await q('SELECT public.bw_icon_number_flush()');
  return (await q('SELECT body FROM public.test_pushes')).map((r) => r.body);
};

// 1 · The same number as the app.
for (const c of cases) {
  await reset();
  for (const n of c.notices) await notice(n);
  for (const u of c.chats) await chat(u);
  const n = await number();
  ok(n === c.number, `${c.name}: ${c.number} (${n})`);
}
await reset();
await chat(4, HIDDEN);
ok((await number()) === 0, 'a chat they can no longer open does not count');
await notice({ type: 'live_pack_ready' });
ok((await number()) === 1, 'the setlist ready for offline counts');
await db.exec('UPDATE public.test_flag SET on_ = false');
ok((await number()) === 0, 'and does not while the feature is off');
await db.exec('UPDATE public.test_flag SET on_ = true');

// 2 · Down by itself.
await reset();
const a = await notice({ data: { event_id: 'a' } });
const b = await notice({ data: { event_id: 'b' } });
const c1 = await chat(2);
const sent = await send();
ok(sent.find((r) => r.user_id === MARTA)?.n === 4 && sent.find((r) => r.user_id === LEO)?.n === 2, 'a push asks each person their number');
await q('UPDATE public.notifications SET read = true WHERE id = $1', [a]);
ok((await flush('0 seconds')).length === 0, 'still reading: not yet');
let p = await flush();
ok(p.length === 1 && p[0].user_id === MARTA && p[0].badge === 3 && p[0].silent === true && p[0].create_in_app === false, 'read on another device: one quiet push with the new number');
ok(p[0]?.data?.type === 'live_pack_refresh' && p[0]?.data?.event_id === undefined && !p[0]?.title && !p[0]?.body, 'of a type the apps already out show nothing for');
ok(p[0]?.data?.gone === a, 'it says which notice is gone');
ok((await flush()).length === 0, 'and only once');
await q(`UPDATE public.notifications SET read_at = now() WHERE id = $1`, [b]);
await q(`UPDATE public.chat_participants SET last_read_at = clock_timestamp() WHERE chat_id = $1 AND user_id = $2`, [c1, MARTA]);
p = await flush();
ok(p.length === 1 && p[0].badge === 0 && p[0].data.gone === b && p[0].data.gone_chats === c1, 'a question opened and a chat read: one push, down to 0');
await q('UPDATE public.notifications SET read = true');
await q('DELETE FROM public.notifications');
ok((await q('SELECT * FROM public.icon_number_changes')).length === 0, 'at 0 nothing is even noted');

await reset();
const d = await notice({ data: { event_id: 'd' } });
await send();
await q('DELETE FROM public.notifications WHERE id = $1', [d]);
p = await flush();
ok(p.length === 1 && p[0].badge === 0 && p[0].data.gone === d, 'withdrawn: down');

await reset();
const e1 = await notice({ data: { event_id: 'e' } });
await send();
await q('UPDATE public.notifications SET read = true WHERE id = $1', [e1]);
await notice({ data: { event_id: 'f' } });
ok((await flush()).length === 0, 'one read, one new: the number is the same, nothing is sent');

await reset();
const g1 = await notice({ data: { event_id: 'g' } });
await notice({ data: { event_id: 'g' } });
await send();
await q('UPDATE public.notifications SET read = true WHERE id = $1', [g1]);
ok((await flush()).length === 0, 'one copy read, the other still new: nothing is sent');

await reset();
const c3 = await chat(3);
await send();
await q(`UPDATE public.chat_participants SET last_read_at = now() - interval '5 minutes' WHERE chat_id = $1 AND user_id = $2`, [c3, MARTA]);
await q(`INSERT INTO public.messages (chat_id, sender_id, created_at) VALUES ($1, $2, clock_timestamp())`, [c3, LEO]);
p = await flush();
ok(p.length === 1 && p[0].badge === 1 && p[0].data.gone_chats === '', 'a chat read, then one more message: down to 1, and its notice stays');

await reset();
const c2 = await chat(1);
await send();
await q('DELETE FROM public.messages WHERE chat_id = $1 AND sender_id = $2 AND created_at > now() - interval $$1 hour$$', [c2, LEO]);
p = await flush();
ok(p.length === 1 && p[0].user_id === MARTA && p[0].badge === 0, 'a message taken back: down');

await reset();
const h = await notice();
await send();
await q('UPDATE public.push_tokens SET is_active = false WHERE user_id = $1', [MARTA]);
await q('UPDATE public.notifications SET read = true WHERE id = $1', [h]);
ok((await flush()).length === 0, 'no phone: nothing is sent');
await q('UPDATE public.push_tokens SET is_active = true');

// 3 · Never in the way.
await reset();
await notice();
await chat(1);
await send();
const del = await q('DELETE FROM auth.users WHERE id = $1 RETURNING id', [MARTA]);
ok(del[0]?.id === MARTA && (await flush()).length === 0, 'an account can be deleted, and nothing goes to it');
const can = async (role, sql) => { await db.exec(`SET ROLE ${role}`); const r = await q(sql); await db.exec('RESET ROLE'); return !r[0]?.error; };
ok(!(await can('authenticated', 'SELECT * FROM public.icon_numbers')) && !(await can('authenticated', `SELECT public.bw_icon_number('${LEO}')`))
  && !(await can('authenticated', `SELECT * FROM public.bw_icon_number_send(ARRAY['${LEO}']::uuid[])`)), 'the apps cannot read anybody\'s number');
ok(await can('service_role', `SELECT * FROM public.bw_icon_number_send(ARRAY['${LEO}']::uuid[])`), 'send-push can');
const jobs = await q(`SELECT * FROM cron.job WHERE jobname = 'bw-icon-number'`);
ok(jobs.length === 1 && jobs[0].schedule === '* * * * *', 'one job, every minute');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
