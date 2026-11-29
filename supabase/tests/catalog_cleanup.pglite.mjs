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
const [BAND_A, BAND_B, BAND_C, ADMIN, ADMIN_C] = [1, 2, 3, 10, 11].map(id);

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
await db.exec(`INSERT INTO public.bands VALUES ('${BAND_A}', 'Velvet Static'), ('${BAND_B}', 'Hudson Line'), ('${BAND_C}', 'Brooklyn Brass'), ('${MIRAGE}', 'Mirage Music')`);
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
const seed = async (band, n, { by = ADMIN, spreadMinutes = 0, from = 0 } = {}) => {
  for (let i = 0; i < n; i++) {
    const s = cat[from + i];
    const at = `now() - interval '${(n - i) * spreadMinutes} minutes' - interval '1 day'`;
    await db.query(
      `INSERT INTO public.songs (band_id, title, artist, genre, category, duration_seconds, status, priority, added_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, ${at}, ${at})`,
      [band, s.title, s.artist, s.genre, s.category, s.duration_seconds, s.status, s.priority, by]);
  }
};
await seed(BAND_A, 60);
await seed(BAND_B, 10);                       // too few: not a bulk load
await seed(BAND_C, 60, { by: ADMIN_C, spreadMinutes: 3 }); // one every 3 minutes over 3 hours: typed in
await seed(MIRAGE, 60);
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
ok(!perBand?.rows.some((r) => r.band === 'Mirage Music'), 'Mirage Music is never listed');

// ---- archive.sql -----------------------------------------------------------
const archiveFor = (bands) => {
  const sql = ops('archive.sql');
  const placeholder = `('00000000-0000-0000-0000-000000000000'::uuid)  -- replace with the bands' ids`;
  if (!sql.includes(placeholder)) throw new Error('archive.sql: placeholder not found');
  return sql.replace(placeholder, bands.map((b) => `('${b}'::uuid)`).join(',\n    '));
};
const status = async (band) => Object.fromEntries((await db.query(`SELECT status, count(*)::int AS n FROM public.songs WHERE band_id = $1 GROUP BY 1`, [band])).rows.map((r) => [r.status, r.n]));
await db.exec(archiveFor([BAND_A, BAND_B, MIRAGE]));
let a = await status(BAND_A);
ok(a.archived === 55 && a.ready === 6, `Velvet Static: 54 archived (+1 before), 6 kept (got ${JSON.stringify(a)})`);
ok((await status(BAND_B)).ready === 10, 'Hudson Line untouched');
ok((await status(MIRAGE)).ready === 60, 'Mirage Music untouched even when named');
ok((await status(BAND_C)).ready === 60, 'a band not named is untouched');
ok((await db.query(`SELECT 1 FROM public.songs WHERE id = $1 AND status = 'ready'`, [await songA(0)])).rows.length === 1, 'a song in a setlist stays');
const backup = await db.query(`SELECT count(*)::int AS n FROM public.songs_catalog_archive_20261128`);
ok(backup.rows[0].n === 54, 'the backup table holds the 54 archived rows');
const rls = await db.query(`SELECT relrowsecurity FROM pg_class WHERE relname = 'songs_catalog_archive_20261128'`);
const priv = await db.query(`SELECT count(*)::int AS n FROM information_schema.role_table_grants WHERE table_name = 'songs_catalog_archive_20261128' AND grantee IN ('anon', 'authenticated')`);
ok(rls.rows[0].relrowsecurity && priv.rows[0].n === 0, 'backup table: RLS on, no access for anon or authenticated');
await db.exec(archiveFor([BAND_A]));
ok((await db.query(`SELECT count(*)::int AS n FROM public.songs_catalog_archive_20261128`)).rows[0].n === 54 && (await status(BAND_A)).archived === 55, 'running it again changes nothing');

// ---- undo.sql --------------------------------------------------------------
const restoredByHand = (await db.query(`SELECT song_id FROM public.songs_catalog_archive_20261128 LIMIT 1`)).rows[0].song_id;
await db.query(`UPDATE public.songs SET status = 'learning' WHERE id = $1`, [restoredByHand]);
await db.exec(ops('undo.sql'));
a = await status(BAND_A);
ok(a.archived === 1 && a.ready === 59 && a.learning === 1, `undo puts the rows back; the one archived before stays archived, one restored by hand keeps its status (got ${JSON.stringify(a)})`);
ok((await db.query(`SELECT to_regclass('public.songs_catalog_archive_20261128') AS t`)).rows[0].t === null, 'undo drops the backup table');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
