// Migration 324: a band or gig chat message is told to the whole band or lineup, not only to who
// has opened the chat. Stand-in tables; the chat rules, the recipient list, the notice writer, the
// block trigger and the icon number are the real bodies read from their migrations.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node chat_notices_whole_band.pglite.mjs <repo> [324-file]
//   node chat_notices_whole_band.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/324_chat_notices_whole_band.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const fnFrom = (file, name) => {
  const s = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const at = s.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (at < 0) throw new Error(`${name} not in ${file}`);
  const q = s.slice(at).match(/AS (\$\w*\$)/)[1];
  return s.slice(at, s.indexOf(`${q};`, s.indexOf(q, at + s.slice(at).indexOf(q) + q.length)) + q.length + 1);
};
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// ANA admin and writer, BEN opened the chat, NORA never did, MUTE muted it, LEFT is inactive,
// DEC declined the gig, HID removed the chat from their list, BLK blocked ANA.
const [ANA, BEN, NORA, MUTE, LEFT, DEC, HID, BLK] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [BAND, GIG, QUOTE] = [100, 200, 201].map(id);
const [BANDCHAT, GIGCHAT, QUOTECHAT, DM] = [300, 301, 302, 303].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text DEFAULT 'member', is_active boolean DEFAULT true);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, created_by uuid, quote boolean DEFAULT false);
CREATE TABLE public.event_members (event_id uuid, user_id uuid, status text);
CREATE TABLE public.event_date_holds (event_id uuid, private_periods tstzmultirange, history_cutoff_at timestamptz);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, preferred_language text);
CREATE TABLE public.chats (id uuid PRIMARY KEY, type text, band_id uuid, event_id uuid, created_by uuid);
CREATE TABLE public.chat_participants (chat_id uuid, user_id uuid, joined_at timestamptz DEFAULT now(),
  last_read_at timestamptz, cleared_at timestamptz, last_delivered_at timestamptz, muted boolean DEFAULT false, UNIQUE (chat_id, user_id));
CREATE TABLE public.chat_participants_removed_175 (chat_id uuid, user_id uuid, row_data jsonb, removed_at timestamptz DEFAULT now());
CREATE TABLE public.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), chat_id uuid, sender_id uuid, content text, created_at timestamptz DEFAULT now(), deleted boolean DEFAULT false);
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, type text, title text, body text,
  data jsonb DEFAULT '{}', read boolean DEFAULT false, band_id uuid, action_url text, created_at timestamptz DEFAULT now());
CREATE UNIQUE INDEX ON public.notifications (user_id, ((data->>'message_id'))) WHERE type IN ('chat_message', 'chat_mention') AND data ? 'message_id';
CREATE TABLE public.chat_push_only_log (message_id uuid, user_id uuid, claimed_at timestamptz, pushed_at timestamptz, PRIMARY KEY (message_id, user_id));
CREATE TABLE public.user_blocks (blocker_id uuid, blocked_id uuid);
CREATE FUNCTION public.bw_is_band_member(b uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u AND coalesce(is_active, true)) $f$;
CREATE FUNCTION public.bw_is_band_admin(b uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = b AND user_id = u AND role = 'admin' AND coalesce(is_active, true)) $f$;
CREATE FUNCTION public.bw_is_event_participant(e uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT EXISTS (SELECT 1 FROM public.events v WHERE v.id = e AND (v.created_by = u OR public.bw_is_band_admin(v.band_id, u)
    OR EXISTS (SELECT 1 FROM public.event_members m WHERE m.event_id = e AND m.user_id = u))) $f$;
CREATE FUNCTION public.bw_event_quote_hidden(e uuid, u uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
  SELECT coalesce((SELECT v.quote AND NOT public.bw_is_band_admin(v.band_id, u) FROM public.events v WHERE v.id = e), false) $f$;
CREATE FUNCTION public.bw_chat_preview_in(c text, l text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$ SELECT c $f$;
CREATE FUNCTION public.bw_try_timestamptz(v text) RETURNS timestamptz LANGUAGE sql STABLE AS $f$ SELECT v::timestamptz $f$;
CREATE FUNCTION public.bw_chat_push_claim_free(c timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $f$ SELECT c IS NULL $f$;
`);
await db.exec(fnFrom('178_date_on_hold.sql', 'bw_chat_scope_ok'));
for (const n of ['bw_chat_scope_ok_for', 'bw_chat_recipient_ids', 'bw_trg_chat_participant_scope']) await db.exec(fnFrom('175_security_audit_access.sql', n));
for (const n of ['bw_chat_joinable_rule', 'bw_trg_chat_participant_joinable']) await db.exec(fnFrom('193_one_chat_per_gig.sql', n));
await db.exec(fnFrom('192_chat_notification_purge.sql', 'bw_write_chat_notices'));
for (const n of ['bw_chat_notice_sender', 'bw_trg_chat_notice_blocked', 'bw_icon_unread']) await db.exec(fnFrom('314_report_block_words.sql', n));
await db.exec(`
CREATE TRIGGER bw_chat_participant_scope BEFORE INSERT ON public.chat_participants FOR EACH ROW EXECUTE FUNCTION public.bw_trg_chat_participant_scope();
CREATE TRIGGER bw_chat_participant_joinable BEFORE INSERT ON public.chat_participants FOR EACH ROW EXECUTE FUNCTION public.bw_trg_chat_participant_joinable();
CREATE TRIGGER bw_notifications_00_blocked BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.bw_trg_chat_notice_blocked();

INSERT INTO profiles (id) VALUES ('${ANA}'), ('${BEN}'), ('${NORA}'), ('${MUTE}'), ('${LEFT}'), ('${DEC}'), ('${HID}'), ('${BLK}');
INSERT INTO band_members VALUES ('${BAND}', '${ANA}', 'admin', true), ('${BAND}', '${BEN}', 'member', true), ('${BAND}', '${NORA}', 'member', true),
  ('${BAND}', '${MUTE}', 'member', true), ('${BAND}', '${LEFT}', 'member', false), ('${BAND}', '${DEC}', 'member', true), ('${BAND}', '${HID}', 'member', true), ('${BAND}', '${BLK}', 'member', true);
INSERT INTO events VALUES ('${GIG}', '${BAND}', '${ANA}', false), ('${QUOTE}', '${BAND}', '${ANA}', true);
INSERT INTO event_members VALUES ('${GIG}', '${ANA}', 'confirmed'), ('${GIG}', '${NORA}', 'pending'), ('${GIG}', '${DEC}', 'Declined'), ('${GIG}', '${LEFT}', 'confirmed'),
  ('${QUOTE}', '${NORA}', 'pending');
INSERT INTO chats VALUES ('${BANDCHAT}', 'band', '${BAND}', NULL, '${ANA}'), ('${GIGCHAT}', 'event', '${BAND}', '${GIG}', '${ANA}'),
  ('${QUOTECHAT}', 'event', '${BAND}', '${QUOTE}', '${ANA}'), ('${DM}', 'direct', '${BAND}', NULL, '${ANA}');
INSERT INTO chat_participants (chat_id, user_id, joined_at, last_read_at, muted, cleared_at) VALUES
  ('${BANDCHAT}', '${ANA}', now() - interval '9 days', now(), false, NULL), ('${BANDCHAT}', '${BEN}', now() - interval '9 days', now() - interval '1 day', false, NULL),
  ('${BANDCHAT}', '${MUTE}', now() - interval '9 days', now() - interval '1 day', true, NULL),
  ('${BANDCHAT}', '${HID}', now() - interval '9 days', now() - interval '3 days', false, now() - interval '3 days'),
  ('${GIGCHAT}', '${ANA}', now() - interval '9 days', now(), false, NULL), ('${QUOTECHAT}', '${ANA}', now() - interval '9 days', now(), false, NULL),
  ('${DM}', '${ANA}', now() - interval '9 days', now(), false, NULL);
INSERT INTO user_blocks VALUES ('${BLK}', '${ANA}');
INSERT INTO messages (chat_id, sender_id, content, created_at) VALUES ('${BANDCHAT}', '${ANA}', 'Old news', now() - interval '2 days');
`);

const before = async () => (await db.query(`SELECT chat_id, user_id, joined_at, last_read_at, cleared_at, muted FROM chat_participants ORDER BY 1, 2`)).rows;
const rowsThen = JSON.stringify(await before());
const sql = MIG === '/dev/null' ? '' : readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(JSON.stringify(await before()) === rowsThen, 'applying it changes no row');

// ANA writes, as the app does, then send-push asks who to tell and writes their notices.
const say = async (chat, text) => {
  await db.exec(`SET request.jwt.claim.sub = '${ANA}'`);
  const m = (await db.query(`INSERT INTO messages (chat_id, sender_id, content) VALUES ('${chat}', '${ANA}', '${text}') RETURNING id`)).rows[0].id;
  await db.exec(`RESET request.jwt.claim.sub`);
  const to = (await db.query(`SELECT public.bw_chat_recipient_ids('${chat}', '${ANA}') r`)).rows[0].r;
  const notices = JSON.stringify(to.map((u) => ({ user_id: u, type: 'chat_message', title: 'Ana', data: { chat_id: chat } })));
  await db.query(`SELECT * FROM public.bw_write_chat_notices('${m}', $1::jsonb)`, [notices]);
  return { m, to: [...to].sort() };
};
const noticed = async (m) => (await db.query(`SELECT user_id FROM notifications WHERE data->>'message_id' = '${m}'`)).rows.map((r) => r.user_id).sort();
const icon = async (u, chat) => (await db.query(`SELECT public.bw_icon_unread('${u}', '${chat}') n`)).rows[0].n;
const row = async (u, chat) => (await db.query(`SELECT *, (joined_at > (SELECT created_at FROM messages WHERE content = 'Old news')) AS after_old FROM chat_participants WHERE chat_id = '${chat}' AND user_id = '${u}'`)).rows[0];

const band = await say(BANDCHAT, 'Rehearsal moved to 8');
ok(band.to.includes(NORA), 'a member who never opened the band chat is told');
ok((await noticed(band.m)).includes(NORA), 'and gets the inbox notice');
ok(band.to.includes(DEC), 'in the band chat, who declined a gig is still a member');
ok(!band.to.includes(LEFT), 'who is no longer in the band is not told');
ok(!band.to.includes(ANA), 'the writer is not told');
ok(band.to.includes(BEN) && band.to.includes(MUTE) && band.to.includes(HID), 'who had the chat is told as before');
ok(!(await noticed(band.m)).includes(BLK), 'who blocked the writer gets no notice');
ok((await icon(NORA, BANDCHAT)) === 1, 'the icon counts this message, not the older ones');
ok((await icon(BLK, BANDCHAT)) === 0, 'nothing on the icon from a blocked writer');
const nora = await row(NORA, BANDCHAT);
ok(!!nora && nora.after_old && nora.cleared_at === null, 'the older message is not counted as read by them, and stays in their history');
ok((await row(MUTE, BANDCHAT)).muted === true, 'muted stays muted');
ok((await row(HID, BANDCHAT)).cleared_at !== null, '"remove from my list" keeps its cut');
ok(!(await row(LEFT, BANDCHAT)), 'no row for who left');

const second = await say(BANDCHAT, 'Bring the PA');
ok((await icon(NORA, BANDCHAT)) === (second.to.includes(NORA) ? 2 : -1), 'the next message counts too');

const gig = await say(GIGCHAT, 'Load-in at six');
ok(gig.to.includes(NORA), 'on the lineup and never opened the gig chat: told');
ok(!gig.to.includes(DEC) && !(await row(DEC, GIGCHAT)), 'who declined is not');
ok(!gig.to.includes(LEFT), 'nor who left the band, still on the lineup');
ok(!gig.to.includes(BEN), 'a member who is not on the gig is not told');

const quote = await say(QUOTECHAT, 'Fee still open');
ok(!quote.to.includes(NORA) && !(await row(NORA, QUOTECHAT)), "a quote's chat stays with the admins");

const dm = await say(DM, 'Just you');
ok(dm.to.length === 0, 'a direct chat gets nobody new');

await db.exec(`CREATE FUNCTION public.boom() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN RAISE EXCEPTION 'boom'; END $f$;
  CREATE TRIGGER zz_boom BEFORE INSERT ON public.chat_participants FOR EACH ROW EXECUTE FUNCTION public.boom();
  DELETE FROM chat_participants WHERE user_id = '${NORA}'`);
await say(BANDCHAT, 'Still sent').then(() => ok(true, 'a problem adding people never stops the message'), (e) => ok(false, `message refused: ${e.message}`));

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
