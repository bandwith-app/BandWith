// Local check of migration 295 (12-20 #139): an email that did not go out
// takes back its send. The send sheet records the send first (242, F11), then
// the email goes; when it fails, bw_quote_link_send_failed takes that send
// back: a first send leaves the quote and its link in draft (and not counted
// as a client event of the month), a reminder only loses its history line.
// Only the caller's own email send of that version, still the link's newest
// event, in the last 10 minutes. 161, 217 and 242 are loaded from their
// files, tables as 242's suite.
// Failing first: with /dev/null for 295 every 295 check fails.
//
//   mkdir -p /tmp/pg295 && cd /tmp/pg295 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/quote_email_send_failed.pglite.mjs . && node quote_email_send_failed.pglite.mjs <repo>
//   node quote_email_send_failed.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const M295 = process.argv[3] ?? `${REPO}/supabase/migrations/295_quote_email_send_failed.sql`;
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const BAND = id(1), ADMIN = id(2), ADMIN2 = id(3);
const GIG_A = id(10), GIG_B = id(11), GIG_C = id(12);
const Q_A = id(20), Q_B = id(21), Q_C = id(22);

const m161 = readFileSync(`${REPO}/supabase/migrations/161_plan_guards.sql`, 'utf8');
const m217 = readFileSync(`${REPO}/supabase/migrations/217_plans_client_events_month.sql`, 'utf8');
const m242 = readFileSync(`${REPO}/supabase/migrations/242_plans_client_events_hold.sql`, 'utf8');
const storageFn = m161.match(/CREATE OR REPLACE FUNCTION public\.bw_plan_storage_bytes[\s\S]*?\$function\$;\n/)[0];

const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' $$;
CREATE TABLE storage.objects (bucket_id text, name text, metadata jsonb, archived_at timestamptz, is_delete_marker boolean);

CREATE TABLE public.platform_switches (key text PRIMARY KEY, enabled boolean);
CREATE TABLE public.plan_limits (plan text, key text, value integer, PRIMARY KEY (plan, key));
CREATE FUNCTION public.bw_band_effective_plan(p uuid, at timestamptz DEFAULT now()) RETURNS text LANGUAGE sql AS $$ SELECT 'free' $$;
CREATE FUNCTION public.bw_plan_month_start(p uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT date_trunc('month', now()) $$;
CREATE TABLE public.bands (id uuid PRIMARY KEY);
CREATE TABLE public.band_members (band_id uuid, user_id uuid, role text, is_active boolean DEFAULT true);
CREATE FUNCTION public.bw_is_band_admin(p_band uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM public.band_members WHERE band_id = p_band AND user_id = p_user AND role = 'admin') $$;
CREATE TABLE public.band_deputies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid);
CREATE TABLE public.task_templates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, is_default boolean);
CREATE TABLE public.inventory (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, owner_id uuid);
CREATE TABLE public.events (id uuid PRIMARY KEY, band_id uuid, quote_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.quotes (id uuid PRIMARY KEY, band_id uuid, event_id uuid, status text DEFAULT 'draft', sent_at timestamptz,
  updated_at timestamptz, client_email text, client_name text);
CREATE TABLE public.quote_links (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid, band_id uuid, token text,
  snapshot jsonb DEFAULT '{}', version int DEFAULT 1, version_at timestamptz, status text DEFAULT 'draft', sent_at timestamptz,
  updated_at timestamptz, revoked_at timestamptz, recipient_changed_at timestamptz, recipient_email text, recipient_name text, last_emailed_at timestamptz);
CREATE TABLE public.quote_link_retired (link_id uuid, quote_id uuid, band_id uuid, token text, status text, sent_at timestamptz,
  reason text, retired_at timestamptz DEFAULT now());
CREATE TABLE public.quote_activity (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid, band_id uuid, kind text,
  body text, channel text, version int, actor_id uuid, link_id uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.contracts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid, event_id uuid, type text, sent_at timestamptz);
-- 183's: the quote's band, for an admin of it only.
CREATE FUNCTION public.bw_quote_admin_band(p uuid) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid;
BEGIN
  SELECT band_id INTO v FROM public.quotes WHERE id = p;
  IF v IS NULL OR NOT public.bw_is_band_admin(v, auth.uid()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN v;
END $$;
CREATE FUNCTION public.bw_quote_link_current(p public.quote_links) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.bw_quote_update_app_message() RETURNS text LANGUAGE sql AS $$ SELECT 'update' $$;
${storageFn}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_plan_guard\([\s\S]*?\$function\$;\n/)[0]}
${m161.match(/CREATE OR REPLACE FUNCTION public\.bw_trg_plan_contracts[\s\S]*?\$function\$;\n/)[0]}
CREATE TRIGGER bw_plan_contracts BEFORE INSERT OR UPDATE OF sent_at ON public.contracts FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_contracts();
CREATE FUNCTION public.bw_plan_count(p_band_id uuid, p_key text) RETURNS bigint LANGUAGE sql AS $$ SELECT 0::bigint $$;
GRANT USAGE ON SCHEMA public, auth, storage TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
`);
await db.exec(m217);
await db.exec(m242);
await db.exec(`
INSERT INTO public.bands VALUES ('${BAND}');
INSERT INTO public.band_members VALUES ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${ADMIN2}', 'admin');
INSERT INTO public.events (id, band_id) VALUES ('${GIG_A}', '${BAND}'), ('${GIG_B}', '${BAND}'), ('${GIG_C}', '${BAND}');
INSERT INTO public.quotes (id, band_id, event_id) VALUES ('${Q_A}', '${BAND}', '${GIG_A}'), ('${Q_B}', '${BAND}', '${GIG_B}'), ('${Q_C}', '${BAND}', '${GIG_C}');
INSERT INTO public.quote_links (quote_id, band_id, token) SELECT id, band_id, 'tok-' || id FROM public.quotes;
INSERT INTO public.platform_switches VALUES ('plans_enforced', true);
INSERT INTO public.plan_limits VALUES ('free', 'client_events_month', 5);
`);

let applied = true;
try { await db.exec(readFileSync(M295, 'utf8')); } catch (e) { applied = false; console.log('migration error:', e.message); }
ok(applied, '295 applies');

const as = (u) => `SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"${u}","role":"authenticated"}', true);`;
/** One call in its own transaction, as the app makes it: its result, or the error. */
const call = async (sql, u = ADMIN) => {
  try {
    await db.exec(`BEGIN; ${as(u)}`);
    const r = await db.query(sql);
    await db.exec('COMMIT');
    return { value: r.rows[0] ? Object.values(r.rows[0])[0] : null };
  } catch (e) {
    await db.exec('ROLLBACK').catch(() => {});
    return { error: e.message };
  }
};
const send = (q, kind = 'sent', channel = 'email', u = ADMIN) =>
  call(`SELECT public.bw_quote_link_mark_sent('${q}', '${kind}', '${channel}', 'tok-${q}', 1)`, u);
const failed = (q, version = 1, u = ADMIN) => call(`SELECT public.bw_quote_link_send_failed('${q}', ${version}) AS undone`, u);
const state = async (q) =>
  (await db.query(`SELECT q.status AS quote, q.sent_at AS quote_sent, l.status AS link, l.sent_at AS link_sent,
      (SELECT string_agg(a.kind, ',' ORDER BY a.created_at) FROM public.quote_activity a WHERE a.quote_id = q.id) AS history
     FROM public.quotes q JOIN public.quote_links l ON l.quote_id = q.id WHERE q.id = '${q}'`)).rows[0];
const counted = async () => Number((await db.query(`SELECT count(*) AS n FROM public.bw_client_sends('${BAND}')`)).rows[0].n);

// A first send by email that did not go out: back to draft, not counted.
ok(!(await send(Q_A)).error, 'quote A: the email send is recorded first (242)');
let a = await state(Q_A);
ok(a.quote === 'sent' && a.link === 'sent' && a.history === 'sent', 'quote A reads Sent before the email');
ok((await counted()) === 1, 'it counts as a client event');
ok((await failed(Q_A, 2)).value === false, 'another version: nothing is taken back');
ok((await failed(Q_A, 1, ADMIN2)).value === false, 'another admin’s call: nothing is taken back (not their send)');
const r = await failed(Q_A);
ok(r.value === true, `the failed email takes its send back (${r.error ?? r.value})`);
a = await state(Q_A);
ok(a.quote === 'draft' && a.quote_sent === null, 'quote A is a draft again');
ok(a.link === 'draft' && a.link_sent === null, 'its link is a draft again');
ok(a.history === null, 'its history has no "Sent via Email"');
ok((await counted()) === 0, 'it is not a client event of the month');
ok((await failed(Q_A)).value === false, 'twice: nothing left to take back');

// A reminder that did not go out: only its line goes.
ok(!(await send(Q_A)).error && !(await call(`UPDATE public.quote_activity SET created_at = created_at - interval '1 minute'`)).error, 'quote A is sent again (email)');
ok(!(await send(Q_A, 'reminded')).error, 'a reminder by email is recorded');
ok((await failed(Q_A)).value === true, 'the failed reminder is taken back');
a = await state(Q_A);
ok(a.quote === 'sent' && a.link === 'sent' && a.history === 'sent', 'the quote stays sent, only the reminder line goes');

// Only the newest event, only email, only within 10 minutes.
ok(!(await send(Q_B, 'sent', 'whatsapp')).error, 'quote B goes by WhatsApp');
ok((await failed(Q_B)).value === false, 'a WhatsApp send is never taken back');
await db.exec(`UPDATE public.quote_activity SET created_at = created_at - interval '1 minute' WHERE quote_id = '${Q_B}'`);
ok(!(await send(Q_B, 'reminded')).error, 'quote B: a reminder by email');
await db.exec(`INSERT INTO public.quote_activity (quote_id, band_id, kind, version, link_id)
  SELECT '${Q_B}', '${BAND}', 'viewed', 1, id FROM public.quote_links WHERE quote_id = '${Q_B}'`);
ok((await failed(Q_B)).value === false, 'the client opened the page since: nothing is taken back');
await db.exec(`DELETE FROM public.quote_activity WHERE quote_id = '${Q_B}' AND kind = 'viewed'`);
await db.exec(`UPDATE public.quote_activity SET created_at = created_at - interval '11 minutes' WHERE quote_id = '${Q_B}'`);
ok((await failed(Q_B)).value === false, 'older than 10 minutes: nothing is taken back');

// A quote already sent another way (its PDF) keeps its status; its link goes back to draft.
await db.exec(`UPDATE public.quotes SET status = 'sent', sent_at = now() - interval '2 days' WHERE id = '${Q_C}'`);
ok(!(await send(Q_C)).error, 'quote C (PDF shared two days ago): its link goes by email');
ok((await failed(Q_C)).value === true, 'the failed email takes the link’s send back');
const c = await state(Q_C);
ok(c.link === 'draft' && c.link_sent === null, 'quote C’s link is a draft again');
ok(c.quote === 'sent' && c.quote_sent !== null, 'quote C stays sent (its PDF went two days ago)');

// Review L6: an event at the very moment of the send counts as after it
// (ids are random: never an order). Here one whose id sorts first.
ok(!(await send(Q_C)).error, 'quote C goes by email again');
await db.exec(`INSERT INTO public.quote_activity (id, quote_id, band_id, kind, version, link_id, created_at)
  SELECT '${id(0)}', '${Q_C}', '${BAND}', 'viewed', 1, l.id, a.created_at
    FROM public.quote_links l JOIN public.quote_activity a ON a.link_id = l.id AND a.kind = 'sent'
   WHERE l.quote_id = '${Q_C}'`);
ok((await failed(Q_C)).value === false, 'an event at the same moment as the send: nothing is taken back');
await db.exec(`DELETE FROM public.quote_activity WHERE id = '${id(0)}'`);
ok((await failed(Q_C)).value === true, 'without it, the send is taken back');

// Review 2, M-A: an email that went out (send-email kept its last_emailed_at
// stamp, set after the send was recorded) is never taken back, whoever calls.
const Q_D = id(23);
await db.exec(`INSERT INTO public.events (id, band_id) VALUES ('${id(13)}', '${BAND}');
  INSERT INTO public.quotes (id, band_id, event_id) VALUES ('${Q_D}', '${BAND}', '${id(13)}');
  INSERT INTO public.quote_links (quote_id, band_id, token) VALUES ('${Q_D}', '${BAND}', 'tok-${Q_D}')`);
const countedBefore = await counted();
ok(!(await send(Q_D)).error, 'quote D: the email send is recorded');
await db.exec(`UPDATE public.quote_links SET last_emailed_at = clock_timestamp() + interval '1 second' WHERE quote_id = '${Q_D}'`);
ok((await failed(Q_D)).value === false, 'M-A: the email went out (stamp kept): the caller can’t take the send back');
let d = await state(Q_D);
ok(d.quote === 'sent' && d.link === 'sent' && d.history === 'sent', 'M-A: the delivered send is still recorded');
ok((await counted()) === countedBefore + 1, 'M-A: it still counts as a client event (the limit is not dodged)');
// Review 3/4, L4: a second device of the same user sends again (a second row),
// takes the email slot and releases it: the stamp is back to the first email's.
// The first send and its email are aged a minute, as a second device comes later.
await db.exec(`UPDATE public.quote_activity SET created_at = created_at - interval '1 minute' WHERE quote_id = '${Q_D}';
  UPDATE public.quote_links SET sent_at = sent_at - interval '1 minute', last_emailed_at = last_emailed_at - interval '1 minute' WHERE quote_id = '${Q_D}';
  UPDATE public.quotes SET sent_at = sent_at - interval '1 minute' WHERE id = '${Q_D}'`);
const firstStamp = (await db.query(`SELECT last_emailed_at::text AS s FROM public.quote_links WHERE quote_id = '${Q_D}'`)).rows[0].s;
ok(!(await send(Q_D)).error, 'L4: the second device records its own send');
ok((await state(Q_D)).history === 'sent,resent', 'L4: a second row, a resend');
await db.exec(`UPDATE public.quote_links SET last_emailed_at = clock_timestamp() + interval '1 second' WHERE quote_id = '${Q_D}'`);
await db.exec(`UPDATE public.quote_links SET last_emailed_at = '${firstStamp}' WHERE quote_id = '${Q_D}'`);
ok((await failed(Q_D)).value === true, 'L4: the second send did not go out: it is taken back (its own outcome)');
ok((await failed(Q_D)).value === false, 'L4: the first, delivered send can’t be taken back');
// Review 3, L1: the edge function's clock a little behind the database's (2 s before the send's moment): still delivered.
await db.exec(`UPDATE public.quote_links SET last_emailed_at = (SELECT created_at FROM public.quote_activity WHERE quote_id = '${Q_D}' ORDER BY created_at DESC LIMIT 1) - interval '2 seconds' WHERE quote_id = '${Q_D}'`);
ok((await failed(Q_D)).value === false, 'L1: a stamp 2 s before the send (clock skew) still means delivered');
// send-email put the stamp back (nothing was sent): the previous stamp is older than the send.
await db.exec(`UPDATE public.quote_links SET last_emailed_at = clock_timestamp() - interval '1 hour' WHERE quote_id = '${Q_D}'`);
ok((await failed(Q_D)).value === true, 'M-A: stamp put back (nothing sent): the send is taken back');
d = await state(Q_D);
ok(d.link === 'draft' && d.history === null, 'M-A: back to draft, no history line');

// Who may call it.
const priv = await db.query(`SELECT has_function_privilege('anon', 'public.bw_quote_link_send_failed(uuid, int)', 'EXECUTE') AS anon,
  has_function_privilege('authenticated', 'public.bw_quote_link_send_failed(uuid, int)', 'EXECUTE') AS auth`).then((x) => x.rows[0], () => ({ anon: true, auth: false }));
ok(priv.anon === false && priv.auth === true, 'signed-in users only (anon can’t)');
ok(/Not allowed/.test((await failed(Q_A, 1, id(99))).error ?? ''), 'someone who is not an admin of the band is refused');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
