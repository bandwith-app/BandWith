// Migration 370: a song asked for from its own page ("Ask to practice").
// On the whole real schema. Checks:
//   1. an admin asks two people: each is told once, in their language, the notice opens the song; nobody else;
//   2. no words: a sentence of the app's; the admin among those asked is not told of their own ask;
//   3. asked again: one ask a song for each person, the others' answers stay;
//   4. a new song and an ask: one notice, not two;
//   5. practiced: by who was asked, and only their own;
//   6. closed to a member, to another band's admin, to another band's song, to a suggested song, to who isn't in the band;
//   7. a rehearsal's note keeps its rehearsal, and an ask never gets one; a rehearsal's note tells nobody new;
//   8. the song deleted: its asks go, the rehearsals' notes stay;
//   9. twice, the check, the undo written in 370.
// Failing first: with /dev/null as 370 the first ask is refused.
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node ask_to_practice.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/370_ask_to_practice.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '369' });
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
let notes = 700;
/** As the app does: the note, then its people. */
const ask = async (by, song, people, words = null, band = VELVET, at = null, again = null) => {
  const note = again ?? id(notes++);
  const n = await as(by, `INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, song_id, song_title, preset, body, scope, status, asked_at) VALUES ($1, $2, NULL, current_date, $3, 'x', $4, $5, 'members', 'open', $6)`, [note, band, song, words ? null : 'review', words, at]);
  if (n.error) return { note, error: n.error };
  const a = await as(by, `INSERT INTO rehearsal_note_assignees (note_id, user_id) SELECT $1, unnest($2::uuid[])`, [note, people]);
  return { note, error: a.error };
};
const asked = (song) => q(`SELECT n.id, a.user_id, a.practised_at IS NOT NULL AS done FROM rehearsal_notes n JOIN rehearsal_note_assignees a ON a.note_id = n.id WHERE n.song_id = $1 AND n.event_id IS NULL ORDER BY a.user_id`, [song]);

// ── 1. Asked ────────────────────────────────────────────────────────────────
const RADIO = await add(ANA, 'Kitchen Radio');
await wait();
await clear();
const first = await ask(ANA, RADIO, [MARTA, PRIYA], 'Listen to the ending');
ok(!first.error, `an admin asks (${first.error ?? 'saved'})`);
ok((await said(MARTA)) === 'To practice · Kitchen Radio | Ana: Listen to the ending', `told at once (${await said(MARTA)})`);
ok((await said(PRIYA)) === 'Da studiare · Kitchen Radio | Ana: Listen to the ending', `in her language (${await said(PRIYA)})`);
ok((await pushes(MARTA)).length === 1 && (await pushes(PRIYA)).length === 1, 'each pushed once');
const row = (await told(MARTA))[0];
ok(row?.type === 'song_updated' && row?.data?.song_id === RADIO && row?.data?.practise === true, 'the notice opens that song, in the apps already out too');
ok((await told(ANA)).length === 0 && (await told(SUE)).length === 0, 'nobody else is told');

// ── 2. No words; me too ─────────────────────────────────────────────────────
await clear();
const LIGHTS = await add(ANA, 'Harbor Lights');
await wait();
await clear();
await ask(ANA, LIGHTS, [ANA, PRIYA]);
ok((await said(PRIYA)) === 'Da studiare · Harbor Lights | Ana ti chiede di studiarlo.', `with no words (${await said(PRIYA)})`);
ok((await told(ANA)).length === 0 && (await asked(LIGHTS)).length === 2, 'who asks, among them, has it to practice and no notice');

// ── 3. Again ────────────────────────────────────────────────────────────────
await as(PRIYA, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1 AND user_id = $2`, [first.note, PRIYA]);
await clear();
const again = await ask(ANA, RADIO, [MARTA], 'And the intro');
let now = await asked(RADIO);
ok(now.length === 2 && now.find((x) => x.user_id === MARTA)?.id === again.note && now.find((x) => x.user_id === PRIYA)?.done === true, 'asked again: the new one takes the place of hers; the other answer stays');
ok((await pushes(MARTA)).length === 1 && (await told(PRIYA)).length === 0, 'only she is told');
await ask(ANA, RADIO, [MARTA, PRIYA], 'All of it');
now = await asked(RADIO);
ok(now.length === 2 && new Set(now.map((x) => x.id)).size === 1, 'everybody again: one ask');
ok((await one(`SELECT count(*)::int AS n FROM rehearsal_notes WHERE song_id = $1`, [RADIO])).n === 1, 'and none left with nobody');

// Asked earlier with no signal, sent now; and one sent twice after a newer took its place.
await clear();
const kept = (await asked(RADIO))[0].id;
const late = await ask(ANA, RADIO, [MARTA], 'Asked this morning', VELVET, new Date(Date.now() - 3 * 3600_000).toISOString());
ok(!late.error && (await asked(RADIO)).every((x) => x.id === kept) && !(await one(`SELECT 1 FROM rehearsal_notes WHERE id = $1`, [late.note])), 'one asked earlier and sent only now never takes the place of a newer one');
ok((await told(MARTA)).length === 0, 'and tells nobody');
await ask(ANA, RADIO, [MARTA], 'And the intro', VELVET, new Date(Date.now() - 2 * 3600_000).toISOString(), again.note);
ok((await asked(RADIO)).every((x) => x.id === kept) && (await told(MARTA)).length === 0, 'nor one sent again after its place was taken');
const ahead = await ask(ANA, RADIO, [PRIYA], 'Clock ahead', VELVET, '2099-01-01T00:00:00Z');
ok((await one(`SELECT created_at <= now() AS ok FROM rehearsal_notes WHERE id = $1`, [ahead.note])).ok === true, 'a device with its clock ahead: asked now');

// ── 4. A song just added ────────────────────────────────────────────────────
await clear();
const BOATS = await add(ANA, 'Paper Boats');
await ask(ANA, BOATS, [MARTA], 'New one');
await wait();
ok((await types(MARTA)) === 'song_updated' && (await said(PRIYA)).startsWith('Nuovo brano · Paper Boats'), `one notice to who is asked, "New song" to the others (${await said(MARTA)})`);

// ── 5. Practiced ────────────────────────────────────────────────────────────
const boat = (await asked(BOATS))[0].id;
await as(PRIYA, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1`, [boat]);
ok((await asked(BOATS))[0].done === false, 'nobody marks it for somebody else');
await as(MARTA, `UPDATE rehearsal_note_assignees SET practised_at = now() WHERE note_id = $1`, [boat]);
ok((await asked(BOATS))[0].done === true, 'who was asked marks it practiced');

// ── 6. Closed ───────────────────────────────────────────────────────────────
ok(!!(await ask(MARTA, RADIO, [PRIYA], 'x')).error, 'a member can\'t ask');
ok(!!(await ask(SUE, RADIO, [MARTA], 'x')).error, 'nor another band\'s admin');
ok(!!(await ask(SUE, RADIO, [SUE], 'x', OWLS)).error, 'nor of another band\'s song');
const MAYBE = await add(ANA, 'Maybe', { status: 'suggested' });
ok(!!(await ask(ANA, MAYBE, [MARTA], 'x')).error, 'nor of a song only suggested');
ok(!!(await ask(ANA, RADIO, [SUE], 'x')).error, 'nor to who isn\'t in the band');
ok(!!(await as(ANA, `INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, song_id, body, scope, status) VALUES ($1, $2, NULL, current_date, $3, 'x', 'band', 'open')`, [id(690), VELVET, RADIO])).error, 'an ask is always to people');

// ── 7. The rehearsals' notes ────────────────────────────────────────────────
await clear();
const REHNOTE = id(691);
const wrote = await as(MARTA, `INSERT INTO rehearsal_notes (id, band_id, event_id, occurrence_date, song_id, body, scope, status) VALUES ($1, $2, $3, current_date, $4, 'Bridge', 'members', 'open')`, [REHNOTE, VELVET, REH, RADIO]);
const self = await as(MARTA, `INSERT INTO rehearsal_note_assignees (note_id, user_id) VALUES ($1, $2)`, [REHNOTE, MARTA]);
ok(!wrote.error && !self.error && (await told(MARTA)).length === 0, `a member's own rehearsal note as before, and no notice (${wrote.error ?? self.error ?? 'saved'})`);
ok((await asked(RADIO)).length === 2, 'it takes nobody\'s ask away');
await as(MARTA, `UPDATE rehearsal_notes SET event_id = NULL WHERE id = $1`, [REHNOTE]);
await as(ANA, `UPDATE rehearsal_notes SET event_id = NULL WHERE id = $1`, [REHNOTE]);
ok((await one(`SELECT event_id FROM rehearsal_notes WHERE id = $1`, [REHNOTE])).event_id === REH, 'it keeps its rehearsal');
await as(ANA, `UPDATE rehearsal_notes SET event_id = $2 WHERE id = $1`, [boat, REH]);
ok((await one(`SELECT event_id FROM rehearsal_notes WHERE id = $1`, [boat])).event_id === null, 'an ask never gets one');
ok((await one(`SELECT asked_at IS NULL AND created_at >= now() - interval '1 hour' AS ok FROM rehearsal_notes WHERE id = $1`, [REHNOTE])).ok === true, 'a rehearsal note keeps the time it was written');

// ── 8. The song deleted ─────────────────────────────────────────────────────
const gone = await as(ANA, `DELETE FROM songs WHERE id = $1`, [RADIO]);
ok(!gone.error && (await one(`SELECT count(*)::int AS n FROM rehearsal_notes WHERE band_id = $1 AND event_id IS NULL AND song_id IS NULL`, [VELVET])).n === 0, `the asks go with it (${gone.error ?? 'deleted'})`);
ok(!!(await one(`SELECT 1 FROM rehearsal_notes WHERE id = $1`, [REHNOTE])), 'the rehearsal\'s note stays');

// ── 9. The migration ────────────────────────────────────────────────────────
const check = await q(readFileSync(`${REPO}/supabase/checks/370_ask_to_practice.sql`, 'utf8'));
ok(check.length === 4 && check.every((r) => r.ok === true), `its check: every row true (${check.filter((r) => !r.ok).map((r) => r.what)})`);
await db.exec(undoOf(MIG));
const left = schemaDiff(before, await schemaOf(db));
ok(left.length === 0, `the undo leaves the database of before (${left.join('; ')})`);
console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
