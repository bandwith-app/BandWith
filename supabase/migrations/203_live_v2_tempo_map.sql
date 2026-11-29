-- ============================================================================
-- 203: live v2 tempo map (plan docs/plans/live-v2-and-feedback.md, part T)
-- ----------------------------------------------------------------------------
-- songs.tempo_map: the tempo of the song's track or sequence when it changes
-- (several BPMs, a ritardando, a fermata), as src/lib/tempoMap.ts reads it:
--   { "v": 1, "audio": <key of songs.audio_url>, "source": "click"|"midi"|"tap",
--     "segments": [{ "at": <ms into the file>, "bpm": <counted like songs.bpm> }, …] }
-- The meter is the song's own (time_signature / the chart), not stored here.
-- "audio" ties the map to one file: a new track makes the app ignore it.
-- NULL = one BPM all through (songs.bpm), as before.
--
-- Made once by an admin (the song form's review screen, from a click stem or
-- a MIDI tempo track), read by every phone through the live pack.
--
-- Size: at most 32 KB (2,000 segments in the app). It is read only where it
-- is used: the live pack (livePack.EXTRA_SONG_COLUMNS) and the review screen
-- (services/tempoMaps.ts). Song lists, the repertoire, search and suggestions
-- name their columns and leave it out (SONG_LIST_COLUMNS), so they don't pull
-- it (Supabase egress).
--
-- Reads and writes follow songs' existing RLS, unchanged: band members read,
-- only admins write. As in 171/172/201/202, an explicit column grant keeps it
-- readable/writable if songs is moved to column grants; nothing to anon. The
-- app asks for it and drops it while a database doesn't have it yet
-- (livePackStore.fetchSetlistRows).
--
-- Also re-creates 202's live-pack refresh trigger with tempo_map, so a new
-- map reaches the members' packs.
--
-- Additive, idempotent: safe to run more than once.
-- ============================================================================

BEGIN;

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS tempo_map jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_tempo_map_shape') THEN
    ALTER TABLE public.songs ADD CONSTRAINT songs_tempo_map_shape
      CHECK (tempo_map IS NULL OR (jsonb_typeof(tempo_map) = 'object' AND octet_length(tempo_map::text) <= 32768));
  END IF;
END $$;

COMMENT ON COLUMN public.songs.tempo_map IS 'Live v2: the track''s tempo map (src/lib/tempoMap.ts), for the file in audio_url; NULL = one BPM.';

GRANT SELECT (tempo_map), INSERT (tempo_map), UPDATE (tempo_map) ON public.songs TO authenticated;

-- 202's silent refresh of the members' live packs: also when the tempo map changes.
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
     OR OLD.tempo_map IS DISTINCT FROM NEW.tempo_map)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

COMMIT;
