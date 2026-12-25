-- ============================================================================
-- 320: digital scores (MusicXML), with a part for each player
-- ----------------------------------------------------------------------------
-- Owner, Dec 24: digital parts first. A song can have one score; each member
-- can be given the part they play, and several members the same part (a string
-- section).
--
--   song_scores           one row per song: where the file is, its parts and its
--                         form (bars, letters, repeats), so an app can list the
--                         parts and follow the leader without opening the file.
--   song_score_players    who plays which part. One part per person and song.
--   song-scores (bucket)  the files, <band>/<song>/<name>, private.
--
--   bw_save_score(song, path, name, parts, form, source, players)
--   bw_assign_score_parts(song, players)     players: {"P1": ["<user id>", ...]}
--   bw_remove_score(song)
--
-- Who: the band's members read, its admins write, and only through the
-- functions. Save and remove answer with the file no longer used, which the app
-- then deletes; a file a score still uses can't be deleted.
--
-- A member given a part (or another one) is told once, in their language: a
-- song_updated summary (107), so it is pushed and opens the song.
--
-- Why a bucket of its own: the sweep of song-files (197) deletes what no
-- audio_url or chart_url names, and a score is named by neither.
--
-- Additive: nothing existing changes. Older apps never ask for it, and an app on
-- a database without it shows the song as before.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.song_scores (
  song_id uuid PRIMARY KEY REFERENCES public.songs(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  path text NOT NULL UNIQUE CHECK (char_length(path) BETWEEN 10 AND 300),
  file_name text CHECK (char_length(file_name) <= 200),
  parts jsonb NOT NULL CHECK (jsonb_typeof(parts) = 'array' AND jsonb_array_length(parts) BETWEEN 1 AND 100 AND pg_column_size(parts) < 65536),
  form jsonb CHECK (form IS NULL OR (jsonb_typeof(form) = 'object' AND pg_column_size(form) < 262144)),
  source text NOT NULL DEFAULT 'file' CHECK (source IN ('file', 'photo')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_song_scores_band_id ON public.song_scores(band_id);
CREATE INDEX IF NOT EXISTS idx_song_scores_updated_by ON public.song_scores(updated_by);
COMMENT ON TABLE public.song_scores IS 'A song''s digital score (320): written by bw_save_score and bw_remove_score only.';

CREATE TABLE IF NOT EXISTS public.song_score_players (
  song_id uuid NOT NULL REFERENCES public.song_scores(song_id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  part_id text NOT NULL CHECK (char_length(part_id) BETWEEN 1 AND 60),
  -- As it was when given: in a corrected file the same id can be another instrument.
  part_name text NOT NULL DEFAULT '',
  PRIMARY KEY (song_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_song_score_players_user_id ON public.song_score_players(user_id);
COMMENT ON TABLE public.song_score_players IS 'Who plays which part of a score (320): written by bw_assign_score_parts and bw_save_score only.';

ALTER TABLE public.song_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.song_score_players ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_scores, public.song_score_players FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.song_scores, public.song_score_players TO authenticated;

DROP POLICY IF EXISTS "Members can view the band's scores" ON public.song_scores;
CREATE POLICY "Members can view the band's scores" ON public.song_scores
  FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
DROP POLICY IF EXISTS "Members can view who plays what" ON public.song_score_players;
CREATE POLICY "Members can view who plays what" ON public.song_score_players
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.song_scores s WHERE s.song_id = song_score_players.song_id AND public.bw_is_band_member(s.band_id)));

-- "Your part in Harbor Lights": the notice of a part given, in the member's language.
CREATE OR REPLACE FUNCTION public.bw_score_part_text(p_what text, p_lang text, p_song text, p_part text, p_who text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT replace(replace(replace(coalesce(t.j ->> p_lang, t.j ->> 'en'), '{song}', coalesce(p_song, '')), '{part}', coalesce(p_part, '')),
                 '{who}', coalesce(p_who, t.j ->> (p_lang || '.someone'), t.j ->> 'en.someone', ''))
    FROM (SELECT (CASE p_what
      WHEN 'title' THEN '{"en":"Your part · {song}","it":"La tua parte · {song}","es":"Tu parte · {song}","fr":"Ta partie · {song}","de":"Deine Stimme · {song}","pt":"Sua parte · {song}"}'
      ELSE '{"en":"{who} gave you {part}. It’s ready to play in the song.","it":"{who} ti ha dato {part}. È pronta nel brano.","es":"{who} te ha dado {part}. Está lista en la canción.","fr":"{who} t’a donné {part}. Elle est prête dans le morceau.","de":"{who} hat dir {part} gegeben. Sie ist im Song bereit.","pt":"{who} deu {part} para você. Está pronta na música.",
             "en.someone":"A bandmate","it.someone":"Un membro della band","es.someone":"Un compañero de banda","fr.someone":"Un membre du groupe","de.someone":"Ein Bandmitglied","pt.someone":"Um colega de banda"}'
      END)::jsonb AS j) t;
$$;
REVOKE ALL ON FUNCTION public.bw_score_part_text(text, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- The players of a score, all of them: who isn't in `p_players` plays no part.
CREATE OR REPLACE FUNCTION public.bw_set_score_players(p_song_id uuid, p_players jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  s record;
  v_uid uuid := auth.uid();
  v_had jsonb;
BEGIN
  SELECT c.band_id, c.parts, g.title INTO s FROM song_scores c JOIN songs g ON g.id = c.song_id WHERE c.song_id = p_song_id;
  IF jsonb_typeof(p_players) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_each(p_players) e WHERE jsonb_typeof(e.value) <> 'array') THEN
    RAISE EXCEPTION 'players: an object of lists' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_players) k
              WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(s.parts) p WHERE p ->> 'id' = k)) THEN
    RAISE EXCEPTION 'No such part' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(jsonb_object_agg(user_id::text, jsonb_build_array(part_id, part_name)), '{}') INTO v_had FROM song_score_players WHERE song_id = p_song_id;
  DELETE FROM song_score_players WHERE song_id = p_song_id;
  -- Someone who left the band meanwhile is skipped, the others keep their part.
  INSERT INTO song_score_players (song_id, user_id, part_id, part_name)
  SELECT DISTINCT ON (m.user_id) p_song_id, m.user_id, e.key,
         coalesce((SELECT left(x ->> 'name', 60) FROM jsonb_array_elements(s.parts) x WHERE x ->> 'id' = e.key LIMIT 1), '')
    FROM jsonb_each(p_players) e
    CROSS JOIN LATERAL jsonb_array_elements_text(e.value) u(id)
    JOIN band_members m ON m.band_id = s.band_id AND m.user_id::text = u.id
   ORDER BY m.user_id, e.key;

  INSERT INTO notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  SELECT r.user_id, s.band_id, 'song_updated',
         left(public.bw_score_part_text('title', r.lang, s.title, r.part, NULL), 255),
         public.bw_score_part_text('body', r.lang, s.title, r.part, public.bw_display_name(v_uid)),
         jsonb_build_object('kind', 'summary', 'song_id', p_song_id, 'song_title', s.title, 'fields', jsonb_build_array('score'),
                            'tag', 'song-' || p_song_id, 'channel_id', 'bandwith_general'),
         false, p_song_id, 'song'
    FROM (SELECT g.user_id, coalesce(nullif(lower(left(btrim(p.preferred_language), 2)), ''), 'en') AS lang,
                 g.part_name AS part
            FROM song_score_players g
            LEFT JOIN profiles p ON p.id = g.user_id
           WHERE g.song_id = p_song_id AND g.user_id IS DISTINCT FROM v_uid
             -- Another part: by its name, or by its id among parts of the same name ("Violin", "Violin").
             AND ((v_had -> g.user_id::text ->> 1) IS DISTINCT FROM g.part_name
                  OR ((v_had -> g.user_id::text ->> 0) IS DISTINCT FROM g.part_id
                      AND (SELECT count(*) FROM jsonb_array_elements(s.parts) x WHERE left(x ->> 'name', 60) = g.part_name) > 1))) r;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_set_score_players(uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- The song's files no score uses: the one just replaced, and uploads never saved
-- (the signal went). One of the last hour may be another admin's, being saved now.
CREATE OR REPLACE FUNCTION public.bw_score_files_unused(p_band_id uuid, p_song_id uuid, p_old text)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(jsonb_agg(o.name ORDER BY o.name), '[]')
    FROM storage.objects o
   WHERE o.bucket_id = 'song-scores' AND starts_with(o.name, p_band_id::text || '/' || p_song_id::text || '/')
     AND (o.name = p_old OR o.created_at < now() - interval '1 hour')
     AND NOT EXISTS (SELECT 1 FROM song_scores c WHERE c.path = o.name);
$$;
REVOKE ALL ON FUNCTION public.bw_score_files_unused(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_save_score(
  p_song_id uuid, p_path text, p_file_name text, p_parts jsonb, p_form jsonb,
  p_source text DEFAULT 'file', p_players jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_band uuid;
  v_old text;
BEGIN
  -- Two admins at once: one after the other, the later file stays.
  SELECT band_id INTO v_band FROM songs WHERE id = p_song_id FOR UPDATE;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Only band admins can add a score' USING ERRCODE = '42501';
  END IF;
  IF p_path IS NULL OR NOT starts_with(p_path, v_band::text || '/' || p_song_id::text || '/')
     OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'song-scores' AND o.name = p_path) THEN
    RAISE EXCEPTION 'No such file' USING ERRCODE = '22023';
  END IF;
  SELECT path INTO v_old FROM song_scores WHERE song_id = p_song_id;
  INSERT INTO song_scores AS t (song_id, band_id, path, file_name, parts, form, source, updated_by, updated_at)
  VALUES (p_song_id, v_band, p_path, p_file_name, p_parts, p_form, p_source, auth.uid(), now())
  ON CONFLICT (song_id) DO UPDATE SET path = excluded.path, file_name = excluded.file_name, parts = excluded.parts,
    form = excluded.form, source = excluded.source, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  IF p_players IS NOT NULL THEN
    PERFORM public.bw_set_score_players(p_song_id, p_players);
  ELSE
    -- A corrected file: who plays a part it still has, the same instrument, keeps it.
    DELETE FROM song_score_players g
     WHERE g.song_id = p_song_id AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_parts) p WHERE p ->> 'id' = g.part_id AND left(p ->> 'name', 60) = g.part_name);
  END IF;
  RETURN jsonb_build_object('unused', public.bw_score_files_unused(v_band, p_song_id, v_old));
END;
$$;

CREATE OR REPLACE FUNCTION public.bw_assign_score_parts(p_song_id uuid, p_players jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_band uuid;
BEGIN
  SELECT band_id INTO v_band FROM song_scores WHERE song_id = p_song_id FOR UPDATE;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Only band admins can give out the parts' USING ERRCODE = '42501';
  END IF;
  PERFORM public.bw_set_score_players(p_song_id, p_players);
END;
$$;

CREATE OR REPLACE FUNCTION public.bw_remove_score(p_song_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_band uuid;
  v_path text;
BEGIN
  SELECT band_id, path INTO v_band, v_path FROM song_scores WHERE song_id = p_song_id FOR UPDATE;
  IF v_band IS NULL THEN
    -- Removed already, by another admin: nothing to do.
    IF EXISTS (SELECT 1 FROM songs WHERE id = p_song_id AND public.bw_is_band_admin(band_id)) THEN
      RETURN jsonb_build_object('unused', '[]'::jsonb);
    END IF;
  END IF;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Only band admins can remove a score' USING ERRCODE = '42501';
  END IF;
  DELETE FROM song_scores WHERE song_id = p_song_id;
  RETURN jsonb_build_object('unused', public.bw_score_files_unused(v_band, p_song_id, v_path));
END;
$$;

REVOKE ALL ON FUNCTION public.bw_save_score(uuid, text, text, jsonb, jsonb, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bw_assign_score_parts(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bw_remove_score(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_save_score(uuid, text, text, jsonb, jsonb, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bw_assign_score_parts(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bw_remove_score(uuid) TO authenticated;

-- ---------------------------------------------------------------- the files --

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('song-scores', 'song-scores', false, 20971520,
  ARRAY['application/vnd.recordare.musicxml+xml', 'application/vnd.recordare.musicxml'])
ON CONFLICT (id) DO NOTHING;

-- The band a score file belongs to, from its folder; null for any other name.
CREATE OR REPLACE FUNCTION public.bw_score_file_band(p_name text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE WHEN p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$'
              THEN split_part(p_name, '/', 1)::uuid END;
$$;

-- Seen as the owner: whether a score uses the file doesn't depend on who asks.
CREATE OR REPLACE FUNCTION public.bw_score_file_used(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM song_scores WHERE path = p_name);
$$;
REVOKE ALL ON FUNCTION public.bw_score_file_used(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_score_file_used(text) TO authenticated;

-- A band admin may add a file under a song of the band, ten in an hour at most (the unused ones go at the next save).
CREATE OR REPLACE FUNCTION public.bw_score_file_allowed(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.bw_is_band_admin(public.bw_score_file_band(p_name))
     AND EXISTS (SELECT 1 FROM songs g WHERE g.id::text = split_part(p_name, '/', 2) AND g.band_id = public.bw_score_file_band(p_name))
     AND (SELECT count(*) FROM storage.objects o
           WHERE o.bucket_id = 'song-scores' AND o.created_at > now() - interval '1 hour' AND starts_with(o.name, split_part(p_name, '/', 1) || '/' || split_part(p_name, '/', 2) || '/')) < 10;
$$;
REVOKE ALL ON FUNCTION public.bw_score_file_allowed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_score_file_allowed(text) TO authenticated;

DROP POLICY IF EXISTS bw_song_scores_select ON storage.objects;
CREATE POLICY bw_song_scores_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'song-scores' AND public.bw_is_band_member(public.bw_score_file_band(name)));
DROP POLICY IF EXISTS bw_song_scores_insert ON storage.objects;
CREATE POLICY bw_song_scores_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'song-scores' AND public.bw_score_file_allowed(name));
DROP POLICY IF EXISTS bw_song_scores_delete ON storage.objects;
CREATE POLICY bw_song_scores_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'song-scores' AND public.bw_is_band_admin(public.bw_score_file_band(name)) AND NOT public.bw_score_file_used(name));

COMMIT;
