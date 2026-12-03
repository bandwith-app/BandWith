-- ============================================================================
-- 215: the sections on the song's track (docs/plans/live-ready-songs.md §6,
-- part 4, decision D4)
-- ----------------------------------------------------------------------------
-- songs.track_arrangement: which of the song's sections the track plays, in
-- its order, when the file is a cut (a short version, a medley piece), as
-- src/lib/arrangement.ts reads it:
--   { "v": 1, "audio": <key of songs.audio_url>,
--     "order": [{ "at": <index in the song's sections as written>, "label": <its name> }, …] }
-- "audio" ties it to one file, as songs.tempo_map (203): a new track makes
-- the app ignore it. NULL = the track plays the song as written.
--
-- Unlike songs.arrangement (202: the band's own order, and then no file
-- plays), Live follows these sections AND the Regia still plays the track:
-- they are the track's own order, so its bars, its tempo map and bar 1 line
-- up with the file.
--
-- Made by an admin in the song form ("Mark the sections on this track"),
-- read by every phone through the live pack. Small (at most 64 sections,
-- 8 KB as 202's): it is read with the full song (services/songs
-- SONG_NEWER_COLUMNS, dropped while a database doesn't have it yet) and by
-- the live pack (livePack.EXTRA_SONG_COLUMNS, the same).
--
-- Reads and writes follow songs' existing RLS, unchanged: band members read,
-- only admins write. As in 171/172/201/202/203, an explicit column grant keeps
-- it readable/writable if songs is moved to column grants; nothing to anon.
--
-- Also re-creates 203's live-pack refresh trigger with track_arrangement, so
-- new sections reach the members' packs.
--
-- Additive, idempotent: safe to run more than once.
-- ============================================================================

BEGIN;
-- songs is busy: fail fast (and retry) rather than queue every write behind this ALTER.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS track_arrangement jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_track_arrangement_shape' AND conrelid = 'public.songs'::regclass) THEN
    ALTER TABLE public.songs ADD CONSTRAINT songs_track_arrangement_shape
      CHECK (track_arrangement IS NULL OR (jsonb_typeof(track_arrangement) = 'object' AND octet_length(track_arrangement::text) <= 8192));
  END IF;
END $$;

COMMENT ON COLUMN public.songs.track_arrangement IS 'Live: the sections the file in audio_url plays, in its order (src/lib/arrangement.ts); NULL = the song as written.';

GRANT SELECT (track_arrangement), INSERT (track_arrangement), UPDATE (track_arrangement) ON public.songs TO authenticated;

-- 202/203's silent refresh of the members' live packs: also when the track's sections change.
DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs;
CREATE TRIGGER bw_live_pack_song
  AFTER UPDATE ON public.songs
  FOR EACH ROW
  WHEN (OLD.title IS DISTINCT FROM NEW.title
     OR OLD.artist IS DISTINCT FROM NEW.artist
     OR OLD.key IS DISTINCT FROM NEW.key
     OR OLD.bpm IS DISTINCT FROM NEW.bpm
     OR OLD.duration_seconds IS DISTINCT FROM NEW.duration_seconds
     OR OLD.lyrics IS DISTINCT FROM NEW.lyrics
     OR OLD.chord_chart IS DISTINCT FROM NEW.chord_chart
     OR OLD.audio_url IS DISTINCT FROM NEW.audio_url
     OR OLD.time_signature IS DISTINCT FROM NEW.time_signature
     OR OLD.count_in_bars IS DISTINCT FROM NEW.count_in_bars
     OR OLD.pickup_beats IS DISTINCT FROM NEW.pickup_beats
     OR OLD.backing_track IS DISTINCT FROM NEW.backing_track
     OR OLD.line_timing IS DISTINCT FROM NEW.line_timing
     OR OLD.notes IS DISTINCT FROM NEW.notes
     OR OLD.vocal_parts IS DISTINCT FROM NEW.vocal_parts
     OR OLD.first_downbeat_ms IS DISTINCT FROM NEW.first_downbeat_ms
     OR OLD.start_cue IS DISTINCT FROM NEW.start_cue
     OR OLD.arrangement IS DISTINCT FROM NEW.arrangement
     OR OLD.tempo_map IS DISTINCT FROM NEW.tempo_map
     OR OLD.track_arrangement IS DISTINCT FROM NEW.track_arrangement)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

-- PostgREST sees the change at once.
NOTIFY pgrst, 'reload schema';

COMMIT;
