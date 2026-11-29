#!/usr/bin/env node
// Builds count.sql, archive.sql and undo.sql in this folder from the
// built-in song list (src/app/data/repertoire-songs.ts), which the removed
// "Load 700+ songs" button inserted (plan "live v2 & feedback", Q2).
//
//   node supabase/ops/catalog-cleanup/build.mjs
//
// The SQL is for the owner to run by hand; nothing here touches a database.
// supabase/tests/catalog_cleanup.pglite.mjs checks it.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '../../..');
const src = readFileSync(join(REPO, 'src/app/data/repertoire-songs.ts'), 'utf8');

// One object literal per line: { title: '…', artist: '…', genre: '…', category: '…', duration_seconds: N, … }
const str = (s) => s.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\');
const field = (line, name) => {
  const m = line.match(new RegExp(`${name}: (?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)"|(\\d+))`));
  if (!m) return null;
  return m[3] !== undefined ? Number(m[3]) : str(m[1] ?? m[2]);
};
const rows = src
  .split('\n')
  .filter((l) => /^\s*\{ title: /.test(l))
  .map((l) => ({
    title: field(l, 'title'),
    artist: field(l, 'artist'),
    genre: field(l, 'genre'),
    category: field(l, 'category'),
    duration_seconds: field(l, 'duration_seconds'),
    status: field(l, 'status'),
    priority: field(l, 'priority'),
  }));
if (rows.length < 100 || rows.some((r) => Object.values(r).some((v) => v === null))) {
  throw new Error(`could not read repertoire-songs.ts (${rows.length} rows)`);
}
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;
const values = rows
  .map((r) => `    (${lit(r.title)}, ${lit(r.artist)}, ${lit(r.genre)}, ${lit(r.category)}, ${r.duration_seconds}, ${lit(r.status)}, ${lit(r.priority)})`)
  .join(',\n');

// The rows the button inserted and nobody has used or changed since, band by
// band. Mirage Music (a99115df…) is always left out.
const candidates = (bandFilter) => `catalog (title, artist, genre, category, duration_seconds, status, priority) AS (
  VALUES
${values}
),
seed AS (
  -- Exactly as the button wrote them: every field it set matches the list.
  SELECT s.id, s.band_id, s.added_by, s.created_at, s.updated_at, s.status,
         to_jsonb(s) AS j
  FROM public.songs s
  JOIN catalog c
    ON s.title = c.title AND s.artist IS NOT DISTINCT FROM c.artist
   AND s.genre IS NOT DISTINCT FROM c.genre AND s.category IS NOT DISTINCT FROM c.category
   AND s.duration_seconds IS NOT DISTINCT FROM c.duration_seconds
   AND s.status::text = c.status AND s.priority::text = c.priority
  WHERE s.band_id::text NOT LIKE 'a99115df%'${bandFilter}
),
burst AS (
  -- Added in one go: 50+ such rows from the same person in the same band
  -- within 10 minutes (the button added them 100 at a time, in seconds).
  SELECT a.id
  FROM seed a
  WHERE (SELECT count(*) FROM seed b
         WHERE b.band_id = a.band_id AND b.added_by IS NOT DISTINCT FROM a.added_by
           AND b.created_at BETWEEN a.created_at - interval '10 minutes' AND a.created_at + interval '10 minutes') >= 50
),
blank AS (
  -- Nothing added to them since. to_jsonb reads a column that may not
  -- exist yet on this database as null, so the check works on any schema.
  SELECT id FROM seed
  WHERE coalesce(j->>'lyrics', '') = '' AND coalesce(j->>'notes', '') = ''
    AND coalesce(j->>'audio_url', '') = '' AND coalesce(j->>'chart_url', '') = ''
    AND coalesce(j->>'youtube_url', '') = '' AND coalesce(j->>'spotify_id', '') = ''
    AND coalesce(j->>'apple_music_id', '') = '' AND coalesce(j->>'key', '') = ''
    AND coalesce(j->>'time_signature', '') = '' AND j->>'bpm' IS NULL
    AND coalesce(j->'chord_chart', 'null'::jsonb) = 'null'::jsonb
    AND coalesce(j->'line_timing', 'null'::jsonb) = 'null'::jsonb
    AND coalesce(j->'vocal_parts', 'null'::jsonb) IN ('null'::jsonb, '{}'::jsonb)
    AND coalesce((j->>'times_played')::int, 0) = 0 AND j->>'last_played_at' IS NULL
),
unchanged AS (
  -- Never edited: updated_at is still the insert's (the update trigger
  -- moves it on any change).
  SELECT id FROM seed WHERE updated_at <= created_at + interval '5 seconds'
),
used AS (
  -- Anything that points at the song. count step 1 lists every table with a
  -- song id column: if it shows one that isn't here, add it before archiving.
  SELECT song_id AS id FROM public.setlist_songs WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_proposals WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.rehearsal_setlist WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_personal_notes WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_personal_files WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_suggestions WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.rehearsal_notes WHERE song_id IS NOT NULL
  UNION SELECT unnest(focus_song_ids) FROM public.rehearsal_polls
),
archivable AS (
  SELECT s.id, s.band_id, s.status
  FROM seed s
  WHERE s.status::text <> 'archived'
    AND s.id IN (SELECT id FROM burst)
    AND s.id IN (SELECT id FROM blank)
    AND s.id IN (SELECT id FROM unchanged)
    AND s.id NOT IN (SELECT id FROM used WHERE id IS NOT NULL)
)`;

const header = (what) => `-- ============================================================================
-- Catalogue clean-up (plan "live v2 & feedback", Q2): ${what}
-- Generated by supabase/ops/catalog-cleanup/build.mjs from
-- src/app/data/repertoire-songs.ts (${rows.length} songs). Do not edit by hand.
-- Mirage Music (band a99115df…) is always left out.
-- ============================================================================
`;

const count = `${header('READ ONLY count, band by band')}
-- Runs in a read-only transaction and rolls back: it cannot change anything.

BEGIN TRANSACTION READ ONLY;

-- Step 1. Every table with a song id column. The archive treats a song as
-- used when setlist_songs, song_proposals, rehearsal_setlist,
-- song_personal_notes, song_personal_files, song_suggestions, rehearsal_notes
-- or rehearsal_polls.focus_song_ids point at it. song_file_adoptions and
-- song_file_copies (197) only hold songs with a file, which the blank check
-- already keeps. Anything else listed here (foreign key or not) has to be
-- added to the "used" list first.
SELECT c.table_name, c.column_name, c.data_type,
       EXISTS (SELECT 1 FROM pg_constraint k
               WHERE k.contype = 'f' AND k.confrelid = 'public.songs'::regclass
                 AND k.conrelid = format('public.%I', c.table_name)::regclass) AS has_fk_to_songs
FROM information_schema.columns c
WHERE c.table_schema = 'public' AND c.table_name <> 'songs'
  AND (c.column_name IN ('song_id', 'song_ids') OR c.column_name LIKE '%\\_song\\_id' OR c.column_name LIKE '%\\_song\\_ids')
ORDER BY 1, 2;

-- Step 2. Per band: all songs, rows exactly as the button wrote them,
-- how many of those can go, and why the others stay.
WITH ${candidates('')},
per_band AS (
  SELECT s.band_id,
         count(*) AS catalogue_rows,
         count(*) FILTER (WHERE s.id IN (SELECT id FROM archivable)) AS archivable,
         count(*) FILTER (WHERE s.id NOT IN (SELECT id FROM burst)) AS kept_not_bulk,
         count(*) FILTER (WHERE s.id NOT IN (SELECT id FROM blank) OR s.id NOT IN (SELECT id FROM unchanged)) AS kept_edited,
         count(*) FILTER (WHERE s.id IN (SELECT id FROM used WHERE id IS NOT NULL)) AS kept_used
  FROM seed s
  WHERE s.status::text <> 'archived'
  GROUP BY s.band_id
)
SELECT b.id AS band_id, b.name AS band,
       (SELECT count(*) FROM public.songs x WHERE x.band_id = b.id) AS all_songs,
       p.catalogue_rows, p.archivable,
       p.catalogue_rows - p.archivable AS kept,
       p.kept_not_bulk, p.kept_edited, p.kept_used
FROM per_band p
JOIN public.bands b ON b.id = p.band_id
ORDER BY p.archivable DESC, b.name;

ROLLBACK;
`;

const archive = `${header('archive the untouched rows of the bands named below')}
-- Run only after the count, for the bands the owner names. Put their ids in
-- "chosen" (the only edit). The rows are archived (status 'archived'), not
-- deleted: they leave the lists and come back with undo.sql. A song that got
-- used, edited or a file between the count and now stays.

BEGIN;

CREATE TABLE IF NOT EXISTS public.songs_catalog_archive_20261128 (
  song_id uuid PRIMARY KEY,
  band_id uuid NOT NULL,
  old_status text NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.songs_catalog_archive_20261128 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.songs_catalog_archive_20261128 FROM anon, authenticated;

WITH chosen (band_id) AS (
  VALUES
    ('00000000-0000-0000-0000-000000000000'::uuid)  -- replace with the bands' ids
),
${candidates('\n    AND s.band_id IN (SELECT band_id FROM chosen)')},
saved AS (
  INSERT INTO public.songs_catalog_archive_20261128 (song_id, band_id, old_status)
  SELECT id, band_id, status::text FROM archivable
  ON CONFLICT (song_id) DO NOTHING
  RETURNING song_id
)
UPDATE public.songs s
SET status = 'archived'
WHERE s.id IN (SELECT song_id FROM saved);

-- How many per band (check it against the count before COMMIT).
SELECT band_id, count(*) AS archived
FROM public.songs_catalog_archive_20261128
WHERE archived_at >= now() - interval '1 minute'
GROUP BY band_id;

COMMIT;
`;

const undo = `${header('undo the archive')}
-- Puts every archived row back as it was (only rows still archived: a song
-- an admin restored by hand since is left alone). Then drops the backup table.

BEGIN;

UPDATE public.songs s
SET status = a.old_status
FROM public.songs_catalog_archive_20261128 a
WHERE s.id = a.song_id AND s.status::text = 'archived';

DROP TABLE public.songs_catalog_archive_20261128;

COMMIT;
`;

writeFileSync(join(HERE, 'count.sql'), count);
writeFileSync(join(HERE, 'archive.sql'), archive);
writeFileSync(join(HERE, 'undo.sql'), undo);
console.log(`count.sql, archive.sql, undo.sql written (${rows.length} songs)`);
