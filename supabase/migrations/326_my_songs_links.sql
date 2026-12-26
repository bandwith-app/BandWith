-- 326 (Dec 25): songs and setlists of a band brought to My songs (325), and what each side changed.
--
-- Bringing makes a copy of mine and a link: which band, which of its songs, and how that song was
-- then (base). With base the app tells what I changed from what the band changed since.
--   bw_bring_songs      a band's songs, or one of its setlists with its order, to my place
--   bw_my_song_links    my links, each with the band's song as it is now (only while I'm a member)
--   bw_take_band_song   the band's changes I picked, over mine; the rest of mine stays
--
-- What travels: title, artist, key, tempo, length, words, chart, parts, links to the web, the band's
-- note; who sings what for me only; my own notes and my own files on that song (the originals stay).
-- The band's recording and score do NOT: a link says which they are and they play while I'm in the
-- band, under the band's own rules. My song never names a file of the band (197 would refuse it).
-- Already mine (same title and artist): linked to the one I have, nothing of mine is written over.
--
-- song_links has no foreign key to the band or its song on purpose: the link outlives both. A band's
-- song that comes back (undo, restore) is the linked one again. Only its owner reads it, and only
-- these functions write it.
-- My file on a band's song and on my copy is one file in Storage, on two rows: the rule that lets me
-- delete it now waits for the last row (apps already installed delete the row, then the file).
--
-- Additive: no row is changed. Needs 325. Run twice: same result.
-- Undo (undo 327 first). The songs brought stay, as songs of one's own; what each side changed is
-- forgotten. My files on both rows stay one file: deleting it from one song takes it from the other.
-- @undo
-- BEGIN;
-- DO $u$
-- BEGIN
--   IF to_regprocedure('public.bw_propose_song(uuid, uuid, text, jsonb)') IS NOT NULL THEN
--     RAISE EXCEPTION 'undo 327 first';
--   END IF;
-- END
-- $u$;
-- DROP FUNCTION public.bw_bring_songs(uuid, uuid[], uuid), public.bw_my_song_links(uuid),
--   public.bw_take_band_song(uuid, uuid, text[], jsonb), public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean),
--   public.bw_write_song_parts(uuid, jsonb, text[]), public.bw_song_as_seen(jsonb, jsonb, text[]),
--   public.bw_song_parts_changed(jsonb, jsonb, jsonb), public.bw_same_song_part(jsonb, jsonb, text),
--   public.bw_song_part_fields(text[]), public.bw_song_fields(public.songs), public.bw_song_name_key(text, text),
--   public.bw_vocal_parts_of(jsonb, text[]);
-- DROP TABLE public.song_links;
-- DROP POLICY bw_personal_files_own_delete ON storage.objects;
-- CREATE POLICY bw_personal_files_own_delete ON storage.objects FOR DELETE TO authenticated
--   USING (bucket_id = 'personal-files' AND (storage.foldername(name))[1] = auth.uid()::text);
-- DROP INDEX public.song_personal_files_ref_idx;
-- COMMIT;
-- @end
-- Check: supabase/checks/326_my_songs_links.sql. Test: supabase/tests/my_songs_links.pglite.mjs

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public.bw_my_space(boolean)') IS NULL THEN
    RAISE EXCEPTION '326 needs 325 (bw_my_space)';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.song_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  band_id uuid NOT NULL,
  band_name text NOT NULL,
  source_song_id uuid NOT NULL,
  base jsonb NOT NULL CHECK (jsonb_typeof(base) = 'object'),
  -- The band had a recording then: once it stops playing, my song can say why.
  recording boolean NOT NULL DEFAULT false,
  -- What I last sent this band about it (327); the row is the band's, so no key.
  suggestion_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (song_id, band_id),
  UNIQUE (owner_id, source_song_id)
);
COMMENT ON TABLE public.song_links IS 'My songs (325): a song of mine and the same one in a band. base: the band''s song when the two were last the same.';
ALTER TABLE public.song_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.song_links TO authenticated;
DROP POLICY IF EXISTS song_links_own ON public.song_links;
CREATE POLICY song_links_own ON public.song_links FOR SELECT TO authenticated USING (owner_id = auth.uid());
-- Its band is always a real one.
SELECT public.bw_guard_personal_bands();

-- ── What is compared ────────────────────────────────────────────────────────
-- The same parts as the app's src/lib/mySongs/versions.ts; one list of cases runs in both tests
-- (supabase/tests/fixtures/song-parts.json).
CREATE OR REPLACE FUNCTION public.bw_song_fields(s public.songs)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object('title', s.title, 'artist', s.artist, 'lyrics', s.lyrics, 'chord_chart', s.chord_chart, 'key', s.key,
                            'bpm', s.bpm, 'time_signature', s.time_signature, 'duration_seconds', s.duration_seconds, 'notes', s.notes);
$$;

CREATE OR REPLACE FUNCTION public.bw_song_part_fields(p_parts text[])
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(array_agg(x.f), '{}')
    FROM (VALUES ('name', 'title'), ('name', 'artist'), ('words', 'lyrics'), ('chart', 'chord_chart'), ('key', 'key'),
                 ('tempo', 'bpm'), ('tempo', 'time_signature'), ('length', 'duration_seconds'), ('note', 'notes')) AS x(p, f)
   WHERE x.p = ANY (p_parts);
$$;

CREATE OR REPLACE FUNCTION public.bw_same_song_part(a jsonb, b jsonb, p_part text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public'
AS $$
DECLARE
  f text;
  x text;
  y text;
BEGIN
  FOREACH f IN ARRAY public.bw_song_part_fields(ARRAY[p_part]) LOOP
    IF f = 'chord_chart' THEN
      IF coalesce(a -> f, 'null') IS DISTINCT FROM coalesce(b -> f, 'null') THEN RETURN false; END IF;
      CONTINUE;
    END IF;
    x := coalesce(a ->> f, '');
    y := coalesce(b ->> f, '');
    IF f = 'lyrics' THEN
      -- Who sings what stays with each band: only the words count.
      x := regexp_replace(regexp_replace(replace(replace(x, E'\r\n', E'\n'), E'\r', E'\n'), '\{/?(v2|bv|all|sp)\}', '', 'gi'), '[ \t]+$', '', 'gn');
      y := regexp_replace(regexp_replace(replace(replace(y, E'\r\n', E'\n'), E'\r', E'\n'), '\{/?(v2|bv|all|sp)\}', '', 'gi'), '[ \t]+$', '', 'gn');
    END IF;
    IF btrim(x, E' \t\r\n\u00a0') IS DISTINCT FROM btrim(y, E' \t\r\n\u00a0') THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;

/** The parts p_mine changed since p_base and p_now doesn't have: what I'd propose, or what is new. */
CREATE OR REPLACE FUNCTION public.bw_song_parts_changed(p_base jsonb, p_mine jsonb, p_now jsonb)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT coalesce(array_agg(p ORDER BY o), '{}')
    FROM unnest(ARRAY['name', 'words', 'chart', 'key', 'tempo', 'length', 'note']) WITH ORDINALITY AS x(p, o)
   WHERE NOT public.bw_same_song_part(p_base, p_mine, p) AND NOT public.bw_same_song_part(p_mine, p_now, p);
$$;

/** Were they looking at the song as it is? For each of those columns, exactly. */
CREATE OR REPLACE FUNCTION public.bw_song_as_seen(p_seen jsonb, p_now jsonb, p_fields text[])
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT jsonb_typeof(p_seen) IS NOT DISTINCT FROM 'object'
     AND NOT EXISTS (SELECT 1 FROM unnest(p_fields) f
                      WHERE NOT p_seen ? f
                         OR coalesce(nullif(p_seen -> f, '""'), 'null') IS DISTINCT FROM coalesce(nullif(p_now -> f, '""'), 'null'));
$$;

/** Two songs with one name: capitals, accents, spaces, quotes and marks don't count. */
CREATE OR REPLACE FUNCTION public.bw_song_name_key(p_title text, p_artist text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT string_agg(coalesce(nullif(btrim(regexp_replace(regexp_replace(y.v, '[\u0300-\u036f\u2018\u2019\u201c\u201d''"`.,!?]', '', 'g'), '\s+', ' ', 'g')), ''), y.v), '|' ORDER BY y.o)
    FROM (SELECT x.o, lower(btrim(normalize(coalesce(x.v, ''), NFKD))) AS v FROM (VALUES (1, p_title), (2, p_artist)) x(o, v)) y;
$$;

-- ── Writing ─────────────────────────────────────────────────────────────────
/** Who sings what (172), these people only. As 284 does for a copy to another band. */
CREATE OR REPLACE FUNCTION public.bw_vocal_parts_of(p_vocal jsonb, p_ids text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$
  SELECT jsonb_object_agg(k.key, k.val) FROM (
    SELECT e.key,
           CASE WHEN e.key = 'lines' THEN
                  (SELECT jsonb_object_agg(l.key, l.value)
                     FROM jsonb_each(CASE WHEN jsonb_typeof(e.value) = 'object' THEN e.value ELSE '{}'::jsonb END) l
                    WHERE l.value #>> '{}' = 'all' OR l.value #>> '{}' = ANY (p_ids))
                ELSE
                  (SELECT jsonb_agg(u.value ORDER BY u.ord)
                     FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e.value) = 'array' THEN e.value ELSE '[]'::jsonb END) WITH ORDINALITY u(value, ord)
                    WHERE CASE WHEN e.key = 'singers' THEN u.value ->> 'id' ELSE u.value #>> '{}' END = ANY (p_ids))
           END AS val
      FROM jsonb_each(CASE WHEN jsonb_typeof(p_vocal) = 'object' THEN p_vocal ELSE '{}'::jsonb END) e) k
   WHERE k.val IS NOT NULL;
$$;

/** A song into another place, without the files kept for the first (they are its own).
    p_track: what was timed on that recording comes too, for when it plays linked. */
CREATE OR REPLACE FUNCTION public.bw_copy_song_row(p_src public.songs, p_band_id uuid, p_uid uuid, p_status text, p_track boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_new uuid := gen_random_uuid();
  v_audio text := CASE WHEN p_src.audio_url LIKE 'sb://%' OR p_src.audio_url LIKE '%/storage/v1/object/%' THEN NULL ELSE p_src.audio_url END;
  v_row jsonb;
BEGIN
  v_row := to_jsonb(p_src) || jsonb_build_object(
    'id', v_new, 'band_id', p_band_id, 'added_by', p_uid, 'created_at', now(), 'updated_at', now(),
    'times_played', 0, 'last_played_at', NULL, 'status', p_status, 'audio_url', v_audio,
    'chart_url', CASE WHEN p_src.chart_url LIKE 'sb://%' OR p_src.chart_url LIKE '%/storage/v1/object/%' THEN NULL ELSE p_src.chart_url END,
    'vocal_parts', public.bw_vocal_parts_of(p_src.vocal_parts, ARRAY[p_uid::text]));
  IF v_row #>> '{start_cue,who,userId}' IS DISTINCT FROM p_uid::text AND jsonb_typeof(v_row #> '{start_cue,who}') = 'object' THEN
    v_row := v_row #- '{start_cue,who,userId}';
  END IF;
  IF NOT p_track AND v_audio IS NULL THEN
    v_row := v_row || jsonb_build_object('tempo_map', NULL, 'track_arrangement', NULL,
      'backing_track', p_src.backing_track AND p_src.audio_url IS NULL);
  END IF;
  -- By name, as 284: a column added later takes its default until this list says it travels.
  INSERT INTO public.songs (id, band_id, title, artist, duration_seconds, bpm, key, notes, created_at, updated_at, genre, category, status, priority, audio_url, lyrics, spotify_id, times_played, added_by, chart_url, apple_music_id, youtube_url, last_played_at, chord_chart, vocal_parts, time_signature, count_in_bars, pickup_beats, backing_track, line_timing, source, first_downbeat_ms, start_cue, arrangement, tempo_map, track_arrangement)
  SELECT id, band_id, title, artist, duration_seconds, bpm, key, notes, created_at, updated_at, genre, category, status, priority, audio_url, lyrics, spotify_id, times_played, added_by, chart_url, apple_music_id, youtube_url, last_played_at, chord_chart, vocal_parts, time_signature, count_in_bars, pickup_beats, backing_track, line_timing, source, first_downbeat_ms, start_cue, arrangement, tempo_map, track_arrangement
    FROM jsonb_populate_record(NULL::public.songs, v_row);
  RETURN v_new;
END;
$$;

/** These parts of p_from, written on a song. */
CREATE OR REPLACE FUNCTION public.bw_write_song_parts(p_song_id uuid, p_from jsonb, p_parts text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  f text[] := ARRAY(SELECT x FROM unnest(public.bw_song_part_fields(p_parts)) x WHERE p_from ? x);
BEGIN
  IF cardinality(f) = 0 THEN RETURN; END IF;
  UPDATE public.songs s SET
    title = CASE WHEN 'title' = ANY (f) THEN p_from ->> 'title' ELSE s.title END,
    artist = CASE WHEN 'artist' = ANY (f) THEN p_from ->> 'artist' ELSE s.artist END,
    lyrics = CASE WHEN 'lyrics' = ANY (f) THEN p_from ->> 'lyrics' ELSE s.lyrics END,
    chord_chart = CASE WHEN 'chord_chart' = ANY (f) THEN nullif(p_from -> 'chord_chart', 'null') ELSE s.chord_chart END,
    key = CASE WHEN 'key' = ANY (f) THEN p_from ->> 'key' ELSE s.key END,
    bpm = CASE WHEN 'bpm' = ANY (f) THEN (p_from ->> 'bpm')::integer ELSE s.bpm END,
    time_signature = CASE WHEN 'time_signature' = ANY (f) THEN p_from ->> 'time_signature' ELSE s.time_signature END,
    duration_seconds = CASE WHEN 'duration_seconds' = ANY (f) THEN (p_from ->> 'duration_seconds')::integer ELSE s.duration_seconds END,
    notes = CASE WHEN 'notes' = ANY (f) THEN p_from ->> 'notes' ELSE s.notes END
  WHERE s.id = p_song_id;
END;
$$;

-- ── Bringing ────────────────────────────────────────────────────────────────
/** p_song_ids, or p_setlist_id with its order: {added, there, setlist_id}. */
CREATE OR REPLACE FUNCTION public.bw_bring_songs(p_band_id uuid, p_song_ids uuid[] DEFAULT NULL, p_setlist_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_band text;
  v_space uuid;
  v_ids uuid[] := p_song_ids;
  v_id uuid;
  v_mine uuid;
  v_link uuid;
  v_setlist uuid;
  v_map jsonb := '{}';
  v_order uuid[];
  v_added integer := 0;
  src public.songs%ROWTYPE;
  l public.setlists%ROWTYPE;
BEGIN
  SELECT b.name INTO v_band FROM bands b WHERE b.id = p_band_id AND b.personal_owner IS NULL;
  IF v_uid IS NULL OR v_band IS NULL OR NOT public.bw_is_band_member(p_band_id, v_uid) THEN
    RAISE EXCEPTION 'Not your band' USING ERRCODE = '42501';
  END IF;
  -- Two taps, two devices: one after the other.
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_my_songs:' || v_uid, 0));

  IF p_setlist_id IS NOT NULL THEN
    SELECT * INTO l FROM setlists s WHERE s.id = p_setlist_id AND s.band_id = p_band_id;
    -- 'hidden': the set of a gig whose quote only the admins see.
    IF l.id IS NULL OR public.bw_setlist_quote_hidden(l.id, v_uid) THEN
      RAISE EXCEPTION 'Not your setlist' USING ERRCODE = '42501';
    END IF;
    v_ids := ARRAY(SELECT r.song_id FROM setlist_songs r WHERE r.setlist_id = l.id ORDER BY r.set_number, r.position);
  END IF;
  IF cardinality(coalesce(v_ids, '{}')) > 1000 THEN
    RAISE EXCEPTION 'Too many songs at once' USING ERRCODE = '54000';
  END IF;
  v_space := public.bw_my_space(true);

  FOREACH v_id IN ARRAY coalesce(v_ids, '{}') LOOP
    CONTINUE WHEN v_id IS NULL OR v_map ? v_id::text;
    SELECT * INTO src FROM songs s WHERE s.id = v_id AND s.band_id = p_band_id AND s.status IS DISTINCT FROM 'suggested';
    CONTINUE WHEN NOT FOUND;
    SELECT k.song_id INTO v_mine FROM song_links k WHERE k.owner_id = v_uid AND k.source_song_id = v_id;
    IF v_mine IS NULL THEN
      -- One I already have by that name, unless it stands for another song this band still has.
      SELECT m.id, k.id INTO v_mine, v_link
        FROM songs m LEFT JOIN song_links k ON k.song_id = m.id AND k.band_id = p_band_id
       WHERE m.band_id = v_space
         AND public.bw_song_name_key(m.title, m.artist) = public.bw_song_name_key(src.title, src.artist)
         AND NOT EXISTS (SELECT 1 FROM songs o WHERE o.id = k.source_song_id)
       ORDER BY m.status = 'archived', m.created_at, m.id LIMIT 1;
      IF v_mine IS NULL THEN
        v_mine := public.bw_copy_song_row(src, v_space, v_uid, CASE WHEN src.status = 'ready' THEN 'ready' ELSE 'learning' END, true);
        v_link := NULL;
        v_added := v_added + 1;
        INSERT INTO song_personal_notes (song_id, user_id, anchor, body)
        SELECT v_mine, v_uid, n.anchor, n.body FROM song_personal_notes n WHERE n.song_id = v_id AND n.user_id = v_uid ORDER BY n.created_at;
        INSERT INTO song_personal_files (song_id, user_id, name, ref, size, kind)
        SELECT v_mine, v_uid, n.name, n.ref, n.size, n.kind FROM song_personal_files n WHERE n.song_id = v_id AND n.user_id = v_uid ORDER BY n.created_at;
      END IF;
      IF v_link IS NULL THEN
        INSERT INTO song_links (song_id, owner_id, band_id, band_name, source_song_id, base, recording)
        VALUES (v_mine, v_uid, p_band_id, v_band, v_id, public.bw_song_fields(src), src.audio_url IS NOT NULL);
      ELSE
        UPDATE song_links SET source_song_id = v_id, band_name = v_band, base = public.bw_song_fields(src), recording = src.audio_url IS NOT NULL, suggestion_id = NULL, updated_at = now() WHERE id = v_link;
      END IF;
    END IF;
    v_map := v_map || jsonb_build_object(v_id::text, v_mine);
  END LOOP;

  IF l.id IS NOT NULL THEN
    v_order := ARRAY(SELECT (v_map ->> r.song_id::text)::uuid FROM setlist_songs r
                      WHERE r.setlist_id = l.id AND v_map ? r.song_id::text ORDER BY r.set_number, r.position);
    -- Sent again after a lost answer, or brought twice: the one of that name with those songs in that order.
    SELECT s.id INTO v_setlist FROM setlists s
     WHERE s.band_id = v_space AND s.name = l.name
       AND ARRAY(SELECT x.song_id FROM setlist_songs x WHERE x.setlist_id = s.id ORDER BY x.set_number, x.position)
           = v_order
     ORDER BY s.created_at LIMIT 1;
    IF v_setlist IS NULL THEN
      INSERT INTO setlists (band_id, name, description, is_template, song_count, total_duration_seconds, created_by)
      SELECT v_space, l.name, l.description, false, count(*), sum(s.duration_seconds), v_uid
        FROM unnest(v_order) t(id) JOIN songs s ON s.id = t.id
      RETURNING id INTO v_setlist;
      -- What the band says of a song in this setlist: its note, how it starts, its arrangement, its key
      -- here ('key': 330's column, ignored where it isn't yet). Never who sings: that is the band's.
      INSERT INTO setlist_songs
      SELECT x.* FROM setlist_songs r, LATERAL jsonb_populate_record(NULL::setlist_songs,
               (SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(to_jsonb(r)) e WHERE e.key IN ('set_number', 'notes', 'arrangement', 'key'))
               || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'setlist_id', v_setlist, 'song_id', v_map ->> r.song_id::text,
                    'position', (SELECT count(*) FROM setlist_songs o WHERE o.setlist_id = l.id AND v_map ? o.song_id::text AND (o.set_number, o.position) <= (r.set_number, r.position)),
                    'start_cue', CASE WHEN jsonb_typeof(r.start_cue -> 'who') = 'object' AND r.start_cue #>> '{who,userId}' IS DISTINCT FROM v_uid::text
                                      THEN r.start_cue #- '{who,userId}' ELSE r.start_cue END)) x
       WHERE r.setlist_id = l.id AND v_map ? r.song_id::text;
    END IF;
  END IF;
  RETURN jsonb_build_object('added', v_added, 'there', (SELECT count(*) FROM jsonb_object_keys(v_map)) - v_added, 'setlist_id', v_setlist);
END;
$$;

-- ── Where my songs stand ────────────────────────────────────────────────────
/** My links (or one song's). song: the band's now, only the columns that differ from base (the app
    puts them over it), so a long list is not every text twice; null when it is gone or I am. */
CREATE OR REPLACE FUNCTION public.bw_my_song_links(p_song_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', k.id, 'song_id', k.song_id, 'band_id', k.band_id, 'source_song_id', k.source_song_id, 'base', k.base, 'recording', k.recording, 'created_at', k.created_at,
           'member', b.id IS NOT NULL, 'band_name', coalesce(b.name, k.band_name),
           'song', CASE WHEN s.id IS NOT NULL THEN
                     (SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}') FROM jsonb_each(public.bw_song_fields(s)) e WHERE e.value IS DISTINCT FROM k.base -> e.key) END,
           -- The band's own files, to play while I'm in the band: never copied to my song.
           'files', CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('audio_url', s.audio_url, 'chart_url', s.chart_url,
                     'score', EXISTS (SELECT 1 FROM song_scores c WHERE c.song_id = s.id)) END,
           'proposal', CASE WHEN g.id IS NOT NULL THEN jsonb_build_object('id', g.id, 'kind', g.kind, 'status', g.status, 'reason', g.reason,
                     'created_at', g.created_at, 'reviewed_at', g.reviewed_at,
                     'reviewer', CASE WHEN b.id IS NOT NULL THEN public.bw_display_name(g.reviewed_by) END) END)
         ORDER BY k.created_at, k.id), '[]')
    FROM song_links k
    LEFT JOIN bands b ON b.id = k.band_id AND public.bw_is_band_member(b.id, auth.uid())
    LEFT JOIN songs s ON s.id = k.source_song_id AND s.band_id = b.id AND s.status IS DISTINCT FROM 'archived'
    LEFT JOIN song_suggestions g ON g.id = k.suggestion_id AND g.created_by = auth.uid()
   WHERE k.owner_id = auth.uid() AND (p_song_id IS NULL OR k.song_id = p_song_id)
     -- A new song I took back before anyone answered was never there.
     AND NOT (s.id IS NULL AND g.id IS NOT NULL AND g.kind = 'new_song' AND g.status = 'withdrawn');
$$;

/** The band's parts I picked, over mine. Either way what they changed is no longer news.
    p_seen: the band's song as I was looking at it; changed since, nothing is written. */
CREATE OR REPLACE FUNCTION public.bw_take_band_song(p_song_id uuid, p_band_id uuid, p_parts text[] DEFAULT '{}', p_seen jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  k record;
  s public.songs%ROWTYPE;
  v_now jsonb;
BEGIN
  SELECT x.* INTO k FROM song_links x JOIN songs m ON m.id = x.song_id
   WHERE x.owner_id = v_uid AND x.song_id = p_song_id AND x.band_id = p_band_id FOR UPDATE;
  IF v_uid IS NULL OR k.id IS NULL OR NOT public.bw_is_band_member(p_band_id, v_uid) THEN
    RAISE EXCEPTION 'Not your song or not your band' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM songs x WHERE x.id = k.source_song_id AND x.band_id = p_band_id;
  IF s.id IS NULL THEN
    RAISE EXCEPTION 'The song no longer exists' USING ERRCODE = '55000';
  END IF;
  v_now := public.bw_song_fields(s);
  IF NOT public.bw_song_as_seen(p_seen, v_now, ARRAY(SELECT jsonb_object_keys(v_now))) THEN
    RETURN jsonb_build_object('status', 'conflict');
  END IF;
  PERFORM public.bw_write_song_parts(p_song_id, v_now, coalesce(p_parts, '{}'));
  UPDATE song_links SET base = v_now, recording = s.audio_url IS NOT NULL, updated_at = now() WHERE id = k.id;
  RETURN jsonb_build_object('status', 'taken', 'song', (SELECT to_jsonb(m) FROM songs m WHERE m.id = p_song_id));
END;
$$;

-- ── One file, two rows ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS bw_personal_files_own_delete ON storage.objects;
CREATE POLICY bw_personal_files_own_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'personal-files' AND (storage.foldername(name))[1] = auth.uid()::text
         AND NOT EXISTS (SELECT 1 FROM public.song_personal_files f WHERE f.ref = 'sb://personal-files/' || objects.name));
CREATE INDEX IF NOT EXISTS song_personal_files_ref_idx ON public.song_personal_files (ref);

REVOKE ALL ON FUNCTION public.bw_song_fields(public.songs), public.bw_song_part_fields(text[]), public.bw_same_song_part(jsonb, jsonb, text),
  public.bw_song_parts_changed(jsonb, jsonb, jsonb), public.bw_song_as_seen(jsonb, jsonb, text[]), public.bw_song_name_key(text, text),
  public.bw_vocal_parts_of(jsonb, text[]), public.bw_copy_song_row(public.songs, uuid, uuid, text, boolean),
  public.bw_write_song_parts(uuid, jsonb, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_bring_songs(uuid, uuid[], uuid), public.bw_my_song_links(uuid), public.bw_take_band_song(uuid, uuid, text[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_bring_songs(uuid, uuid[], uuid), public.bw_my_song_links(uuid), public.bw_take_band_song(uuid, uuid, text[], jsonb) TO authenticated;

COMMIT;
