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
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('test.me', true), '')::uuid $f$;
CREATE TABLE public.chats (id uuid PRIMARY KEY, type text DEFAULT 'group', band_id uuid, event_id uuid);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text);
CREATE TABLE public.event_date_holds (event_id uuid PRIMARY KEY, private_periods tstzmultirange);
CREATE FUNCTION public.bw_is_band_admin(b uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u AND role = 'admin' AND coalesce(is_active, true)) $f$;
CREATE TABLE public.chat_participants (chat_id uuid REFERENCES public.chats(id) ON DELETE CASCADE, user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz, cleared_at timestamptz, last_delivered_at timestamptz);
CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chat_id uuid REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.push_tokens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, token text UNIQUE, platform text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_chat_scope_ok_for(p_chat_id uuid, p_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT p_chat_id <> '${HIDDEN}' $f$;
CREATE TABLE public.test_flag (on_ boolean); INSERT INTO public.test_flag VALUES (true);
CREATE FUNCTION public.bw_live_pack_on() RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT on_ FROM public.test_flag $f$;
INSERT INTO auth.users VALUES ('${MARTA}'), ('${LEO}');
INSERT INTO public.band_members VALUES ('${ADMIN}', '${MARTA}', 'admin', true), ('${MEMBER}', '${MARTA}', 'member', true), ('${LEFT}', '${MARTA}', 'admin', false);
INSERT INTO public.push_tokens (user_id, token, platform) VALUES ('${MARTA}', 'm', 'ios'), ('${MARTA}', 'm2', 'ios'), ('${LEO}', 'l', 'android');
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
  await q('INSERT INTO public.chats (id) VALUES ($1)', [chatId]);
  await q(`INSERT INTO public.chat_participants VALUES ($1, $2, now() - interval '1 hour'), ($1, $3, now() - interval '20 minutes')`, [chatId, MARTA, LEO]);
  await q(`INSERT INTO public.messages (chat_id, sender_id, created_at) VALUES ($1, $2, now() - interval '2 hours'), ($1, $3, now() - interval '10 minutes')`, [chatId, LEO, MARTA]);
  for (let i = 0; i < unread; i++) await q(`INSERT INTO public.messages (chat_id, sender_id, created_at) VALUES ($1, $2, now() - interval '10 minutes')`, [chatId, i % 2 ? null : LEO]);
  return chatId;
};
/** What send-push does for a real push: asks the numbers, then writes them down for the iPhones Apple took it for. */
const send = async () => {
  const rows = await q('SELECT * FROM public.bw_icon_numbers($1)', [[MARTA, LEO]]);
  await take(rows.flatMap((r) => (r.user_id === MARTA ? ['m', 'm2'].map((t) => ({ t, n: r.n, at: r.at })) : [])));
  return rows;
};
const take = async (rows) => q(`SELECT public.bw_icon_number_put((SELECT jsonb_agg(jsonb_build_object('token_id', k.id, 'n', x.n, 'at', x.at))
  FROM jsonb_to_recordset($1::jsonb) AS x (t text, n int, at timestamptz) JOIN public.push_tokens k ON k.token = x.t))`, [JSON.stringify(rows)]);
/** What send-push does for the lowering: which iPhones, counted again; and Apple takes it or not. */
const lower = async (taken = true) => {
  const due = await q('SELECT d.token_id, d.n, d.at, k.token FROM public.bw_icon_number_due($1) d JOIN public.push_tokens k ON k.id = d.token_id ORDER BY k.token', [MARTA]);
  if (taken && due.length) await take(due.map((d) => ({ t: d.token, n: d.n, at: d.at })));
  return due.map((d) => `${d.token}:${d.n}`).join(' ');
};
const app = async (token, n, who = MARTA) => { await q(`SELECT set_config('test.me', $1, false)`, [who]); const r = await q('SELECT public.bw_my_icon_number($1, $2)', [token, n]); return r[0]?.error; };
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

// The chats the list shows, and the parts of them this person may read.
await reset();
const [GIG, DM] = [id(70), id(71)];
const typed = async (type, band, event) => { const c = await chat(2); await q('UPDATE public.chats SET type = $2, band_id = $3, event_id = $4 WHERE id = $1', [c, type, band, event]); return c; };
await q('INSERT INTO public.events VALUES ($1, $2) ON CONFLICT DO NOTHING', [GIG, MEMBER]);
await typed('event', MEMBER, GIG);
ok((await number()) === 0, "a gig's chat, not on its lineup and not running the band: not in the list, not in the number");
await q(`INSERT INTO public.event_members VALUES ($1, $2, 'Declined')`, [GIG, MARTA]);
ok((await number()) === 0, 'nor after saying no');
await q(`UPDATE public.event_members SET status = 'confirmed'`);
ok((await number()) === 2, 'on the lineup: in');
await q(`INSERT INTO public.event_date_holds VALUES ($1, tstzmultirange(tstzrange(now() - interval '1 day', now())))`, [GIG]);
ok((await number()) === 0, 'what was written while the gig was a private quote: not for the lineup');
await db.exec('DELETE FROM public.event_date_holds; DELETE FROM public.event_members;');
await reset();
await typed('direct', null, null);
ok((await number()) === 2, 'a direct chat, running a band');
await q(`UPDATE public.band_members SET role = 'member' WHERE user_id = $1 AND band_id = $2`, [MARTA, ADMIN]);
ok((await number()) === 0, 'between two members, neither running a band: not in the list');
await q(`INSERT INTO public.band_members VALUES ($1, $2, 'admin', true)`, [MEMBER, LEO]);
ok((await number()) === 2, 'with who runs their band: in');
await q('DELETE FROM public.band_members WHERE user_id = $1', [LEO]);
await q(`UPDATE public.band_members SET role = 'admin' WHERE user_id = $1 AND band_id = $2`, [MARTA, ADMIN]);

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
ok(p.length === 1 && p[0].user_id === MARTA && p[0].silent === true && p[0].create_in_app === false, 'read on another device: one quiet push');
ok(p[0]?.data?.type === 'live_pack_refresh' && p[0]?.data?.kind === 'icon_number' && p[0]?.data?.event_id === undefined && !p[0]?.title && !p[0]?.body, 'of a type the apps already out show nothing for');
ok((await lower()) === 'm:3 m2:3', 'both iPhones, with the number as it is now');
ok((await flush()).length === 0 && (await q('SELECT * FROM public.icon_number_changes')).length === 0, 'Apple took it: said once');
await app('m', 3); await app('m2', 1);
await q(`UPDATE public.notifications SET read_at = now() WHERE id = $1`, [b]);
await flush();
ok((await lower()) === 'm:2', 'an iPhone that already shows less is left alone');
await q(`UPDATE public.chat_participants SET last_read_at = clock_timestamp() WHERE chat_id = $1 AND user_id = $2`, [c1, MARTA]);
await flush();
ok((await lower()) === 'm:0 m2:0', 'a chat read: down to 0');

// Not taken (phone company down, function down): again, five times at most.
await reset();
const n1 = await notice({ data: { event_id: 'n' } });
await send();
await q('UPDATE public.notifications SET read = true WHERE id = $1', [n1]);
let tries = 0;
for (let i = 0; i < 8; i++) if ((await flush()).length) { tries++; await lower(false); }
ok(tries === 5, `not taken: asked five times, then left to the next change or to the app (${tries})`);
await reset();
const n2 = await notice({ data: { event_id: 'n' } });
await send();
await q('UPDATE public.notifications SET read = true WHERE id = $1', [n2]);
await flush();
await notice({ data: { event_id: 'o' } });
ok((await lower()) === '', 'something new in the meantime: counted again as it is sent, nothing to lower');

// What the app shows counts as much as what a push left there.
await reset();
const joined = await notice({ type: 'member_joined' });
await app('m', 1);
await q('UPDATE public.notifications SET read = true WHERE id = $1', [joined]);
ok((await flush()).length === 1 && (await lower()) === 'm:0', 'never pushed, shown by the app, read elsewhere: down');
await notice({ data: { event_id: 'z' } });
const counted = await q('SELECT * FROM public.bw_icon_numbers($1)', [[MARTA]]);
await q(`SELECT set_config('test.me', $1, false)`, [MARTA]);
await q(`SELECT public.bw_my_icon_number('m', 0, 5000)`);
await take([{ t: 'm', n: counted[0].n, at: counted[0].at }]);
ok((await q(`SELECT i.n FROM public.icon_numbers i JOIN public.push_tokens k ON k.id = i.token_id WHERE k.token = 'm'`))[0]?.n === 1, 'said late by the app, set before the push: the push stands');
await app('m', 0);
await app('m', 9, LEO);
ok((await q(`SELECT i.n FROM public.icon_numbers i JOIN public.push_tokens k ON k.id = i.token_id WHERE k.token = 'm'`))[0]?.n === 0, "nobody can say the number of someone else's phone");
await take([{ t: 'm', n: 7, at: '2020-01-01T00:00:00Z' }]);
ok((await q(`SELECT i.n FROM public.icon_numbers i JOIN public.push_tokens k ON k.id = i.token_id WHERE k.token = 'm'`))[0]?.n === 0, 'an older count never replaces a newer one');

await reset();
const d = await notice({ data: { event_id: 'd' } });
await send();
await q('DELETE FROM public.notifications WHERE id = $1', [d]);
ok((await flush()).length === 1 && (await lower()) === 'm:0 m2:0', 'withdrawn: down');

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
const c2 = await chat(1);
await send();
await q(`DELETE FROM public.messages WHERE chat_id = $1 AND sender_id = $2 AND created_at > now() - interval '1 hour'`, [c2, LEO]);
ok((await flush()).length === 1 && (await lower()) === 'm:0 m2:0', 'a message taken back: down');

// Android: the notices themselves, whatever the number.
await reset();
const old = await notice({ user: LEO, data: { event_id: 'x' } });
await q('DELETE FROM public.notifications WHERE id = $1', [old]);
await notice({ user: LEO, data: { event_id: 'x' } });
p = await flush();
ok(p.length === 1 && p[0].user_id === LEO && p[0].data.gone === old && p[0].data.icon_number === 1 && p[0].data.counted_at > 1e12, 'replaced by a newer one: the old notice leaves the shade, with the time it was counted');
ok((await flush()).length === 0, 'said once');
const m1 = await notice({ user: LEO, type: 'chat_message', data: { chat_id: 'c', message_id: 'msg-1' } });
await q('DELETE FROM public.notifications WHERE id = $1', [m1]);
p = await flush();
ok(p.length === 1 && p[0].data.gone_messages === 'msg-1', 'a message deleted for everyone: its notice leaves too');
const c3 = await chat(1);
await q(`UPDATE public.chat_participants SET last_read_at = now() - interval '5 minutes' WHERE chat_id = $1 AND user_id = $2`, [c3, LEO]);
p = await flush();
ok(p.length === 1 && p[0].data.gone_chats === c3, 'a chat read: its notices leave');
await q(`INSERT INTO public.messages (chat_id, sender_id, created_at) VALUES ($1, $2, now() - interval '4 minutes 30 seconds')`, [c3, MARTA]);
await q(`UPDATE public.chat_participants SET last_read_at = now() - interval '4 minutes' WHERE chat_id = $1 AND user_id = $2`, [c3, LEO]);
await q(`INSERT INTO public.messages (chat_id, sender_id) VALUES ($1, $2)`, [c3, MARTA]);
p = await flush();
ok(p.length === 1 && p[0].data.gone_chats === '', 'with a message since then: they stay');

await q(`DELETE FROM public.messages WHERE chat_id = $1`, [c3]);
await q(`UPDATE public.chat_participants SET last_read_at = now() WHERE chat_id = $1 AND user_id = $2`, [c3, LEO]);
ok((await flush()).length === 0, 'a chat opened with nothing new in it: nothing is sent');

await reset();
const h = await notice();
await send();
await q('UPDATE public.push_tokens SET is_active = false WHERE user_id = $1', [MARTA]);
await q('UPDATE public.notifications SET read = true WHERE id = $1', [h]);
ok((await q('SELECT * FROM public.icon_number_changes')).length === 0 && (await flush()).length === 0, 'no phone: nothing is noted, nothing is sent');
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
  && !(await can('authenticated', `SELECT * FROM public.bw_icon_numbers(ARRAY['${LEO}']::uuid[])`)) && !(await can('authenticated', `SELECT public.bw_icon_number_put('[]')`)) && !(await can('anon', `SELECT public.bw_my_icon_number('l', 1)`)), 'the apps cannot read anybody\'s number');
ok(await can('service_role', `SELECT * FROM public.bw_icon_numbers(ARRAY['${LEO}']::uuid[])`) && await can('service_role', `SELECT * FROM public.bw_icon_number_due('${LEO}')`), 'send-push can');
const jobs = await q(`SELECT * FROM cron.job WHERE jobname = 'bw-icon-number'`);
ok(jobs.length === 1 && jobs[0].schedule === '* * * * *', 'one job, every minute');

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
