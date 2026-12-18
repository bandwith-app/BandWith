// Local check of migration 256 (UX audit 12-15: open sign-up, E-19; join
// requests for an invite opened with another email, E-14), without Docker:
// PGlite with stand-ins for Supabase's auth schema and the band tables, and
// the live bw_beta_gate trigger (beta_capacity full).
//
// Failing first: pass /dev/null as the migration and the sign-up past the
// cap and every join-request check FAIL.
//
//   mkdir -p /tmp/pg256 && cd /tmp/pg256 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/join_requests.pglite.mjs . && node join_requests.pglite.mjs <repo>
//   node join_requests.pglite.mjs <repo> /dev/null    # before: FAILs expected
//
// Then 264 (its trigger band_invitations_join_requests_follow): a pending
// request ends with its invitation (accepted by the invited email: cancelled;
// expired: expired), the admins' cards are read, an approved request stays
// approved, and a request already decided is not touched. With /dev/null as a
// fourth argument 264's trigger is not loaded and those checks fail.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/256_join_requests_open_signup.sql`;
const F264 = process.argv[4] ?? `${REPO}/supabase/migrations/264_quotes_privacy_audit_1217.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ADMIN = id(1);      // runs Velvet Static
const ADMIN2 = id(2);     // a second admin
const MEMBER = id(3);     // a plain member
const JOINER = id(4);     // signed in as sam.relay@privaterelay.appleid.com, invited as sam@example.com
const OTHER = id(5);      // someone the link was forwarded to
const BAND = id(100);
const BAND2 = id(101);
const TOKEN = id(200);
const TOKEN_OLD = id(201);
const INV = id(300);
const INV_OLD = id(301);

await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO authenticated, anon;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, is_anonymous boolean DEFAULT false);
  CREATE TYPE public.user_role AS ENUM ('admin', 'member');
  CREATE TABLE public.bands (id uuid PRIMARY KEY, name text NOT NULL);
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, full_name text, instrument text, user_mode text,
    preferred_language text, notification_preferences jsonb);
  CREATE TABLE public.band_members (band_id uuid NOT NULL, user_id uuid NOT NULL, role public.user_role NOT NULL DEFAULT 'member',
    is_active boolean DEFAULT true, left_at timestamptz, instrument text, UNIQUE (band_id, user_id));
  CREATE TABLE public.band_invitations (id uuid PRIMARY KEY, band_id uuid NOT NULL, email text, role text, status text NOT NULL,
    invited_by uuid, created_at timestamptz DEFAULT now(), expires_at timestamptz, token uuid, accepted_at timestamptz, accepted_by uuid,
    reminder_sent_at timestamptz, expiry_notified_at timestamptz);
  CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, band_id uuid,
    type text NOT NULL, title text, body text, data jsonb, read boolean DEFAULT false, priority text, created_at timestamptz DEFAULT now());
  CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)) $$;
  CREATE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)) $$;
  CREATE FUNCTION public.bw_display_name(p uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT full_name FROM public.profiles WHERE id = p $$;
  CREATE FUNCTION public.bw_user_lang(p uuid) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN l IN ('en','it','es','fr','de','pt') THEN l ELSE 'en' END
      FROM (SELECT lower(left(btrim(coalesce((SELECT preferred_language FROM public.profiles WHERE id = p), '')), 2)) AS l) x $$;
  -- The band's own data, as the app reads it: members only.
  CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), band_id uuid NOT NULL, title text);
  ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
  CREATE POLICY events_read ON public.events FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id, auth.uid()));
  GRANT SELECT ON public.events, public.notifications TO authenticated;

  -- The live sign-up cap (122-era): full.
  CREATE TABLE public.beta_capacity (id boolean PRIMARY KEY DEFAULT true, total integer NOT NULL, reserved integer NOT NULL);
  INSERT INTO public.beta_capacity VALUES (true, 3, 1);
  CREATE FUNCTION public.bw_beta_taken() RETURNS integer LANGUAGE sql STABLE AS $$
    SELECT count(*)::int FROM auth.users WHERE NOT coalesce(is_anonymous, false) $$;
  CREATE FUNCTION public.bw_beta_is_invited(p text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.bw_beta_gate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
  DECLARE c public.beta_capacity; v_taken integer;
  BEGIN
    IF coalesce(NEW.is_anonymous, false) THEN RETURN NEW; END IF;
    SELECT * INTO c FROM public.beta_capacity WHERE id;
    IF NOT FOUND THEN RETURN NEW; END IF;
    v_taken := public.bw_beta_taken();
    IF v_taken < c.total - c.reserved THEN RETURN NEW; END IF;
    IF v_taken < c.total AND public.bw_beta_is_invited(NEW.email) THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'bw_beta_full' USING ERRCODE = 'P0001';
  END $f$;
  CREATE TRIGGER bw_beta_gate BEFORE INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.bw_beta_gate();

  INSERT INTO auth.users (id, email) VALUES ('${ADMIN}', 'ava@example.com'), ('${ADMIN2}', 'jonah@example.com');
`);

const sql = MIG === '/dev/null' ? '' : readFileSync(MIG, 'utf8');
await db.exec(sql);
await db.exec(sql).catch((e) => ok(false, `runs twice: ${e.message}`));
ok(true, 'the migration runs (twice)');

// ── E-19: sign-up past total − reserved now succeeds.
let signup = null;
try {
  await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${MEMBER}', 'lena@example.com'), ('${JOINER}', 'sam.relay@privaterelay.appleid.com'), ('${OTHER}', 'kai@example.com')`);
} catch (e) { signup = e.message; }
ok(signup === null, `three more sign-ups past the old cap of 3 − 1 go through (${signup ?? 'ok'})`);
ok((await db.query(`SELECT count(*)::int AS n FROM public.beta_capacity`)).rows[0].n === 1, 'the beta_capacity row is kept (the band nudge reads it)');
ok((await db.query(`SELECT to_regprocedure('public.bw_beta_gate()') IS NOT NULL AS f`)).rows[0].f, 'bw_beta_gate() itself is kept');

await db.exec(`
  INSERT INTO bands VALUES ('${BAND}', 'Velvet Static'), ('${BAND2}', 'Harbor Lights');
  INSERT INTO profiles (id, full_name, preferred_language) VALUES
    ('${ADMIN}', 'Ava R.', 'en'), ('${ADMIN2}', 'Jonah R.', 'it'), ('${MEMBER}', 'Lena P.', 'en'), ('${JOINER}', 'Sam O.', 'en'), ('${OTHER}', 'Kai M.', 'en');
  INSERT INTO band_members (band_id, user_id, role) VALUES
    ('${BAND}', '${ADMIN}', 'admin'), ('${BAND}', '${ADMIN2}', 'admin'), ('${BAND}', '${MEMBER}', 'member'), ('${BAND2}', '${OTHER}', 'admin');
  INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
    ('${INV}', '${BAND}', 'sam@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${TOKEN}'),
    ('${INV_OLD}', '${BAND}', 'old@example.com', 'member', 'pending', '${ADMIN}', now() - interval '1 day', '${TOKEN_OLD}');
  INSERT INTO events (band_id, title) VALUES ('${BAND}', 'Brooklyn Bowl');
`);

async function as(uid, q) {
  try {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid ?? ''}', false); SET ROLE authenticated;`);
    return { rows: (await db.query(q)).rows };
  } catch (e) {
    return { error: e.message };
  } finally {
    await db.exec('RESET ROLE;');
  }
}
const count = async (q) => (await db.query(q)).rows[0].n;

// ── A different email makes a request, not a membership.
let r = await as(JOINER, `SELECT public.bw_request_join_with_invite('${TOKEN}') AS j`);
ok(!r.error && r.rows[0].j.status === 'pending', `another email: a pending join request (${r.error ?? JSON.stringify(r.rows[0].j)})`);
const REQ = r.rows?.[0]?.j?.request_id;
ok(await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${JOINER}'`) === 0, 'no membership before an admin approves');
r = await as(JOINER, `SELECT count(*)::int AS n FROM events`);
ok(!r.error && r.rows[0].n === 0, `the forwarded link alone shows no band data (${r.error ?? r.rows[0].n} events)`);
r = await db.query(`SELECT user_id, title, body, data FROM notifications WHERE type = 'system' AND data->>'kind' = 'join_request' ORDER BY title`);
ok(r.rows.length === 2, `both admins get a card (${r.rows.length})`);
const en = r.rows.find((x) => x.user_id === ADMIN);
const it = r.rows.find((x) => x.user_id === ADMIN2);
ok(en?.title === 'Sam O. wants to join Velvet Static' && en?.body === 'With a different email (sam.relay@privaterelay.appleid.com). Approve or decline.',
  `the card names who and with which email (${en?.title} · ${en?.body})`);
ok(it?.title === 'Sam O. vuole entrare in Velvet Static', `in the admin's language (${it?.title})`);
ok(await count(`SELECT count(*)::int AS n FROM notifications WHERE user_id = '${MEMBER}'`) === 0, 'plain members get nothing');
ok(await count(`SELECT count(*)::int AS n FROM band_invitations WHERE id = '${INV}' AND status = 'pending'`) === 1, 'the invite stays open while waiting');

// One pending request per invite.
r = await as(JOINER, `SELECT public.bw_request_join_with_invite('${TOKEN}') AS j`);
ok(!r.error && r.rows[0].j.request_id === REQ, 'asking again returns the same request');
r = await as(OTHER, `SELECT public.bw_request_join_with_invite('${TOKEN}') AS j`);
ok(!!r.error && /join_request_exists/.test(r.error), `a second person on the same invite: refused (${r.error ?? 'allowed'})`);

// Who may see the request.
r = await as(MEMBER, `SELECT count(*)::int AS n FROM band_join_requests`);
ok(!r.error && r.rows[0].n === 0, `a plain member can't read it (${r.error ?? r.rows[0].n})`);
r = await as(OTHER, `SELECT count(*)::int AS n FROM band_join_requests`);
ok(!r.error && r.rows[0].n === 0, `another band's admin can't read it (${r.error ?? r.rows[0].n})`);
r = await as(ADMIN, `SELECT count(*)::int AS n FROM band_join_requests`);
ok(!r.error && r.rows[0].n === 1, 'the band admin reads it');
r = await as(JOINER, `SELECT status, invited_email, accepted_email FROM band_join_requests`);
ok(!r.error && r.rows[0]?.status === 'pending', 'the requester reads their own (Waiting for an admin to approve)');
r = await as(JOINER, `INSERT INTO band_join_requests (invitation_id, band_id, user_id, invited_email, accepted_email) VALUES ('${INV}', '${BAND}', '${JOINER}', 'x', 'y')`);
ok(!!r.error, 'nobody writes the table directly');

// ── Only that band's admins decide.
r = await as(MEMBER, `SELECT public.bw_decide_join_request('${REQ}', true) AS d`);
ok(!!r.error && /not_band_admin/.test(r.error), `a non-admin can't approve (${r.error ?? 'allowed'})`);
r = await as(JOINER, `SELECT public.bw_decide_join_request('${REQ}', true) AS d`);
ok(!!r.error && /not_band_admin/.test(r.error), `the requester can't approve themselves (${r.error ?? 'allowed'})`);
r = await as(OTHER, `SELECT public.bw_decide_join_request('${REQ}', true) AS d`);
ok(!!r.error && /not_band_admin/.test(r.error), `another band's admin can't approve (${r.error ?? 'allowed'})`);
ok(await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${JOINER}'`) === 0, 'still no membership');

r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ}', true) AS d`);
ok(!r.error && r.rows[0].d.status === 'approved', `the admin approves (${r.error ?? JSON.stringify(r.rows[0].d)})`);
ok(await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${JOINER}' AND band_id = '${BAND}' AND role = 'member' AND is_active`) === 1, 'now a member');
r = await db.query(`SELECT status, accepted_by FROM band_invitations WHERE id = '${INV}'`);
ok(r.rows[0].status === 'accepted' && r.rows[0].accepted_by === JOINER, 'the invite is bound to the requester');
r = await db.query(`SELECT status, invited_email, accepted_email, decided_by FROM band_join_requests WHERE id = '${REQ}'`);
ok(r.rows[0].status === 'approved' && r.rows[0].invited_email === 'sam@example.com' && r.rows[0].accepted_email === 'sam.relay@privaterelay.appleid.com' && r.rows[0].decided_by === ADMIN,
  `invited_email + accepted_email recorded (${JSON.stringify(r.rows[0])})`);
r = await as(JOINER, `SELECT count(*)::int AS n FROM events`);
ok(!r.error && r.rows[0].n === 1, 'after approval the band data shows');
ok(await count(`SELECT count(*)::int AS n FROM notifications WHERE user_id = '${JOINER}' AND data->>'kind' = 'join_request_approved' AND title = 'You''re in Velvet Static'`) === 1,
  'the requester is told');
ok(await count(`SELECT count(*)::int AS n FROM notifications WHERE data->>'kind' = 'join_request' AND NOT read`) === 0, "both admins' cards are done");

// ── Decline: polite, and the invite stays for the right email.
await db.exec(`INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
  ('${id(302)}', '${BAND}', 'kai.m@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(202)}')`);
r = await as(OTHER, `SELECT public.bw_request_join_with_invite('${id(202)}') AS j`);
const REQ2 = r.rows?.[0]?.j?.request_id;
r = await as(ADMIN2, `SELECT public.bw_decide_join_request('${REQ2}', false) AS d`);
ok(!r.error && r.rows[0].d.status === 'declined', `an admin declines (${r.error ?? JSON.stringify(r.rows[0].d)})`);
ok(await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${OTHER}' AND band_id = '${BAND}'`) === 0, 'declined: no membership');
ok(await count(`SELECT count(*)::int AS n FROM band_invitations WHERE id = '${id(302)}' AND status = 'pending'`) === 1, 'declined: the invite stays open for the right email');
r = await db.query(`SELECT title, body FROM notifications WHERE user_id = '${OTHER}' AND data->>'kind' = 'join_request_declined'`);
ok(r.rows[0]?.title === 'Request not approved' && /Ask an admin to invite the email you use/.test(r.rows[0]?.body ?? ''), `told politely (${r.rows[0]?.body})`);

// ── Expired token: refused.
r = await as(JOINER, `SELECT public.bw_request_join_with_invite('${TOKEN_OLD}') AS j`);
ok(!!r.error && /invite_expired/.test(r.error), `an expired token is refused (${r.error ?? 'allowed'})`);
ok(await count(`SELECT count(*)::int AS n FROM band_join_requests WHERE invitation_id = '${INV_OLD}'`) === 0, 'and makes no request');
// A request whose invite expires before the decision.
await db.exec(`INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
  ('${id(303)}', '${BAND}', 'kai.x@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(203)}')`);
r = await as(OTHER, `SELECT public.bw_request_join_with_invite('${id(203)}') AS j`);
const REQ3 = r.rows?.[0]?.j?.request_id;
await db.exec(`UPDATE band_invitations SET expires_at = now() - interval '1 minute' WHERE id = '${id(303)}'`);
r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ3}', true) AS d`);
ok(!!r.error && /invite_expired/.test(r.error), `the request expires with its invite (${r.error ?? 'allowed'})`);
ok(await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${OTHER}' AND band_id = '${BAND}'`) === 0, 'no membership from an expired request');

// ── The invited email itself: not a request (bw_accept_invitation, unchanged).
await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${id(6)}', 'mia@example.com');
  INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
  ('${id(304)}', '${BAND}', 'mia@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(204)}')`);
r = await as(id(6), `SELECT public.bw_request_join_with_invite('${id(204)}') AS j`);
ok(!!r.error && /invite_email_matches/.test(r.error), `same email: no request (${r.error ?? 'allowed'})`);

// ── B-13: a declined invite is "can't make it" in French and Portuguese too.
await db.exec(`UPDATE profiles SET preferred_language = 'fr' WHERE id = '${ADMIN}'; UPDATE profiles SET preferred_language = 'pt' WHERE id = '${ADMIN2}';`);
await db.exec(`INSERT INTO notifications (user_id, band_id, type, title, data) VALUES
  ('${ADMIN}', '${BAND}', 'member_dropped_out', 'Lena P. se désiste', '{"response":"declined","tag":"fr-declined"}'),
  ('${ADMIN2}', '${BAND}', 'member_dropped_out', 'Lena P. desistiu', '{"response":"declined","tag":"pt-declined"}'),
  ('${ADMIN}', '${BAND}', 'member_dropped_out', 'Lena P. se désiste', '{"tag":"fr-dropout"}'),
  ('${MEMBER}', '${BAND}', 'member_dropped_out', 'Lena P. se désiste', '{"response":"declined","tag":"en-reader"}')`);
const titles = Object.fromEntries((await db.query(`SELECT data->>'tag' AS tag, title FROM notifications WHERE data ? 'tag'`)).rows.map((x) => [x.tag, x.title]));
ok(titles['fr-declined'] === 'Lena P. ne pourra pas venir', `fr declined: calm (${titles['fr-declined']})`);
ok(titles['pt-declined'] === 'Lena P. não vai poder ir', `pt declined: calm (${titles['pt-declined']})`);
ok(titles['fr-dropout'] === 'Lena P. se désiste', `a real drop out keeps its title (${titles['fr-dropout']})`);
ok(titles['en-reader'] === 'Lena P. se désiste', `other languages untouched (${titles['en-reader']})`);

// ── 264: a pending request ends with its invitation (band-files round 2, item 4).
{
  const src = readFileSync(F264, 'utf8');
  // The sweep's emails (230): recorded, not sent.
  await db.exec(`CREATE TABLE IF NOT EXISTS public.test_emails (kind text, data jsonb);
    CREATE OR REPLACE FUNCTION public.bw_dispatch_email(p_kind text, p_data jsonb) RETURNS void LANGUAGE sql
      AS $$ INSERT INTO public.test_emails VALUES (p_kind, p_data) $$;`);
  const at = src.indexOf('-- 8. Join requests end with their invitation');
  if (at >= 0) {
    const part = src.slice(at, src.indexOf('-- end of 8.', at));
    await db.exec(part);
    await db.exec(part); // runs twice
  }
  const U7 = id(7);
  const U8 = id(8);
  await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${U7}', 'noa.relay@example.com'), ('${U8}', 'eli.relay@example.com');
    INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${U7}', 'Noa B.', 'en'), ('${U8}', 'Eli T.', 'en');
    INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
      ('${id(310)}', '${BAND}', 'noa@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(210)}'),
      ('${id(311)}', '${BAND}', 'eli@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(211)}'),
      ('${id(312)}', '${BAND}', 'noa.b@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(212)}')`);
  const status = async (req) => (await db.query(`SELECT status FROM band_join_requests WHERE id = $1`, [req])).rows[0]?.status;
  const openCards = (req) => count(`SELECT count(*)::int AS n FROM notifications WHERE data->>'kind' = 'join_request' AND data->>'request_id' = '${req}' AND NOT read`);

  // The invited email opens its own link (bw_accept_invitation): the other email's request ends.
  r = await as(U7, `SELECT public.bw_request_join_with_invite('${id(210)}') AS j`);
  const REQ_A = r.rows?.[0]?.j?.request_id;
  ok(!!REQ_A && (await openCards(REQ_A)) === 2, `264: a request, a card for each admin (${r.error ?? (await openCards(REQ_A))})`);
  await db.exec(`UPDATE band_invitations SET status = 'accepted', accepted_at = now() WHERE id = '${id(310)}'`);
  ok((await status(REQ_A)) === 'cancelled', `264: the invitation accepted by its own email cancels the request (${await status(REQ_A)})`);
  ok((await openCards(REQ_A)) === 0, `264: and the admins' cards are read (${await openCards(REQ_A)} open)`);
  r = await as(ADMIN, `SELECT count(*)::int AS n FROM band_join_requests WHERE status = 'pending' AND id = '${REQ_A}'`);
  ok(!r.error && r.rows[0].n === 0, '264: the admin no longer sees it waiting');

  // Approving still ends approved (the trigger runs inside the approval, before the request's own update).
  r = await as(U8, `SELECT public.bw_request_join_with_invite('${id(211)}') AS j`);
  const REQ_B = r.rows?.[0]?.j?.request_id;
  r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ_B}', true) AS d`);
  ok(!r.error && r.rows[0].d.status === 'approved' && (await status(REQ_B)) === 'approved',
    `264: an approved request stays approved (${r.error ?? (await status(REQ_B))})`);

  // An invitation that expires: its request expires.
  r = await as(U7, `SELECT public.bw_request_join_with_invite('${id(212)}') AS j`);
  const REQ_C = r.rows?.[0]?.j?.request_id;
  await db.exec(`UPDATE band_invitations SET status = 'expired' WHERE id = '${id(312)}'`);
  ok((await status(REQ_C)) === 'expired' && (await openCards(REQ_C)) === 0, `264: an expired invitation expires its request (${await status(REQ_C)})`);
  // A decided request is never touched again (another status change of its invitation).
  await db.exec(`UPDATE band_invitations SET status = 'pending' WHERE id = '${id(311)}'; UPDATE band_invitations SET status = 'revoked' WHERE id = '${id(311)}'`);
  ok((await status(REQ_B)) === 'approved', `264: a decided request keeps its answer (${await status(REQ_B)})`);
  r = await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_trg_join_requests_follow_invite()', 'EXECUTE') AS a`).catch(() => ({ rows: [{ a: null }] }));
  ok(r.rows[0].a === false, `264: the trigger function is nobody's to call (${r.rows[0].a})`);

  // Codex r3 #7: an invitation whose time ran out (still "pending"): deciding
  // ends the request for good (no raise that took the writes back).
  const U9 = id(9);
  await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${U9}', 'ari.relay@example.com');
    INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${U9}', 'Ari K.', 'en');
    INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
      ('${id(313)}', '${BAND}', 'ari@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(213)}'),
      ('${id(314)}', '${BAND}', 'ari.k@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(214)}'),
      ('${id(315)}', '${BAND}', 'ari.b@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(215)}')`);
  r = await as(U9, `SELECT public.bw_request_join_with_invite('${id(213)}') AS j`);
  const REQ_D = r.rows?.[0]?.j?.request_id;
  await db.exec(`UPDATE band_invitations SET expires_at = now() - interval '1 minute' WHERE id = '${id(313)}'`);
  r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ_D}', true) AS d`);
  const invD = (await db.query(`SELECT status FROM band_invitations WHERE id = '${id(313)}'`)).rows[0].status;
  ok(!r.error && r.rows[0].d.status === 'expired' && (await status(REQ_D)) === 'expired' && invD === 'pending' && (await openCards(REQ_D)) === 0,
    // Loop r3 #9: the invitation itself is left to the sweep (its renewal for the invitee).
    `264 r3 (#7): a decision on a run-out invitation ends the request for good, the invitation left to the sweep (${r.error ?? JSON.stringify(r.rows[0].d)}; request ${await status(REQ_D)}, invite ${invD}, ${await openCards(REQ_D)} cards open)`);
  ok(await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${U9}'`) === 0, '264 r3 (#7): and no membership');

  // r3 #7: the invitation renewed (the 7-day renewal, a resend): its request follows and can be approved.
  r = await as(U9, `SELECT public.bw_request_join_with_invite('${id(214)}') AS j`);
  const REQ_E = r.rows?.[0]?.j?.request_id;
  await db.exec(`UPDATE band_join_requests SET expires_at = now() - interval '1 minute' WHERE id = '${REQ_E}';
    UPDATE band_invitations SET expires_at = now() + interval '7 days' WHERE id = '${id(314)}'`);
  const expE = (await db.query(`SELECT expires_at > now() AS live FROM band_join_requests WHERE id = '${REQ_E}'`)).rows[0].live;
  r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ_E}', true) AS d`);
  ok(expE && !r.error && r.rows[0].d.status === 'approved' && (await status(REQ_E)) === 'approved',
    `264 r3 (#7): a renewed invitation renews its request, approved (${r.error ?? JSON.stringify(r.rows[0].d)})`);

  // r3 #8: the admin cancels the invitation (bw_cancel_invitation deletes it): the cards are done.
  r = await as(OTHER, `SELECT public.bw_request_join_with_invite('${id(215)}') AS j`);
  const REQ_F = r.rows?.[0]?.j?.request_id;
  ok(!!REQ_F && (await openCards(REQ_F)) === 2, `264 r3 (#8): a request, two cards (${r.error ?? (await openCards(REQ_F))})`);
  await db.exec(`DELETE FROM band_invitations WHERE id = '${id(315)}'`);
  ok((await openCards(REQ_F)) === 0 && (await count(`SELECT count(*)::int AS n FROM band_join_requests WHERE id = '${REQ_F}'`)) === 0,
    `264 r3 (#8): a deleted invitation leaves no unread card (${await openCards(REQ_F)} open)`);

  // r3 #9: a request ended meanwhile answers its status (the app tells the admin, no "joined").
  r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ_A}', true) AS d`);
  ok(!r.error && r.rows[0].d.status === 'cancelled', `264 r3 (#9): approving a cancelled request answers "cancelled" (${r.error ?? JSON.stringify(r.rows[0].d)})`);

  // r3 #10: the decision locks the invitation before the request, as an invitation's own end (trigger) does.
  const def = (await db.query(`SELECT pg_get_functiondef('public.bw_decide_join_request(uuid, boolean)'::regprocedure) AS d`)).rows[0].d;
  const inv = def.indexOf('FROM band_invitations bi WHERE bi.id = v_inv_id FOR UPDATE');
  const req = def.indexOf('FROM band_join_requests r WHERE r.id = p_request_id FOR UPDATE');
  ok(inv > 0 && req > inv, `264 r3 (#10): invitation, then request (${inv}, ${req})`);

  // Codex r4: an invitation sent again or with another role is a new one; the
  // sweep's renewal is the same one; its last word ("expired" told) ends it.
  const U10 = id(10);
  await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${U10}', 'noor.relay@example.com'), ('${id(11)}', 'noor.h@example.com'),
      ('${id(12)}', 'noor.i@example.com'), ('${id(13)}', 'noor.j@example.com');
    INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${U10}', 'Noor A.', 'en'), ('${id(11)}', 'Noor H.', 'en'),
      ('${id(12)}', 'Noor I.', 'en'), ('${id(13)}', 'Noor J.', 'en');
    INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
      ('${id(316)}', '${BAND}', 'noor@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(216)}'),
      ('${id(317)}', '${BAND}', 'noor.b@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(217)}'),
      ('${id(318)}', '${BAND}', 'noor.c@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(218)}'),
      ('${id(319)}', '${BAND}', 'noor.d@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(219)}')`);
  const ask = async (token, who = U10) => (await as(who, `SELECT public.bw_request_join_with_invite('${token}') AS j`)).rows?.[0]?.j?.request_id;

  // r4 #2: run out, then sent again to the invited email as admin (invite-member's upsert).
  const REQ_G = await ask(id(216));
  await db.exec(`UPDATE band_invitations SET expires_at = now() - interval '1 hour' WHERE id = '${id(316)}';
    UPDATE band_invitations SET role = 'admin', status = 'pending', expires_at = now() + interval '7 days',
      reminder_sent_at = NULL, expiry_notified_at = NULL WHERE id = '${id(316)}'`);
  r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ_G}', true) AS d`);
  ok(!!REQ_G && (await status(REQ_G)) === 'cancelled' && (await openCards(REQ_G)) === 0 && !r.error && r.rows[0].d.status === 'cancelled'
     && (await count(`SELECT count(*)::int AS n FROM band_members WHERE user_id = '${U10}'`)) === 0,
    `264 r4 (#2): an invitation sent again as admin ends the old request, never approved into the new role (${await status(REQ_G)}, ${r.error ?? JSON.stringify(r.rows[0].d)})`);

  // r4 #2: the role changed on a running invitation.
  const REQ_H = await ask(id(217), id(11));
  await db.exec(`UPDATE band_invitations SET role = 'admin' WHERE id = '${id(317)}'`);
  ok(!!REQ_H && (await status(REQ_H)) === 'cancelled' && (await openCards(REQ_H)) === 0, `264 r4 (#2): another role ends the request (${await status(REQ_H)})`);

  // The sweep's one renewal (230: reminder_sent_at set, a week more): the request waits as long.
  const REQ_I = await ask(id(218), id(12));
  await db.exec(`UPDATE band_invitations SET expires_at = now() - interval '1 hour' WHERE id = '${id(318)}';
    UPDATE band_join_requests SET expires_at = now() - interval '1 hour' WHERE id = '${REQ_I}';
    UPDATE band_invitations SET reminder_sent_at = now(), expires_at = now() + interval '7 days' WHERE id = '${id(318)}'`);
  const liveI = (await db.query(`SELECT status, expires_at > now() AS live FROM band_join_requests WHERE id = '${REQ_I}'`)).rows[0];
  ok(liveI.status === 'pending' && liveI.live, `264 r4: the sweep's renewal keeps the request, a week more (${JSON.stringify(liveI)})`);

  // r4 #6: run out and told (230's last pass sets expiry_notified_at, status stays pending).
  const REQ_J = await ask(id(219), id(13));
  await db.exec(`UPDATE band_invitations SET expires_at = now() - interval '1 hour' WHERE id = '${id(319)}';
    UPDATE band_invitations SET expiry_notified_at = now() WHERE id = '${id(319)}'`);
  ok(!!REQ_J && (await status(REQ_J)) === 'expired' && (await openCards(REQ_J)) === 0,
    `264 r4 (#6): the sweep's "expired" ends the request and its cards (${await status(REQ_J)}, ${await openCards(REQ_J)} open)`);

  // Loop r3: the real sweep (264's re-created 230 one).
  const SWEEP = (await db.query(`SELECT to_regprocedure('public.bw_email_invite_sweep()') IS NOT NULL AS has`)).rows[0].has;
  const U14 = id(14);
  const U15 = id(15);
  await db.exec(`INSERT INTO auth.users (id, email) VALUES ('${U14}', 'ana.k@example.com'), ('${U15}', 'ana.m@example.com');
    INSERT INTO profiles (id, full_name, preferred_language) VALUES ('${U14}', 'Ana K.', 'en'), ('${U15}', 'Ana M.', 'en');
    INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES
      ('${id(320)}', '${BAND}', 'ana@example.com', 'member', 'pending', NULL, now() + interval '7 days', '${id(220)}'),
      ('${id(321)}', '${BAND}', 'ana.b@example.com', 'member', 'pending', '${ADMIN}', now() + interval '7 days', '${id(221)}')`);

  // #8: an invitation no one sent by hand (no inviter), past its renewal: its request ends with the sweep.
  const REQ_K = await ask(id(220), U14);
  await db.exec(`UPDATE band_invitations SET reminder_sent_at = now() - interval '8 days', expires_at = now() - interval '1 hour' WHERE id = '${id(320)}'`);
  if (SWEEP) await db.exec(`SELECT public.bw_email_invite_sweep()`);
  ok(SWEEP && !!REQ_K && (await status(REQ_K)) === 'expired' && (await openCards(REQ_K)) === 0,
    `264 loop r3 (#8): no inviter: the sweep still ends the run-out request (${SWEEP ? await status(REQ_K) : 'no sweep'}, ${await openCards(REQ_K)} open)`);

  // #9: a decision on a run-out invitation before the sweep: the request ends, the invitation still gets its renewal.
  const REQ_L = await ask(id(221), U15);
  await db.exec(`UPDATE band_invitations SET expires_at = now() - interval '1 hour' WHERE id = '${id(321)}'`);
  r = await as(ADMIN, `SELECT public.bw_decide_join_request('${REQ_L}', true) AS d`);
  if (SWEEP) await db.exec(`SELECT public.bw_email_invite_sweep()`);
  const invL = (await db.query(`SELECT status, expires_at > now() AS live, reminder_sent_at IS NOT NULL AS reminded FROM band_invitations WHERE id = '${id(321)}'`)).rows[0];
  const mailed = await count(`SELECT count(*)::int AS n FROM test_emails WHERE kind = 'onboarding_reminder' AND data ->> 'invitationId' = '${id(321)}'`);
  ok(!r.error && r.rows[0].d.status === 'expired' && (await status(REQ_L)) === 'expired' && (await openCards(REQ_L)) === 0,
    `264 loop r3 (#9): the decision ends the request (${r.error ?? JSON.stringify(r.rows[0].d)})`);
  ok(invL.status === 'pending' && invL.live && invL.reminded && mailed === 1,
    `264 loop r3 (#9): the invitation is renewed for its invitee (${JSON.stringify(invL)}, ${mailed} reminder)`);
}

// ── Grants: the app calls the two functions, anon none; helpers are nobody's.
r = await db.query(`SELECT has_function_privilege('authenticated', 'public.bw_request_join_with_invite(uuid)', 'EXECUTE') AS a,
                           has_function_privilege('anon', 'public.bw_request_join_with_invite(uuid)', 'EXECUTE') AS b,
                           has_function_privilege('anon', 'public.bw_decide_join_request(uuid, boolean)', 'EXECUTE') AS c,
                           has_function_privilege('authenticated', 'public.bw_join_request_notify(uuid, uuid, text, text, text, jsonb)', 'EXECUTE') AS d,
                           has_table_privilege('anon', 'public.band_join_requests', 'SELECT') AS e`);
const g = r.rows[0];
ok(g.a && !g.b && !g.c && !g.d && !g.e, `grants: ${JSON.stringify(g)}`);

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
