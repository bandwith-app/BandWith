// Migration 371: "Ask to practice" for members: only for me, or an idea for the band.
// On the whole real schema. Checks:
//   1. only me: in my To practice, nobody else reads it or whom it is for, an admin neither; nobody can touch it;
//   2. mine and what I was asked live side by side; a newer one of mine takes the place of mine;
//   3. an idea: in the admins' bell, no phone rings, and it never silences the correction that follows;
//   4. one waiting a song for each member; not of a song suggested or put away; not in somebody's name;
//   5. sent: the ideas accepted, each author told once, the ask says whose idea it was, in each language;
//   6. an ask that reached nobody leaves the ideas waiting; ideas of another song or band are not touched;
//   7. not now: in its own words; an app that can't send it can't say yes;
//   8. the account deleted: what I kept for me goes, and my idea stays without a name;
//   9. twice, the check, the undo written in 371, and 370's own rules still true.
// Failing first: with /dev/null as 371 a member can't keep a song to practice.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node practice_from_members.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/371_practice_from_members.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '370' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON songs, setlists, setlist_songs, notifications TO authenticated`);
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ANA, MARTA, PRIYA, SUE] = [1, 2, 3, 4].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [SET, GIG, REH, SUB] = [31, 41, 42, 51].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
const as = async (uid, sql, args = []) => {
  await db.exec(`BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claims = '${JSON.stringify({ sub: uid, role: 'authenticated' })}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [] };
  }
};
const told = (u) => q(`SELECT id, type, title, body, data, read FROM notifications WHERE user_id = $1 ORDER BY created_at, id`, [u]);
const said = async (u) => (await told(u)).map((n) => `${n.title} | ${n.body}`).join(' // ');
const types = async (u) => (await told(u)).map((n) => n.type).join();
const pushes = async (u) => (await q(`SELECT body FROM net.calls WHERE body ->> 'user_id' = $1`, [u])).map((r) => r.body);
const clear = () => db.exec(`DELETE FROM notifications; DELETE FROM net.calls`);
const has = true;
/** That many minutes go by, and the job runs. */
const wait = async (min = 2.1) => {
  if (!has) return 0;
  await q(`UPDATE song_notice_queue SET first_at = first_at - $1::interval, queued_at = queued_at - $1::interval`, [`${min} minutes`]);
  return (await one(`SELECT bw_song_notice_flush() AS n`)).n;
};
let next = 100;
const add = async (by, title, more = {}) => {
  const song = id(next++);
  const f = { band: VELVET, status: 'learning', key: null, ...more };
  const r = await as(by, `INSERT INTO songs (id, band_id, title, status, key, added_by) VALUES ($1, $2, $3, $4, $5, $6)`, [song, f.band, title, f.status, f.key, by]);
  if (r.error) throw new Error(`${title}: ${r.error}`);
  return song;
};

for (const [u, n, lang] of [[ANA, 'Ana', 'en'], [MARTA, 'Marta', 'en'], [PRIYA, 'Priya', 'it'], [SUE, 'Sue', 'en']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}.${lang}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, n, `${n.toLowerCase()}.${lang}@example.com`, lang]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $3)`, [VELVET, OWLS, ANA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member')`, [VELVET, MARTA, PRIYA]);
await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'x') ON CONFLICT (name) DO NOTHING`);
await clear();


await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = 'admin'`, [OWLS, SUE]);
await q(`INSERT INTO events (id, band_id, title, event_type, event_date, date, created_by) VALUES ($1, $2, 'Rehearsal', 'rehearsal', current_date, current_date, $3)`, [REH, VELVET, ANA]);
await clear();

await q(`INSERT INTO auth.users (id, email) VALUES ($1, 'joe.de@example.com')`, [id(5)]);
await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, 'Joe', 'joe.de@example.com', 'de') ON CONFLICT (id) DO UPDATE SET full_name = 'Joe', preferred_language = 'de'`, [id(5)]);
const JOE = id(5);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member')`, [VELVET, JOE]);
let notes = 700;
/** As the app does: the note, then its people. */
const ask = async (by, song, people, words = null, more = {}) => {
  const f = { band: VELVET, mine: false, ideas: null, note: null, ...more };
  const note = f.note ?? id(notes++);
  const n = await as(by, `INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, song_id, song_title, preset, body, scope, status, asked_ago, only_me, ideas) VALUES ($1, $2, NULL, current_date, $3, 'x', $4, $5, 'members', 'open', 0, $6, $7)`,
    [note, f.band, song, words ? null : 'review', words, f.mine, f.ideas]);
  if (n.error) return { note, error: n.error };
  const a = await as(by, `INSERT INTO rehearsal_note_assignees (note_id, user_id) SELECT $1, unnest($2::uuid[])`, [note, people]);
  return { note, error: a.error };
};
const forMe = (by, song, words, more) => ask(by, song, [by], words, { mine: true, ...more });
const sees = async (who, song) => (await as(who, `SELECT n.id, n.body, n.only_me, n.idea_by, (SELECT count(*)::int FROM rehearsal_note_assignees a WHERE a.note_id = n.id) AS people FROM rehearsal_notes n WHERE n.song_id = $1 ORDER BY n.created_at`, [song])).rows;
const idea = async (by, song, words = null, more = {}) => {
  const f = { band: VELVET, as: by, kind: 'practice', ...more };
  const g = id(notes++);
  const r = await as(by, `INSERT INTO song_suggestions (id, band_id, song_id, kind, proposed, message, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [g, f.band, song, f.kind, f.kind === 'note' ? { note: 'Bridge' } : {}, words, f.as]);
  return { id: g, error: r.error };
};
const state = async (g) => (await one(`SELECT status, reviewed_by FROM song_suggestions WHERE id = $1`, [g])) ?? {};

// ── 1. Only me ──────────────────────────────────────────────────────────────
const RADIO = await add(ANA, 'Kitchen Radio');
await wait();
await clear();
const mine = await forMe(MARTA, RADIO, 'My solo');
ok(!mine.error, `a member keeps a song to practice (${mine.error ?? 'saved'})`);
ok((await sees(MARTA, RADIO)).length === 1 && (await sees(MARTA, RADIO))[0].people === 1, 'it is in her To practice');
for (const [who, name] of [[ANA, 'the admin'], [PRIYA, 'a member'], [SUE, 'who is not in the band']]) {
  ok((await sees(who, RADIO)).length === 0 && !(await as(who, `SELECT 1 FROM rehearsal_note_assignees WHERE note_id = $1`, [mine.note])).rows.length, `${name} reads neither it nor whom it is for`);
  await as(who, `UPDATE rehearsal_notes SET body = 'seen' WHERE id = $1`, [mine.note]);
  await as(who, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1`, [mine.note]);
  await as(who, `DELETE FROM rehearsal_note_assignees WHERE note_id = $1`, [mine.note]);
  await as(who, `DELETE FROM rehearsal_notes WHERE id = $1`, [mine.note]);
  ok(!!(await as(who, `INSERT INTO rehearsal_note_assignees (note_id, user_id) VALUES ($1, $2)`, [mine.note, who])).error, 'nor joins it');
}
ok((await sees(MARTA, RADIO))[0]?.body === 'My solo' && (await one(`SELECT practised_at IS NULL AS ok FROM rehearsal_note_assignees WHERE note_id = $1`, [mine.note]))?.ok, 'nobody else changed it or took it away');
ok((await q(`SELECT 1 FROM notifications`)).length === 0, 'nobody is told');
ok(!!(await as(MARTA, `INSERT INTO rehearsal_note_assignees (note_id, user_id) VALUES ($1, $2)`, [mine.note, PRIYA])).error, 'nor can it be given to somebody');
ok(!!(await ask(ANA, RADIO, [MARTA], 'x', { mine: true })).error, 'an admin neither: only me is only me');
await q(`DELETE FROM rehearsal_notes WHERE only_me AND created_by = $1`, [ANA]);
ok(!!(await ask(MARTA, RADIO, [PRIYA], 'x')).error && !!(await ask(MARTA, RADIO, [MARTA], 'x')).error, 'a member still asks nobody');
ok(!!(await as(MARTA, `INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, song_id, body, scope, status, only_me) VALUES ($1, $2, $3, current_date, $4, 'x', 'members', 'open', true)`, [id(690), VELVET, REH, RADIO])).error, 'a note of a rehearsal is the band\'s');
ok(!!(await as(MARTA, `UPDATE rehearsal_notes SET only_me = false WHERE id = $1`, [mine.note])).error, 'and it stays mine');
ok(!(await as(MARTA, `UPDATE rehearsal_notes SET body = 'My solo, slowly' WHERE id = $1 RETURNING id`, [mine.note])).error, 'I can change its words');
const MAYBE = await add(ANA, 'Maybe', { status: 'suggested' });
ok(!!(await forMe(MARTA, MAYBE)).error && !!(await forMe(SUE, RADIO)).error, 'not of a song only suggested, nor of a band I\'m not in');

// ── 2. Side by side ─────────────────────────────────────────────────────────
await clear();
const asked = await ask(ANA, RADIO, [MARTA, PRIYA], 'The ending');
ok(!asked.error && (await sees(MARTA, RADIO)).length === 2, 'asked by an admin too: both are there');
ok((await sees(ANA, RADIO)).length === 1, 'the admin sees the ask only');
const newer = await forMe(MARTA, RADIO, 'My solo again');
const both = await sees(MARTA, RADIO);
ok(both.length === 2 && both.some((n) => n.id === newer.note) && both.some((n) => n.id === asked.note) && both.find((n) => n.id === asked.note).people === 2, 'a newer one of mine takes the place of mine, never of the ask');
await as(MARTA, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1 AND user_id = $2`, [newer.note, MARTA]);
ok((await one(`SELECT practised_at IS NOT NULL AS ok FROM rehearsal_note_assignees WHERE note_id = $1`, [newer.note])).ok, 'I mark mine practiced');

// ── 3. An idea ──────────────────────────────────────────────────────────────
await clear();
const LIGHTS = await add(ANA, 'Harbor Lights');
await wait();
await clear();
const first = await idea(PRIYA, LIGHTS, 'Listen to the ending');
ok(!first.error && (await state(first.id)).status === 'pending', `a member suggests it (${first.error ?? 'saved'})`);
ok((await said(ANA)) === 'Song to practice · Harbor Lights | Priya suggests the band practices it. “Listen to the ending”', `the admin finds it in the bell (${await said(ANA)})`);
ok((await pushes(ANA)).length === 0, 'and no phone rings');
ok((await told(MARTA)).length === 0 && (await told(PRIYA)).length === 0, 'nobody else is told');
ok((await as(MARTA, `SELECT 1 FROM song_suggestions WHERE id = $1`, [first.id])).rows.length === 0, 'the other members don\'t read it');
await idea(PRIYA, LIGHTS, null, { kind: 'note' });
ok((await told(ANA)).length === 2 && (await pushes(ANA)).length === 1, 'a note right after it does ring');

// ── 4. One waiting ──────────────────────────────────────────────────────────
const second = await idea(PRIYA, LIGHTS, 'And the intro');
ok((await state(first.id)).status === 'withdrawn' && (await state(second.id)).status === 'pending' && (await told(ANA)).filter((n) => n.data.kind === 'practice').every((n) => n.data.suggestion_id !== first.id), 'a newer one takes the place of hers, in the bell too');
const joes = await idea(JOE, LIGHTS);
ok((await state(second.id)).status === 'pending' && (await state(joes.id)).status === 'pending', 'not of another member\'s');
const AWAY = await add(ANA, 'Put Away');
await q(`UPDATE songs SET status = 'archived' WHERE id = $1`, [AWAY]);
const soon = await add(ANA, 'Not For Long');
await wait();
await clear();
const waiting = await idea(PRIYA, soon);
await as(ANA, `UPDATE songs SET status = 'archived' WHERE id = $1`, [soon]);
ok((await state(waiting.id)).status === 'withdrawn' && (await told(ANA)).length === 0, 'the song put away takes the idea back, and its line in the bell');
ok(!!(await idea(PRIYA, MAYBE)).error && !!(await idea(PRIYA, AWAY)).error, 'not of a song suggested or put away');
ok(!!(await idea(PRIYA, LIGHTS, 'x', { as: MARTA })).error && !!(await idea(SUE, LIGHTS)).error, 'nor in somebody\'s name, nor from outside');

// ── 6. (first) An ask that reached nobody, and one of another song ──────────
await clear();
const none = await ask(ANA, LIGHTS, [SUE], 'x', { ideas: [second.id, joes.id] });
ok(!!none.error && (await state(second.id)).status === 'pending', 'an ask that reached nobody leaves the ideas waiting');
await q(`DELETE FROM rehearsal_notes WHERE id = $1`, [none.note]);
await ask(ANA, RADIO, [PRIYA], 'x', { ideas: [second.id] });
ok((await state(second.id)).status === 'pending' && (await sees(ANA, RADIO)).every((n) => n.idea_by === null), 'so does an ask of another song');
await forMe(PRIYA, LIGHTS, null, { ideas: [second.id, joes.id] });
ok((await state(second.id)).status === 'pending', 'and a member can\'t answer their own');

// ── 5. Sent ─────────────────────────────────────────────────────────────────
await clear();
const out = await ask(ANA, LIGHTS, [PRIYA, MARTA], 'Listen to the ending', { ideas: [second.id, joes.id] });
ok(!out.error && (await state(second.id)).status === 'accepted' && (await state(joes.id)).status === 'accepted' && (await state(joes.id)).reviewed_by === ANA, `sent: the ideas are accepted (${out.error ?? 'saved'})`);
ok((await said(MARTA)) === 'To practice · Harbor Lights | Ana: Listen to the ending (Priya, Joe’s idea)', `it says whose idea it was (${await said(MARTA)})`);
ok((await said(PRIYA)) === 'Da studiare · Harbor Lights | Ana: Listen to the ending (Idea tua)', `its author hears once, from the ask (${await said(PRIYA)})`);
ok((await said(JOE)) === 'Vorschlag angenommen · Harbor Lights | Ana hat deinen Vorschlag angenommen.', `the one not asked hears it was accepted (${await said(JOE)})`);
ok((await sees(MARTA, LIGHTS))[0].idea_by.join() === [PRIYA, JOE].join(), 'the song\'s line can say it too');
await ask(ANA, LIGHTS, [PRIYA, MARTA], 'Listen to the ending', { ideas: [second.id, joes.id], note: out.note });
ok((await told(JOE)).length === 1 && (await told(PRIYA)).length === 1, 'sent again after a lost answer: nobody hears twice');

// ── 7. Not now ──────────────────────────────────────────────────────────────
await clear();
const again = await idea(JOE, LIGHTS);
await clear();
const yes = await as(ANA, `SELECT bw_review_song_suggestion($1, 'accept')`, [again.id]);
ok(/Update BandWith/.test(yes.error ?? '') && (await state(again.id)).status === 'pending', 'an app that can\'t send it can\'t say yes');
ok(!!(await as(PRIYA, `SELECT bw_review_song_suggestion($1, 'reject')`, [again.id])).error, 'a member doesn\'t answer');
const no = await as(ANA, `SELECT bw_review_song_suggestion($1, 'reject')`, [again.id]);
ok(!no.error && (await state(again.id)).status === 'rejected' && (await said(JOE)) === 'Jetzt nicht · Harbor Lights | Ana bittet die Band vorerst nicht, ihn zu üben.', `not now (${no.error ?? (await said(JOE))})`);
ok((await one(`SELECT status FROM songs WHERE id = $1`, [LIGHTS])).status === 'learning', 'the song stays as it is');
const back = await idea(JOE, LIGHTS);
ok(!(await as(JOE, `SELECT bw_withdraw_song_suggestion($1)`, [back.id])).error && (await state(back.id)).status === 'withdrawn', 'and the author can take theirs back');
await clear();
const note = await idea(PRIYA, LIGHTS, null, { kind: 'note' });
await clear();
await as(ANA, `SELECT bw_review_song_suggestion($1, 'reject')`, [note.id]);
ok((await said(PRIYA)).startsWith('Suggerimento non accettato'), 'the other kinds keep their words');

// Another admin's sheet was open: what was refused or taken back is nobody's idea any more.
await clear();
const bridge = await ask(ANA, LIGHTS, [PRIYA], 'The bridge', { ideas: [again.id, back.id] });
ok((await said(PRIYA)).endsWith('Ana: The bridge') && (await state(again.id)).status === 'rejected' && (await one(`SELECT idea_by FROM rehearsal_notes WHERE id = $1`, [bridge.note])).idea_by === null, `an idea refused or taken back isn't credited (${await said(PRIYA)})`);

// Kept for me: nobody else can report it, which would hand its words over.
const secret = await forMe(MARTA, LIGHTS, 'private words');
const report = (by, what) => as(by, `SELECT bw_report_content($1, 'rehearsal_note', $2, 'spam', NULL, false)`, [VELVET, what]);
const spied = await report(PRIYA, secret.note);
ok((await one(`SELECT count(*)::int AS n FROM content_reports WHERE content_id = $1`, [secret.note])).n === 0, `what somebody keeps can't be reported by others (${spied.error ?? 'nothing said'})`);
const seen = await report(PRIYA, bridge.note);
ok(!seen.error, `an ask can (${seen.error ?? 'reported'})`);

// ── 8. The account, the song ────────────────────────────────────────────────
// Before Auth deletes the person, their name goes from what was sent (180).
await clear();
const martas = await idea(MARTA, LIGHTS);
const joes2 = await idea(JOE, LIGHTS);
await clear();
const intro = await ask(ANA, LIGHTS, [PRIYA], 'Marta plays the intro', { ideas: [martas.id] });
await as(ANA, `SELECT bw_review_song_suggestion($1, 'reject')`, [joes2.id]);
ok((await said(PRIYA)).endsWith('Ana: Marta plays the intro (Idea di Marta)'), `before (${await said(PRIYA)})`);
// The names they had then, and the language of the one who reads: whatever was written, it is written again.
await q(`UPDATE profiles SET full_name = 'Martha' WHERE id = $1`, [MARTA]);
await q(`UPDATE profiles SET preferred_language = 'fr' WHERE id = $1`, [PRIYA]);
await q(`SELECT bw_account_deletion_notifications($1)`, [MARTA]);
ok((await said(PRIYA)).endsWith('Ana: Marta plays the intro') && (await one(`SELECT idea_by FROM rehearsal_notes WHERE id = $1`, [intro.note])).idea_by === null, `whose idea it was is no longer said; the words are the admin's (${await said(PRIYA)})`);
await q(`UPDATE notifications SET body = replace(body, 'Ana:', 'Ana Rossi:') WHERE user_id = $1`, [PRIYA]);
await q(`SELECT bw_account_deletion_notifications($1)`, [ANA]);
await q(`UPDATE profiles SET preferred_language = 'it' WHERE id = $1`, [PRIYA]);
ok(!/Ana|Rossi/.test(await said(PRIYA)) && (await said(PRIYA)).endsWith(': Marta plays the intro'), `nor who asked (${await said(PRIYA)})`);
ok(!/Ana/.test(await said(JOE)) && /vorerst nicht/.test(await said(JOE)), `"Not now" stays "Not now" (${await said(JOE)})`);

// ── 8b ────────────────────────────────────────────────
const hers = await forMe(MARTA, LIGHTS, 'For me');
const last = await idea(MARTA, LIGHTS);
await q(`DELETE FROM auth.users WHERE id = $1`, [MARTA]);
ok(!(await one(`SELECT 1 FROM rehearsal_notes WHERE id = $1`, [hers.note])) && (await one(`SELECT count(*)::int AS n FROM rehearsal_notes WHERE only_me AND created_by IS NULL`)).n === 0, 'an account deleted: what it kept goes');
ok((await state(last.id)).status !== undefined, `its idea is still answered by the admins (${(await state(last.id)).status})`);
const other = await forMe(PRIYA, LIGHTS, 'x');
const gone = await as(ANA, `DELETE FROM songs WHERE id = $1`, [LIGHTS]);
ok(!gone.error && !(await one(`SELECT 1 FROM rehearsal_notes WHERE id = $1`, [other.note])) && (await state(last.id)).status !== 'pending', `the song deleted: nothing of it is left waiting (${gone.error ?? 'deleted'})`);

// ── 9. The migration ────────────────────────────────────────────────────────
for (const [file, n] of [['371_practice_from_members', 5], ['370_ask_to_practice', 4]]) {
  const check = await q(readFileSync(`${REPO}/supabase/checks/${file}.sql`, 'utf8'));
  ok(check.length === n && check.every((r) => r.ok === true), `${file}: every row true (${check.filter((r) => !r.ok).map((r) => r.what)})`);
}
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo leaves the database of before (${left.join('; ')})`);
await db.exec(mig);
ok((await q(readFileSync(`${REPO}/supabase/checks/371_practice_from_members.sql`, 'utf8'))).every((r) => r.ok === true), 'and it can be put back');
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
