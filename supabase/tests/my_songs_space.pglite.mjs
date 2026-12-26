// Migration 325: My songs, a private place of one's own for songs and setlists.
// On the whole real schema. Checks:
//   1. the place: made once, one per person, no member row, never in the person's bands;
//   2. its owner does there what an admin does in a band: songs, lyrics, setlists, scores, files;
//   3. nobody else sees or writes anything of it: a bandmate, the admin of the same band, an
//      outsider, somebody signed out;
//   4. the apps can't write the owner, rename the place or delete it;
//   5. every table with a band_id but the songs' own refuses it or drops the row, chats included;
//   6. a real band is as before;
//   7. deleting the account notes the place and takes it, songs and all; the others' stay;
//   8. the undo written in 325, run as written: the schema is again what it was, word for word, and
//      an account can still be deleted.
// Failing first: with /dev/null as the migration there is no place (ERROR).
//
//   cd <dir with @electric-sql/pglite@0.5.15> && node my_songs_space.pglite.mjs <repo> [325-file]
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/325_my_songs_space.sql`;
const { fullSchema } = await import(`file://${REPO}/supabase/tests/fixtures/full-schema.mjs`);
const { undoOf, schemaOf, schemaDiff } = await import(`file://${REPO}/supabase/tests/fixtures/undo.mjs`);
process.on('unhandledRejection', (e) => { console.log('ERROR', e?.message ?? e); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log(cond ? 'ok  ' : 'FAIL', msg); };

const db = await fullSchema({ PGlite, pgcrypto, uuid_ossp }, REPO, { until: '324' });
const before = await schemaOf(db);
for (let i = 0; i < 2; i++) await db.exec(readFileSync(MIG, 'utf8')); // twice: same result
const forUndo = await db.clone();

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [LEO, MARTA, PRIYA, OTTO] = [1, 2, 3, 4].map(id);
const [VELVET, GIG] = [11, 12].map(id);
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
/** As an app: the signed-in person's role and claims (null: signed out). */
const as = async (uid, sql, args = []) => {
  const claims = uid ? { sub: uid, role: 'authenticated' } : { role: 'anon' };
  await db.exec(`BEGIN; SET LOCAL ROLE ${uid ? 'authenticated' : 'anon'}; SET LOCAL request.jwt.claims = '${JSON.stringify(claims)}'`);
  try {
    const r = await db.query(sql, args);
    await db.exec('COMMIT');
    return { rows: r.rows, n: /^\s*select/i.test(sql) ? r.rows.length : (r.affectedRows ?? 0) };
  } catch (e) {
    await db.exec('ROLLBACK');
    return { error: e.message, rows: [], n: 0 };
  }
};

for (const [u, n] of [[LEO, 'Leo'], [MARTA, 'Marta'], [PRIYA, 'Priya'], [OTTO, 'Otto']]) {
  await q(`INSERT INTO auth.users (id, email) VALUES ($1, $2)`, [u, `${n.toLowerCase()}@example.com`]);
  await q(`INSERT INTO profiles (id, full_name, email) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET full_name = excluded.full_name`, [u, n, `${n.toLowerCase()}@example.com`]);
}
await q(`INSERT INTO bands (id, name, created_by) VALUES ($1, 'Velvet Static', $2)`, [VELVET, PRIYA]);
await q(`INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'member')`, [VELVET, LEO, MARTA]);

// Supabase's own grants, wider than production's: what is refused below is refused by the rules.
await db.exec(`GRANT USAGE ON SCHEMA auth, storage, public TO authenticated, anon; GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects,
  songs, setlists, setlist_songs, song_folders, song_scores, song_suggestions, song_personal_notes TO authenticated, anon`);

// ── 1. The place ────────────────────────────────────────────────────────────
ok((await as(LEO, `SELECT bw_my_space() AS id`)).rows[0]?.id === null, 'asking doesn\'t make one');
const mine = (await as(LEO, `SELECT bw_my_space(true) AS id`)).rows[0]?.id;
ok(!!mine, 'the first song makes it');
ok((await as(LEO, `SELECT bw_my_space(true) AS id`)).rows[0]?.id === mine && (await as(LEO, `SELECT bw_my_space() AS id`)).rows[0]?.id === mine, 'and it stays the same one');
const hers = (await as(MARTA, `SELECT bw_my_space(true) AS id`)).rows[0]?.id;
ok(hers && hers !== mine, 'each person has their own');
ok(!!(await as(null, `SELECT bw_my_space(true)`)).error, 'signed out: refused');
ok(!(await q(`SELECT 1 FROM band_members WHERE band_id = $1`, [mine])).length, 'nobody is a member of it');
ok(!(await as(LEO, `SELECT id FROM bands WHERE id = $1`, [mine])).n, 'it is not among the bands an app reads');
ok((await as(LEO, `SELECT id FROM bands`)).n === 1, 'Leo still has one band');
ok(!(await q(`SELECT 1 FROM get_user_band_ids($1) g WHERE g = $2`, [LEO, mine])).length, 'nor in the list of his bands');
await db.exec(`DO $$ BEGIN INSERT INTO bands (name, personal_owner) VALUES ('again', '${LEO}'); EXCEPTION WHEN unique_violation THEN NULL; END $$`);
ok((await q(`SELECT 1 FROM bands WHERE personal_owner = $1`, [LEO])).length === 1, 'a second one can\'t exist');

// ── 2. The owner is its admin ───────────────────────────────────────────────
const [SONG, SONG2, LIST] = [21, 22, 23].map(id);
const did = async (msg, r) => ok(!r.error && r.n > 0, `Leo ${msg}${r.error ? `: ${r.error}` : ''}`);
await did('adds a song', await as(LEO, `INSERT INTO songs (id, band_id, title, key, bpm, status, added_by) VALUES ($1, $2, 'Kitchen Radio', 'C', 102, 'ready', $3)`, [SONG, mine, LEO]));
await did('adds another', await as(LEO, `INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'Late Bus Home', 'learning', $3)`, [SONG2, mine, LEO]));
await did('edits it', await as(LEO, `UPDATE songs SET bpm = 104, notes = 'Capo 2' WHERE id = $1`, [SONG]));
await did('makes a setlist', await as(LEO, `INSERT INTO setlists (id, band_id, name, created_by) VALUES ($1, $2, 'Solo at the Lantern', $3)`, [LIST, mine, LEO]));
await did('puts songs in it', await as(LEO, `INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ($1, $2, 1), ($1, $3, 2)`, [LIST, SONG, SONG2]));
await did('makes a folder', await as(LEO, `INSERT INTO song_folders (band_id, name) VALUES ($1, 'Acoustic')`, [mine]));
await did('keeps his own note', await as(LEO, `INSERT INTO song_personal_notes (song_id, user_id, body) VALUES ($1, $2, 'Breathe')`, [SONG, LEO]));
await did('uploads a recording', await as(LEO, `INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES ('song-files', $1, $2, '{"size": 1000}')`, [`${mine}/${SONG}/take.m4a`, LEO]));
await did('links it to the song', await as(LEO, `UPDATE songs SET audio_url = $2 WHERE id = $1`, [SONG, `sb://song-files/${mine}/${SONG}/take.m4a`]));
await did('hears it again', await as(LEO, `SELECT 1 FROM storage.objects WHERE name = $1`, [`${mine}/${SONG}/take.m4a`]));
await did('uploads a score', await as(LEO, `INSERT INTO storage.objects (bucket_id, name, owner, metadata) VALUES ('song-scores', $1, $2, '{"size": 1000}')`, [`${mine}/${SONG}/score.musicxml`, LEO]));
await did('saves the score', await as(LEO, `SELECT bw_save_score($1, $2, 'score.musicxml', '[{"id": "P1", "name": "Voice"}]'::jsonb, NULL, 'file', '{}'::jsonb)`, [SONG, `${mine}/${SONG}/score.musicxml`]));
await did('reads the score', await as(LEO, `SELECT 1 FROM song_scores WHERE song_id = $1`, [SONG]));
for (const [bucket, name] of [['band-branding', `${mine}/logo.png`], ['quotes', `quotes/${mine}/offer.pdf`], ['band-files', `${mine}/rider.pdf`]]) {
  ok(!!(await as(LEO, `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ($1, $2, $3)`, [bucket, name, LEO])).error, `nothing of his place goes in ${bucket}`);
  const hers = await as(PRIYA, `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ($1, $2, $3)`, [bucket, name.replace(mine, VELVET), PRIYA]);
  ok(!hers.error && hers.n === 1, `an admin's file for the band still does${hers.error ? `: ${hers.error}` : ''}`);
}
await did('deletes a song', await as(LEO, `DELETE FROM songs WHERE id = $1`, [SONG2]));
ok(!(await q(`SELECT 1 FROM notifications WHERE band_id = $1`, [mine])).length && !(await q(`SELECT 1 FROM song_suggestions WHERE band_id = $1`, [mine])).length, 'nobody is told, nothing waits for a review');

// ── 3. Nobody else ──────────────────────────────────────────────────────────
// Priya administers the band Leo plays in, Marta plays with him, Otto is a stranger.
for (const [uid, who] of [[PRIYA, 'the admin of his band'], [MARTA, 'a bandmate'], [OTTO, 'an outsider'], [null, 'somebody signed out']]) {
  const seen = [];
  for (const [t, col] of [['songs', 'band_id'], ['setlists', 'band_id'], ['song_folders', 'band_id'], ['song_scores', 'band_id'], ['bands', 'id']]) if ((await as(uid, `SELECT 1 FROM ${t} WHERE ${col} = $1`, [mine])).n) seen.push(t);
  if ((await as(uid, `SELECT 1 FROM setlist_songs WHERE setlist_id = $1`, [LIST])).n) seen.push('setlist_songs');
  if ((await as(uid, `SELECT 1 FROM song_personal_notes WHERE song_id = $1`, [SONG])).n) seen.push('song_personal_notes');
  if ((await as(uid, `SELECT 1 FROM storage.objects WHERE name LIKE $1`, [`${mine}/%`])).n) seen.push('files');
  ok(!seen.length, `${who} sees nothing (${seen.join(', ') || 'nothing'})`);
  const wrote = [];
  const tries = {
    'a song in it': [`INSERT INTO songs (band_id, title, status, added_by) VALUES ($1, 'Mine now', 'learning', $2)`, [mine, uid]],
    'a suggested song in it': [`INSERT INTO songs (band_id, title, status, added_by) VALUES ($1, 'Mine now', 'suggested', $2)`, [mine, uid]],
    'a suggestion': [`INSERT INTO song_suggestions (band_id, song_id, kind, created_by, status, proposed) VALUES ($1, $2, 'note', $3, 'pending', '{"notes": "x"}')`, [mine, SONG, uid]],
    'his song': [`UPDATE songs SET title = 'Mine now' WHERE id = $1`, [SONG]],
    'his song, gone': [`DELETE FROM songs WHERE id = $1`, [SONG]],
    'his setlist': [`UPDATE setlists SET name = 'x' WHERE id = $1`, [LIST]],
    'his setlist\'s songs': [`DELETE FROM setlist_songs WHERE setlist_id = $1`, [LIST]],
    'a song moved into it': [`UPDATE songs SET band_id = $1 WHERE band_id = $2`, [mine, VELVET]],
    'a file in it': [`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('song-files', $1, $2)`, [`${mine}/x.mp3`, uid]],
    'a suggestion\'s file in it': [`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('song-files', $1, $2)`, [`${mine}/suggestions/${uid}/x.mp3`, uid]],
    'his file, gone': [`DELETE FROM storage.objects WHERE name = $1`, [`${mine}/${SONG}/take.m4a`]],
    'its score': [`SELECT bw_remove_score($1)`, [SONG]],
    'a copy of his song': [`SELECT bw_copy_song_to_band($1, $2)`, [SONG, VELVET]],
  };
  for (const [what, [sql, args]] of Object.entries(tries)) {
    const r = await as(uid, sql, args);
    if (!r.error && r.n) wrote.push(what);
    // A refusal, not a typo here: the statement itself is right.
    if (/does not exist|syntax error|bind message|could not determine|permission denied for (table|schema)/.test(r.error ?? '')) ok(false, `${what}: the test's own statement fails: ${r.error}`);
  }
  ok(!wrote.length, `${who} writes nothing (${wrote.join(', ') || 'nothing'})`);
}
ok((await q(`SELECT title FROM songs WHERE id = $1`, [SONG]))[0]?.title === 'Kitchen Radio', 'his song is as he left it');

// ── 4. The owner can't be written by an app ─────────────────────────────────
// Worst case: with every column of bands granted (production grants lists of columns).
await db.exec(`GRANT SELECT, INSERT, UPDATE, DELETE ON bands TO authenticated`);
ok(!!(await as(OTTO, `INSERT INTO bands (name, personal_owner) VALUES ('x', $1)`, [OTTO])).error, 'an app can\'t make a place');
ok(!!(await as(OTTO, `INSERT INTO bands (name, personal_owner) VALUES ('x', $1)`, [PRIYA])).error, 'nor one for somebody else');
ok(!!(await as(PRIYA, `UPDATE bands SET personal_owner = $2 WHERE id = $1`, [VELVET, PRIYA])).error, 'an admin can\'t turn a band into one');
ok(!(await as(LEO, `UPDATE bands SET name = 'x' WHERE id = $1`, [mine])).n, 'its owner can\'t rename it');
ok(!(await as(LEO, `DELETE FROM bands WHERE id = $1`, [mine])).n, 'nor delete it');
let threw = null;
try { await q(`UPDATE bands SET personal_owner = NULL WHERE id = $1`, [mine]); } catch (e) { threw = e.message; }
ok(/personal_owner/.test(threw ?? ''), 'not even the server turns it into a band by mistake');

// ── 5. A band's life stays out ──────────────────────────────────────────────
const tables = (await q(`SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
  WHERE c.table_schema = 'public' AND c.column_name = 'band_id' AND t.table_type = 'BASE TABLE' ORDER BY 1`)).map((r) => r.t);
const allowed = (await q(`SELECT bw_personal_band_tables() AS t`))[0].t;
ok(allowed.every((t) => tables.includes(t)), 'the allowed tables all exist');
const open = [];
for (const t of tables.filter((x) => !allowed.includes(x))) {
  try {
    const r = await db.query(`INSERT INTO public.${t} (band_id) VALUES ($1)`, [mine]);
    if (r.affectedRows || !['notifications', 'band_plans', 'band_usage'].includes(t)) open.push(t);
  } catch (e) {
    if (e.message !== 'personal_space') open.push(`${t} (${e.message})`);
  }
}
ok(!open.length, `the other ${tables.length - allowed.length} tables with a band refuse it (${open.join(', ') || 'all'})`);
await q(`INSERT INTO events (id, band_id, title, status, event_type, created_by, event_date) VALUES ($1, $2, 'Rooftop gig', 'confirmed', 'gig', $3, current_date + 7)`, [GIG, VELVET, PRIYA]);
threw = null;
try { await q(`UPDATE events SET band_id = $1 WHERE id = $2`, [mine, GIG]); } catch (e) { threw = e.message; }
ok(!!threw, 'a gig can\'t be moved there');
await db.exec(`GRANT INSERT ON ALL TABLES IN SCHEMA public TO authenticated`);
ok((await as(LEO, `INSERT INTO chats (type, name, band_id, created_by) VALUES ('band', 'x', $1, $2)`, [mine, LEO])).error?.includes('personal_space'), 'no chat, so there is nobody to tell');
ok(!!(await as(LEO, `INSERT INTO band_members (band_id, user_id, role) VALUES ($1, $2, 'admin')`, [mine, MARTA])).error, 'nobody can be let in');

// ── 6. A real band is as before ─────────────────────────────────────────────
const NEW = id(13);
await as(OTTO, `INSERT INTO bands (id, name, created_by) VALUES ($1, 'Night Owls', $2)`, [NEW, OTTO]);
ok((await q(`SELECT role FROM band_members WHERE band_id = $1 AND user_id = $2`, [NEW, OTTO]))[0]?.role === 'admin', 'a new band still has its first admin');
await as(LEO, `INSERT INTO songs (id, band_id, title, status, added_by) VALUES ($1, $2, 'Lantern Street', 'suggested', $3)`, [id(24), VELVET, LEO]);
ok((await as(PRIYA, `SELECT 1 FROM song_suggestions WHERE song_id = $1`, [id(24)])).n === 1, 'a member still suggests, and the admin sees it');
ok(!!(await as(LEO, `INSERT INTO songs (band_id, title, status, added_by) VALUES ($1, 'x', 'ready', $2)`, [VELVET, LEO])).error, 'a place of his own gives him no more rights in the band');
ok((await as(MARTA, `SELECT 1 FROM songs WHERE band_id = $1`, [VELVET])).n === 1, 'members read the band\'s songs');

// ── 7. The account goes ─────────────────────────────────────────────────────
const begun = (await q(`SELECT bw_account_deletion_begin($1) AS r`, [LEO]))[0].r;
ok(begun.ok === true, 'the place never stops a deletion');
ok(begun.band_ids?.includes(mine), 'begin notes it');
await q(`SELECT bw_prepare_account_deletion($1)`, [LEO]);
const pending = (await q(`SELECT band_ids FROM account_deletions_pending WHERE user_id = $1`, [LEO]))[0];
ok(pending?.band_ids?.includes(mine) && !pending.band_ids.includes(VELVET), 'its id stays noted, for its files');
ok(!(await q(`SELECT 1 FROM bands WHERE id = $1`, [mine])).length && !(await q(`SELECT 1 FROM songs WHERE band_id = $1`, [mine])).length
  && !(await q(`SELECT 1 FROM setlists WHERE id = $1`, [LIST])).length, 'the place, its songs and setlists are gone');
ok((await q(`SELECT * FROM bw_account_storage_names('song-files', $1)`, [mine])).length === 1 && (await q(`SELECT * FROM bw_account_storage_names('song-scores', $1)`, [mine])).length === 1, 'delete-account finds its files by that id');
ok(!!(await as(LEO, `SELECT bw_my_space(true)`)).error, 'and no new one is made meanwhile');
ok(!!(await q(`SELECT 1 FROM bands WHERE id = $1`, [hers])).length && !!(await q(`SELECT 1 FROM bands WHERE id = $1`, [VELVET])).length, 'Marta\'s place and the band are still there');
await q(`DELETE FROM storage.objects WHERE name LIKE $1`, [`${mine}/%`]);
await q(`SELECT bw_account_deletion_finish($1)`, [LEO]);
threw = null;
try { await q(`DELETE FROM auth.users WHERE id = $1`, [LEO]); } catch (e) { threw = e.message; }
ok(!threw, `Auth lets the person go${threw ? `: ${threw}` : ''}`);
// Somebody removed from Auth by hand: their place goes with them.
await q(`DELETE FROM auth.users WHERE id = $1`, [MARTA]);
ok(!(await q(`SELECT 1 FROM bands WHERE id = $1`, [hers])).length, 'a person removed by hand leaves no place behind');

// ── 8. The undo ─────────────────────────────────────────────────────────────
{
  const u = forUndo;
  await u.exec(`INSERT INTO auth.users (id, email) VALUES ('${LEO}', 'leo@example.com'), ('${PRIYA}', 'priya@example.com');
    INSERT INTO profiles (id, full_name, email) VALUES ('${LEO}', 'Leo', 'leo@example.com'), ('${PRIYA}', 'Priya', 'priya@example.com') ON CONFLICT (id) DO NOTHING;
    INSERT INTO bands (id, name, created_by) VALUES ('${VELVET}', 'Velvet Static', '${PRIYA}');
    INSERT INTO band_members (band_id, user_id, role) VALUES ('${VELVET}', '${LEO}', 'member');
    INSERT INTO bands (id, name, personal_owner) VALUES ('${id(71)}', 'My songs', '${LEO}'), ('${id(72)}', 'My songs', '${PRIYA}');
    INSERT INTO songs (id, band_id, title, status) VALUES ('${id(81)}', '${id(71)}', 'Kitchen Radio', 'ready'), ('${id(82)}', '${id(72)}', 'Porch Song', 'ready'), ('${id(83)}', '${VELVET}', 'Harbor Lights', 'ready');
    INSERT INTO setlists (id, band_id, name) VALUES ('${id(91)}', '${id(71)}', 'Solo set');
    INSERT INTO setlist_songs (setlist_id, song_id, position) VALUES ('${id(91)}', '${id(81)}', 1);`);
  let said = null;
  try { await u.exec(undoOf(MIG)); } catch (e) { said = e.message; }
  ok(!said, `the undo runs with places in use${said ? `: ${said}` : ''}`);
  if (said) await u.exec('ROLLBACK');
  const left = schemaDiff(before, await schemaOf(u));
  ok(!left.length, `the schema is what it was (${left.slice(0, 12).join('; ') || `${before.size} things the same`})`);
  ok((await u.query('SELECT title FROM songs')).rows.map((x) => x.title).join() === 'Harbor Lights', 'the places went with their songs; the band\'s stay');
  said = null;
  try {
    await u.query(`SELECT bw_account_deletion_begin('${LEO}')`);
    await u.query(`SELECT bw_prepare_account_deletion('${LEO}')`);
    await u.query(`SELECT bw_account_deletion_finish('${LEO}')`);
    await u.query(`DELETE FROM auth.users WHERE id = '${LEO}'`);
  } catch (e) { said = e.message; }
  ok(!said, `an account can still be deleted${said ? `: ${said}` : ''}`);
}

console.log(fails ? `${fails} FAILED` : 'ALL OK');
process.exit(fails ? 1 : 0);
