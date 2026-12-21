// Migration 293 (Dec 20 feedback, block 5 H3): invites and roles say what
// happened.
//
//   202 / 291  A declined invite (in the app, or from its link) tells the admin
//              who sent it, in the inbox, no push; their band's admins when
//              that admin has stepped down.
//   218 / 290  Member -> admin and back tells the person (inbox + push), not a
//              change made to oneself, not the hand-over (254 tells it).
//   218        Removed from a band: the person's line comes as a push too.
//   220        Name and instrument typed for an invite are read with its token
//              and land on the band row / profile when the invite is accepted.
//
// PGlite with the real decline functions (044, 106), the real accept (113)
// and stand-ins for auth, vault and net (pushes are logged). Failing first:
// with /dev/null as the migration every check below FAILs.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node invites_roles_told.pglite.mjs <repo> <293 file>
//   node invites_roles_told.pglite.mjs <repo> /dev/null    # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/293_invites_roles_told.sql`;
const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [LEO, OLGA, MARTA, EMMA, JONAH, NEWBIE, BAND, BAND2] = [1, 2, 3, 4, 5, 6, 100, 101].map(id);
const [KIM, ZOE, MAX] = [7, 8, 9].map(id);
const fnFrom = (file, name) => {
  const sql = readFileSync(`${REPO}/supabase/migrations/${file}`, 'utf8');
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  const tag = sql.slice(start).match(/AS (\$[a-z]*\$)/)[1];
  const end = sql.indexOf(`${tag};`, sql.indexOf(`AS ${tag}`, start)) + tag.length + 1;
  if (start < 0 || end < tag.length + 1) throw new Error(`${name} not found in ${file}`);
  return sql.slice(start, end);
};
const as = async (uid, sql) => {
  await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid ?? ''}', false)`);
  try {
    return { rows: (await db.query(sql)).rows };
  } catch (e) {
    return { error: e.message };
  }
};

await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO authenticated, anon;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE TYPE public.user_role AS ENUM ('admin', 'member');
  CREATE TABLE public.bands (id uuid PRIMARY KEY, name text NOT NULL);
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, email text, full_name text, instrument text, user_mode text,
    preferred_language text, notification_preferences jsonb);
  CREATE TABLE public.band_members (band_id uuid NOT NULL, user_id uuid NOT NULL, role public.user_role NOT NULL DEFAULT 'member',
    is_active boolean DEFAULT true, left_at timestamptz, instrument text, UNIQUE (band_id, user_id));
  CREATE TABLE public.band_invitations (id uuid PRIMARY KEY, band_id uuid NOT NULL, email text, role text, status text NOT NULL,
    invited_by uuid, created_at timestamptz DEFAULT now(), expires_at timestamptz, token uuid, accepted_at timestamptz, accepted_by uuid);
  CREATE TABLE public.band_join_requests (id uuid PRIMARY KEY);
  CREATE TABLE public.band_admin_handover_marks (txid bigint NOT NULL, band_id uuid NOT NULL, user_id uuid NOT NULL);
  CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, band_id uuid,
    type text NOT NULL, title text, body text, data jsonb, read boolean DEFAULT false, priority text, created_at timestamptz DEFAULT now());
  CREATE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid()) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT EXISTS (SELECT 1 FROM band_members WHERE band_id = p_band_id AND user_id = p_user_id AND role = 'admin' AND COALESCE(is_active, true)) $$;
  -- Pushes: the dispatch secret and net.http_post, logged.
  CREATE SCHEMA vault; CREATE TABLE vault.decrypted_secrets (name text, decrypted_secret text);
  INSERT INTO vault.decrypted_secrets VALUES ('bw_project_url', 'https://x.supabase.co'), ('bw_push_dispatch_secret', 's3cret');
  CREATE SCHEMA net; CREATE TABLE net.log (url text, body jsonb);
  CREATE FUNCTION net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) RETURNS bigint LANGUAGE sql
    AS $$ INSERT INTO net.log VALUES (url, body); SELECT 1::bigint $$;
  -- The removed person's line, as 180's member trigger writes it.
  INSERT INTO public.bands VALUES ('${BAND}', 'Velvet Static'), ('${BAND2}', 'Hudson Street Band');
  INSERT INTO auth.users VALUES ('${LEO}', 'leo@example.com'), ('${OLGA}', 'olga@example.com'), ('${MARTA}', 'marta@example.com'),
    ('${EMMA}', 'emma@example.com'), ('${JONAH}', 'jonah@example.com'), ('${NEWBIE}', 'nina@example.com'),
    ('${KIM}', 'kim@example.com'), ('${ZOE}', 'zoe.k@example.com'), ('${MAX}', 'max@example.com');
  INSERT INTO public.profiles (id, email, full_name, instrument, preferred_language) VALUES
    ('${LEO}', 'leo@example.com', 'Leo Park', 'Vocals', 'en'), ('${OLGA}', 'olga@example.com', 'Olga Ruiz', NULL, 'it'),
    ('${MARTA}', 'marta@example.com', 'Marta Cole', NULL, 'en'), ('${EMMA}', 'emma@example.com', 'Emma Stone', NULL, 'es'),
    ('${JONAH}', 'jonah@example.com', NULL, NULL, 'en'), ('${NEWBIE}', 'nina@example.com', NULL, 'Guitar', 'en'),
    ('${KIM}', 'kim@example.com', NULL, NULL, 'en'), ('${ZOE}', 'zoe.k@example.com', 'zoe.k@example.com', NULL, 'en'),
    ('${MAX}', 'max@example.com', 'Max', NULL, 'en');
  INSERT INTO public.band_members (band_id, user_id, role) VALUES
    ('${BAND}', '${LEO}', 'admin'), ('${BAND}', '${OLGA}', 'admin'), ('${BAND}', '${MARTA}', 'member'),
    ('${BAND2}', '${LEO}', 'admin');
`);
await db.exec(fnFrom('044_band_invite_acceptance.sql', 'bw_decline_invitation'));
await db.exec(fnFrom('106_decline_invitation_by_token.sql', 'bw_decline_invitation_by_token'));
await db.exec(fnFrom('113_band_members_last_admin_and_instrument.sql', 'bw_accept_invitation'));

const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
const hasMig = /293/.test(mig);

const inv = (n, band, email, by, extra = '') =>
  db.exec(`INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token${extra ? ', invitee_name, invitee_instrument' : ''})
           VALUES ('${id(n)}', '${band}', '${email}', 'member', 'pending', ${by ? `'${by}'` : 'NULL'}, now() + interval '7 days', '${id(n + 500)}'${extra})`).catch((e) => console.log('note', e.message));
const notes = async (uid, kind) =>
  (await db.query(`SELECT title, body, data FROM notifications WHERE user_id = '${uid}' AND coalesce(data ->> 'kind', type) = '${kind}' ORDER BY created_at`)).rows;
const pushes = async (uid) => (await db.query(`SELECT body FROM net.log WHERE body ->> 'user_id' = '${uid}'`)).rows;

// ── 202 / 291: declined in the app (Emma has an account) → Leo, who sent it.
await inv(200, BAND, 'emma@example.com', LEO);
let r = await as(EMMA, `SELECT public.bw_decline_invitation('${id(200)}')`);
let leo = await notes(LEO, 'invite_declined');
ok(!r.error && leo.length === 1 && leo[0].title === 'Emma Stone declined' && leo[0].body === 'Invite to Velvet Static'
   && leo[0].data.invitation_id === id(200),
  `202: Leo is told Emma declined (${r.error ?? JSON.stringify(leo)})`);
ok((await notes(OLGA, 'invite_declined')).length === 0, '291: only the admin who sent it, not every admin');
ok((await pushes(LEO)).length === 0, '291: inbox only, no push');

// From the link, before signing in (no account: the address the admin typed).
await inv(201, BAND, 'sam@example.com', OLGA);
r = await as(null, `SELECT public.bw_decline_invitation_by_token('${id(701)}')`);
const olga = await notes(OLGA, 'invite_declined');
ok(!r.error && olga.length === 1 && olga[0].title === 'sam@example.com ha rifiutato' && olga[0].body === 'Invito a Velvet Static',
  `291: declined from the link tells Olga, in Italian (${r.error ?? JSON.stringify(olga)})`);

// The admin who sent it is no longer an admin: the band's admins are told.
await inv(202, BAND, 'jonah@example.com', MARTA, `, 'Jonah Reed', 'Bass'`);
r = await as(JONAH, `SELECT public.bw_decline_invitation('${id(202)}')`);
const leo2 = await notes(LEO, 'invite_declined');
ok(!r.error && leo2.length === 2 && leo2[1].title === 'Jonah Reed declined'
   && (await notes(OLGA, 'invite_declined')).length === 2 && (await notes(MARTA, 'invite_declined')).length === 0,
  `291: sender not an admin: both admins told, with the name typed for the invite (${r.error ?? JSON.stringify(leo2.map((n) => n.title))})`);

// Review M5 (232 privacy): a profile whose name is its address is never shown.
await inv(203, BAND, 'zoe.k@example.com', LEO, `, 'Zoe Kim', 'Keys'`);
r = await as(ZOE, `SELECT public.bw_decline_invitation('${id(203)}')`);
await inv(204, BAND, 'max@example.com', LEO);
r = await as(MAX, `SELECT public.bw_decline_invitation('${id(204)}')`);
const titles = (await notes(LEO, 'invite_declined')).map((n) => n.title);
ok(titles.includes('Zoe Kim declined') && titles.includes('ma•••@example.com declined') && !titles.some((t) => /zoe\.k@|^max declined/.test(t)),
  `202: a name that is the address (or its first part) is not used: the typed name, else the masked address (${JSON.stringify(titles)})`);

// ── 218 / 290: Leo makes Marta an admin; Olga a member.
await as(LEO, `UPDATE band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${MARTA}'`);
const marta = await notes(MARTA, 'role_changed');
ok(marta.length === 1 && marta[0].title === "You're an admin now" && marta[0].body === 'Velvet Static: you can see clients, quotes and money.',
  `218: Marta is told she's an admin (${JSON.stringify(marta)})`);
const mp = await pushes(MARTA);
ok(mp.length === 1 && mp[0].body.title === "You're an admin now" && mp[0].body.data.kind === 'role_changed',
  `290: and gets a push (${JSON.stringify(mp)})`);
await as(LEO, `UPDATE band_members SET role = 'member' WHERE band_id = '${BAND}' AND user_id = '${OLGA}'`);
const og = await notes(OLGA, 'role_changed');
ok(og.length === 1 && og[0].title === 'Ora sei membro' && og[0].body.startsWith('Velvet Static: vedi gig'),
  `290: Olga is told she's a member, in Italian (${JSON.stringify(og)})`);
// Push off in the profile: the inbox line still comes, no push.
await db.exec(`UPDATE profiles SET notification_preferences = '{"push": false}' WHERE id = '${OLGA}'`);
await as(LEO, `UPDATE band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${OLGA}'`);
ok((await notes(OLGA, 'role_changed')).length === 2 && (await pushes(OLGA)).length === 1, '290: push off: inbox line only');
// A change made to oneself: nothing.
await as(MARTA, `UPDATE band_members SET role = 'member' WHERE band_id = '${BAND}' AND user_id = '${MARTA}'`);
ok((await notes(MARTA, 'role_changed')).length === 1, '218: stepping down yourself tells you nothing');
// The hand-over's own swap (254 marks it and writes its notice): not twice.
await db.exec(`BEGIN; INSERT INTO band_admin_handover_marks VALUES (txid_current(), '${BAND}', '${MARTA}');`);
await as(LEO, `UPDATE band_members SET role = 'admin' WHERE band_id = '${BAND}' AND user_id = '${MARTA}'`);
await db.exec(`DELETE FROM band_admin_handover_marks; COMMIT;`);
ok((await notes(MARTA, 'role_changed')).length === 1, '218: the hand-over writes its own notice, not a second one');
// No change of role (an instrument edit): nothing.
await as(LEO, `UPDATE band_members SET instrument = 'Drums' WHERE band_id = '${BAND}' AND user_id = '${MARTA}'`);
ok((await notes(MARTA, 'role_changed')).length === 1, '218: an instrument edit is not a role change');

// ── 218: removed from the band: the person's line is pushed, the band's is not.
await db.exec(`INSERT INTO notifications (user_id, band_id, type, title, body, data) VALUES
  ('${MARTA}', '${BAND}', 'member_left', 'Removed from Velvet Static', 'An admin removed you from Velvet Static.', '{"removed": true, "band_name": "Velvet Static", "server": true}'),
  ('${LEO}', '${BAND}', 'member_left', 'Marta left Velvet Static', 'Marta is no longer in the band.', '{"removed": true, "member_user_id": "${MARTA}", "server": true}')`);
const rp = (await pushes(MARTA)).filter((p) => p.body.title === 'Removed from Velvet Static');
ok(rp.length === 1 && (await pushes(LEO)).length === 0, `218: the removed person gets a push, the band's line none (${JSON.stringify(rp)})`);

// ── 220: name and instrument typed for the invite.
await inv(220, BAND, 'nina@example.com', LEO, `, 'Nina Diaz', 'Drums'`);
r = await as(null, `SELECT public.bw_invite_details('${id(720)}') AS d`);
ok(!r.error && r.rows[0].d?.name === 'Nina Diaz' && r.rows[0].d?.instrument === 'Drums',
  `220: the invitee reads them with the token (${r.error ?? JSON.stringify(r.rows)})`);
r = await as(null, `SELECT public.bw_invite_details('${id(999)}') AS d`);
ok(!r.error && r.rows[0].d === null, '220: another token reads nothing');
r = await as(NEWBIE, `SELECT public.bw_accept_invitation('${id(720)}', NULL) AS b`);
const row = (await db.query(`SELECT m.instrument, p.full_name FROM band_members m JOIN profiles p ON p.id = m.user_id
                              WHERE m.band_id = '${BAND}' AND m.user_id = '${NEWBIE}'`)).rows[0];
// Review M2: the instrument the joiner chose (on "Tell us about you", saved
// on the profile before the accept) stays theirs; the invite's fills only an empty one.
ok(!r.error && row?.instrument === 'Guitar' && row?.full_name === 'Nina Diaz',
  `220: joining, Nina keeps the Guitar she chose (not the invite's Drums) and is named Nina Diaz (${r.error ?? JSON.stringify(row)})`);
await inv(222, BAND, 'kim@example.com', LEO, `, 'Kim Park', 'Drums'`);
r = await as(KIM, `SELECT public.bw_accept_invitation('${id(722)}', NULL) AS b`);
const rowK = (await db.query(`SELECT m.instrument FROM band_members m WHERE m.band_id = '${BAND}' AND m.user_id = '${KIM}'`)).rows[0];
ok(!r.error && rowK?.instrument === 'Drums', `220: no instrument of her own: Kim is Drums, from the invite (${r.error ?? JSON.stringify(rowK)})`);
// A name already on the profile is kept.
await db.exec(`INSERT INTO band_members (band_id, user_id, role, instrument) VALUES ('${BAND2}', '${MARTA}', 'member', 'Keys')`);
await db.exec(`UPDATE band_members SET is_active = false WHERE band_id = '${BAND2}' AND user_id = '${MARTA}'`);
await inv(221, BAND2, 'marta@example.com', LEO, `, 'M. Cole', 'Bass'`);
r = await as(MARTA, `SELECT public.bw_accept_invitation('${id(721)}', NULL) AS b`);
const row2 = (await db.query(`SELECT m.instrument, p.full_name FROM band_members m JOIN profiles p ON p.id = m.user_id
                               WHERE m.band_id = '${BAND2}' AND m.user_id = '${MARTA}'`)).rows[0];
ok(!r.error && row2?.instrument === 'Keys' && row2?.full_name === 'Marta Cole',
  `220: an instrument set in the band and a name on the profile stay (${r.error ?? JSON.stringify(row2)})`);

// ── Grants: the token read is the app's; helpers and table are nobody's.
if (hasMig) {
  r = await db.query(`SELECT has_function_privilege('anon', 'public.bw_invite_details(uuid)', 'EXECUTE') AS a,
                             has_function_privilege('authenticated', 'public.bw_invite_role_push(uuid, text, text, jsonb)', 'EXECUTE') AS b,
                             has_function_privilege('authenticated', 'public.bw_trg_member_role_notify()', 'EXECUTE') AS c,
                             has_table_privilege('authenticated', 'public.band_invitations', 'SELECT') AS d`);
  const g = r.rows[0];
  ok(g.a && !g.b && !g.c && !g.d, `grants: ${JSON.stringify(g)}`);
} else {
  ok(false, 'grants: bw_invite_details missing');
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
