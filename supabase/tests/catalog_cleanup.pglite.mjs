// Local check of migration 199 (songs.source) and of the catalogue clean-up
// SQL in supabase/ops/catalog-cleanup (count.sql, archive.sql, undo.sql),
// without Docker: PGlite with the songs table and the tables that point at
// songs, in their live shape.
//
// Failing first: with /dev/null as the migration the songs.source checks FAIL;
// with 199 they all pass.
//
//   mkdir -p /tmp/pg199 && cd /tmp/pg199 && npm init -y >/dev/null && npm i @electric-sql/pglite@0.5.15
//   cp <repo>/supabase/tests/catalog_cleanup.pglite.mjs . && node catalog_cleanup.pglite.mjs <repo>
//   node catalog_cleanup.pglite.mjs <repo> /dev/null     # before: FAILs expected
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const REPO = process.argv[2];
const MIG = process.argv[3] ?? `${REPO}/supabase/migrations/199_songs_source.sql`;
const ops = (f) => readFileSync(`${REPO}/supabase/ops/catalog-cleanup/${f}`, 'utf8');

const db = new PGlite();
process.on('unhandledRejection', (e) => { console.log('ERROR', e.message); process.exit(2); });
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const MIRAGE = 'a99115df-0000-0000-0000-000000000001';
const [BAND_A, BAND_B, BAND_C, BAND_D, ADMIN, ADMIN_C] = [1, 2, 3, 4, 10, 11].map(id);

await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; GRANT USAGE ON SCHEMA public TO anon, authenticated;
CREATE TABLE public.bands (id uuid PRIMARY KEY, name text NOT NULL);
-- songs as in 002 + later columns (171/172 left out on purpose: the clean-up
-- reads them through to_jsonb and must work without them).
CREATE TABLE public.songs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id uuid NOT NULL REFERENCES public.bands(id),
  title varchar(255) NOT NULL, artist varchar(255), duration_seconds int, bpm int, key varchar(10),
  genre varchar(50), category varchar(100), status varchar(20) DEFAULT 'learning', priority varchar(20) DEFAULT 'medium',
  audio_url text, chart_url text, lyrics text, notes text, spotify_id text, apple_music_id text, youtube_url text,
  chord_chart jsonb, times_played int DEFAULT 0, last_played_at timestamptz,
  added_by uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE FUNCTION public.touch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER update_songs_updated_at BEFORE UPDATE ON public.songs FOR EACH ROW EXECUTE FUNCTION public.touch();
CREATE TABLE public.setlist_songs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid REFERENCES public.songs(id) ON DELETE CASCADE);
CREATE TABLE public.song_proposals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid REFERENCES public.songs(id) ON DELETE SET NULL);
CREATE TABLE public.rehearsal_setlist (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid REFERENCES public.songs(id) ON DELETE CASCADE);
CREATE TABLE public.song_personal_notes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE);
CREATE TABLE public.song_personal_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE);
CREATE TABLE public.song_suggestions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid REFERENCES public.songs(id) ON DELETE SET NULL);
CREATE TABLE public.rehearsal_notes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), song_id uuid REFERENCES public.songs(id) ON DELETE SET NULL);
CREATE TABLE public.rehearsal_polls (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), focus_song_ids uuid[] NOT NULL DEFAULT '{}');
GRANT SELECT, INSERT, UPDATE ON public.songs TO authenticated;
`);

// ---- 199 -------------------------------------------------------------------
const mig = readFileSync(MIG, 'utf8');
await db.exec(mig);
await db.exec(mig); // idempotent
const col = await db.query(`SELECT data_type, column_default FROM information_schema.columns WHERE table_name = 'songs' AND column_name = 'source'`);
ok(col.rows.length === 1 && col.rows[0].data_type === 'text', '199 adds songs.source (text)');
ok(col.rows.length === 1 && col.rows[0].column_default === null, 'songs.source has no default: old rows and old builds stay null');
await db.exec(`INSERT INTO public.bands VALUES ('${BAND_A}', 'Velvet Static'), ('${BAND_B}', 'Hudson Line'), ('${BAND_C}', 'Brooklyn Brass'), ('${BAND_D}', 'Queens Quartet'), ('${MIRAGE}', 'Mirage Music')`);
const tryInsert = async (src) => {
  try { await db.query(`INSERT INTO public.songs (band_id, title, source) VALUES ($1, 'Probe', $2)`, [BAND_B, src]); return true; } catch { return false; }
};
ok(await tryInsert('catalog') && await tryInsert('manual') && await tryInsert('import') && await tryInsert(null), 'manual, import, catalog and null are accepted');
ok(!(await tryInsert('spotify')), 'any other value is refused');
const grant = await db.query(`SELECT privilege_type FROM information_schema.column_privileges WHERE table_name = 'songs' AND column_name = 'source' AND grantee = 'authenticated' ORDER BY 1`);
ok(['INSERT', 'SELECT', 'UPDATE'].every((p) => grant.rows.some((r) => r.privilege_type === p)), 'authenticated can read and write songs.source (column grants)');
await db.exec(`DELETE FROM public.songs WHERE title = 'Probe'`);

// ---- seed data -------------------------------------------------------------
// The first 60 songs of the built-in list, written as the removed button did.
const cat = [...readFileSync(`${REPO}/src/app/data/repertoire-songs.ts`, 'utf8').matchAll(
  /\{ title: '((?:[^'\\]|\\.)*)', artist: '((?:[^'\\]|\\.)*)', genre: '((?:[^'\\]|\\.)*)', category: '((?:[^'\\]|\\.)*)', duration_seconds: (\d+), status: '(\w+)', priority: '(\w+)'/g,
)].map((m) => ({ title: m[1].replace(/\\'/g, "'"), artist: m[2].replace(/\\'/g, "'"), genre: m[3].replace(/\\'/g, "'"), category: m[4].replace(/\\'/g, "'"), duration_seconds: +m[5], status: m[6], priority: m[7] }));
ok(cat.length > 600, `read the built-in list (${cat.length} songs)`);
const seed = async (band, n, { by = ADMIN, spreadMinutes = 0, from = 0, source = null } = {}) => {
  for (let i = 0; i < n; i++) {
    const s = cat[from + i];
    const at = `now() - interval '${(n - i) * spreadMinutes} minutes' - interval '1 day'`;
    await db.query(
      `INSERT INTO public.songs (band_id, title, artist, genre, category, duration_seconds, status, priority, added_by, created_at, updated_at, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, ${at}, ${at}, $10)`,
      [band, s.title, s.artist, s.genre, s.category, s.duration_seconds, s.status, s.priority, by, source]);
  }
};
await seed(BAND_A, 60);
await seed(BAND_B, 10);                       // too few: not a bulk load
await seed(BAND_C, 60, { by: ADMIN_C, spreadMinutes: 3 }); // one every 3 minutes over 3 hours: typed in
await seed(MIRAGE, 60);
await seed(BAND_D, 60, { source: 'catalog' }); // picked one by one from the new list (199), same fields
// Band A: a song of their own, and catalogue songs that were used or changed.
await db.exec(`INSERT INTO public.songs (band_id, title, artist, status, added_by) VALUES ('${BAND_A}', 'Our Song', 'Velvet Static', 'ready', '${ADMIN}')`);
const songA = async (i) => (await db.query(`SELECT id FROM public.songs WHERE band_id = $1 AND title = $2`, [BAND_A, cat[i].title])).rows[0].id;
await db.query(`INSERT INTO public.setlist_songs (song_id) VALUES ($1)`, [await songA(0)]);
await db.query(`INSERT INTO public.rehearsal_polls (focus_song_ids) VALUES (ARRAY[$1::uuid])`, [await songA(1)]);
await db.query(`INSERT INTO public.song_personal_notes (song_id) VALUES ($1)`, [await songA(2)]);
// Lyrics added at insert time (no update): only the blank check catches it.
await db.exec(`ALTER TABLE public.songs DISABLE TRIGGER update_songs_updated_at`);
await db.query(`UPDATE public.songs SET lyrics = 'la la' WHERE id = $1`, [await songA(3)]);
await db.query(`UPDATE public.songs SET status = 'archived' WHERE id = $1`, [await songA(5)]); // already archived
await db.exec(`ALTER TABLE public.songs ENABLE TRIGGER update_songs_updated_at`);
await db.query(`UPDATE public.songs SET times_played = 0 WHERE id = $1`, [await songA(4)]); // edited later: updated_at moved

// ---- count.sql (read only) -------------------------------------------------
const before = (await db.query(`SELECT md5(string_agg(id::text || status || updated_at::text, ',' ORDER BY id)) AS h FROM public.songs`)).rows[0].h;
const results = await db.exec(ops('count.sql'));
const after = (await db.query(`SELECT md5(string_agg(id::text || status || updated_at::text, ',' ORDER BY id)) AS h FROM public.songs`)).rows[0].h;
ok(before === after, 'count.sql changes nothing');
const tables = results.find((r) => r.fields.some((f) => f.name === 'has_fk_to_songs'));
const listed = (tables?.rows ?? []).map((r) => `${r.table_name}.${r.column_name}`);
ok(['setlist_songs.song_id', 'song_proposals.song_id', 'rehearsal_setlist.song_id', 'song_personal_notes.song_id',
  'song_personal_files.song_id', 'song_suggestions.song_id', 'rehearsal_notes.song_id', 'rehearsal_polls.focus_song_ids'].every((t) => listed.includes(t)),
  `step 1 lists every table with a song id (${listed.length}: ${listed.join(', ')})`);
const perBand = results.find((r) => r.fields.some((f) => f.name === 'archivable'));
const row = (name) => perBand?.rows.find((r) => r.band === name);
ok(Number(row('Velvet Static')?.archivable) === 54, `Velvet Static: 54 of 59 catalogue rows can go (got ${row('Velvet Static')?.archivable})`);
ok(Number(row('Velvet Static')?.all_songs) === 61 && Number(row('Velvet Static')?.kept_used) === 3 && Number(row('Velvet Static')?.kept_edited) === 2,
  'Velvet Static: all songs 61, kept 3 used + 2 edited');
ok(Number(row('Hudson Line')?.archivable) === 0 && Number(row('Hudson Line')?.kept_not_bulk) === 10, 'Hudson Line: 10 songs, not a bulk load, none can go');
ok(Number(row('Brooklyn Brass')?.archivable) === 0, 'Brooklyn Brass: songs added one by one over hours, none can go');
ok(Number(row('Queens Quartet')?.archivable) === 0, 'Queens Quartet: songs picked from the new list (source catalog) never go');
ok(!perBand?.rows.some((r) => r.band === 'Mirage Music'), 'Mirage Music is never listed');
ok(!/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE|GRANT|REVOKE|BEGIN|COMMIT)\b/i.test(ops('count.sql').replace(/'(?:[^']|'')*'/g, "''").replace(/--.*$/gm, '')),
  'count.sql is SELECTs only (no write, no transaction: the SQL editor shows the per-band report last)');
ok(results.at(-1)?.fields.some((f) => f.name === 'archivable'), 'the last result of count.sql is the per-band report');
// Hub review 2, A: block 1 says whether the songs trigger is there and on.
const trigRow = (res) => res.find((r) => r.fields.some((f) => f.name === 'has_fk_to_songs'))?.rows.find((r) => r.column_name === 'update_songs_updated_at');
ok(trigRow(results)?.data_type === 'enabled', `count.sql block 1 shows the songs trigger enabled (got ${trigRow(results)?.data_type})`);
await db.exec(`ALTER TABLE public.songs DISABLE TRIGGER update_songs_updated_at`);
ok(/MISSING OR DISABLED/.test(trigRow(await db.exec(ops('count.sql')))?.data_type ?? ''), 'count.sql block 1 shows it when the trigger is off');
await db.exec(`ALTER TABLE public.songs ENABLE TRIGGER update_songs_updated_at`);

// ---- archive.sql -----------------------------------------------------------
// The owner's choice (11-29, count.sql on prod): 4 Jackets and A-TEAS, 703 each.
const CHOSEN_BLOCK = /(INSERT INTO catalog_cleanup_chosen \(band_id, expected\) VALUES\n)[\s\S]*?;[^\n]*\n/;
{
  const block = ops('archive.sql').match(CHOSEN_BLOCK)?.[0] ?? '';
  const rows = [...block.matchAll(/\('([0-9a-f-]{36})'::uuid, (\w+)\)/g)].map((m) => [m[1], m[2]]);
  ok(
    JSON.stringify(rows) === JSON.stringify([['c5aa5c57-f7e7-4388-90e5-ac17da8a26d3', '703'], ['36712608-6d91-4999-8473-195cfd2a9135', '703']]),
    `archive.sql names the owner's two bands with 703 each (got ${JSON.stringify(rows)})`,
  );
  ok(!/a99115df/.test(block), 'archive.sql never names Mirage');
}
const END = 'ROLLBACK;  -- dry run: nothing is kept. Once it runs clean, change this line to COMMIT; and run again.';
/** archive.sql for these [band, expected] pairs; commit = the switched last line. */
const archiveFor = (pairs, { commit = false, file = 'archive.sql' } = {}) => {
  let sql = ops(file);
  if (file === 'archive.sql') {
    if (!CHOSEN_BLOCK.test(sql)) throw new Error('archive.sql: chosen list not found');
    sql = sql.replace(CHOSEN_BLOCK, (_, head) => head + '    ' + pairs.map(([b, n]) => `('${b}'::uuid, ${n})`).join(',\n    ') + ';\n');
  }
  if (!sql.trimEnd().endsWith(END)) throw new Error(`${file}: does not end with the dry-run ROLLBACK line`);
  return commit ? sql.replace(END, 'COMMIT;') : sql;
};
const status = async (band) => Object.fromEntries((await db.query(`SELECT status, count(*)::int AS n FROM public.songs WHERE band_id = $1 GROUP BY 1`, [band])).rows.map((r) => [r.status, r.n]));
const snapshot = async () => (await db.query(`SELECT md5(string_agg(id::text || coalesce(status, '') || updated_at::text, ',' ORDER BY id)) AS h FROM public.songs`)).rows[0].h;
const fails_ = async (sql) => { try { await db.exec(sql); return null; } catch (e) { await db.exec('ROLLBACK').catch(() => {}); return e.message; } };
const backupExists = async () => (await db.query(`SELECT to_regclass('public.songs_catalog_archive_20261128') AS t`)).rows[0].t !== null;

// As written: a dry run. It ends with ROLLBACK, so nothing is kept.
let h0 = await snapshot();
ok(await fails_(archiveFor([[BAND_A, 54], [BAND_B, 0], [MIRAGE, 0]])) === null, 'archive.sql dry run runs clean with the counted numbers');
ok(await snapshot() === h0 && !(await backupExists()), 'archive.sql ends with ROLLBACK by default: nothing is kept, no backup table');
// A number that is not the count's: it stops, nothing kept, even with COMMIT.
const wrong = await fails_(archiveFor([[BAND_A, 50]], { commit: true }));
ok(/archived 54 rows, count.sql said 50/.test(wrong ?? '') && await snapshot() === h0, `a band archiving other than counted stops it, nothing kept (${wrong})`);
const blank = await fails_(archiveFor([[BAND_A, 'NULL']], { commit: true }));
ok(/no expected number/.test(blank ?? '') && await snapshot() === h0, 'a band without its expected number stops it');

// Hub review 2, A: with the trigger off, "unchanged" means nothing: it stops.
await db.exec(`ALTER TABLE public.songs DISABLE TRIGGER update_songs_updated_at`);
const noTrig = await fails_(archiveFor([[BAND_A, 54]], { commit: true }));
await db.exec(`ALTER TABLE public.songs ENABLE TRIGGER update_songs_updated_at`);
ok(/update_songs_updated_at .*missing or disabled/.test(noTrig ?? '') && await snapshot() === h0 && !(await backupExists()), `without the songs trigger it stops, nothing kept (${noTrig})`);
// Hub review 2, B: a song put in a setlist after the snapshot the UPDATE read
// (here: by a trigger, as a concurrent session's insert would land) stops it.
await db.exec(`
CREATE FUNCTION public.race_setlist() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status = 'archived' AND OLD.status <> 'archived' THEN INSERT INTO public.setlist_songs (song_id) VALUES (NEW.id); END IF; RETURN NEW; END $$;
CREATE TRIGGER race_setlist AFTER UPDATE ON public.songs FOR EACH ROW EXECUTE FUNCTION public.race_setlist();`);
const race = await fails_(archiveFor([[BAND_A, 54]], { commit: true }));
await db.exec(`DROP TRIGGER race_setlist ON public.songs; DROP FUNCTION public.race_setlist();`);
ok(/54 archived song\(s\) are in use now/.test(race ?? '') && await snapshot() === h0 && !(await backupExists()), `a song used meanwhile stops it, nothing kept (${race})`);

await db.exec(archiveFor([[BAND_A, 54], [BAND_B, 0], [MIRAGE, 0]], { commit: true }));
let a = await status(BAND_A);
ok(a.archived === 55 && a.ready === 6, `Velvet Static: 54 archived (+1 before), 6 kept (got ${JSON.stringify(a)})`);
ok((await status(BAND_B)).ready === 10, 'Hudson Line untouched');
ok((await status(MIRAGE)).ready === 60, 'Mirage Music untouched even when named');
ok((await status(BAND_C)).ready === 60, 'a band not named is untouched');
ok((await db.query(`SELECT 1 FROM public.songs WHERE id = $1 AND status = 'ready'`, [await songA(0)])).rows.length === 1, 'a song in a setlist stays');
const backup = await db.query(`SELECT count(*)::int AS n, count(old_updated_at)::int AS t FROM public.songs_catalog_archive_20261128`);
ok(backup.rows[0].n === 54 && backup.rows[0].t === 54, 'the backup table holds the 54 archived rows, each with its old updated_at');
const rls = await db.query(`SELECT relrowsecurity FROM pg_class WHERE relname = 'songs_catalog_archive_20261128'`);
const priv = await db.query(`SELECT count(*)::int AS n FROM information_schema.role_table_grants WHERE table_name = 'songs_catalog_archive_20261128' AND grantee IN ('anon', 'authenticated')`);
ok(rls.rows[0].relrowsecurity && priv.rows[0].n === 0, 'backup table: RLS on, no access for anon or authenticated');
await db.exec(archiveFor([[BAND_A, 0]], { commit: true }));
ok((await db.query(`SELECT count(*)::int AS n FROM public.songs_catalog_archive_20261128`)).rows[0].n === 54 && (await status(BAND_A)).archived === 55, 'running it again (expected 0) changes nothing');

// ---- check-after.sql (read only, hub review 2, C) -------------------------
const checkAfter = ops('check-after.sql');
ok(!/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE|GRANT|REVOKE|BEGIN|COMMIT)\b/i.test(checkAfter.replace(/'(?:[^']|'')*'/g, "''").replace(/--.*$/gm, '')), 'check-after.sql is a SELECT only');
const after0 = (await db.exec(checkAfter)).at(-1).rows;
ok(after0.length === 0, `right after the archive, check-after.sql lists nothing (got ${after0.length})`);
const [used1, touched1] = (await db.query(`SELECT song_id FROM public.songs_catalog_archive_20261128 ORDER BY song_id LIMIT 2`)).rows.map((x) => x.song_id);
await db.query(`INSERT INTO public.setlist_songs (song_id) VALUES ($1)`, [used1]);
await db.query(`UPDATE public.songs SET status = 'archived' WHERE id = $1`, [touched1]); // the trigger moves updated_at
const after1 = (await db.exec(checkAfter)).at(-1).rows;
ok(after1.length === 2 && after1.some((x) => x.used_now) && after1.some((x) => x.changed_since && !x.used_now),
  `check-after.sql lists an archived row now in a setlist and one changed since (got ${JSON.stringify(after1.map((x) => [x.used_now, x.changed_since]))})`);
await db.query(`DELETE FROM public.setlist_songs WHERE song_id = $1`, [used1]);
ok(/COMMIT only once\s+-- #340 is live on the web, on TestFlight and in the APK/.test(ops('archive.sql')), 'archive.sql says: COMMIT only once #340 is live on web, TestFlight and APK');

// ---- undo.sql --------------------------------------------------------------
// The row touched above is the one restored by hand (its updated_at moved anyway).
const restoredByHand = touched1;
await db.query(`UPDATE public.songs SET status = 'learning' WHERE id = $1`, [restoredByHand]);
h0 = await snapshot();
ok(await fails_(archiveFor([], { file: 'undo.sql' })) === null && await snapshot() === h0 && await backupExists(), 'undo.sql dry run (ROLLBACK by default) changes nothing');
await db.exec(archiveFor([], { file: 'undo.sql', commit: true }));
a = await status(BAND_A);
ok(a.archived === 1 && a.ready === 59 && a.learning === 1, `undo puts the rows back; the one archived before stays archived, one restored by hand keeps its status (got ${JSON.stringify(a)})`);
ok(!(await backupExists()) && (await db.query(`SELECT count(*)::int AS n FROM pg_class WHERE relname LIKE 'songs_catalog_archive_20261128_undone_%'`)).rows[0].n === 1,
  'undo keeps the backup, renamed with the time of the undo');
const trig = await db.query(`SELECT tgenabled FROM pg_trigger WHERE tgname = 'update_songs_updated_at'`);
ok(trig.rows[0]?.tgenabled === 'O', 'update_songs_updated_at is on again after undo');
// Restored with their old updated_at: never edited again, so they can be archived again.
const again = (await db.exec(ops('count.sql'))).at(-1).rows.find((r) => r.band === 'Velvet Static');
ok(Number(again?.archivable) === 53, `after undo, count.sql sees the restored rows as untouched again (got ${again?.archivable}, 54 less the one restored by hand)`);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
