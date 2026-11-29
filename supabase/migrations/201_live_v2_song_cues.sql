-- ============================================================================
-- 201: live v2 song cues (plan docs/plans/live-v2-and-feedback.md, L4 + L5)
-- ----------------------------------------------------------------------------
-- 1. songs.first_downbeat_ms: where bar 1 is in the song's audio file (ms).
--    Live v2's one Play counts the band in and starts the file so this
--    point plays on bar 1 (src/lib/playSequence.ts). NULL = at 0.
-- 2. songs.start_cue: who starts the song, how, on what, and how long
--    before the band joins (src/lib/setlistAware.ts parseStartCue):
--      { "who": { "userId"?: uuid text, "instrument"?: text },
--        "how"?: count_in | drum_fill | chord | note | pad | track | free,
--        "first"?: text, "bars"?: int, "beats"?: int, "note"?: text }
-- 3. setlist_songs.start_cue: this gig's override, per field (a field set
--    here wins, a null clears the song's: resolveStartCue).
--
-- Reads and writes follow the tables' existing RLS, unchanged: band members
-- read songs and setlist songs, only admins write them. As in 172, explicit
-- column grants keep the columns readable/writable if a table is ever moved
-- to column grants (as events were in 081). The app asks for the columns
-- and drops them while a database doesn't have them yet
-- (livePackStore.fetchSetlistRows), so it can ship before or after this.
--
-- Also re-creates 171's live-pack refresh trigger (see the end).
-- Additive, idempotent: safe to run more than once.
-- ============================================================================

BEGIN;

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS first_downbeat_ms integer;
ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS start_cue jsonb;
ALTER TABLE public.setlist_songs ADD COLUMN IF NOT EXISTS start_cue jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_first_downbeat_ms_range') THEN
    -- At most 10 minutes into the file.
    ALTER TABLE public.songs ADD CONSTRAINT songs_first_downbeat_ms_range
      CHECK (first_downbeat_ms IS NULL OR (first_downbeat_ms >= 0 AND first_downbeat_ms <= 600000));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_start_cue_shape') THEN
    ALTER TABLE public.songs ADD CONSTRAINT songs_start_cue_shape
      CHECK (start_cue IS NULL OR (jsonb_typeof(start_cue) = 'object' AND octet_length(start_cue::text) <= 2048));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'setlist_songs_start_cue_shape') THEN
    ALTER TABLE public.setlist_songs ADD CONSTRAINT setlist_songs_start_cue_shape
      CHECK (start_cue IS NULL OR (jsonb_typeof(start_cue) = 'object' AND octet_length(start_cue::text) <= 2048));
  END IF;
END $$;

COMMENT ON COLUMN public.songs.first_downbeat_ms IS 'Live v2: where bar 1 is in the audio file, ms (NULL = at 0).';
COMMENT ON COLUMN public.songs.start_cue IS 'Live v2: who starts the song and how (src/lib/setlistAware.ts).';
COMMENT ON COLUMN public.setlist_songs.start_cue IS 'Live v2: this gig''s start cue override, per field (null clears).';

GRANT SELECT (first_downbeat_ms, start_cue), INSERT (first_downbeat_ms, start_cue), UPDATE (first_downbeat_ms, start_cue) ON public.songs TO authenticated;
GRANT SELECT (start_cue), INSERT (start_cue), UPDATE (start_cue) ON public.setlist_songs TO authenticated;

-- 171's silent refresh of the members' live packs: also when a song's note
-- (read by the live pack since L5), voice parts (172, read by the pack but
-- never watched), first downbeat or start cue changes.
-- setlist_songs' trigger (170) already fires on every update.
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
     OR OLD.start_cue IS DISTINCT FROM NEW.start_cue)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

COMMIT;
