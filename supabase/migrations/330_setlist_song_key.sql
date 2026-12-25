-- ============================================================================
-- 330: a song's key in one setlist (Repertoire 2.0, block 6)
-- ----------------------------------------------------------------------------
-- setlist_songs.key: the key the band plays this song in, in this setlist only.
-- The key itself ("D", "F#m"), not a number of semitones: the setlist stays in
-- D whatever happens to the song's key later. NULL = the song's own. The song
-- and the other setlists are never touched.
--
-- Who: band members read it, admins write it, by the table's own RLS (074).
--
-- Saving a setlist (188) changes its rows in place and never names this column,
-- so the key stays through a new order, a rename or a save from an app that
-- doesn't know it. A song taken out takes its key with it. Copies of a whole
-- setlist made here (195) copy every column, this one too.
--
-- The members' offline copies: 170's silent refresh already fires on every
-- change of a row; 235's "not ready any more" names its columns, so it is
-- re-created with this one. bw_live_pack_song is about songs' columns: unchanged.
--
-- Subs' pages and lists show the key the band plays that night: re-created from
-- 298 (bw_deputy_request_extras) and 291 (bw_deputy_request_rehearsal), the key
-- line changed only.
--
-- Older installed apps read setlist_songs with * and ignore the column: they
-- show the song's own key and chords, as today, and can't lose or change it.
--
-- Additive, idempotent. Needs 188, 202, 235, 291, 298. Can ship before the app.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'setlist_songs' AND column_name = 'arrangement')
     OR to_regprocedure('public.bw_trg_live_pack_stale_setlist_songs()') IS NULL
     OR to_regprocedure('public.bw_deputy_request_rehearsal(text)') IS NULL THEN
    RAISE EXCEPTION '330 needs 202, 235 and 291 first';
  END IF;
END
$$;

ALTER TABLE public.setlist_songs ADD COLUMN IF NOT EXISTS key text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'setlist_songs_key_shape') THEN
    ALTER TABLE public.setlist_songs ADD CONSTRAINT setlist_songs_key_shape
      CHECK (key IS NULL OR (char_length(key) <= 20 AND key ~ '^[A-Ga-g][b#♭♯]?'));
  END IF;
END
$$;

COMMENT ON COLUMN public.setlist_songs.key IS 'The key this song is played in, in this setlist only (330); NULL = the song''s own.';

GRANT SELECT (key), INSERT (key), UPDATE (key) ON public.setlist_songs TO authenticated;

-- 235's trigger, with the key.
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
     OR OLD.arrangement IS DISTINCT FROM NEW.arrangement
     OR OLD.key IS DISTINCT FROM NEW.key)
  EXECUTE FUNCTION public.bw_trg_live_pack_stale_setlist_songs();

-- From 298: the gig's setlist, in the keys it is played in.
CREATE OR REPLACE FUNCTION public.bw_deputy_request_extras(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- b8 12-20 #280: the gig's notes for a sub who said yes or maybe.
DECLARE
  v jsonb;
  v_row public.deputy_requests;
  v_list uuid;
  v_out jsonb;
BEGIN
  v := public.bw_deputy_request_view(p_token);
  IF v IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM public.deputy_requests WHERE token = p_token;
  -- Closed because another sub took the spot.
  v_out := jsonb_build_object('covered', v_row.status = 'cancelled' AND v_row.closed_reason = 'covered');
  -- D-16: the booked sub sees that gig's setlist while the gig is on (182's
  -- view closes a past, cancelled, hidden or orphaned request).
  IF v_row.status = 'available' AND NOT coalesce((v->>'closed')::boolean, false) AND (v->>'status') = 'available' THEN
    SELECT e.setlist_id INTO v_list FROM public.events e WHERE e.id = v_row.event_id;
    v_out := v_out || jsonb_build_object('setlist', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'title', s.title,
               'artist', nullif(btrim(coalesce(s.artist, '')), ''),
               'key', coalesce(ss.key, nullif(btrim(coalesce(s.key, '')), '')),
               'bpm', s.bpm,
               'set', ss.set_number
             ) ORDER BY ss.set_number NULLS FIRST, ss.position)
        FROM public.setlist_songs ss
        -- Audit of the release, S2: the band's own songs only, whatever set list the gig names.
        JOIN public.songs s ON s.id = ss.song_id AND s.band_id = v_row.band_id
       WHERE v_list IS NOT NULL AND ss.setlist_id = v_list
    ), '[]'::jsonb));
  END IF;
  -- 280: the band's notes for the gig (what to wear, where to park), to a sub
  -- who said yes or "not sure yet", while the request is open.
  IF v_row.status IN ('available', 'maybe') AND NOT coalesce((v->>'closed')::boolean, false) THEN
    v_out := v_out || jsonb_build_object('notes', (
      SELECT left(nullif(btrim(e.notes), ''), 2000) FROM public.events e WHERE e.id = v_row.event_id));
  END IF;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_extras(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_extras(text) TO anon, authenticated;

-- From 291: a rehearsal's songs, the same.
CREATE OR REPLACE FUNCTION public.bw_deputy_request_rehearsal(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
  v_ev public.events;
  v_for record;
  v_songs boolean;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_req FROM public.deputy_requests WHERE token = p_token;
  IF v_req.id IS NULL OR v_req.status = 'cancelled' THEN RETURN NULL; END IF;
  SELECT * INTO v_ev FROM public.events WHERE id = v_req.event_id;
  IF v_ev.id IS NULL OR coalesce(v_ev.event_type, '') <> 'rehearsal' THEN RETURN NULL; END IF;
  -- Not the name or day of a gig that is a private quote (178).
  SELECT g.title, coalesce(g.event_date, g.date) AS day INTO v_for FROM public.events g
   WHERE g.id = v_ev.for_event_id AND NOT public.bw_event_deputy_hidden(g.id);
  -- No songs for a sub who said no, nor once it is off or over.
  v_songs := v_req.status <> 'unavailable' AND coalesce(v_ev.status, '') NOT IN ('cancelled', 'completed')
    AND (coalesce(v_ev.event_date, v_ev.date) IS NULL
         OR coalesce(public.bw_event_next_day(coalesce(v_ev.event_date, v_ev.date), v_ev.is_recurring, v_ev.recurrence_rule,
                                              public.bw_sub_email_today(v_ev.band_id)) >= public.bw_sub_email_today(v_ev.band_id), false));
  RETURN jsonb_build_object(
    'for_title', v_for.title,
    'for_date', v_for.day,
    'songs', coalesce((
      SELECT jsonb_agg(jsonb_build_object('title', s.title, 'artist', s.artist, 'key', coalesce(ss.key, s.key), 'bpm', s.bpm, 'set', coalesce(ss.set_number, 1))
                       ORDER BY coalesce(ss.set_number, 1), ss.position)
        -- Audit of the release, S2: the band's own songs only, whatever set list the rehearsal names.
        FROM public.setlist_songs ss JOIN public.songs s ON s.id = ss.song_id AND s.band_id = v_ev.band_id
       WHERE v_songs AND v_ev.setlist_id IS NOT NULL AND ss.setlist_id = v_ev.setlist_id
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_rehearsal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_rehearsal(text) TO anon, authenticated;

COMMIT;
