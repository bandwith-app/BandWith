// Migration 346: songs.score_shift, how far the band has moved a song from its digital score's file. On the whole
// real schema. Checks:
//   1. the column: 0 on every song, -11..11, read and written by people signed in; a save without it keeps it;
//   2. a score file added, replaced or removed puts it at 0; the same file saved again keeps it;
//   3. an app that doesn't send it moves key and chords: the number follows; a hand correction of the key doesn't;
//   4. a copy to another band starts at 0; between My songs and the band the interval travels, never the number;
//      a new file resets the copies linked to the song;
//   5. run twice leaves the same, and the undo written in 346 gives back the schema from before.
// Failing first: with /dev/null as 346 there is no score_shift (ERROR).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node song_score_shift.pglite.mjs <repo>
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/346_song_score_shift.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '344' });
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects, songs TO authenticated`);
const before = await schemaOf(db);
const mig = readFileSync(MIG, 'utf8');
for (let i = 0; i < 2; i++) await db.exec(mig); // twice: same result
const checked = (await db.query(readFileSync(`${REPO}/supabase/checks/346_song_score_shift.sql`, 'utf8'))).rows;

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [PRIYA, LEO] = [1, 2].map(id);
const [VELVET, OWLS] = [11, 12].map(id);
const [HARBOR] = [21].map(id);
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
const rpc = async (uid, sql, args) => { const r = await as(uid, `SELECT ${sql} AS r`, args); if (r.error) console.log('     ', r.error); return r.error ? { error: r.error } : r.rows[0].r; };

for (const [u, n] of [[PRIYA, 'Priya'], [LEO, 'Leo']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $3), ($2, 'Night Owls', $3)`, [VELVET, OWLS, PRIYA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $3, 'member'), ($1, $4, 'admin'), ($2, $4, 'admin') ON CONFLICT (band_id, user_id) DO UPDATE SET role = excluded.role`, [VELVET, OWLS, LEO, PRIYA]);
await q(`INSERT INTO songs (id, band_id, title, status, key, bpm) VALUES ($1, $2, 'Harbor Lights', 'ready', 'F', 90)`, [HARBOR, VELVET]);
const shift = async (song = HARBOR) => (await one(`SELECT score_shift AS n FROM songs WHERE id = $1`, [song])).n;
const move = (n, key, song = HARBOR, uid = PRIYA) => as(uid, `UPDATE songs SET score_shift = $2, key = $3 WHERE id = $1`, [song, n, key]);

// ── 1. The column ───────────────────────────────────────────────────────────
ok(checked.length === 5 && checked.every((r) => r.ok), `its own check says yes (${checked.filter((r) => !r.ok).map((r) => r.what)})`);
ok((await shift()) === 0, 'a song starts at 0');
ok(!(await move(2, 'G')).error && (await shift()) === 2, 'an admin writes it with the key');
ok(!!(await move(12, 'F')).error && !!(await move(-12, 'F')).error, 'outside -11..11: refused');
await as(PRIYA, `UPDATE songs SET bpm = 92 WHERE id = $1`, [HARBOR]);
ok((await shift()) === 2, 'a save without it (an app from before) keeps it');
ok((await as(LEO, `SELECT score_shift FROM songs WHERE id = $1`, [HARBOR])).rows[0]?.score_shift === 2, 'a member reads it');

// ── 2. The score file ───────────────────────────────────────────────────────
let n = 100;
const newFile = async (song, name) => {
  const path = `${VELVET}/${song}/${name}.musicxml`;
  await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-scores', $1, '{"size": 100}') ON CONFLICT DO NOTHING`, [path]);
  const r = await rpc(PRIYA, `bw_save_score($1, $2, 'a.musicxml', '[{"id": "P1", "name": "Voice"}]'::jsonb, NULL, 'file', '{}'::jsonb)`, [song, path]);
  if (r?.error) throw new Error(r.error);
};
await newFile(HARBOR, 'one');
ok((await shift()) === 0, 'a score added: 0');
await move(3, 'G#');
await newFile(HARBOR, 'one');
ok((await shift()) === 3, 'the same file saved again keeps it');
await newFile(HARBOR, 'two');
ok((await shift()) === 0, 'another file: 0');
await move(-2, 'Eb');
await rpc(PRIYA, `bw_remove_score($1)`, [HARBOR]);
ok((await shift()) === 0, 'removed: 0');

// ── 3. A change from an app that doesn't know the number ────────────────────
const CHART = (...chords) => JSON.stringify({ sections: [{ label: 'A', bars: chords.map((c) => ({ chords: [c] })) }] });
const WORDS = '[F]Night [Bb]ferry [C7]home';
const UP2 = '[G]Night [C]ferry [D7]home';
/** A band song with a score, moved `by` from its file. */
const scored = async (title, { key = 'F', lyrics = WORDS, chart = null, by = 0 } = {}) => {
  const song = id(++n);
  await q(`INSERT INTO songs (id, band_id, title, status, key, lyrics, chord_chart) VALUES ($1, $2, $3, 'ready', $4, $5, $6)`, [song, VELVET, title, key, lyrics, chart]);
  await newFile(song, 'one');
  if (by) await q(`UPDATE songs SET score_shift = $2 WHERE id = $1`, [song, by]);
  return song;
};
const set = async (song, cells, uid = PRIYA) => {
  const cols = Object.keys(cells);
  const r = await as(uid, `UPDATE songs SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`, [song, ...cols.map((c) => cells[c])]);
  if (r.error) console.log('     ', r.error);
};

let s = await scored('Old up');
await set(s, { key: 'G', lyrics: UP2 });
ok((await shift(s)) === 2, 'an app from before transposes (key and words): the notes move too');
await set(s, { key: 'F', lyrics: WORDS });
ok((await shift(s)) === 0, 'and back');
s = await scored('Old chart', { lyrics: '', chart: CHART('F', 'Bb', 'C7'), by: 5 });
await set(s, { key: 'G', chord_chart: CHART('G', 'C', 'D7') });
ok((await shift(s)) === -5, 'key and chart: added to what it had, the nearest way round');
s = await scored('Old 189');
await rpc(PRIYA, `bw_save_song_lyrics($1, $2, $3, '{"key": "G"}'::jsonb)`, [s, UP2, WORDS]);
ok((await shift(s)) === 2, 'through 189 too');
s = await scored('Label only');
await set(s, { key: 'G' });
ok((await shift(s)) === 0, 'a key corrected by hand alone moves nothing');
await set(s, { key: 'A', lyrics: '[F]Night [Bb]ferries [C7]home' });
ok((await shift(s)) === 0, 'nor with a typo put right in the words');
s = await scored('Relabel', { key: 'C', lyrics: '[C]La [Am]la' });
await set(s, { key: 'Am', lyrics: '[C]La la [Am]la' });
ok((await shift(s)) === 0, 'C called A minor: not a transpose');
s = await scored('No key', { key: null, lyrics: '[Chorus]', chart: CHART('C', 'F', 'G') });
await set(s, { chord_chart: CHART('D', 'G', 'A') });
ok((await shift(s)) === 2, 'no key: all the chords moved together say it');
await set(s, { chord_chart: CHART('D', 'G', 'B') });
ok((await shift(s)) === 2, 'one chord changed is not a move');
s = await scored('New app');
await set(s, { key: 'G', lyrics: UP2, score_shift: 2 });
ok((await shift(s)) === 2, 'an app that sends the number: not counted twice');

// ── 4. Between bands and My songs: the interval, never the number ───────────
const space = (await as(LEO, `SELECT bw_my_space(true) AS id`)).rows[0].id;
await as(PRIYA, `SELECT bw_my_space(true)`);
const bring = async (uid, song) => {
  await rpc(uid, 'bw_bring_songs($1, $2)', [VELVET, [song]]);
  return (await one(`SELECT k.song_id AS id FROM song_links k WHERE k.owner_id = $1 AND k.source_song_id = $2`, [uid, song])).id;
};
const fields = async (song) => (await one(`SELECT bw_song_fields(s) AS f FROM songs s WHERE id = $1`, [song])).f;
const keyOf = async (song) => (await one(`SELECT key FROM songs WHERE id = $1`, [song])).key;
const accept = async (sent, parts, song) => rpc(PRIYA, `bw_review_song_version($1, 'accept', $2, NULL, $3)`, [sent.suggestion_id, parts, await fields(song)]);

s = await scored('Copied', { by: 2 });
const copy = await rpc(PRIYA, `bw_copy_song_to_band($1, $2)`, [s, OWLS]);
ok(typeof copy === 'string' && (await shift(copy)) === 0, 'copied to another band (no score travels): 0');
let mine = await bring(LEO, s);
ok((await shift(mine)) === 2, 'brought to My songs: it shows the band score, as far');

// Linked by its name: theirs was there before.
s = await scored('By Name', { key: 'G', lyrics: UP2, by: 2 });
const byName = id(++n);
await q(`INSERT INTO songs (id, band_id, title, status, key, lyrics) VALUES ($1, $2, 'By Name', 'ready', 'G', $3)`, [byName, space, UP2]);
ok((await bring(LEO, s)) === byName && (await shift(byName)) === 2, 'linked by name: the band number');
s = await scored('By Name Lower', { key: 'G', lyrics: UP2, by: 2 });
const lower = id(++n);
await q(`INSERT INTO songs (id, band_id, title, status, key) VALUES ($1, $2, 'By Name Lower', 'ready', 'F')`, [lower, space]);
await bring(LEO, s);
ok((await shift(lower)) === 0, 'mine kept a tone under theirs: the notes where my chords are');

// Taken onto my song.
s = await scored('Take', { chart: CHART('F', 'Bb', 'C7') });
mine = await bring(LEO, s);
await set(s, { key: 'G', chord_chart: CHART('G', 'C', 'D7'), lyrics: UP2, score_shift: 2 });
ok((await rpc(LEO, 'bw_take_band_song($1, $2, $3, $4)', [mine, VELVET, ['chart'], await fields(s)])).song?.score_shift === 2, 'the chart taken without the key: the notes move with it');
s = await scored('Take key');
mine = await bring(LEO, s);
await set(s, { key: 'A', lyrics: '[A]Night [D]ferry [E7]home', score_shift: 4 });
const take = async (song, parts, from, uid = LEO) => (await rpc(uid, 'bw_take_band_song($1, $2, $3, $4)', [song, VELVET, parts, await fields(from)])).song?.score_shift;
ok((await take(mine, ['key'], s)) === 0, 'the key alone taken: the notes stay with my chords');
ok((await take(mine, ['words'], s)) === 4, 'then the words: the band number');

// Chart and key in two takes count once.
const GC = CHART('G', 'C', 'D7');
for (const [title, first, second, between] of [['Chart then key', 'chart', 'key', 2], ['Key then chart', 'key', 'chart', 0]]) {
  s = await scored(title, { lyrics: '', chart: CHART('F', 'Bb', 'C7') });
  mine = await bring(LEO, s);
  await set(s, { key: 'G', chord_chart: GC, score_shift: 2 });
  ok((await take(mine, [first], s)) === between, `${title}: between the two, the notes are where my chart is`);
  ok((await take(mine, [second], s)) === 2, `${title}: then the band number, once`);
}
// The band's chart was typed again, its key label put right later: the file was always in G.
s = await scored('Retyped', { lyrics: '', chart: CHART('F', 'Bb', 'C7') });
mine = await bring(LEO, s);
await set(s, { chord_chart: GC });
await set(s, { key: 'G' });
await take(mine, ['chart'], s);
ok((await shift(s)) === 0 && (await take(mine, ['key'], s)) === 0, 'my song as theirs: their number');

// Proposals in two goes, onto the band's own file.
for (const [title, first, second] of [['Chart proposed first', 'chart', 'key'], ['Key proposed first', 'key', 'chart']]) {
  s = await scored(title, { lyrics: '', chart: CHART('F', 'Bb', 'C7') });
  mine = await bring(LEO, s);
  await set(mine, { key: 'G', chord_chart: GC }, LEO);
  for (const part of [first, second]) await accept(await rpc(LEO, 'bw_propose_song($1, $2)', [mine, VELVET]), [part], s);
  ok((await shift(s)) === 2, `${title}: the two accepted move it once`);
}

// An admin's own, in at once.
s = await scored('Admin', { key: 'G', lyrics: UP2, by: 2 });
const own = await bring(PRIYA, s);
await q(`UPDATE songs SET score_shift = 0 WHERE id = $1`, [own]);
await set(own, { key: 'A' });
ok((await rpc(PRIYA, 'bw_propose_song($1, $2, NULL, $3)', [own, VELVET, await fields(s)])).status === 'added' && (await keyOf(s)) === 'A' && (await shift(s)) === 4, 'an admin A over the band G: two more, whatever their copy says');

// Sent to the admins.
s = await scored('Sent', { by: 3 });
mine = await bring(LEO, s);
await set(mine, { key: 'G', lyrics: UP2, score_shift: 5 }, LEO);
let sent = await rpc(LEO, 'bw_propose_song($1, $2)', [mine, VELVET]);
ok(sent.status === 'pending' && (await shift(s)) === 3 && !('score_shift' in (await one(`SELECT proposed FROM song_suggestions WHERE id = $1`, [sent.suggestion_id])).proposed), 'sent: nothing moves, no number travels');
await accept(sent, ['key', 'words'], s);
ok((await shift(s)) === 5, 'accepted: the band number plus the interval');

s = await scored('Replaced', { by: 3 });
mine = await bring(LEO, s);
ok((await shift(mine)) === 3, 'mine as far as the band one');
await set(mine, { key: 'G', lyrics: UP2, score_shift: 5 }, LEO);
sent = await rpc(LEO, 'bw_propose_song($1, $2)', [mine, VELVET]);
await newFile(s, 'two');
ok((await shift(s)) === 0 && (await shift(mine)) === 2, 'a new file: the band at 0, my copy as far as my key is from theirs');
await accept(sent, ['key', 'words'], s);
ok((await shift(s)) === 2, 'the proposal from before the new file: only its interval');
await rpc(PRIYA, `bw_remove_score($1)`, [s]);
ok((await shift(s)) === 0 && (await shift(mine)) === 0, 'score taken away: 0 on both');

s = await scored('No key sent', { key: null, lyrics: '', chart: CHART('C', 'F', 'G') });
mine = await bring(LEO, s);
await set(mine, { chord_chart: CHART('D', 'G', 'A') }, LEO);
sent = await rpc(LEO, 'bw_propose_song($1, $2)', [mine, VELVET]);
await accept(sent, ['chart'], s);
ok((await shift(s)) === 2, 'no key: the proposed chords say how far');
s = await scored('Words only');
mine = await bring(LEO, s);
await set(mine, { key: 'G', lyrics: UP2 }, LEO);
sent = await rpc(LEO, 'bw_propose_song($1, $2)', [mine, VELVET]);
await accept(sent, ['words'], s);
ok((await shift(s)) === 2, 'the words accepted without the key: the notes follow their chords');

// Which band's score a copy reads: the client's choice (the oldest link with a score, of a band I'm in).
s = await scored('Two bands', { by: 2 });
const other = id(++n);
await q(`INSERT INTO songs (id, band_id, title, status, key, lyrics) VALUES ($1, $2, 'Two bands', 'ready', 'F', $3)`, [other, OWLS, WORDS]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT (band_id, user_id) DO NOTHING`, [OWLS, LEO]);
const path = `${OWLS}/${other}/one.musicxml`;
await q(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('song-scores', $1, '{"size": 100}')`, [path]);
await rpc(PRIYA, `bw_save_score($1, $2, 'a.musicxml', '[{"id": "P1", "name": "Voice"}]'::jsonb, NULL, 'file', '{}'::jsonb)`, [other, path]);
await q(`UPDATE songs SET score_shift = -3 WHERE id = $1`, [other]);
mine = await bring(LEO, s);
await q(`INSERT INTO song_links (song_id, owner_id, band_id, band_name, source_song_id, base, updated_at) VALUES ($1, $2, $3, 'Night Owls', $4, '{}', now() + interval '1 day')`, [mine, LEO, OWLS, other]);
ok((await shift(mine)) === 2, 'the older link, though the newer was touched last');
await q(`UPDATE band_members SET is_active = false WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO]);
ok((await shift(mine)) === -3, 'out of that band: the next one I am in');
await q(`UPDATE band_members SET is_active = true WHERE band_id = $1 AND user_id = $2`, [VELVET, LEO]);
ok((await shift(mine)) === 2, 'and back');

// ── 5. The undo ─────────────────────────────────────────────────────────────
await db.exec(undoOf(MIG));
const diff = schemaDiff(before, await schemaOf(db));
ok(!diff.length, `the undo gives back the schema from before (${JSON.stringify(diff)})`);
await db.exec(mig);
ok((await shift()) === 0, 'and 346 runs again after it');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
