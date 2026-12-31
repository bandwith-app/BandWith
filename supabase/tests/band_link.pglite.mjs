// Migration 368: one link for the whole band. On the whole real schema. Checks:
//   1. who makes it and sees it: the band's admins, one at a time, two admins at once, a new one stops the old;
//   2. who opens it: the band's name, logo and who invites, nothing else, signed in or not; turned off, run out;
//   3. asking is never being in: any address, a card for each admin, once; limits; not again after a no; invited by email: in;
//   4. an admin's answer: always a member, two admins at the same moment, one removed or once an admin, joined meanwhile;
//   5. the apps from before: a band's link is nothing to them, and nothing is asked in their name;
//   6. an account that goes, the export, the tables closed, twice, the check, the undo.
// Failing first: with /dev/null as 368 the lines of 1 fail and it stops there.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node band_link.pglite.mjs <repo> [migration]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/368_band_link.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg, is) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', cond || is === undefined ? msg : `${msg}: ${JSON.stringify(is)}`); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '367' });
await db.exec(`GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role;
  GRANT SELECT ON public.bands, public.band_members TO authenticated; GRANT DELETE ON public.band_members TO authenticated`);
const before = await schemaOf(db);
await db.exec(readFileSync(MIG, 'utf8'));
await db.exec(readFileSync(MIG, 'utf8'));

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const n = async (sql, args) => Number((await q(sql, args))[0].n);
/** As a person of the app (null: nobody signed in); the value, or {error}. */
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SELECT set_config('request.jwt.claim.sub', '${uid ?? ''}', true), set_config('request.jwt.claims', '${uid ? JSON.stringify({ sub: uid, role: 'authenticated' }) : ''}', true); SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}`);
  try { const r = await db.query(sql, args); await db.exec('COMMIT'); return r.rows; } catch (e) { await db.exec('ROLLBACK'); return { error: e.message }; }
};
const call = async (uid, fn, ...args) => {
  const r = await as(uid, `SELECT public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) AS v`, args);
  return r.error ? r : r[0].v;
};
const [AVA, JONAH, LENA, SAM, KAI, MIA, NOA, ELI, RIO] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const [BAND, OTHER] = [id(101), id(102)];
const people = [[AVA, 'ava', 'Ava Rossi', 'Vocals', 'en'], [JONAH, 'jonah', 'Jonah Reed', 'Drums', 'it'], [LENA, 'lena', 'Lena Park', 'Bass', 'en'], [SAM, 'sam', 'Sam Ortiz', 'Keys', 'de'],
  [KAI, 'kai', 'Kai Moss', 'Guitar', 'en'], [MIA, 'mia', 'Mia Cole', 'Sax', 'en'], [NOA, 'noa', 'Noa Bell', 'Trumpet', 'en'], [ELI, 'eli', 'eli', null, 'en'], [RIO, 'rio', 'Rio Vance', 'Cajon', 'fr']];
for (const [u, mail, name, instrument, lang] of people) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${mail}@example.com`]);
  await q(`INSERT INTO public.profiles (id, email, full_name, instrument, preferred_language) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, instrument = excluded.instrument, preferred_language = excluded.preferred_language`, [u, `${mail}@example.com`, name, instrument, lang]);
}
await q(`INSERT INTO public.bands (id, name, description, created_by) VALUES ($1, 'Velvet Static', 'Private words', $2), ($3, 'Harbor Lights', null, $4)`, [BAND, AVA, OTHER, KAI]);
await q(`INSERT INTO public.band_members (band_id, user_id, role) VALUES ($1, $2, 'admin'), ($1, $3, 'admin'), ($1, $4, 'member'), ($5, $6, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [BAND, AVA, JONAH, LENA, OTHER, KAI]);

/** An hour and a day later, for the link's own limits (nothing to move on an older 368). */
const later = (by = '2 days') => db.exec(`DO $$ BEGIN IF to_regclass('public.band_link_asks') IS NOT NULL THEN UPDATE band_link_asks SET asked_at = asked_at - interval '${by}'; END IF; END $$`);

// 1 ── The admins' side
let v = await call(AVA, 'bw_band_link', BAND);
ok(v?.state === 'none', '1: no link yet', v);
v = await call(AVA, 'bw_band_link_new', BAND, null);
const T1 = v?.token;
ok(v?.state === 'on' && /^[0-9a-f-]{36}$/.test(T1 ?? '') && v.made_by === 'Ava Rossi', '1: an admin makes one', v);
ok(await n(`SELECT round(extract(epoch FROM $1::timestamptz - now()) / 86400) AS n`, [v?.expires_at ?? null]) === 30, '1: good for 30 days', v?.expires_at);
v = await call(JONAH, 'bw_band_link_new', BAND, null);
ok(!!T1 && v?.token === T1, '1: another admin opening the page gets the same one', v);
for (const [who, name] of [[LENA, 'a member'], [KAI, "another band's admin"]])
  for (const f of ['bw_band_link', 'bw_band_link_off']) ok(/not_band_admin/.test((await call(who, f, BAND))?.error ?? ''), `1: ${name} can't call ${f}`);
ok(/not_band_admin/.test((await call(LENA, 'bw_band_link_new', BAND, null))?.error ?? ''), "1: a member can't make one");
ok(!!(await call(null, 'bw_band_link', BAND))?.error, '1: nobody signed in: refused');
ok(!!(await as(AVA, `SELECT * FROM public.band_invite_links`))?.error, '1: the table is closed, to admins too');
if (!T1) { console.log(`${fails} FAILED: there is no link, the rest can't be tried`); process.exit(1); }

// 2 ── Who opens it
const look = (uid, token) => call(uid, 'bw_band_link_look', token ?? id(999));
v = await look(null, T1);
ok(v?.state === 'on' && v.band_name === 'Velvet Static' && v.inviter_name === 'Ava Rossi' && v.me === null, '2: before signing in, the name and who invites', v);
ok(!!v && Object.keys(v).sort().join() === 'band_id,band_logo_url,band_name,expires_at,inviter_name,me,request_id,state' && v.band_id === null && !JSON.stringify(v).includes('Private'), '2: and nothing else of the band', v);
ok((await look(null, id(999))) === null, '2: a token that is no link: null, the invitation is tried');
v = await look(LENA, T1);
ok(v?.me === 'member' && v.band_id === BAND, '2: who is in: the band to open', v);

// 3 ── Asking
const ask = (uid, token = T1) => call(uid, 'bw_band_link_ask', token ?? id(999));
v = await ask(SAM);
const R1 = v?.request_id;
ok(v?.status === 'pending' && !!R1, '3: any address asks', v);
ok(await n(`SELECT count(*) AS n FROM band_members WHERE user_id = $1`, [SAM]) === 0, '3: and is not in');
ok((await as(SAM, `SELECT * FROM public.bands WHERE id = '${BAND}'`))?.length === 0, '3: nor reads the band');
let cards = await q(`SELECT user_id, title, body, data FROM notifications WHERE data ->> 'request_id' = $1 ORDER BY title`, [R1 ?? '']);
ok(cards.length === 2 && cards.some((c) => c.user_id === AVA && c.title === 'Sam Ortiz wants to join Velvet Static' && c.body === "With the band's link (sam@example.com). Approve or decline."), '3: a card for each admin', cards.map((c) => [c.title, c.body]));
ok(cards.some((c) => c.user_id === JONAH && c.title === 'Sam Ortiz vuole entrare in Velvet Static' && /link della band/.test(c.body)) && cards[0].data.instrument === 'Keys', '3: in their language, with the instrument');
ok((await ask(SAM))?.request_id === R1 && await n(`SELECT count(*) AS n FROM band_join_requests WHERE user_id = $1`, [SAM]) === 1, '3: asking twice is one request');
v = await look(SAM, T1);
ok(v?.me === 'pending' && v.request_id === R1, '3: the page knows it is waiting', v);
ok((await ask(MIA))?.status === 'pending', '3: a second person on the same link asks too');
v = await as(AVA, `SELECT * FROM public.bw_join_request_people(ARRAY[$1]::uuid[])`, [R1]);
ok(v?.[0]?.name === 'Sam Ortiz' && v[0].instrument === 'Keys' && v[0].by_link === true && v[0].was_here === null && v[0].is_member === false, '3: the admin sees who and what they play', v);
ok((await as(LENA, `SELECT * FROM public.bw_join_request_people(ARRAY[$1]::uuid[])`, [R1]))?.length === 0, '3: a member sees nobody');
v = await as(SAM, `SELECT * FROM public.bw_my_join_requests()`);
ok(v?.length === 1 && v[0].band_name === 'Velvet Static' && v[0].status === 'pending', '3: their own requests, with the band', v);

// Invited by email on this address already: an admin has said yes.
await q(`INSERT INTO band_invitations (band_id, email, role, status, invited_by, expires_at) VALUES ($1, 'noa@example.com', 'member', 'pending', $2, now() + interval '7 days')`, [BAND, AVA]);
v = await ask(NOA);
ok(v?.status === 'member' && await n(`SELECT count(*) AS n FROM band_members WHERE user_id = $1 AND band_id = $2 AND role = 'member'`, [NOA, BAND]) === 1, '3: invited by email to that address: in at once', v);

// 4 ── The answer
const decide = (uid, req, yes) => call(uid, 'bw_decide_join_request', req ?? id(999), yes);
for (const [who, name] of [[LENA, 'a member'], [SAM, 'the one who asks'], [KAI, "another band's admin"]]) ok(/not_band_admin/.test((await decide(who, R1, true))?.error ?? ''), `4: ${name} can't answer`);
v = await decide(AVA, R1, true);
ok(v?.status === 'approved' && v.band_id === BAND, '4: an admin lets them in', v);
ok((await q(`SELECT role::text, instrument, is_active FROM band_members WHERE user_id = $1 AND band_id = $2`, [SAM, BAND]))[0]?.role === 'member', '4: as a member');
v = await decide(JONAH, R1, false);
ok(v?.status === 'approved' && await n(`SELECT count(*) AS n FROM band_members WHERE user_id = $1 AND band_id = $2`, [SAM, BAND]) === 1, "4: the second admin reads the first one's answer, nothing undone", v);
ok(await n(`SELECT count(*) AS n FROM notifications WHERE data ->> 'request_id' = $1 AND data ->> 'kind' = 'join_request' AND NOT read`, [R1 ?? '']) === 0 && !!R1, '4: every card is done');
ok((await q(`SELECT title FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'join_request_approved'`, [SAM]))[0]?.title === 'Du bist bei Velvet Static', '4: they are told');
ok(await n(`SELECT count(*) AS n FROM band_invite_links WHERE token = $1 AND ended_at IS NULL`, [T1 ?? id(999)]) === 1, '4: the link is good for the next one');
ok((await ask(SAM))?.status === 'member', '4: opening it again: in already');

const R2 = (await ask(MIA))?.request_id;
ok((await decide(JONAH, R2, false))?.status === 'declined', '4: turned down');
const no = (await q(`SELECT title, body, band_id FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'join_request_declined'`, [MIA]))[0];
ok(no?.title === 'Request not approved' && /ask an admin to invite you by email/.test(no.body) && !no.band_id, '4: told politely', no);
ok((await ask(MIA))?.status === 'declined' && (await look(MIA, T1))?.me === 'declined' && await n(`SELECT count(*) AS n FROM band_join_requests WHERE user_id = $1`, [MIA]) === 1, "4: and can't ask again and again");
await q(`UPDATE band_join_requests SET decided_at = now() - interval '31 days', created_at = now() - interval '32 days' WHERE user_id = $1`, [MIA]);
ok((await ask(MIA))?.status === 'pending', '4: after 30 days they can');

// Removed, then back by the link: seen. An admin once, asleep: a member.
await as(AVA, `DELETE FROM public.band_members WHERE band_id = '${BAND}' AND user_id = '${SAM}'`);
const R3 = (await ask(SAM))?.request_id;
v = await as(AVA, `SELECT * FROM public.bw_join_request_people(ARRAY[$1]::uuid[])`, [R3]);
ok(!!R3 && v?.[0]?.was_here === 'removed', '4: one who was removed asks again: the admin is told', v);
await q(`DELETE FROM notifications WHERE type::text = 'member_left'`);
v = await as(AVA, `SELECT * FROM public.bw_join_request_people(ARRAY[$1]::uuid[])`, [R3]);
ok(v?.[0]?.was_here === 'removed', '4: and still told when the notices are gone', v);
ok(await n(`SELECT count(*) AS n FROM band_members WHERE user_id = $1 AND band_id = $2`, [SAM, BAND]) === 0, '4: and is not in');
await q(`INSERT INTO band_members (band_id, user_id, role, is_active, left_at) VALUES ($1, $2, 'admin', false, now())`, [BAND, RIO]);
const R4 = (await ask(RIO))?.request_id;
v = await as(JONAH, `SELECT * FROM public.bw_join_request_people(ARRAY[$1]::uuid[])`, [R4]);
ok(v?.[0]?.was_here === 'left', '4: one who left: told too', v);
await decide(AVA, R4, true);
v = (await q(`SELECT role::text, is_active FROM band_members WHERE user_id = $1 AND band_id = $2`, [RIO, BAND]))[0];
ok(v?.role === 'member' && v.is_active, '4: an admin once comes back as a member', v);
// In by another way meanwhile: a late No takes nobody out and says nothing false.
const R5 = (await q(`SELECT id FROM band_join_requests WHERE user_id = $1 AND status = 'pending'`, [MIA]))[0]?.id;
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [BAND, MIA]);
ok((await q(`SELECT status FROM band_join_requests WHERE id = $1`, [R5 ?? id(999)]))[0]?.status === 'approved', '5p: in by another way: the request closes itself');
v = await as(AVA, `SELECT closed FROM public.bw_join_request_people(ARRAY[$1, $2]::uuid[])`, [R5 ?? id(999), R1 ?? id(999)]);
ok(v?.map((x) => x.closed).sort().join() === 'false,true', '5p: the card can say it closed by itself; one an admin answered did not', v);
await as(AVA, `DELETE FROM public.band_members WHERE band_id = '${BAND}' AND user_id = '${MIA}'`);
v = await decide(AVA, R5, true);
ok(v?.by_itself === true, '5p: and so says the answer: nobody joined by this tap', v);
ok(await n(`SELECT count(*) AS n FROM band_members WHERE user_id = $1 AND band_id = $2`, [MIA, BAND]) === 0, '5p: removed: that request lets nobody back in', v);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [BAND, MIA]);
v = await decide(AVA, R5, false);
ok(v?.status === 'approved' && await n(`SELECT count(*) AS n FROM notifications WHERE user_id = $1 AND data ->> 'request_id' = $2`, [MIA, R5 ?? '']) === 0, '4: in by another way meanwhile: stays in, no false notice', v);
// Run out.
await later();
const R6 = (await ask(ELI))?.request_id;
ok((await q(`SELECT title FROM notifications WHERE data ->> 'request_id' = $1 LIMIT 1`, [R6 ?? '']))[0]?.title?.includes('eli') === true, '4: somebody without a name yet is said by their address');
await q(`UPDATE band_join_requests SET expires_at = now() - interval '1 minute' WHERE id = $1`, [R6 ?? id(999)]);
ok((await decide(AVA, R6, true))?.status === 'expired' && await n(`SELECT count(*) AS n FROM band_members WHERE user_id = $1`, [ELI]) === 0, '4: a request that ran out lets nobody in');

// Renewed, off, expired.
v = await call(AVA, 'bw_band_link_new', BAND, T1);
const T2 = v?.token;
ok(!!T2 && T2 !== T1, '1: a new link', v);
ok((await call(JONAH, 'bw_band_link_new', BAND, T1))?.token === T2, '1: replaced twice at once: one new link');
ok(Object.keys((await look(null, T1)) ?? {}).join() === 'state', '2: a link that is off names nobody');
ok(Object.keys((await look(ELI, T1)) ?? {}).join() === 'state', '2: nor to somebody signed in who never asked');
ok((await look(LENA, T1))?.band_name === 'Velvet Static', '2: who is in still reads it');
await later();
ok((await look(null, T1))?.state === 'off' && /invite_not_found/.test((await ask(KAI, T1))?.error ?? ''), '2: the old one has stopped');
const R7 = (await ask(KAI, T2))?.request_id;
ok((await call(AVA, 'bw_band_link_off', BAND))?.state === 'off' && (await call(AVA, 'bw_band_link', BAND))?.token === undefined, '1: turned off');
ok(/invite_not_found/.test((await ask(ELI, T2))?.error ?? ''), '2: off: no new requests');
ok((await look(KAI, T2))?.band_name === 'Velvet Static' && Object.keys((await look(null, T2)) ?? {}).join() === 'state', '2: who asked still reads it; a stranger only that it is off');
ok((await look(KAI, T2))?.me === 'pending' && (await decide(AVA, R7, false))?.status === 'declined', '4: who had asked before is still waiting, and answered');
const T3 = (await call(AVA, 'bw_band_link_new', BAND, null))?.token;
await q(`UPDATE band_invite_links SET expires_at = now() - interval '1 minute' WHERE token = $1`, [T3 ?? id(999)]);
ok((await call(AVA, 'bw_band_link', BAND))?.state === 'expired' && (await look(null, T3))?.state === 'expired' && /invite_expired/.test((await ask(ELI, T3))?.error ?? ''), '2: run out, said to both sides');
const T4 = (await call(AVA, 'bw_band_link_new', BAND, T3))?.token;
ok(!!T4 && T4 !== T3 && await n(`SELECT count(*) AS n FROM band_invite_links WHERE band_id = $1 AND ended_at IS NULL`, [BAND]) === 1, '1: one on at a time');

// Limits.
if (T4) {
  const crowd = Array.from({ length: 50 }, (_, i) => id(1000 + i));
  await q(`INSERT INTO auth.users (id, email) SELECT x::uuid, x || '@example.com' FROM unnest($1::text[]) x`, [crowd]);
  await q(`INSERT INTO band_join_requests (link_id, band_id, user_id, invited_email, accepted_email, expires_at)
    SELECT (SELECT id FROM band_invite_links WHERE token = $1), $2, x::uuid, '', '', now() + interval '1 day' FROM unnest($3::text[]) x`, [T4, BAND, crowd]);
}
ok(/too_many_requests/.test((await ask(ELI, T4))?.error ?? ''), '3: 50 waiting: no more for now');
await q(`DELETE FROM band_join_requests WHERE accepted_email = ''`);
await q(`UPDATE band_join_requests SET status = 'expired' WHERE user_id = $1`, [ELI]);
if (T4) await q(`INSERT INTO band_join_requests (link_id, band_id, user_id, invited_email, accepted_email, status) SELECT (SELECT id FROM band_invite_links WHERE token = $1), $2, $3, '', 'x', 'cancelled' FROM generate_series(1, 9)`, [T4, BAND, ELI]);
ok(/too_many_requests/.test((await ask(ELI, T4))?.error ?? ''), '3: ten in a day for a person: no more');
await q(`DELETE FROM band_join_requests WHERE user_id = $1`, [ELI]);

// 5 ── The apps from before: they never get the link (another address), and one that meets its token all the same says
// it is no invitation. Nothing is asked in anybody's name.
v = await as(null, `SELECT * FROM public.bw_preview_invitation($1)`, [T4]);
ok(v?.length === 0, '5: the old preview knows no such invite', v);
await later();
v = await call(ELI, 'bw_accept_invitation', T4, null);
ok(/invite_not_found/.test(v?.error ?? ''), '5: accepting it is refused', v);
ok(/invite_not_found/.test((await call(ELI, 'bw_request_join_with_invite', T4))?.error ?? ''), '5: and so is the old Ask to join');
ok(await n(`SELECT count(*) AS n FROM band_join_requests WHERE user_id = $1`, [ELI]) === 0 && await n(`SELECT count(*) AS n FROM notifications WHERE user_id = $1`, [ELI]) === 0, '5: no request, no notice');
await q(`INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at, token) VALUES ($1, $2, 'new@example.com', 'admin', 'pending', $3, now() + interval '7 days', $4)`, [id(300), BAND, AVA, id(301)]);
v = await as(null, `SELECT * FROM public.bw_preview_invitation($1)`, [id(301)]);
ok(v?.length === 1 && v[0].email === 'new@example.com' && v[0].role === 'admin' && Number(v[0].member_count) > 0, '5: an invitation by email previews as before', v);
v = await call(KAI, 'bw_request_join_with_invite', id(301));
ok(v?.status === 'pending' && (await decide(AVA, v.request_id, true))?.status === 'approved', '5: and its requests are answered as before', v);

// 7 ── A link passed around: what a day lets through, and one notice for a crowd
await later();
await q(`UPDATE notifications SET created_at = created_at - interval '2 days'`);
const crowd2 = Array.from({ length: 34 }, (_, i) => id(2000 + i));
await q(`INSERT INTO auth.users (id, email) SELECT x::uuid, x || '@example.com' FROM unnest($1::text[]) x`, [crowd2]);
const adminNotes = async (kind) => n(`SELECT count(*) AS n FROM notifications WHERE data ->> 'kind' = $1 AND band_id = $2 AND created_at > now() - interval '1 hour'`, [kind, BAND]);
for (const u of crowd2.slice(0, 20)) { const r = await ask(u, T4); if (r?.request_id) await decide(AVA, r.request_id, false); }
ok(await adminNotes('join_request') === 9, '7: three in an hour have their own card (three admins)', await adminNotes('join_request'));
ok(await n(`SELECT count(*) AS n FROM notifications WHERE data ->> 'kind' = 'join_requests_many' AND band_id = $1 AND data ->> 'full_link' IS NULL AND created_at > now() - interval '1 hour'`, [BAND]) === 3, '7: past that, one gathered notice each', await adminNotes('join_requests_many'));
ok(/too_many_requests/.test((await ask(crowd2[20], T4))?.error ?? ''), '7: twenty a day for a link, the declined ones counted');
ok(await n(`SELECT count(*) AS n FROM notifications WHERE data ->> 'kind' = 'join_requests_many' AND band_id = $1 AND data ->> 'full_link' IS NOT NULL AND body LIKE '%link%'`, [BAND]) === 3, '7: the day full: each admin is told a new link starts again');
ok((await call(AVA, 'bw_band_link', BAND))?.full === true, '7: and the admins read it on the link');
const made = await call(AVA, 'bw_band_link_new', BAND, T4);
const T5 = made?.token;
ok(made?.full === false, '7: the new one is not full', made);
for (const u of crowd2.slice(20, 30)) await ask(u, T5);
ok((await ask(crowd2[30], T5))?.status === 'pending', '7: a new link starts the day again, however many came by the one before');
for (const u of crowd2.slice(20, 30)) await ask(u, T5);
for (const u of crowd2.slice(0, 9)) { await q(`DELETE FROM band_join_requests WHERE user_id = $1`, [u]); await ask(u, T5); }
ok(/too_many_requests/.test((await ask(crowd2[31], T5))?.error ?? ''), '7: and it has its own twenty');
await q(`INSERT INTO band_invitations (band_id, email, role, status, invited_by, expires_at) VALUES ($1, $2, 'member', 'pending', $3, now() + interval '7 days')`, [BAND, `${crowd2[32]}@example.com`, AVA]);
ok((await ask(crowd2[32], T5))?.status === 'member', '7: whoever the admin invited by email still gets in');
await q(`DELETE FROM auth.users WHERE id = ANY ($1::uuid[])`, [crowd2.slice(0, 30)]);
ok(/too_many_requests/.test((await ask(crowd2[33], T5))?.error ?? ''), '7: accounts that go do not give the places back');
await later();
ok((await ask(crowd2[33], T5))?.status === 'pending', '7: the next day it works again');

// 6 ── Closed, an account that goes, twice, check, undo
if (T4) {
  ok(await n(`SELECT count(*) AS n FROM pg_trigger WHERE tgrelid = 'public.band_invite_links'::regclass AND tgname IN ('bw_deleting_account_writes', 'aa_bw_personal_band')`) === 2, "6: guarded for an account being deleted, and refused to one's own place");
  await db.exec(`SET session_replication_role = origin`);
  // My songs is one's own place, not a band: no link is made for it, so none is looked at or asked with.
  const place = id(500);
  await q(`INSERT INTO public.bands (id, name, personal_owner) VALUES ($1, 'My songs', $2)`, [place, AVA]);
  const made = await call(AVA, 'bw_band_link_new', place, null);
  ok(!!made?.error && await n(`SELECT count(*) AS n FROM band_invite_links WHERE band_id = $1`, [place]) === 0, "6: no link for one's own place", made);
  await q(`DELETE FROM public.bands WHERE id = $1`, [place]);
  await q(`DELETE FROM band_join_requests WHERE user_id = $1`, [ELI]);
  await later();
  await ask(ELI, T4);
  await q(`DELETE FROM auth.users WHERE id = $1`, [ELI]);
  ok(await n(`SELECT count(*) AS n FROM band_join_requests WHERE user_id = $1`, [ELI]) === 0, "6: an account deleted takes its requests");
  await q(`DELETE FROM public.bands WHERE id = $1`, [OTHER]);
  const check = (await q(readFileSync(`${REPO}/supabase/checks/368_band_link.sql`, 'utf8')));
  ok(check.length > 0 && check.every((r) => r.ok === true), '6: the check says yes', check.filter((r) => !r.ok));
  await db.exec(undoOf(MIG));
  const diff = schemaDiff(before, await schemaOf(db));
  ok(diff.length === 0, '6: the undo leaves the schema as it was', diff);
  await db.exec(undoOf(MIG));
  await db.exec(readFileSync(MIG, 'utf8'));
  ok((await call(AVA, 'bw_band_link', BAND))?.state === 'none', '6: undone twice, put back');
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
