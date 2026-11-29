-- ============================================================================
-- 202: live v2 arrangements (plan docs/plans/live-v2-and-feedback.md, S3)
-- ----------------------------------------------------------------------------
-- 1. songs.arrangement: the order the band plays the song's sections in
--    ("Verse · Chorus · Solo · Chorus"), as src/lib/arrangement.ts reads it:
--      { "v": 1, "order": [{ "at": <played-out section index>, "label": text|null }, …] }
--    NULL = the chart (or the lyrics) as written.
-- 2. setlist_songs.arrangement: this gig's ("short version tonight"). It wins
--    over the song's as a whole; { "v": 1, "full": true } plays the chart as
--    written tonight whatever the song says. NULL = the song's.
-- A song played with a backing track keeps the recording's order on stage.
--
-- Reads and writes follow the tables' existing RLS, unchanged: band members
-- read songs and setlist songs, only admins write them. As in 171/172/201,
-- explicit column grants keep the columns readable/writable if a table is
-- ever moved to column grants. The app asks for songs.arrangement and drops
-- it while a database doesn't have it yet (livePackStore.fetchSetlistRows);
-- setlist_songs is read with *, so this can ship before or after the app.
--
-- Also re-creates 201's live-pack refresh trigger with the arrangement, so an
-- edit reaches the members' packs (setlist_songs' trigger, 170, already fires
-- on every update).
--
-- Additive, idempotent: safe to run more than once.
-- ============================================================================

BEGIN;

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS arrangement jsonb;
ALTER TABLE public.setlist_songs ADD COLUMN IF NOT EXISTS arrangement jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_arrangement_shape') THEN
    ALTER TABLE public.songs ADD CONSTRAINT songs_arrangement_shape
      CHECK (arrangement IS NULL OR (jsonb_typeof(arrangement) = 'object' AND octet_length(arrangement::text) <= 8192));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'setlist_songs_arrangement_shape') THEN
    ALTER TABLE public.setlist_songs ADD CONSTRAINT setlist_songs_arrangement_shape
      CHECK (arrangement IS NULL OR (jsonb_typeof(arrangement) = 'object' AND octet_length(arrangement::text) <= 8192));
  END IF;
END $$;

COMMENT ON COLUMN public.songs.arrangement IS 'Live v2: the order of the song''s sections (src/lib/arrangement.ts); NULL = as written.';
COMMENT ON COLUMN public.setlist_songs.arrangement IS 'Live v2: this gig''s arrangement, over the song''s ({"v":1,"full":true} = as written); NULL = the song''s.';

GRANT SELECT (arrangement), INSERT (arrangement), UPDATE (arrangement) ON public.songs TO authenticated;
GRANT SELECT (arrangement), INSERT (arrangement), UPDATE (arrangement) ON public.setlist_songs TO authenticated;

-- 201's silent refresh of the members' live packs: also when the arrangement changes.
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
     OR OLD.arrangement IS DISTINCT FROM NEW.arrangement)
  EXECUTE FUNCTION public.bw_trg_live_pack_song();

COMMIT;
