// Migration 372: who practiced is for the admins, no name left in a join request, my past bands.
// On the whole real schema. Checks:
//   1. an ask: the admins read everybody on it, each member only themselves; another band nobody;
//   2. what the apps already out read (2.0.2 and 2.1.0, their own select): a rehearsal's note still says who it is for,
//      to every member, and "practiced" is still written by the person, on both kinds;
//   3. the account deleted: the admins' notice loses the name, the email and the buttons, in each reader's language, by
//      the invitation or by the link, and with the invitation already gone; other people's notices don't change;
//   4. the notices left behind before 372: untouched by the migration, cleaned only by the data step in its header;
//   5. my past bands: mine, nobody else's;
//   6. twice, the check, the undo written in 372.
// Failing first: with /dev/null as 372 a member reads who practiced, and the notice keeps the name.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node practice_and_names_private.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const FILE = `${REPO}/supabase/migrations/372_practice_and_names_private.sql`;
const MIG = process.argv[3] ?? FILE;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '371' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON songs, notifications, band_members TO authenticated`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, MARTA, PRIYA, SUE, JOE, NEIL, IVY, OLD] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [REH, SONG] = [42, 61].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = [], role = 'authenticated') => {
  await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};

// Ana runs Velvet Static with Priya (Italian) as a second admin; Marta and Joe are members. Sue runs Night Owls.
// Neil asks by an invitation, Ivy by the link; Olga asked, and deleted her account before 372.
for (const [u, n, lang] of [[ANA, 'Ana Reyes', 'en'], [MARTA, 'Marta Diaz', 'en'], [PRIYA, 'Priya Shah', 'it'], [SUE, 'Sue Park', 'en'], [JOE, 'Joe Lind', 'en'],
  [NEIL, 'Neil Ortega', 'en'], [IVY, 'Ivy Chen', 'en'], [OLD, 'Olga Brandt', 'en']]) {
  const email = `${n.split(' ')[0].toLowerCase()}@example.com`;
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, email]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, n, email, lang]);
}
await q(`UPDATE auth.users SET email_confirmed_at = now()`).catch(() => {});
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $4)`, [VELVET, OWLS, ANA, SUE]);
for (const [b, u, r] of [[VELVET, ANA, 'admin'], [VELVET, PRIYA, 'admin'], [VELVET, MARTA, 'member'], [VELVET, JOE, 'member'], [OWLS, SUE, 'admin'], [OWLS, MARTA, 'member'], [OWLS, JOE, 'member']])
  await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [b, u, r]);
await q(`INSERT INTO events (id, band_id, title, event_type, event_date, date, created_by) VALUES ($1, $2, 'Rehearsal', 'rehearsal', current_date, current_date, $3)`, [REH, VELVET, ANA]);
await q(`INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'Harbor Lights', 'learning', $3)`, [SONG, VELVET, ANA]);

const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error}`); return r.rows; };
const link = must(await as(ANA, `SELECT public.bw_band_link_new($1, NULL) AS v`, [VELVET]), 'the link')[0].v.token;
const askIn = async (who) => must(await as(who, `SELECT public.bw_band_link_ask($1) AS v`, [link]), 'asks')[0].v.request_id;
await q(`DELETE FROM notifications`);
await askIn(OLD);
await q(`UPDATE notifications SET read = false`);
await q(`DELETE FROM auth.users WHERE id = $1`, [OLD]); // as before 372
const olgas = () => q(`SELECT title, body, data, read FROM notifications WHERE data::text || title || body LIKE '%Olga%' OR data::text LIKE '%olga@%'`);
const leftBehind = (await olgas()).length;
ok(leftBehind === 2, `before 372 the two admins' notices keep the name of who left (${leftBehind})`);

const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result

// ── 1. An ask ───────────────────────────────────────────────────────────────
let n = 700;
/** As the apps do: the note, then its people. */
const note = async (by, event, people) => {
  const v = id(n++);
  must(await as(by, `INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, song_id, song_title, preset, scope, status) VALUES ($1, $2, $3, current_date, $4, 'x', 'review', 'members', 'open')`, [v, VELVET, event, SONG]), 'note');
  must(await as(by, `INSERT INTO rehearsal_note_assignees (note_id, user_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT (note_id, user_id) DO NOTHING`, [v, people]), 'its people');
  return v;
};
const sees = async (who, v) => (await as(who, `SELECT user_id, practised_at IS NOT NULL AS done FROM rehearsal_note_assignees WHERE note_id = $1 ORDER BY user_id`, [v])).rows.map((r) => `${{ [MARTA]: 'marta', [JOE]: 'joe', [ANA]: 'ana', [PRIYA]: 'priya' }[r.user_id]}${r.done ? '+' : ''}`).join();
const did = (who, v) => as(who, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1 AND user_id = $2 RETURNING user_id`, [v, who]);
const asked = await note(ANA, null, [MARTA, JOE, PRIYA]);
ok((await did(MARTA, asked)).rows.length === 1, 'who is asked marks it practiced');
ok((await sees(ANA, asked)) === 'marta+,priya,joe', `the admin who asked reads who practiced (${await sees(ANA, asked)})`);
ok((await sees(PRIYA, asked)) === 'marta+,priya,joe', 'the other admin too');
ok((await sees(MARTA, asked)) === 'marta+', `a member reads their own (${await sees(MARTA, asked)})`);
ok((await sees(JOE, asked)) === 'joe', `and not that somebody else practiced (${await sees(JOE, asked)})`);
ok((await sees(SUE, asked)) === '', 'an admin of another band reads nothing, though they share members');
ok((await as(null, `SELECT * FROM rehearsal_note_assignees`, [], 'anon')).rows.length === 0, 'nobody signed in: nothing');
ok(!(await as(JOE, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1 AND user_id = $2 RETURNING user_id`, [asked, PRIYA])).rows.length, 'nor marks it for them');

// ── 2. The apps already out ─────────────────────────────────────────────────
const reh = await note(MARTA, REH, []);
must(await as(ANA, `INSERT INTO rehearsal_note_assignees (note_id, user_id) SELECT $1, unnest($2::uuid[])`, [reh, [MARTA, JOE]]), 'people');
ok((await sees(JOE, reh)) === 'marta,joe' && (await sees(MARTA, reh)) === 'marta,joe', `a rehearsal's note says who it is for to every member (${await sees(JOE, reh)})`);
ok((await did(JOE, reh)).rows.length === 1, 'and practiced is written there too');
// services/rehearsalNotes.ts at 2.0.2 (e396c948b) and 2.1.0 (793dc95a1): the notes of the band with their people, whole rows.
const old = must(await as(JOE, `SELECT n.id, n.event_id, (SELECT jsonb_agg(jsonb_build_object('note_id', a.note_id, 'user_id', a.user_id, 'practised_at', a.practised_at)) FROM rehearsal_note_assignees a WHERE a.note_id = n.id) AS people FROM rehearsal_notes n WHERE n.band_id = $1`, [VELVET]), 'the read of 2.0.2 and 2.1.0');
ok(old.find((r) => r.id === reh)?.people?.length === 2, 'their read brings the note with everybody it is for');
ok(old.find((r) => r.id === asked)?.people?.length === 1 && old.find((r) => r.id === asked)?.event_id === null, 'and an ask, which they leave out, with the reader only');

// ── 3. The account deleted ──────────────────────────────────────────────────
await q(`DELETE FROM band_members WHERE user_id = ANY($1::uuid[])`, [[NEIL, IVY]]);
const INV = id(81);
await q(`INSERT INTO band_invitations (id, band_id, email, role, status, invited_by, expires_at) VALUES ($1, $2, 'neil.work@example.com', 'member', 'pending', $3, now() + interval '7 days')`, [INV, VELVET, ANA]);
const token = (await one(`SELECT token FROM band_invitations WHERE id = $1`, [INV])).token;
must(await as(NEIL, `SELECT public.bw_request_join_with_invite($1) AS j`, [token]), 'Neil asks');
await askIn(IVY);
const cards = (who, like) => q(`SELECT title, body, data, read FROM notifications WHERE user_id = $1 AND data ->> 'kind' = 'join_request' AND (data::text || title || body) ~* $2`, [who, like]);
ok((await cards(ANA, 'neil')).length === 1 && (await cards(ANA, 'ivy')).length === 1 && (await cards(PRIYA, 'ivy')).length === 1, 'both ask, the admins are told with name and email');
await q(`DELETE FROM band_invitations WHERE id = $1`, [INV]); // the request goes with it: only the email is left to find the notice by
await q(`SELECT bw_account_deletion_notifications($1)`, [NEIL]);
ok((await cards(ANA, 'neil|ortega')).length === 0 && (await cards(PRIYA, 'neil|ortega')).length === 0, 'Neil deletes his account: no name or email of his is left, his invitation gone before');
ok((await cards(ANA, 'ivy')).length === 1, 'Ivy, still waiting, is still there');
await q(`DELETE FROM auth.users WHERE id = $1`, [IVY]); // straight in Auth, not from the app
ok((await cards(ANA, 'ivy|chen')).length + (await cards(PRIYA, 'ivy|chen')).length === 0, 'and Ivy, deleted straight in Auth');
const gone = (who) => q(`SELECT title, body, data, read FROM notifications WHERE user_id = $1 AND data ->> 'former_member' = 'true' AND data ->> 'kind' = 'join_request'`, [who]);
const card = (await gone(ANA))[0];
ok(card?.title === 'Someone asked to join Velvet Static' && card.body === 'This request is closed.' && card.read === true, `what is left (${card?.title} | ${card?.body})`);
ok(!!card && !('request_id' in card.data) && !('instrument' in card.data) && card.data.band_name === 'Velvet Static', `no buttons, no instrument, the band stays (${JSON.stringify(card?.data)})`);
const it = (await gone(PRIYA))[0];
ok(it?.title === 'Qualcuno ha chiesto di entrare in Velvet Static' && it.body === 'Questa richiesta è chiusa.', `in the reader's language (${it?.title} | ${it?.body})`);

// ── 4. Left behind before 372 ───────────────────────────────────────────────
ok((await olgas()).length === leftBehind, 'the migration changes no notice of before');
const step = (name) => readFileSync(FILE, 'utf8').match(new RegExp(`^-- @${name}\\n([\\s\\S]*?)^-- @end-${name}$`, 'm'))[1].replace(/^-- ?/gm, '');
ok(/^-- THE DATA, APART: NOT part of this migration[^\n]*\n?.*NEEDS THE OWNER'S OWN YES\./m.test(readFileSync(FILE, 'utf8')) && !readFileSync(FILE, 'utf8').split('\nBEGIN;')[1].includes('left_behind(n)'), 'the data step is apart, and needs its own yes');
if (MIG === FILE) {
  // Joe asks Night Owls' … nothing: somebody whose account is there is never taken for one left behind.
  await q(`INSERT INTO notifications (user_id, band_id, type, title, body, data) VALUES ($1, $2, 'system', 'Joe Lind wants to join Velvet Static', 'x', $3)`, [ANA, VELVET, { kind: 'join_request', request_id: id(990), name: 'Joe Lind', email: 'Joe@example.com', band_name: 'Velvet Static' }]);
  const count = async () => Number((await one(step('data-count'))).notices);
  ok((await count()) === leftBehind, `it counts them first (${await count()})`);
  ok((await one(step('data'))).changed === leftBehind && (await olgas()).length === 0 && (await count()) === 0, 'the step takes the name and the email out');
  ok((await one(step('data'))).changed === 0, 'a second time it finds none');
  ok((await cards(ANA, 'joe')).length === 1, 'who still has an account is left as it is');
}

// ── 5. My past bands ────────────────────────────────────────────────────────
await q(`UPDATE band_members SET is_active = false, left_at = now() WHERE band_id = $1 AND user_id = $2`, [OWLS, JOE]);
await q(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [OWLS, MARTA]);
const past = async (who) => (await as(who, `SELECT * FROM public.bw_my_past_bands()`)).rows;
ok((await past(JOE)).map((r) => r.band_name).join() === 'Night Owls' && (await past(JOE))[0].band_id === OWLS && !!(await past(JOE))[0].left_at, `the band I left (${JSON.stringify(await past(JOE))})`);
ok((await past(MARTA)).length === 1 && (await past(ANA)).length === 0, 'mine, nobody else\'s');
ok(/permission denied/.test((await as(null, `SELECT * FROM public.bw_my_past_bands()`, [], 'anon')).error ?? ''), 'signed in only');
for (const f of [`bw_join_request_names_out('{}')`, `bw_join_request_name_gone('${ANA}')`]) ok(/permission denied/.test((await as(ANA, `SELECT public.${f}`)).error ?? ''), `no app can call ${f.slice(0, 26)}`);

// Only to know: what still says the name of a person deleted, once everything above ran.
await q(`SELECT bw_account_deletion_notifications($1)`, [JOE]);
await q(`DELETE FROM auth.users WHERE id = $1`, [JOE]);
const rest = await q(`SELECT DISTINCT type::text AS type, data ->> 'kind' AS kind FROM notifications WHERE (title || body || coalesce(data::text, '')) LIKE '%Joe Lind%'`);
console.log('info', `notices that still name a member who deleted the account: ${rest.map((r) => r.kind ?? r.type).join(', ') || 'none'}`);

// ── 6. The migration ────────────────────────────────────────────────────────
const check = await q(readFileSync(`${REPO}/supabase/checks/372_practice_and_names_private.sql`, 'utf8'));
ok(check.length === 3 && check.every((r) => r.ok === true), `the check: every row true (${check.filter((r) => !r.ok).map((r) => r.what)})`);
const own371 = await q(readFileSync(`${REPO}/supabase/checks/371_practice_from_members.sql`, 'utf8'));
ok(own371.every((r) => r.ok === true), '371 is still whole');
await db.exec(undoOf(FILE));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo leaves the database of before (${left.join('; ')})`);
await db.exec(mig);
ok((await q(readFileSync(`${REPO}/supabase/checks/372_practice_and_names_private.sql`, 'utf8'))).every((r) => r.ok === true), 'and it can be put back');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
