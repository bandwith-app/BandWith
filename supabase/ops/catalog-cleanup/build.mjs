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

// Every song id something points at (a setlist, a proposal, a note, a poll…).
// count.sql's block 1 lists every table with a song id column: if it shows
// one that isn't here, add it before archiving.
const USED = `SELECT song_id AS id FROM public.setlist_songs WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_proposals WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.rehearsal_setlist WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_personal_notes WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_personal_files WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.song_suggestions WHERE song_id IS NOT NULL
  UNION SELECT song_id FROM public.rehearsal_notes WHERE song_id IS NOT NULL
  UNION SELECT unnest(focus_song_ids) FROM public.rehearsal_polls`;
// "unchanged" below relies on this trigger moving updated_at on every update.
const TRIGGER_ON = `SELECT 1 FROM pg_trigger
          WHERE tgrelid = 'public.songs'::regclass AND tgname = 'update_songs_updated_at'
            AND NOT tgisinternal AND tgenabled IN ('O', 'A')`;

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
  -- One window pass (a NULL added_by is one group, like IS NOT DISTINCT FROM).
  SELECT w.id
  FROM (
    SELECT id, count(*) OVER (
             PARTITION BY band_id, added_by ORDER BY created_at
             RANGE BETWEEN interval '10 minutes' PRECEDING AND interval '10 minutes' FOLLOWING) AS n
    FROM seed
  ) w
  WHERE w.n >= 50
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
    -- Picked from the new song list (199): never the old button's rows.
    AND j->>'source' IS NULL
),
unchanged AS (
  -- Never edited: updated_at is still the insert's (the update trigger
  -- moves it on any change).
  SELECT id FROM seed WHERE updated_at <= created_at + interval '5 seconds'
),
used AS (
  -- Anything that points at the song.
  ${USED}
),
archivable AS (
  SELECT s.id, s.band_id, s.status, s.updated_at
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
-- Two SELECTs and nothing else: no statement here can write.
-- SQL editor: running the whole file shows the last result, block 2 (per
-- band). For block 1 (the tables), select it alone and Run.
-- CLI: npx supabase db query --remote --yes -f supabase/ops/catalog-cleanup/count.sql

-- ---- Block 1 -----------------------------------------------------------------
-- Every table with a song id column. The archive treats a song as
-- used when setlist_songs, song_proposals, rehearsal_setlist,
-- song_personal_notes, song_personal_files, song_suggestions, rehearsal_notes
-- or rehearsal_polls.focus_song_ids point at it. song_file_adoptions and
-- song_file_copies (197) only hold songs with a file, which the blank check
-- already keeps. Anything else listed here (foreign key or not) has to be
-- added to the "used" list first.
-- Its last row is the songs trigger update_songs_updated_at: it must say
-- "enabled". Without it "never edited" means nothing (archive.sql stops).
SELECT c.table_name::text AS table_name, c.column_name::text AS column_name, c.data_type::text AS data_type,
       EXISTS (SELECT 1 FROM pg_constraint k
               WHERE k.contype = 'f' AND k.confrelid = 'public.songs'::regclass
                 AND k.conrelid = format('public.%I', c.table_name)::regclass) AS has_fk_to_songs
FROM information_schema.columns c
WHERE c.table_schema = 'public' AND c.table_name <> 'songs'
  AND (c.column_name IN ('song_id', 'song_ids') OR c.column_name LIKE '%\\_song\\_id' OR c.column_name LIKE '%\\_song\\_ids')
UNION ALL
SELECT 'songs (trigger)', 'update_songs_updated_at',
       CASE WHEN EXISTS (${TRIGGER_ON}) THEN 'enabled' ELSE 'MISSING OR DISABLED: do not archive' END,
       NULL
ORDER BY 1, 2;

-- ---- Block 2 -----------------------------------------------------------------
-- Per band: all songs, rows exactly as the button wrote them, how many of
-- those can go (archivable: the number archive.sql expects), and why the
-- others stay.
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
`;

const BACKUP = 'public.songs_catalog_archive_20261128';
const archive = `${header('archive the untouched rows of the bands named below')}
-- Run only after count.sql, for the bands the owner names. "chosen" has one
-- row per band: its id and the archivable number count.sql showed for it.
-- Filled 11-29 from count.sql on prod, on the owner's word ("sì, archiviamo
-- dopo la release"): 4 Jackets and A-TEAS, 703 each; no other band has
-- catalogue rows. Run it again (dry run) right before the COMMIT. The rows are archived (status 'archived'), not deleted, and
-- come back with undo.sql. A song used, edited or given a file between the
-- count and now stays, so a band can archive fewer than counted: then this
-- stops with an error naming the band, and nothing is kept.
--
-- Archived songs leave the library in builds with PR #340 (getSongs and the
-- other lists leave them out). Installed builds from before still list them,
-- untagged, and an admin could put one in a setlist. So: COMMIT only once
-- #340 is live on the web, on TestFlight and in the APK. Afterwards,
-- check-after.sql (read only) lists archived rows that got used or changed.
--
-- It ends with ROLLBACK: a dry run, nothing is kept. Once it runs clean
-- (no error), change the last line to COMMIT; and run it again.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TABLE IF NOT EXISTS ${BACKUP} (
  song_id uuid PRIMARY KEY,
  band_id uuid NOT NULL,
  old_status text NOT NULL,
  old_updated_at timestamptz,
  archived_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ${BACKUP} ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ${BACKUP} FROM anon, authenticated;

CREATE TEMP TABLE catalog_cleanup_chosen (band_id uuid PRIMARY KEY, expected int) ON COMMIT DROP;
INSERT INTO catalog_cleanup_chosen (band_id, expected) VALUES
    ('c5aa5c57-f7e7-4388-90e5-ac17da8a26d3'::uuid, 703),  -- 4 Jackets (count.sql 11-29: 716 songs, 703 archivable)
    ('36712608-6d91-4999-8473-195cfd2a9135'::uuid, 703);  -- A-TEAS (count.sql 11-29: 717 songs, 703 archivable)

WITH chosen AS (SELECT band_id FROM catalog_cleanup_chosen),
${candidates('\n    AND s.band_id IN (SELECT band_id FROM chosen)')},
moved AS (
  -- Checked again on the row itself: one edited since the snapshot stays.
  UPDATE public.songs s
  SET status = 'archived'
  FROM archivable a
  WHERE s.id = a.id
    AND s.status::text <> 'archived'
    AND s.updated_at <= s.created_at + interval '5 seconds'
  RETURNING s.id, s.band_id, a.status::text AS old_status, a.updated_at AS old_updated_at
)
INSERT INTO ${BACKUP} (song_id, band_id, old_status, old_updated_at)
SELECT id, band_id, old_status, old_updated_at FROM moved
ON CONFLICT (song_id) DO NOTHING;

-- Each band archived exactly what count.sql said, or nothing is kept.
DO $check$
DECLARE r record; n int;
BEGIN
  -- "unchanged" relies on this trigger: without it, nothing is kept.
  IF NOT EXISTS (${TRIGGER_ON}) THEN
    RAISE EXCEPTION 'archive: trigger update_songs_updated_at on public.songs is missing or disabled: "never edited" cannot be told, nothing kept';
  END IF;
  -- Read again now (a new snapshot): a song put in a setlist, a poll… after
  -- the snapshot the UPDATE worked from stops it.
  SELECT count(*) INTO n FROM ${BACKUP} b
  WHERE b.archived_at = now() AND b.song_id IN (SELECT id FROM (${USED}) u WHERE id IS NOT NULL);
  IF n > 0 THEN
    RAISE EXCEPTION 'archive: % archived song(s) are in use now (a setlist, a poll… since the count): nothing kept, run count.sql again', n;
  END IF;
  FOR r IN
    SELECT c.band_id, c.expected,
           (SELECT count(*) FROM ${BACKUP} b WHERE b.band_id = c.band_id AND b.archived_at = now()) AS archived
    FROM catalog_cleanup_chosen c
  LOOP
    IF r.expected IS NULL THEN
      RAISE EXCEPTION 'archive: band % has no expected number (put count.sql''s archivable in "chosen")', r.band_id;
    END IF;
    IF r.archived <> r.expected THEN
      RAISE EXCEPTION 'archive: band % archived % rows, count.sql said %: nothing kept, run count.sql again', r.band_id, r.archived, r.expected;
    END IF;
  END LOOP;
END
$check$;

-- What was archived, per band (CLI output).
SELECT band_id, count(*) AS archived FROM ${BACKUP} WHERE archived_at = now() GROUP BY band_id;

ROLLBACK;  -- dry run: nothing is kept. Once it runs clean, change this line to COMMIT; and run again.
`;
const undo = `${header('undo the archive')}
-- Puts every archived row back as it was: its status, and its updated_at
-- when nothing touched it since the archive (so count.sql sees it as never
-- edited again). Only rows still archived: a song an admin restored by hand
-- since is left alone. The backup table is kept, renamed with the time of
-- the undo, so a new archive starts a fresh one.
--
-- update_songs_updated_at is off for this one UPDATE, inside this
-- transaction (ALTER TABLE holds the table's lock until the end, so no other
-- session writes songs meanwhile). Ends with ROLLBACK like archive.sql:
-- change the last line to COMMIT; once it runs clean.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.songs DISABLE TRIGGER update_songs_updated_at;
UPDATE public.songs s
SET status = a.old_status,
    updated_at = CASE WHEN s.updated_at = a.archived_at THEN coalesce(a.old_updated_at, s.updated_at) ELSE s.updated_at END
FROM ${BACKUP} a
WHERE s.id = a.song_id AND s.status::text = 'archived';
ALTER TABLE public.songs ENABLE TRIGGER update_songs_updated_at;

DO $rename$
BEGIN
  EXECUTE format('ALTER TABLE ${BACKUP} RENAME TO %I', 'songs_catalog_archive_20261128_undone_' || to_char(now(), 'YYYYMMDDHH24MISS'));
END
$rename$;

ROLLBACK;  -- dry run: nothing is kept. Once it runs clean, change this line to COMMIT; and run again.
`;
const checkAfter = `${header('READ ONLY check after the archive')}
-- One SELECT, nothing written. Run it some days after archive.sql's COMMIT:
-- archived rows (still 'archived') that something uses now (an old build
-- listed them, see archive.sql) or that changed since the archive. Each one
-- is worth a look: restore it by hand (status back) or with undo.sql.
SELECT b.band_id, s.title, s.artist, s.updated_at, b.archived_at,
       s.id IN (SELECT id FROM (${USED}) u WHERE id IS NOT NULL) AS used_now,
       s.updated_at <> b.archived_at AS changed_since
FROM ${BACKUP} b
JOIN public.songs s ON s.id = b.song_id
WHERE s.status::text = 'archived'
  AND (s.id IN (SELECT id FROM (${USED}) u WHERE id IS NOT NULL) OR s.updated_at <> b.archived_at)
ORDER BY b.band_id, s.title;
`;
writeFileSync(join(HERE, 'check-after.sql'), checkAfter);
writeFileSync(join(HERE, 'count.sql'), count);
writeFileSync(join(HERE, 'archive.sql'), archive);
writeFileSync(join(HERE, 'undo.sql'), undo);
console.log(`count.sql, archive.sql, undo.sql, check-after.sql written (${rows.length} songs)`);
