-- 235: a member's offline copy of a gig stops counting as "ready" once the
-- setlist changes (Codex review 12-13, A9).
--
-- Before: an admin's "Offline: 5 of 5 members ready" counted every
-- live_pack_status row that was not partial, whatever setlist it was
-- downloaded from, and Remind refused for such a member. A phone that is
-- reachable gets the silent refresh (170) and reports its new version, but a
-- member offline since the change kept the old songs and still showed as
-- ready: the very case the row exists for.
--
-- Now: when the pack's content changes, the rows already reported for the
-- gig are marked partial (198: held, not complete; not counted as ready,
-- no longer "already on their device" for Remind; still a holder for the
-- silent refresh). The phone's next save reports its new version with
-- partial = false (src/lib/livePackStatus.ts reports on every new version).
--
-- What counts as a change: what the pack carries (src/lib/livePack.ts):
--   - setlist_songs: insert, delete, and updates of setlist_id, song_id,
--     position, set_number, notes, start_cue, arrangement (not vocal_parts:
--     not in the version);
--   - songs: any field the pack copies (BASE_SONG_COLUMNS and
--     EXTRA_SONG_COLUMNS, compared as json so a column a database doesn't
--     have yet reads as unchanged), never a play count;
--   - events: a different setlist_id.
-- A change undone, or one the pack doesn't show (a note's spaces): the
-- phone's version stays the same, and the phone, seeing its row marked,
-- reports again (src/lib/livePackStatus.ts): never stuck "not ready".
-- Upcoming gigs only (from yesterday in UTC: the night of a gig in New York
-- is already tomorrow there). Never blocks a save: errors are warnings.
--
-- Additive: three new trigger functions and their triggers; no function of
-- 170/198 is redefined. Needs 198 (live_pack_status.partial).

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.live_pack_status') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'live_pack_status' AND column_name = 'partial') THEN
    RAISE EXCEPTION '235 needs 170 and 198 first: public.live_pack_status.partial is missing';
  END IF;
END
$$;

-- The rows reported for these upcoming gigs, marked partial (not "ready").
-- One of: an event, a setlist (its gigs), a song (the gigs whose setlist has it).
CREATE OR REPLACE FUNCTION public.bw_live_pack_mark_stale(p_event_id uuid, p_setlist_id uuid, p_song_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.live_pack_status s
     SET partial = true
   WHERE NOT s.partial
     AND s.event_id IN (
       SELECT e.id
         FROM public.events e
        WHERE e.band_id IS NOT NULL
          AND coalesce(e.event_date, e.date) >= current_date - 1
          AND (
            (p_event_id IS NOT NULL AND e.id = p_event_id)
            OR (p_setlist_id IS NOT NULL AND e.setlist_id = p_setlist_id)
            OR (p_song_id IS NOT NULL AND e.setlist_id IS NOT NULL AND EXISTS (
                  SELECT 1 FROM public.setlist_songs ss WHERE ss.setlist_id = e.setlist_id AND ss.song_id = p_song_id))
          )
     );
$$;
REVOKE ALL ON FUNCTION public.bw_live_pack_mark_stale(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_live_pack_stale_setlist_songs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN PERFORM public.bw_live_pack_mark_stale(NULL, NEW.setlist_id, NULL); END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.setlist_id IS DISTINCT FROM NEW.setlist_id) THEN
    PERFORM public.bw_live_pack_mark_stale(NULL, OLD.setlist_id, NULL);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_live_pack_stale_setlist_songs: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_live_pack_stale_setlist_songs() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_live_pack_stale_setlist_songs_ins_del ON public.setlist_songs;
CREATE TRIGGER bw_live_pack_stale_setlist_songs_ins_del
  AFTER INSERT OR DELETE ON public.setlist_songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_live_pack_stale_setlist_songs();

DROP TRIGGER IF EXISTS bw_live_pack_stale_setlist_songs_upd ON public.setlist_songs;
CREATE TRIGGER bw_live_pack_stale_setlist_songs_upd
  AFTER UPDATE ON public.setlist_songs
  FOR EACH ROW
  WHEN (OLD.setlist_id IS DISTINCT FROM NEW.setlist_id
     OR OLD.song_id IS DISTINCT FROM NEW.song_id
     OR OLD.position IS DISTINCT FROM NEW.position
     OR OLD.set_number IS DISTINCT FROM NEW.set_number
     OR OLD.notes IS DISTINCT FROM NEW.notes
     OR OLD.start_cue IS DISTINCT FROM NEW.start_cue
     OR OLD.arrangement IS DISTINCT FROM NEW.arrangement)
  EXECUTE FUNCTION public.bw_trg_live_pack_stale_setlist_songs();

CREATE OR REPLACE FUNCTION public.bw_trg_live_pack_stale_song()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  o jsonb := to_jsonb(OLD);
  n jsonb := to_jsonb(NEW);
BEGIN
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY[
      'title', 'artist', 'duration_seconds', 'key', 'bpm', 'lyrics', 'chord_chart', 'audio_url',
      'time_signature', 'count_in_bars', 'pickup_beats', 'backing_track', 'line_timing', 'vocal_parts',
      'notes', 'first_downbeat_ms', 'start_cue', 'arrangement', 'tempo_map', 'track_arrangement'
    ]) AS k
    WHERE o -> k IS DISTINCT FROM n -> k
  ) THEN
    PERFORM public.bw_live_pack_mark_stale(NULL, NULL, NEW.id);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_live_pack_stale_song: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_live_pack_stale_song() FROM PUBLIC, anon, authenticated;

-- Only when updated_at moved (the version reads it), and only for a field
-- the pack copies (the function compares them).
DROP TRIGGER IF EXISTS bw_live_pack_stale_song ON public.songs;
CREATE TRIGGER bw_live_pack_stale_song
  AFTER UPDATE ON public.songs
  FOR EACH ROW
  WHEN (OLD.updated_at IS DISTINCT FROM NEW.updated_at)
  EXECUTE FUNCTION public.bw_trg_live_pack_stale_song();

CREATE OR REPLACE FUNCTION public.bw_trg_live_pack_stale_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.bw_live_pack_mark_stale(NEW.id, NULL, NULL);
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_live_pack_stale_event: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_live_pack_stale_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_live_pack_stale_event ON public.events;
CREATE TRIGGER bw_live_pack_stale_event
  AFTER UPDATE OF setlist_id ON public.events
  FOR EACH ROW
  WHEN (OLD.setlist_id IS DISTINCT FROM NEW.setlist_id)
  EXECUTE FUNCTION public.bw_trg_live_pack_stale_event();

COMMIT;
