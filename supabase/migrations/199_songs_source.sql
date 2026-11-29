-- ============================================================================
-- 199: where a song came from (plan "live v2 & feedback", Q2)
-- ----------------------------------------------------------------------------
-- songs.source says how a song got into the library:
--
--   manual   typed in (Add song, onboarding)
--   import   from a file or a list (Import song list, onboarding import)
--   catalog  picked from the built-in list as you type (src/lib/songCatalog.ts)
--
-- No default: songs saved before 199, or by a build that does not send it,
-- stay NULL ("not known"). The app sends it on every new song and retries
-- without it while the column is missing (insertSongRows, createSong), so it
-- is safe to apply before or after the app ships.
--
-- Access is today's, unchanged (members read, admins write songs). The
-- explicit column grants keep it readable/writable under column grants, as
-- for vocal_parts (172).
--
-- Idempotent; safe to re-run.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS source text;

ALTER TABLE public.songs DROP CONSTRAINT IF EXISTS songs_source_check;
ALTER TABLE public.songs
  ADD CONSTRAINT songs_source_check
  CHECK (source IS NULL OR source IN ('manual', 'import', 'catalog'));

COMMENT ON COLUMN public.songs.source IS
  'Where the song came from: manual | import | catalog (199); null = saved before 199 or by an older build.';

GRANT SELECT (source), INSERT (source), UPDATE (source) ON public.songs TO authenticated;

COMMIT;
