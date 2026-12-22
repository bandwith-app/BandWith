-- ============================================================================
-- 284 · Copy a song to another of my bands (Dec 20 feedback, case 55).
--
-- Song options › "Copy to my bands": an admin of two bands copies a song of
-- one into the other, with everything the band shares (lyrics, chords,
-- structure, tempo map, arrangement, key, BPM, links, notes for the band…).
-- What is private stays: My notes and my own files (109's song_personal_*
-- tables) are never read here.
--
-- bw_copy_song_to_band(p_song_id, p_band_id, p_audio_url, p_chart_url,
--                      p_audio_key_from, p_audio_key_to, p_new_id)
--   - the caller must be an admin of the song's band AND of the target band
--     (42501 otherwise, the same refusal for a song that doesn't exist);
--   - the song's own stored files are copied by the app first, into the
--     target band's folder (its members can't read the first band's); their
--     new refs come in p_audio_url / p_chart_url. Each must be null or a
--     stored file in the target band's folder (22023 otherwise); with null,
--     a link (https…) the song has is kept, a stored file or a storage
--     link to one is left out (and its backing track flag with it);
--   - the copy is a new row: new id, the target band, added by the caller,
--     never played; a suggested or archived song arrives as learning;
--     voice parts keep only singers who are active members of the target
--     band, with their labels, their order and the lines given to them by
--     name (none left: no voice parts);
--   - p_new_id is the copy's id, made on the device: when the answer to a
--     copy that went through is lost, Try again sends the same id and gets
--     the copy already made (same band, added by the caller), never a second
--     one. An id used by any other song is refused (23505);
--   - the shared columns are copied by name (a column added later takes
--     its default until it is added to the list); the tempo map and the track's
--     sections made from the original recording follow the copied one
--     (p_audio_key_from / p_audio_key_to: the app's key of each path), and
--     who starts the song loses a member who is not in the target band.
--   Returns the new song's id.
--
-- SECURITY DEFINER (the source row is read across bands), search_path
-- public, EXECUTE for authenticated only. 197's songs_file_not_removed
-- trigger still checks the file refs on insert (band folder), and RLS is
-- not needed for the write: both admin checks are done here first.
-- Additive: one new function, no table, no row and no existing grant change.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_is_band_admin(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '284 needs bw_is_band_admin (042)';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.bw_copy_song_to_band(
  p_song_id uuid,
  p_band_id uuid,
  p_audio_url text DEFAULT NULL,
  p_chart_url text DEFAULT NULL,
  p_audio_key_from text DEFAULT NULL,
  p_audio_key_to text DEFAULT NULL,
  p_new_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_src public.songs%ROWTYPE;
  v_row jsonb;
  v_new uuid := coalesce(p_new_id, gen_random_uuid());
  v_folder text := 'sb://song-files/' || p_band_id::text || '/';
  v_ref text;
  v_parts jsonb;
  v_col text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to copy a song' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_src FROM public.songs WHERE id = p_song_id;
  -- Copy to my bands (case 55): an admin of both bands only.
  IF NOT FOUND
     OR NOT public.bw_is_band_admin(v_src.band_id, v_uid)
     OR NOT public.bw_is_band_admin(p_band_id, v_uid) THEN
    RAISE EXCEPTION 'Only an admin of both bands can copy a song' USING ERRCODE = '42501';
  END IF;
  IF v_src.band_id = p_band_id THEN
    RAISE EXCEPTION 'The song is already in this band' USING ERRCODE = '22023';
  END IF;
  -- Sent again after a lost answer: the copy is already there.
  IF p_new_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.songs c
                                       WHERE c.id = p_new_id AND c.band_id = p_band_id AND c.added_by = v_uid) THEN
    RETURN p_new_id;
  END IF;
  -- The files the app copied: in the target band's own folder, or nothing.
  FOREACH v_ref IN ARRAY ARRAY[p_audio_url, p_chart_url] LOOP
    CONTINUE WHEN v_ref IS NULL;
    IF left(v_ref, length(v_folder)) IS DISTINCT FROM v_folder
       OR split_part(substr(v_ref, length(v_folder) + 1), '/', 1) = 'suggestions'
       OR position('..' IN v_ref) > 0 THEN
      RAISE EXCEPTION 'A copied file must be in the band''s own folder' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- Who sings what (172): the part lists ({part: [user ids]}), and the two keys that are not
  -- lists of ids: `singers` ([{id, parts, label}], in order) and `lines` ({line: user id or 'all'}).
  -- Singers who are not active members of the target band leave; what is left with no one goes.
  IF jsonb_typeof(to_jsonb(v_src) -> 'vocal_parts') = 'object' THEN
    WITH m AS (
      SELECT b.user_id::text AS id FROM public.band_members b
       WHERE b.band_id = p_band_id AND coalesce(b.is_active, true)
    ), e AS (
      SELECT k.key, k.value FROM jsonb_each(to_jsonb(v_src) -> 'vocal_parts') k
    ), kept AS (
      SELECT e.key,
             CASE
               WHEN e.key = 'lines' THEN
                 (SELECT jsonb_object_agg(l.key, l.value)
                    FROM jsonb_each(CASE WHEN jsonb_typeof(e.value) = 'object' THEN e.value ELSE '{}'::jsonb END) l
                   WHERE l.value #>> '{}' = 'all' OR l.value #>> '{}' IN (SELECT m.id FROM m))
               ELSE
                 (SELECT jsonb_agg(u.value ORDER BY u.ord)
                    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.value) = 'array' THEN e.value ELSE '[]'::jsonb END)
                         WITH ORDINALITY u(value, ord)
                   WHERE CASE WHEN e.key = 'singers' THEN u.value ->> 'id' ELSE u.value #>> '{}' END IN (SELECT m.id FROM m))
             END AS val
        FROM e
    )
    SELECT jsonb_object_agg(kept.key, kept.val) INTO v_parts FROM kept WHERE kept.val IS NOT NULL;
    v_parts := coalesce(v_parts, 'null'::jsonb);
  END IF;

  v_row := to_jsonb(v_src)
    || jsonb_build_object(
         'id', v_new,
         'band_id', p_band_id,
         'added_by', v_uid,
         'created_at', now(),
         'updated_at', now(),
         'times_played', 0,
         'last_played_at', NULL,
         'status', CASE WHEN v_src.status IN ('suggested', 'archived') THEN 'learning' ELSE v_src.status END,
         -- A stored file (or a storage link to one) of the first band never travels as is.
         'audio_url', CASE WHEN p_audio_url IS NOT NULL THEN p_audio_url
                           WHEN v_src.audio_url LIKE 'sb://%' OR v_src.audio_url LIKE '%/storage/v1/object/%' THEN NULL
                           ELSE v_src.audio_url END,
         'chart_url', CASE WHEN p_chart_url IS NOT NULL THEN p_chart_url
                           WHEN v_src.chart_url LIKE 'sb://%' OR v_src.chart_url LIKE '%/storage/v1/object/%' THEN NULL
                           ELSE v_src.chart_url END);
  -- The tempo map and the track's sections are tied to the recording by a key
  -- of its path (203, 215): the copied recording has a new path, so a map made
  -- from the original moves to the copy's key (the app sends both keys).
  IF p_audio_url IS NOT NULL AND p_audio_key_from IS NOT NULL AND p_audio_key_to IS NOT NULL THEN
    FOREACH v_col IN ARRAY ARRAY['tempo_map', 'track_arrangement'] LOOP
      IF jsonb_typeof(v_row -> v_col) = 'object' AND v_row -> v_col ->> 'audio' = p_audio_key_from THEN
        v_row := jsonb_set(v_row, ARRAY[v_col, 'audio'], to_jsonb(p_audio_key_to));
      END IF;
    END LOOP;
  END IF;
  -- Who starts the song (201): a member who is not in the target band leaves, the instrument stays.
  IF jsonb_typeof(v_row -> 'start_cue' -> 'who') = 'object'
     AND (v_row -> 'start_cue' -> 'who') ? 'userId'
     AND NOT EXISTS (SELECT 1 FROM public.band_members m
                      WHERE m.band_id = p_band_id AND m.user_id::text = v_row -> 'start_cue' -> 'who' ->> 'userId'
                        AND coalesce(m.is_active, true)) THEN
    v_row := jsonb_set(v_row, '{start_cue,who}', (v_row -> 'start_cue' -> 'who') - 'userId');
  END IF;

  IF v_parts IS NOT NULL THEN
    v_row := v_row || jsonb_build_object('vocal_parts', CASE WHEN v_parts = 'null'::jsonb THEN NULL ELSE v_parts END);
  END IF;

  -- The source's recording didn't travel: the copy isn't played with it.
  -- (A backing track with no recording, played from another device, stays.)
  IF v_src.audio_url IS NOT NULL AND v_row ->> 'audio_url' IS NULL THEN
    v_row := v_row || jsonb_build_object('backing_track', false);
  END IF;

  -- The columns that travel, by name (the live table on Dec 21): a column
  -- added later (a member id, a band's own stats) takes its default until
  -- this list says it is shared.
  INSERT INTO public.songs (id, band_id, title, artist, duration_seconds, bpm, key, notes, created_at, updated_at, genre, category, status, priority, audio_url, lyrics, spotify_id, times_played, added_by, chart_url, apple_music_id, youtube_url, last_played_at, chord_chart, vocal_parts, time_signature, count_in_bars, pickup_beats, backing_track, line_timing, source, first_downbeat_ms, start_cue, arrangement, tempo_map, track_arrangement)
  SELECT id, band_id, title, artist, duration_seconds, bpm, key, notes, created_at, updated_at, genre, category, status, priority, audio_url, lyrics, spotify_id, times_played, added_by, chart_url, apple_music_id, youtube_url, last_played_at, chord_chart, vocal_parts, time_signature, count_in_bars, pickup_beats, backing_track, line_timing, source, first_downbeat_ms, start_cue, arrangement, tempo_map, track_arrangement
    FROM jsonb_populate_record(NULL::public.songs, v_row);
  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid) TO authenticated;

COMMIT;
