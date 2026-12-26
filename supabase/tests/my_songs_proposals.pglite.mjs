// Migration 327: a song of My songs proposed to a band, and the admins' answer.
// On the whole real schema. Checks:
//   1. a new song: a copy without private things, one notice to the admins with the message, seen by
//      them and its author only; a song suggested the old way is still seen by everybody;
//   2. a newer one takes its place; taken back it was never there; accepted, everybody has it;
//   3. my version of the band's song: only what I changed, never the band's own news;
//   4. the answer: picked parts, a reason, nothing over what the admin didn't see, once;
//   5. an app that doesn't know a version is refused, and nothing is written;
//   6. an admin's own goes straight in; a band that already has one by that name shows it first;
//   7. who can't: a member the review, an outsider anything, a former member, somebody else's song;
//   8. the account goes: what waited goes, what was accepted stays;
//   9. a quiet song is quiet also when an admin saves it; nobody outside its band is told it is there;
//  10. who sings what stays with the band (fixtures/voice-lines.json, the app's rule too);
//  11. what is too long is not sent; the same song again and again is one push;
//  12. I leave, or my song goes: what waits is taken back.
// Failing first: with /dev/null as 327 there is no bw_propose_song (FAILs from the first line).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node my_songs_proposals.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/327_my_songs_proposals.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '326' });
const clean = await db.clone(); // to compare with, once undone
for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [LEO, MARTA, PRIYA, OTTO, SAM] = [1, 2, 3, 4, 5].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [HARBOR, FERRY, OLDWAY] = [21, 22, 23].map(id);
let at = db; // the database the helpers talk to
const q = async (sql, args = []) => (await at.query(sql, args)).rows;
const one = async (sql, args = []) => (await q(sql, args))[0];
/** As an app: the signed-in person's role and claims (null: signed out). */
const as = async (uid, sql, args = []) => {
  const claims = uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' };
  await at.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${JSON.stringify(claims)}'`);
  try {
    const r = await at.query(sql, args);
    await at.exec('COMMIT');
    return { rows: r.rows, n: /^\s*select/i.test(sql) ? r.rows.length : (r.affectedRows ?? 0) };
  } catch (e) {
    await at.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};
const rpc = async (uid, sql, args) => { const r = await as(uid, `SELECT ${sql} AS r`, args); return r.error ? { error: r.error } : r.rows[0].r; };
const propose = (uid, song, band, message = null, seen = null) => rpc(uid, 'bw_propose_song($1, $2, $3, $4)', [song, band, message, seen]);
const review = (uid, g, decision, parts = [], seen = null, reason = null) => rpc(uid, 'bw_review_song_version($1, $2, $3, $4, $5)', [g, decision, parts, reason, seen]);
const old = (uid, g, decision) => rpc(uid, 'bw_review_song_suggestion($1, $2)', [g, decision]);
const seenBy = async (song) => (await one(`SELECT bw_song_fields(s) AS f FROM songs s WHERE id = $1`, [song])).f;
const link = async (uid, song, band) => (await rpc(uid, 'bw_my_song_links($1)', [song])).find((l) => l.band_id === band);
const notes = (user) => q(`SELECT title, body, data, reference_id, type FROM notifications WHERE user_id = $1 ORDER BY created_at, id`, [user]);
// One notice a minute for a run of suggestions: each step here is a minute of its own.
const later = () => q(`UPDATE notifications SET created_at = created_at - interval '2 minutes'`);

for (const [u, n, lang] of [[LEO, 'Leo', 'en'], [MARTA, 'Marta', 'en'], [PRIYA, 'Priya', 'it'], [OTTO, 'Otto', 'en'], [SAM, 'Sam', 'en']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}.${lang}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email, preferred_language) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name, preferred_language = excluded.preferred_language`, [u, n, `${n.toLowerCase()}.${lang}@example.com`, lang]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $4)`, [VELVET, OWLS, PRIYA, LEO]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member'), ($4, $3, 'member')`, [VELVET, LEO, MARTA, OWLS]);
await q(`INSERT INTO songs (id, band_id, title, artist, status, key, bpm, lyrics, notes, vocal_parts) VALUES ($1, $2, 'Harbor Lights', 'Nora Whitfield', 'ready', 'G', 88, 'One line', 'Watch the ending', $3)`, [HARBOR, VELVET, JSON.stringify({ lead: [MARTA] })]);
const GRANTS = `GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON songs, setlists, setlist_songs TO authenticated, anon`;
await db.exec(`${GRANTS}; DELETE FROM notifications`);
await clean.exec(GRANTS);
const space = (await as(LEO, `SELECT bw_my_space(true) AS id`)).rows[0].id;
const write = async (uid, sp, f) => {
  // The recording is in Storage first, as the app does it (197 refuses a file that isn't there).
  await q(`INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES ('song-files', $1, $2, '{"size": 1000}') ON CONFLICT DO NOTHING`, [`${sp}/mine.mp3`, uid]);
  const r = await as(uid, `INSERT INTO songs (band_id, title, artist, status, key, bpm, lyrics, notes, audio_url, backing_track, vocal_parts, added_by) VALUES ($1, $2, $3, 'ready', $4, $5, $6, $7, $8, true, $9, $10) RETURNING id`,
  [sp, f.title, f.artist ?? null, f.key ?? 'D', f.bpm ?? 110, f.lyrics ?? 'My words', f.notes ?? null, `sb://song-files/${sp}/mine.mp3`, JSON.stringify({ lead: [uid] }), uid]);
  if (r.error) throw new Error(`a song written in ${sp}: ${r.error}`);
  return r.rows[0].id;
};

const early = await db.clone(); // for 9 to 12, each on its own

// ── 1. A new song ───────────────────────────────────────────────────────────
const kitchen = await write(LEO, space, { title: 'Kitchen Radio', notes: 'Slow start' });
await as(LEO, `INSERT INTO song_personal_notes (song_id, user_id, anchor, body) VALUES ($1, $2, '{"type": "song"}', 'Only mine')`, [kitchen, LEO]);
const sent = await propose(LEO, kitchen, VELVET, '  For the encore?  ');
ok(sent.status === 'pending' && sent.suggestion_id, `with the admins (${JSON.stringify(sent)})`);
const g1 = await one(`SELECT * FROM song_suggestions WHERE id = $1`, [sent.suggestion_id]);
const s1 = await one(`SELECT * FROM songs WHERE id = $1`, [g1.song_id]);
ok(g1.kind === 'new_song' && g1.message === 'For the encore?' && g1.from_my_songs && g1.created_by === LEO && g1.band_id === VELVET, 'one row of today\'s list, with the message');
ok(s1.status === 'suggested' && s1.band_id === VELVET && s1.lyrics === 'My words' && s1.notes === 'Slow start' && s1.bpm === 110, 'the whole song');
ok(s1.audio_url === null && s1.backing_track === false, 'my recording stays mine, and the band isn\'t told to play with it');
ok(!(await q(`SELECT 1 FROM song_personal_notes WHERE song_id = $1`, [s1.id])).length, 'my own note stays mine');
const told = await notes(PRIYA);
ok(told.length === 1 && told[0].title === 'Brano suggerito · Kitchen Radio' && /“For the encore\?”/.test(told[0].body), `the admin is told once, in their language (${told.map((n) => `${n.title}: ${n.body}`).join(' / ')})`);
ok(!(await notes(MARTA)).length, 'the others are not');
const sees = async (uid, song) => (await as(uid, `SELECT 1 FROM songs WHERE id = $1`, [song])).n === 1;
ok((await sees(PRIYA, s1.id)) && (await sees(LEO, s1.id)) && !(await sees(MARTA, s1.id)) && !(await sees(OTTO, s1.id)), 'seen by the admin and by who sent it, by nobody else');
await as(MARTA, `INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'The Old Way', 'suggested', $3)`, [OLDWAY, VELVET, MARTA]);
ok((await sees(LEO, OLDWAY)) && (await one(`SELECT from_my_songs AS f, message AS m FROM song_suggestions WHERE song_id = $1`, [OLDWAY])).f === false, 'a song suggested as before is still seen by the whole band');
ok((await link(LEO, kitchen, VELVET)).proposal.status === 'pending', 'on my song: waiting');
{
  await q(`INSERT INTO setlists (id, band_id, name) VALUES ($1, $2, 'Friday')`, [id(31), VELVET]);
  await as(PRIYA, `INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 1)`, [id(31), s1.id]);
  ok(await sees(MARTA, s1.id), 'the admin puts it in a setlist: the band sees it, no hole in the set');
  await q(`DELETE FROM setlist_songs WHERE song_id = $1`, [s1.id]);
}

// ── 2. Newer, taken back, accepted ──────────────────────────────────────────
await later();
await as(LEO, `UPDATE songs SET bpm = 112 WHERE id = $1`, [kitchen]);
const sent2 = await propose(LEO, kitchen, VELVET);
const waiting = await q(`SELECT s.title, s.bpm FROM songs s WHERE s.band_id = $1 AND s.status = 'suggested' AND s.id <> $2`, [VELVET, OLDWAY]);
ok(sent2.status === 'pending' && waiting.length === 1 && waiting[0].bpm === 112, 'a newer one takes its place: one waiting, as mine is now');
ok((await notes(PRIYA)).filter((n) => n.data.song_title === 'Kitchen Radio').length === 1, 'and one notice, for the newer');
await rpc(LEO, 'bw_withdraw_song_suggestion($1)', [sent2.suggestion_id]);
ok(!(await link(LEO, kitchen, VELVET)) && !(await q(`SELECT 1 FROM songs WHERE band_id = $1 AND title = 'Kitchen Radio'`, [VELVET])).length, 'taken back: it was never there');
await later();
const sent3 = await propose(LEO, kitchen, VELVET);
ok((await old(PRIYA, sent3.suggestion_id, 'accept')).status === 'accepted', 'accepted, by any app');
const l3 = await link(LEO, kitchen, VELVET);
ok(l3.proposal.status === 'accepted' && l3.proposal.reviewer === 'Priya' && JSON.stringify(l3.song) === '{}' && (await sees(MARTA, l3.source_song_id)), 'my song says so, by whom, and the whole band has it');
await later();
const no = await write(LEO, space, { title: 'Not For Us' });
const sentNo = await propose(LEO, no, VELVET);
await rpc(PRIYA, 'bw_review_song_suggestion($1, $2, $3)', [sentNo.suggestion_id, 'reject', 'Too slow for us']);
const lNo = await link(LEO, no, VELVET);
ok(lNo.song === null && lNo.proposal.status === 'rejected' && lNo.proposal.reason === 'Too slow for us' && lNo.proposal.kind === 'new_song', 'not this time: the reason reaches my song');
ok((await propose(LEO, no, VELVET)).status === 'pending', 'and it can be sent again');

// ── 3. My version of the band's song ────────────────────────────────────────
await rpc(LEO, 'bw_bring_songs($1, $2)', [VELVET, [HARBOR]]);
const harbor = (await rpc(LEO, 'bw_my_song_links()', [])).find((l) => l.source_song_id === HARBOR).song_id;
ok(/Nothing to propose/.test((await propose(LEO, harbor, VELVET)).error), 'the same as the band\'s: nothing to send');
await as(LEO, `UPDATE songs SET bpm = 92, notes = NULL, lyrics = E'One line\\nAnd a second' WHERE id = $1`, [harbor]);
await q(`UPDATE songs SET key = 'A' WHERE id = $1`, [HARBOR]);
await q(`DELETE FROM notifications`);
const v1 = await propose(LEO, harbor, VELVET, 'Tighter');
const forUndo = await db.clone(); // a version waiting, a song accepted
const g = await one(`SELECT * FROM song_suggestions WHERE id = $1`, [v1.suggestion_id]);
ok(g.kind === 'version' && g.song_id === HARBOR && JSON.stringify(Object.keys(g.proposed).sort()) === '["bpm","lyrics","notes","time_signature"]' && g.proposed.notes === null && g.proposed.bpm === 92, `what I changed, the emptied note too, and not the band's new key (${Object.keys(g.proposed).join(', ')})`);
ok(g.original.bpm === 88 && g.original.notes === 'Watch the ending', 'and how it was when I took it');
const n1 = await notes(PRIYA);
ok(n1.length === 1 && n1[0].title === 'Nuova versione · Harbor Lights' && n1[0].data.kind === 'version' && /Leo propone la sua versione/.test(n1[0].body) && /“Tighter”/.test(n1[0].body), `the admin is told (${n1[0]?.title}: ${n1[0]?.body})`);
ok((await seenBy(HARBOR)).bpm === 88, 'the band\'s song is as it was');
await later();
await as(LEO, `UPDATE songs SET bpm = 94 WHERE id = $1`, [harbor]);
const v2 = await propose(LEO, harbor, VELVET);
ok((await q(`SELECT status FROM song_suggestions WHERE kind = 'version' ORDER BY created_at, status DESC`)).map((r) => r.status).sort().join() === 'pending,withdrawn', 'a newer one takes its place');
for (const lang of ['en', 'it', 'es', 'fr', 'de', 'pt']) {
  const t = await one(`SELECT bw_song_suggestion_text('version.title', $1, '{"song": "X"}') AS a, bw_song_suggestion_text('version.body', $1, '{"who": "Y"}') AS b`, [lang]);
  ok(/X/.test(t.a) && /Y/.test(t.b) && (lang === 'en') === (t.a === 'New version · X'), `${lang}: ${t.a} / ${t.b}`);
}

// ── 5 before 4. An app that doesn't know a version ──────────────────────────
for (const [name, call] of [['accept', () => old(PRIYA, v2.suggestion_id, 'accept')], ['reject', () => old(PRIYA, v2.suggestion_id, 'reject')], ['the newer review', () => rpc(PRIYA, 'bw_review_song_suggestion_seen($1, $2, NULL, NULL, false, $3)', [v2.suggestion_id, 'accept', {}])]]) {
  ok(/Update BandWith to review this/.test((await call()).error), `an older app, ${name}: asked to update`);
}
ok((await one(`SELECT status FROM song_suggestions WHERE id = $1`, [v2.suggestion_id])).status === 'pending' && (await seenBy(HARBOR)).bpm === 88, 'and nothing is written');
ok(!!(await as(LEO, `INSERT INTO song_suggestions (band_id, song_id, kind, proposed) VALUES ($1, $2, 'version', '{"key": "B"}')`, [VELVET, HARBOR])).error, 'no app writes a version by itself');

// ── 4. The answer ───────────────────────────────────────────────────────────
const looked = await seenBy(HARBOR);
await q(`UPDATE songs SET bpm = 90 WHERE id = $1`, [HARBOR]);
const clash = await review(PRIYA, v2.suggestion_id, 'accept', ['tempo', 'words'], looked);
ok(clash.conflict === true && clash.current.bpm === 90 && (await seenBy(HARBOR)).lyrics === 'One line', 'the tempo changed while the admin was looking: shown, nothing written');
ok((await review(PRIYA, v2.suggestion_id, 'accept', ['words'])).conflict === true, 'nor when the app doesn\'t say what it showed');
ok(/Nothing chosen/.test((await review(PRIYA, v2.suggestion_id, 'accept', ['key'], await seenBy(HARBOR))).error) && /Unknown decision/.test((await review(PRIYA, v2.suggestion_id, 'maybe')).error), 'a part that wasn\'t sent, a decision that isn\'t one: refused');
await q(`DELETE FROM notifications`);
const yes = await review(PRIYA, v2.suggestion_id, 'accept', ['words', 'note'], await seenBy(HARBOR));
const after = await seenBy(HARBOR);
ok(yes.status === 'accepted_edited' && after.lyrics === 'One line\nAnd a second' && after.notes === null && after.bpm === 90 && after.key === 'A' && after.title === 'Harbor Lights', 'the words and the emptied note, as picked; the tempo and the key stay the band\'s');
ok(JSON.stringify((await one(`SELECT vocal_parts AS v FROM songs WHERE id = $1`, [HARBOR])).v) === JSON.stringify({ lead: [MARTA] }), 'who sings what is still the band\'s');
ok(JSON.stringify(Object.keys((await one(`SELECT applied AS a FROM song_suggestions WHERE id = $1`, [v2.suggestion_id])).a).sort()) === '["lyrics","notes"]', 'the row says what was taken');
ok((await notes(LEO)).some((n) => n.type === 'song_suggestion_reviewed' && n.data.status === 'accepted_edited') && (await notes(MARTA)).some((n) => n.type === 'song_updated' && n.data.fields.join() === 'lyrics,notes'), 'I hear the answer, the band hears its song changed');
ok((await notes(LEO)).map((n) => n.type).join() === 'song_suggestion_reviewed' && (await notes(MARTA)).map((n) => n.type).join() === 'song_updated' && !(await notes(PRIYA)).length, `one thing, one notice each: the answer to me, the change to the others (me: ${(await notes(LEO)).map((n) => n.type).join(', ')})`);
{
  const l = await link(LEO, harbor, VELVET);
  ok(l.base.lyrics === after.lyrics && l.base.notes === null && l.base.bpm === 88 && l.base.key === 'G', 'on my list: those parts are the same now; my tempo is still mine, the band\'s key still news');
}
ok(/already reviewed/.test((await review(PRIYA, v2.suggestion_id, 'reject')).error), 'answered once');
await later();
const v3 = await propose(LEO, harbor, VELVET);
ok(Object.keys((await one(`SELECT proposed AS p FROM song_suggestions WHERE id = $1`, [v3.suggestion_id])).p).sort().join() === 'bpm,time_signature', 'sent again: only what is still different, and not their key');
ok((await review(PRIYA, v3.suggestion_id, 'reject', [], null, ' Keep it slow ')).status === 'rejected' && (await link(LEO, harbor, VELVET)).proposal.reason === 'Keep it slow', 'no, with a reason');

// ── 6. An admin's own ───────────────────────────────────────────────────────
await q(`DELETE FROM notifications`);
const added = await propose(LEO, kitchen, OWLS);
const o = await one(`SELECT s.* FROM songs s WHERE s.band_id = $1 AND s.title = 'Kitchen Radio'`, [OWLS]);
ok(added.status === 'added' && o.status === 'learning' && o.added_by === LEO && !(await q(`SELECT 1 FROM song_suggestions WHERE band_id = $1`, [OWLS])).length, 'where I\'m an admin it is in, with nothing to approve');
await as(LEO, `UPDATE songs SET key = 'E' WHERE id = $1`, [kitchen]);
const before = await seenBy(o.id);
await q(`UPDATE songs SET bpm = 120 WHERE id = $1`, [o.id]);
ok((await propose(LEO, kitchen, OWLS, null, before)).status === 'conflict' && (await seenBy(o.id)).key === 'D', 'not over a song that changed while I was looking');
ok((await propose(LEO, kitchen, OWLS, null, await seenBy(o.id))).status === 'added' && (await seenBy(o.id)).key === 'E' && (await seenBy(o.id)).bpm === 120, 'my key goes in, their tempo stays');
ok((await link(LEO, kitchen, OWLS)).base.bpm === 112, 'and their tempo is still news on my list');
await q(`INSERT INTO songs (id, band_id, title, status, bpm, lyrics) VALUES ($1, $2, 'ferry song', 'ready', 96, 'Theirs')`, [FERRY, OWLS]);
const ferry = await write(LEO, space, { title: 'Ferry Song', bpm: 100 });
ok((await propose(LEO, ferry, OWLS)).status === 'linked' && (await seenBy(FERRY)).lyrics === 'Theirs' && (await q(`SELECT 1 FROM songs WHERE band_id = $1 AND lower(title) = 'ferry song'`, [OWLS])).length === 1, 'the band already has one by that name: linked, to look at what differs first');
ok((await link(LEO, ferry, OWLS)).base.lyrics === 'Theirs', 'with what differs to be seen');

// ── 7. Who can't ────────────────────────────────────────────────────────────
await later();
await as(LEO, `UPDATE songs SET title = 'Harbor Light' WHERE id = $1`, [harbor]);
const v4 = await propose(LEO, harbor, VELVET);
ok(/Only band admins/.test((await review(MARTA, v4.suggestion_id, 'accept', ['name'], await seenBy(HARBOR))).error) && /Only band admins/.test((await review(LEO, v4.suggestion_id, 'accept', ['name'], await seenBy(HARBOR))).error) && /Only band admins/.test((await review(OTTO, v4.suggestion_id, 'reject')).error), 'a member, the author, an outsider: no answer from them');
ok(!!(await as(null, `SELECT bw_propose_song($1, $2)`, [kitchen, VELVET])).error && !!(await as(null, `SELECT bw_review_song_version($1, 'reject')`, [v4.suggestion_id])).error, 'signed out: refused');
ok(/Not your/.test((await propose(MARTA, kitchen, VELVET)).error) && /Not your/.test((await propose(LEO, HARBOR, OWLS)).error) && /Not your/.test((await propose(LEO, kitchen, space)).error) && /Not your/.test((await propose(LEO, kitchen, id(99))).error), 'somebody else\'s song, the band\'s own, my place as a band, no band: refused');
ok(!(await as(MARTA, `SELECT 1 FROM song_suggestions WHERE id = $1`, [v4.suggestion_id])).n && (await as(PRIYA, `SELECT 1 FROM song_suggestions WHERE id = $1`, [v4.suggestion_id])).n === 1, 'a bandmate doesn\'t see what I sent, the admin does');
await q(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO]);
ok(/Not your/.test((await propose(LEO, kitchen, VELVET)).error), 'out of the band: nothing more to send');
ok(!(await q(`SELECT 1 FROM song_suggestions WHERE created_by = $1 AND status = 'pending'`, [LEO])).length, 'and what I had sent is taken back');
await q(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO]);
const v5 = await propose(LEO, harbor, VELVET);
ok(v5.status === 'pending' && (await propose(LEO, no, VELVET)).status === 'pending', 'back in it: sent again');
const inner = await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_pick_song_parts', 'bw_accept_song_parts', 'bw_suggest_my_song', 'bw_trg_my_songs_going', 'bw_song_proposal_fits', 'bw_keep_voice_parts', 'bw_tidy_voice_lines', 'bw_whole_line_voice', 'bw_is_lyric_heading', 'bw_without_chords', 'bw_take_back_my_proposal', 'bw_trg_my_songs_again', 'bw_trg_my_songs_left_band', 'bw_trg_my_songs_link_gone') AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))`);
ok(!inner.length, 'the inner ones can\'t be called');

// ── 8. The account goes ─────────────────────────────────────────────────────
{
  const waits = await q(`SELECT kind FROM song_suggestions WHERE created_by = $1 AND status = 'pending' ORDER BY kind`, [LEO]);
  ok(waits.map((r) => r.kind).join() === 'new_song,version', `waiting: a song and a version (${waits.map((r) => r.kind).join()})`);
  const others = (await one(`SELECT count(*)::int AS n FROM songs WHERE band_id = $1 AND status <> 'suggested'`, [VELVET])).n;
  await q(`DELETE FROM notifications WHERE user_id <> $1`, [PRIYA]);
  // Leo is Night Owls' only admin: Marta takes over first, as the app asks.
  await q(`UPDATE band_members SET role = 'admin' WHERE band_id = $1 AND user_id = $2`, [OWLS, MARTA]);
  await q(`SELECT bw_account_deletion_begin($1)`, [LEO]);
  await q(`SELECT bw_prepare_account_deletion($1)`, [LEO]);
  ok(!(await q(`SELECT 1 FROM song_suggestions WHERE status = 'pending' AND from_my_songs`)).length && !(await q(`SELECT 1 FROM songs WHERE title = 'Not For Us'`)).length, 'what waited goes');
  ok(!(await notes(PRIYA)).some((n) => n.reference_id === v5.suggestion_id), 'with its notices');
  ok((await one(`SELECT count(*)::int AS n FROM songs WHERE band_id = $1 AND status <> 'suggested'`, [VELVET])).n === others && (await seenBy(HARBOR)).lyrics.endsWith('second') && (await q(`SELECT 1 FROM songs WHERE band_id = $1 AND title = 'Kitchen Radio'`, [VELVET])).length === 1, 'what the band accepted stays');
  ok((await q(`SELECT 1 FROM songs WHERE id = $1`, [OLDWAY])).length === 1, 'and what somebody else suggested');
  await q(`DELETE FROM auth.users WHERE id = $1`, [LEO]);
  ok(!(await q(`SELECT 1 FROM song_links`)).length && !(await q(`SELECT 1 FROM bands WHERE personal_owner IS NOT NULL`)).length, 'nothing of My songs is left');
}
{
  // Without the app's own steps: Auth removes the person and all goes by itself.
  await q(`UPDATE band_members SET role = 'member' WHERE user_id = $1 AND band_id = $2`, [MARTA, VELVET]);
  const sp = (await as(MARTA, `SELECT bw_my_space(true) AS id`)).rows[0].id;
  const song = await write(MARTA, sp, { title: 'Last Call' });
  ok((await propose(MARTA, song, VELVET)).status === 'pending', 'one more waiting');
  await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin')`, [OWLS, SAM]);
  await q(`DELETE FROM auth.users WHERE id = $1`, [MARTA]);
  ok(!(await q(`SELECT 1 FROM songs WHERE title = 'Last Call'`)).length && !(await q(`SELECT 1 FROM song_suggestions WHERE from_my_songs AND status = 'pending'`)).length, 'the person removed straight away: the same');
}

// ── 9. Quiet, whoever saves it ──────────────────────────────────────────────
{
  at = await early.clone();
  const song = await write(LEO, space, { title: 'Secret Tune' });
  const sent = await propose(LEO, song, VELVET);
  const s = (await one(`SELECT song_id AS id FROM song_suggestions WHERE id = $1`, [sent.suggestion_id])).id;
  await q(`DELETE FROM notifications`);
  await as(PRIYA, `UPDATE songs SET lyrics = 'A word better' WHERE id = $1`, [s]);
  ok((await rpc(PRIYA, `bw_notify_song_updated($1, ARRAY['lyrics'])`, [s])) === 0 && !(await q(`SELECT 1 FROM notifications`)).length, 'an admin saves it while it waits: nobody is told its title');
  ok((await rpc(MARTA, 'bw_song_proposed_quietly($1)', [s])) === true && (await rpc(OTTO, 'bw_song_proposed_quietly($1)', [s])) === null && (await rpc(OTTO, 'bw_song_proposed_quietly($1)', [id(99)])) === null, 'nobody outside its band is told it waits: the same answer as for no song');
  ok(!!(await as(null, `SELECT bw_song_proposed_quietly($1)`, [s])).error, 'signed out: refused');
  await old(PRIYA, sent.suggestion_id, 'accept');
  ok((await rpc(PRIYA, `bw_notify_song_updated($1, ARRAY['lyrics'])`, [s])) === 1 && (await notes(MARTA)).some((n) => n.type === 'song_updated') && (await notes(LEO)).map((n) => n.type).join() === 'song_suggestion_reviewed', 'accepted and saved in one go: news for the band, and I have my answer already');
  await q(`DELETE FROM notifications`);
  await q(`UPDATE song_suggestions SET reviewed_at = now() - interval '2 minutes' WHERE id = $1`, [sent.suggestion_id]);
  ok((await rpc(PRIYA, `bw_notify_song_updated($1, ARRAY['lyrics'])`, [s])) === 2, 'later, a change is news as for any song, for me too');
  const byHand = (kind, mine) => as(MARTA, `INSERT INTO song_suggestions (band_id, song_id, kind, proposed, created_by, from_my_songs) VALUES ($1, $2, $3, '{"note": "Slower"}', $4, $5)`, [VELVET, HARBOR, kind, MARTA, mine]);
  ok(!!(await byHand('note', true)).error && !(await byHand('note', false)).error, 'no app says by itself that something comes from My songs; a plain note is sent as before');
}

// ── 9b. One thing, one notice ───────────────────────────────────────────────
{
  at = await early.clone();
  const told = async (u) => (await notes(u)).map((n) => n.type).join();
  const add = async (by, kind, proposed) => (await one(`INSERT INTO song_suggestions (band_id, song_id, kind, proposed, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [VELVET, HARBOR, kind, proposed, by])).id;
  for (const [kind, proposed] of [['lyrics', '{"lyrics": "One line, better"}'], ['note', '{"note": "Slower at the end"}']]) {
    const g = await add(MARTA, kind, proposed);
    await q(`DELETE FROM notifications`);
    ok(!(await old(PRIYA, g, 'accept')).error && (await told(MARTA)) === 'song_suggestion_reviewed' && (await told(LEO)) === 'song_updated', `a member's ${kind}, as sent today, accepted: the answer to her, the change to the others (${await told(MARTA)})`);
  }
  // Somebody else's change, or an answer that was no, takes nothing away.
  const g = await add(MARTA, 'lyrics', '{"lyrics": "Another line"}');
  await old(PRIYA, g, 'reject');
  await q(`DELETE FROM notifications`);
  ok((await rpc(PRIYA, `bw_notify_song_updated($1, ARRAY['key'])`, [HARBOR])) === 1, 'the two accepted a moment ago still speak for this admin');
  await q(`UPDATE song_suggestions SET reviewed_at = now() - interval '2 minutes' WHERE status <> 'rejected' AND reviewed_at IS NOT NULL`);
  await q(`DELETE FROM notifications`);
  ok((await rpc(PRIYA, `bw_notify_song_updated($1, ARRAY['key'])`, [HARBOR])) === 2, 'a no is not the news of a change: she is told');
  await q(`DELETE FROM notifications`);
  await q(`UPDATE song_suggestions SET status = 'accepted', reviewed_at = now() WHERE id = $1`, [g]);
  ok((await rpc(LEO, `bw_notify_song_updated($1, ARRAY['key'])`, [HARBOR])) === 2 && (await told(MARTA)) === 'song_updated', 'nor is another person\'s change');
}

// ── 10. Who sings what ──────────────────────────────────────────────────────
{
  at = await early.clone();
  for (const c of JSON.parse(readFileSync(`${REPO}/supabase/tests/fixtures/voice-lines.json`, 'utf8')).cases) {
    const r = await q(`SELECT bw_keep_voice_parts($1, $2) AS t`, [c.band, c.text]).catch((e) => [{ t: e.message }]);
    ok(r[0].t === c.kept, `${c.name}${r[0].t === c.kept ? '' : `: ${JSON.stringify(r[0].t)}`}`);
  }
  // [the band's, the new words, what the app's keepVoiceParts makes of them]: voiceParts.keep.test.ts holds the app to it.
  const random = JSON.parse(readFileSync(`${REPO}/supabase/tests/fixtures/voice-lines-random.json`, 'utf8'));
  const wrong = [];
  for (const [band, text, kept] of random) if ((await one(`SELECT bw_keep_voice_parts($1, $2) AS t`, [band, text])).t !== kept) wrong.push([band, text]);
  ok(random.length === 300 && !wrong.length, `300 random texts: the same as the app${wrong.length ? `, but ${wrong.length}: ${JSON.stringify(wrong[0])}` : ''}`);
  const took = Date.now();
  await q(`SELECT bw_keep_voice_parts('{bv}x{/bv}' || repeat(E'\\na', 40000), repeat(E'b\\n', 49999))`).catch(() => undefined);
  ok(Date.now() - took < 5000, `the longest words in ${Date.now() - took} ms`);
  for (const [what, piece] of [['voices', '{bv} {v2}'], ['chords and voices', '[Am]{bv}'], ['spaces', '{bv}     ']]) {
    const line = piece.repeat(Math.floor(100000 / piece.length));
    const from = Date.now();
    for (let i = 0; i < 6; i++) await q(`SELECT bw_keep_voice_parts($1, 'one')`, [line]);
    ok(Date.now() - from < 2500, `six times one line of 100,000 characters, all ${what}: ${Date.now() - from} ms`);
  }
  const long = `{bv}${'la '.repeat(700)}{/bv}`;
  ok((await one(`SELECT bw_keep_voice_parts($1, $2) AS t`, [`${long}\nTwo`, `${long.slice(4, -5)}\nDue`])).t === `${long}\nDue`, 'a very long line of the band stays as it wrote it');
  await rpc(LEO, 'bw_bring_songs($1, $2)', [VELVET, [HARBOR]]);
  const mine = (await rpc(LEO, 'bw_my_song_links()', []))[0].song_id;
  // The band says who sings after I took the song; in mine everybody sings it all.
  await q(`UPDATE songs SET lyrics = E'One line\n{bv}Ooh, ooh{/bv}\n{all}Harbor lights{/all}' WHERE id = $1`, [HARBOR]);
  await as(LEO, `UPDATE songs SET lyrics = E'{all}Uno line{/all}\n{all}Ooh, ooh{/all}\n{all}Harbor nights{/all}' WHERE id = $1`, [mine]);
  const v = await propose(LEO, mine, VELVET);
  const r = await review(PRIYA, v.suggestion_id, 'accept', ['words'], await seenBy(HARBOR));
  const now = (await seenBy(HARBOR)).lyrics;
  ok(r.status === 'accepted' && now === 'Uno line\n{bv}Ooh, ooh{/bv}\n{all}Harbor nights{/all}', `the new words, the band's own voices (${JSON.stringify(now)})`);
  ok((await link(LEO, mine, VELVET)).proposal.status === 'accepted' && /Nothing to propose/.test((await propose(LEO, mine, VELVET)).error), 'and mine has nothing left to propose');
}

// ── 11. Too long, too often ─────────────────────────────────────────────────
{
  at = await early.clone();
  await q(`INSERT INTO vault.secrets (name, secret) VALUES ('bw_project_url', 'https://example.test'), ('bw_push_dispatch_secret', 'y') ON CONFLICT (name) DO NOTHING`);
  const long = await write(LEO, space, { title: 'Long One', lyrics: 'a'.repeat(100001) });
  const heavy = await write(LEO, space, { title: 'Heavy One', notes: 'b'.repeat(3000000) });
  ok(/too long/.test((await propose(LEO, long, VELVET)).error) && /too long/.test((await propose(LEO, heavy, VELVET)).error), 'words over 100,000 characters, three megabytes of notes: not sent');
  await rpc(LEO, 'bw_bring_songs($1, $2)', [VELVET, [HARBOR]]);
  const mine = (await rpc(LEO, 'bw_my_song_links()', [])).find((l) => l.source_song_id === HARBOR).song_id;
  for (const [f, n] of [['lyrics', 100001], ['notes', 3000000]]) {
    await as(LEO, `UPDATE songs SET ${f} = $1 WHERE id = $2`, ['c'.repeat(n), mine]);
    ok(/too long/.test((await propose(LEO, mine, VELVET)).error), `my version of a band's song, ${f}: neither`);
    await as(LEO, `UPDATE songs SET ${f} = $1 WHERE id = $2`, [f === 'lyrics' ? 'One line' : 'Watch the ending', mine]);
  }
  ok(!(await q(`SELECT 1 FROM song_suggestions`)).length && !(await q(`SELECT 1 FROM songs WHERE band_id = $1 AND status = 'suggested'`, [VELVET])).length, 'and nothing of them is left in the band');
  await as(LEO, `UPDATE songs SET lyrics = $1 WHERE id = $2`, ['a'.repeat(100000), long]);
  ok((await propose(LEO, long, VELVET)).status === 'pending', 'just within: sent');

  const pushes = async () => (await one(`SELECT count(*)::int AS n FROM net.calls WHERE body::text LIKE '%song_suggestion%'`)).n;
  const told = () => notes(PRIYA);
  await q(`DELETE FROM notifications`);
  await q(`UPDATE song_suggestions SET created_at = created_at - interval '1 hour'`);
  const start = await pushes();
  const song = await write(LEO, space, { title: 'Again' });
  let last = await propose(LEO, song, VELVET);
  ok((await pushes()) - start === 1 && (await told()).length === 1, 'the first time: a push');
  for (let i = 0; i < 3; i++) {
    await rpc(LEO, 'bw_withdraw_song_suggestion($1)', [last.suggestion_id]);
    await as(LEO, `UPDATE songs SET title = $1 WHERE id = $2`, [`Again ${i}`, song]);
    last = await propose(LEO, song, VELVET);
  }
  await as(LEO, `UPDATE songs SET bpm = 90 WHERE id = $1`, [mine]);
  let v = await propose(LEO, mine, VELVET);
  ok(last.status === 'pending' && (await pushes()) - start === 1 && (await told()).length === 1, `taken back and sent again, under another name too: in the list, no more pushes (${(await pushes()) - start})`);
  await q(`UPDATE song_suggestions SET created_at = created_at - interval '2 minutes'`);
  await later();
  await rpc(LEO, 'bw_withdraw_song_suggestion($1)', [v.suggestion_id]);
  v = await propose(LEO, mine, VELVET);
  ok((await pushes()) - start === 1, 'two minutes later, the same song: still none');
  const other = await write(LEO, space, { title: 'Another' });
  await q(`UPDATE song_suggestions SET created_at = created_at - interval '2 minutes'`);
  await later();
  await propose(LEO, other, VELVET);
  ok((await pushes()) - start === 2, 'another song: its own push');
  await q(`UPDATE song_suggestions SET created_at = created_at - interval '6 minutes'`);
  await later();
  await as(LEO, `UPDATE songs SET bpm = 91 WHERE id = $1`, [mine]);
  await propose(LEO, mine, VELVET);
  ok((await pushes()) - start === 3, 'a while later, a newer one: a push again');
}

// ── 12. I leave, or my song goes ────────────────────────────────────────────
const waitingFor = async () => {
  await rpc(LEO, 'bw_bring_songs($1, $2)', [VELVET, [HARBOR]]);
  const mine = (await rpc(LEO, 'bw_my_song_links()', [])).find((l) => l.source_song_id === HARBOR).song_id;
  await as(LEO, `UPDATE songs SET bpm = 93 WHERE id = $1`, [mine]);
  const version = (await propose(LEO, mine, VELVET)).suggestion_id;
  const song = await write(LEO, space, { title: 'Quiet One' });
  const fresh = (await propose(LEO, song, VELVET)).suggestion_id;
  const played = await write(LEO, space, { title: 'Already Played' });
  const inSet = (await propose(LEO, played, VELVET)).suggestion_id;
  await q(`INSERT INTO setlists (id, band_id, name) VALUES ($1, $2, 'Friday')`, [id(31), VELVET]);
  await q(`INSERT INTO setlist_songs (setlist_id, song_id, position) SELECT $1, song_id, 1 FROM song_suggestions WHERE id = $2`, [id(31), inSet]);
  await as(LEO, `INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'The Old Way', 'suggested', $3)`, [OLDWAY, VELVET, LEO]);
  return { version, fresh, inSet, mine, song, played };
};
const statusOf = async (g) => (await one(`SELECT status FROM song_suggestions WHERE id = $1`, [g])).status;
const inBand = async (title) => (await q(`SELECT 1 FROM songs WHERE band_id = $1 AND title = $2`, [VELVET, title])).length === 1;
for (const [how, leave] of [
  ['an admin takes me out', () => as(PRIYA, `UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO])],
  ['I leave', () => q(`DELETE FROM band_members WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO])],
]) {
  at = await early.clone();
  await at.exec(`GRANT SELECT, UPDATE, DELETE ON band_members TO authenticated`);
  const w = await waitingFor();
  const gone = await leave();
  ok(!gone.error && (await statusOf(w.version)) === 'withdrawn' && (await statusOf(w.fresh)) === 'withdrawn' && !(await inBand('Quiet One')), `${how}: my version and my quiet song are taken back${gone.error ? `: ${gone.error}` : ''}`);
  ok(!(await q(`SELECT 1 FROM notifications WHERE type = 'song_suggestion' AND reference_id = ANY ($1)`, [[w.version, w.fresh]])).length && /already reviewed/.test((await review(PRIYA, w.version, 'accept', ['tempo'], await seenBy(HARBOR))).error), 'with their notices; there is nothing left to accept');
  ok((await statusOf(w.inSet)) === 'pending' && (await inBand('Already Played')) && (await inBand('The Old Way')), 'what the band already plays stays for the admins to answer, and so does a song suggested as before');
  ok((await q(`SELECT 1 FROM songs WHERE band_id = $1`, [space])).length === 3, 'mine are all still mine');
}
{
  at = await early.clone();
  const w = await waitingFor();
  await as(LEO, `DELETE FROM songs WHERE id = ANY ($1)`, [[w.mine, w.song]]);
  ok((await statusOf(w.version)) === 'withdrawn' && (await statusOf(w.fresh)) === 'withdrawn' && !(await inBand('Quiet One')) && (await inBand('Harbor Lights')), 'I delete my songs: what waits of them is taken back, the band\'s song stays');
  await old(PRIYA, w.inSet, 'accept');
  await as(LEO, `DELETE FROM songs WHERE id = $1`, [w.played]);
  ok((await statusOf(w.inSet)) === 'accepted' && (await inBand('Already Played')), 'what a band accepted stays the band\'s');
  await waitingFor().catch(() => undefined);
  await q(`DELETE FROM bands WHERE id = $1`, [VELVET]);
  ok(!(await q(`SELECT 1 FROM song_suggestions`)).length && (await q(`SELECT 1 FROM songs WHERE band_id = $1`, [space])).length > 0, 'the band goes with things waiting: nothing stops it, mine stay');
}
for (const [how, go] of [
  ['my account goes', async () => {
    await q(`UPDATE band_members SET role = 'admin' WHERE band_id = $1 AND user_id = $2`, [OWLS, MARTA]);
    await q(`SELECT bw_account_deletion_begin($1)`, [LEO]);
    await q(`SELECT bw_prepare_account_deletion($1)`, [LEO]);
    await q(`DELETE FROM auth.users WHERE id = $1`, [LEO]);
  }],
  ['the person removed straight away', async () => {
    await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = 'admin'`, [OWLS, SAM]);
    await q(`DELETE FROM auth.users WHERE id = $1`, [LEO]);
  }],
]) {
  at = await early.clone();
  await waitingFor();
  await go();
  const played = await one(`SELECT s.id, s.status, s.added_by, (SELECT count(*)::int FROM setlist_songs r WHERE r.song_id = s.id) AS sets FROM songs s WHERE s.band_id = $1 AND s.title = 'Already Played'`, [VELVET]);
  ok(played?.status === 'suggested' && played.added_by === null && played.sets === 1 && !(await inBand('Quiet One')), `${how}: the song in a setlist stays there, with nobody's name; the other goes`);
  await as(PRIYA, `UPDATE songs SET status = 'learning' WHERE id = $1`, [played?.id ?? id(99)]);
  ok((await one(`SELECT status FROM songs WHERE id = $1`, [played?.id ?? id(99)]))?.status === 'learning', 'and an admin can still approve it');
}
at = db;

// ── The undo written in 327, run as written ─────────────────────────────────
{
  const u = forUndo;
  await u.exec(`INSERT INTO songs (id, band_id, title, status, added_by) VALUES ('${id(28)}', '${space}', 'Not For Everyone', 'ready', '${LEO}');
    SET request.jwt.claims = '${JSON.stringify({ sub: LEO, role: 'authenticated' })}'; SELECT bw_propose_song('${id(28)}', '${VELVET}'); RESET request.jwt.claims;`);
  const n = async (sql) => (await u.query(`SELECT count(*)::int AS n FROM ${sql}`)).rows[0].n;
  ok((await n(`song_suggestions WHERE from_my_songs AND status = 'pending'`)) === 3 && (await n(`songs WHERE band_id = '${VELVET}' AND title = 'Not For Everyone'`)) === 1, 'two new songs and a version waiting');
  const kept = await n(`songs WHERE band_id = '${VELVET}' AND status <> 'suggested'`);
  let said = null;
  try { await u.exec(undoOf(MIG)); } catch (e) { said = e.message; }
  if (said) await u.exec('ROLLBACK');
  const left = schemaDiff(await schemaOf(clean), await schemaOf(u));
  ok(!said && !left.length, `undone: the schema is what it was${said ? `: ${said}` : ''}${left.slice(0, 12).map((x) => `\n       ${x}`).join('')}`);
  ok(!(await n(`songs WHERE band_id = '${VELVET}' AND title = 'Not For Everyone'`)) && !(await n(`song_suggestions WHERE song_title = 'Not For Everyone' OR kind = 'version'`)), 'what waited is not left for the whole band to see');
  ok((await n(`songs WHERE band_id = '${VELVET}' AND status <> 'suggested'`)) === kept && (await n(`songs WHERE id = '${id(28)}'`)) === 1, 'the band keeps what it accepted, and I keep mine');
  ok((await n(`song_suggestions WHERE song_id = '${OLDWAY}' AND status = 'pending'`)) === 1, 'a song suggested as before still waits');
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
