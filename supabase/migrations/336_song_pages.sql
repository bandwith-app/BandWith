-- ============================================================================
-- 336: the pages of a song (Repertoire 2.0, block 12)
-- ----------------------------------------------------------------------------
-- A song's score on paper is songs.chart_url: one PDF or one photo. It stays there, so an app from before
-- opens it as today and 197's clean-up keeps it. What is new sits beside it:
--   song_pages          one row for a song: the photos and PDFs added after the first (files), the pages
--                       in their order, turned or left out (pages; null: the first file as it is), and
--                       where each part of the song starts on them (starts), so they move with the music
--   song-pages (bucket) the added files, <band>/<song>/<name>, private
--   chart_ref           the first file the row was made on. Another file in chart_url: these are not its
--                       pages, and the row goes with the file (songs_pages_left). The same file moved from a
--                       suggestion's folder to the band's (197): the row follows it
--
--   bw_save_song_pages(song, chart_ref, files, pages, starts, seen)
--                       the whole row at once, after its files are up. seen: updated_at as it was read (null:
--                       there was none); changed since, nothing is written ({"status": "conflict"})
--   bw_song_pages_unused(band)
--                       files of the band no song uses: those of a song deleted, or of an upload that
--                       stopped halfway, a week later. The app deletes them. A file in use can't be deleted.
--                       It asks after it saves pages in that band: until then they stay, and count for its storage
--   song_page_files_left  the files of a row that went, and when: the week starts there
--
-- Who: the band's members read, its admins write, and only through the functions. In My songs, its owner.
-- A song brought from a band plays the band's own pages while I'm in it: the app asks by chart_ref.
--
-- The added files count for the band's storage, as the first one does; an account deleted takes them along
-- (delete-account, deployed after this; before, that folder is simply left).
-- app_flags 'song_pages': the app offers to add and order pages only where this row is on. Without 336 there
-- is no row, and it offers nothing.
--
-- Additive, idempotent: no row of a song is changed. Needs 161, 173, 197, 320, 325. Run 325 again: run 336 again.
-- Run 161 again: 325 (its trigger on new bands) and all that comes after it.
--
-- To take it off (the added photos can't be seen any more, the first file stays): empty the bucket
-- song-pages in Storage, then
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS songs_pages_left ON public.songs;
-- DROP POLICY IF EXISTS bw_song_pages_select ON storage.objects;
-- DROP POLICY IF EXISTS bw_song_pages_insert ON storage.objects;
-- DROP POLICY IF EXISTS bw_song_pages_delete ON storage.objects;
-- DROP FUNCTION IF EXISTS public.bw_trg_song_pages_left(), public.bw_save_song_pages(uuid, text, jsonb, jsonb, jsonb, timestamptz),
--   public.bw_song_pages_unused(uuid), public.bw_song_page_file_used(text), public.bw_song_page_file_allowed(text);
-- DROP TABLE IF EXISTS public.song_pages, public.song_page_files_left;
-- DROP FUNCTION IF EXISTS public.bw_trg_song_page_files_left();
-- DELETE FROM public.app_flags WHERE key = 'song_pages';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM public.bw_336_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 336: % is not as 336 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION public.bw_336_lines();
-- COMMIT;
-- @end
-- Check: supabase/checks/336_song_pages.sql. Test: supabase/tests/song_pages.pglite.mjs

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── One word in four functions of 161 and 325 ───────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_336_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- The added files count for the band's storage, and stop at its limit, like the first one.
    ('public.bw_plan_storage_bytes(uuid)', $a$(o.bucket_id = 'song-files' AND$a$, $b$(o.bucket_id IN ('song-files', 'song-pages') AND$b$),
    ('public.bw_plan_storage_ok(text, text, jsonb)', $a$p_bucket NOT IN ('song-files', $a$, $b$p_bucket NOT IN ('song-files', 'song-pages', $b$),
    -- My songs have pages too.
    ('public.bw_place_upload_ok(text, text)', $a$('song-files', 'song-scores')$a$, $b$('song-files', 'song-scores', 'song-pages')$b$),
    ('public.bw_personal_band_tables()', $a$'song_scores',$a$, $b$'song_scores', 'song_pages',$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_336_lines() FROM PUBLIC, anon, authenticated;
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_336_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '336: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── The table ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.song_pages (
  song_id uuid PRIMARY KEY REFERENCES public.songs(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  chart_ref text NOT NULL CHECK (char_length(chart_ref) BETWEEN 1 AND 1000),
  files jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(files) = 'array' AND jsonb_array_length(files) <= 40),
  pages jsonb CHECK (pages IS NULL OR (jsonb_typeof(pages) = 'array' AND jsonb_array_length(pages) BETWEEN 1 AND 200 AND pg_column_size(pages) < 65536)),
  starts jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(starts) = 'array' AND jsonb_array_length(starts) <= 200 AND pg_column_size(starts) < 65536),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_song_pages_band_id ON public.song_pages (band_id);
CREATE INDEX IF NOT EXISTS idx_song_pages_chart_ref ON public.song_pages (chart_ref);
CREATE INDEX IF NOT EXISTS idx_song_pages_updated_by ON public.song_pages (updated_by);
COMMENT ON TABLE public.song_pages IS 'The pages of a song''s score on paper beyond songs.chart_url (336): written by bw_save_song_pages only.';

ALTER TABLE public.song_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_pages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.song_pages TO authenticated;
DROP POLICY IF EXISTS "Members can view the pages of a song" ON public.song_pages;
CREATE POLICY "Members can view the pages of a song" ON public.song_pages
  FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
-- Its band_id may be a personal place's: 325's guard is put on, or left out, for every table.
SELECT public.bw_guard_personal_bands();

-- ── Another first file: these were not its pages ────────────────────────────
-- The same file in its other folder is not another one: a suggestion's file moves from the member's folder to the
-- band's (197), by bw_song_file_adopt_repoint, which writes the move down first, or by the repair in
-- bw_song_file_sweep_list, under the same name. The pages go with it; who has them open can still save.
CREATE OR REPLACE FUNCTION public.bw_trg_song_pages_left()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  -- sb: / '' / song-files / <band> / suggestions / <who> / chart / <name>
  v_from text[] := string_to_array(OLD.chart_url, '/');
BEGIN
  IF OLD.band_id = NEW.band_id AND starts_with(OLD.chart_url, 'sb://song-files/' || NEW.band_id::text || '/suggestions/')
     AND (EXISTS (SELECT 1 FROM song_file_adoptions a
                   WHERE a.song_id = NEW.id AND a.field = 'chart_url' AND a.state = 'repointed'
                     AND public.bw_song_file_ref(a.from_path) = OLD.chart_url AND public.bw_song_file_ref(a.to_path) = NEW.chart_url)
          OR (array_length(v_from, 1) = 8 AND v_from[8] <> ''
              AND NEW.chart_url = 'sb://song-files/' || NEW.band_id::text || '/' || v_from[7] || '/' || v_from[8])) THEN
    UPDATE song_pages SET chart_ref = NEW.chart_url WHERE song_id = NEW.id AND chart_ref = OLD.chart_url;
  END IF;
  DELETE FROM song_pages WHERE song_id = NEW.id AND chart_ref IS DISTINCT FROM NEW.chart_url;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_song_pages_left() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS songs_pages_left ON public.songs;
CREATE TRIGGER songs_pages_left AFTER UPDATE OF chart_url ON public.songs
  FOR EACH ROW WHEN (NEW.chart_url IS DISTINCT FROM OLD.chart_url) EXECUTE FUNCTION public.bw_trg_song_pages_left();

-- The files of a row that went, and when: nobody is told to delete them for a week, however old they are, so that
-- pages lost by mistake can still be put back. No key on the band or the song: they may be going too.
CREATE TABLE IF NOT EXISTS public.song_page_files_left (
  path text PRIMARY KEY,
  left_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.song_page_files_left IS 'Files of a song_pages row that was deleted, and when (336): kept a week before the app may tidy them.';
ALTER TABLE public.song_page_files_left ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_page_files_left FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.bw_trg_song_page_files_left()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO song_page_files_left (path) SELECT DISTINCT f ->> 'path' FROM jsonb_array_elements(OLD.files) f WHERE f ->> 'path' IS NOT NULL
  ON CONFLICT (path) DO UPDATE SET left_at = now();
  DELETE FROM song_page_files_left WHERE left_at < now() - interval '60 days';
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_song_page_files_left() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS song_pages_files_left ON public.song_pages;
CREATE TRIGGER song_pages_files_left AFTER DELETE ON public.song_pages
  FOR EACH ROW WHEN (jsonb_array_length(OLD.files) > 0) EXECUTE FUNCTION public.bw_trg_song_page_files_left();

-- ── The files ───────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('song-pages', 'song-pages', false, 20971520, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Seen as the owner: whether a song uses the file doesn't depend on who asks.
CREATE OR REPLACE FUNCTION public.bw_song_page_file_used(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM song_pages p
                  WHERE p.song_id::text = split_part(p_name, '/', 2) AND p.files @> jsonb_build_array(jsonb_build_object('path', p_name)));
$$;

/** An admin's, under a song of the band. A hundred and twenty in an hour for one song: three times the most it holds. */
CREATE OR REPLACE FUNCTION public.bw_song_page_file_allowed(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT coalesce(public.bw_is_band_admin(g.band_id), false)
     AND (SELECT count(*) FROM storage.objects o
           WHERE o.bucket_id = 'song-pages' AND o.created_at > now() - interval '1 hour'
             AND starts_with(o.name, g.band_id::text || '/' || g.id::text || '/')) < 120
    FROM songs g
   WHERE p_name = g.band_id::text || '/' || g.id::text || '/' || split_part(p_name, '/', 3)
     AND split_part(p_name, '/', 3) <> ''
     AND g.id::text = split_part(p_name, '/', 2);
$$;
REVOKE ALL ON FUNCTION public.bw_song_page_file_used(text), public.bw_song_page_file_allowed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_song_page_file_used(text), public.bw_song_page_file_allowed(text) TO authenticated;

DROP POLICY IF EXISTS bw_song_pages_select ON storage.objects;
CREATE POLICY bw_song_pages_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'song-pages' AND public.bw_is_band_member(public.bw_score_file_band(name)));
DROP POLICY IF EXISTS bw_song_pages_insert ON storage.objects;
CREATE POLICY bw_song_pages_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'song-pages' AND coalesce(public.bw_song_page_file_allowed(name), false));
DROP POLICY IF EXISTS bw_song_pages_delete ON storage.objects;
CREATE POLICY bw_song_pages_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'song-pages' AND public.bw_is_band_admin(public.bw_score_file_band(name)) AND NOT public.bw_song_page_file_used(name));

-- ── Saving ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_save_song_pages(
  p_song_id uuid, p_chart_ref text, p_files jsonb, p_pages jsonb, p_starts jsonb, p_seen timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  g record;
  v_was record;
  v_now timestamptz := clock_timestamp();
  v_gone jsonb;
BEGIN
  -- Two admins at once: one after the other.
  SELECT id, band_id, chart_url INTO g FROM songs WHERE id = p_song_id FOR UPDATE;
  IF g.id IS NULL OR NOT public.bw_is_band_admin(g.band_id) THEN
    RAISE EXCEPTION 'Only band admins can change the pages' USING ERRCODE = '42501';
  END IF;
  SELECT files, updated_at INTO v_was FROM song_pages WHERE song_id = p_song_id;
  IF g.chart_url IS DISTINCT FROM p_chart_ref OR p_chart_ref IS NULL OR v_was.updated_at IS DISTINCT FROM p_seen THEN
    RETURN jsonb_build_object('status', 'conflict');
  END IF;
  p_files := coalesce(p_files, '[]');
  p_starts := coalesce(p_starts, '[]');
  p_pages := nullif(p_pages, 'null');
  IF jsonb_typeof(p_files) <> 'array' OR jsonb_typeof(p_starts) <> 'array' OR coalesce(jsonb_typeof(p_pages), 'array') <> 'array' THEN
    RAISE EXCEPTION 'files, pages and starts are lists' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_files) f
              WHERE jsonb_typeof(f -> 'path') IS DISTINCT FROM 'string'
                 OR NOT starts_with(f ->> 'path', g.band_id::text || '/' || g.id::text || '/')
                 OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'song-pages' AND o.name = f ->> 'path')) THEN
    RAISE EXCEPTION 'No such file' USING ERRCODE = '22023';
  END IF;
  -- Every page is of a file that is there, and every added file has a page.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_pages) p
              WHERE coalesce(p ->> 'id', '') = ''
                 OR (p ->> 'file' IS NOT NULL AND NOT p_files @> jsonb_build_array(jsonb_build_object('path', p ->> 'file'))))
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_files) f
                 WHERE NOT coalesce(p_pages @> jsonb_build_array(jsonb_build_object('file', f ->> 'path')), false)) THEN
    RAISE EXCEPTION 'pages and files do not match' USING ERRCODE = '22023';
  END IF;

  IF p_pages IS NULL AND jsonb_array_length(p_starts) = 0 THEN
    DELETE FROM song_pages WHERE song_id = p_song_id;
    v_now := NULL;
  ELSE
    INSERT INTO song_pages AS t (song_id, band_id, chart_ref, files, pages, starts, updated_by, updated_at)
    VALUES (g.id, g.band_id, p_chart_ref, p_files, p_pages, p_starts, auth.uid(), v_now)
    ON CONFLICT (song_id) DO UPDATE SET chart_ref = excluded.chart_ref, files = excluded.files, pages = excluded.pages,
      starts = excluded.starts, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  END IF;
  -- The files it let go, for the app to delete.
  SELECT coalesce(jsonb_agg(f ->> 'path'), '[]') INTO v_gone
    FROM jsonb_array_elements(coalesce(v_was.files, '[]')) f WHERE NOT p_files @> jsonb_build_array(jsonb_build_object('path', f ->> 'path'));
  RETURN jsonb_build_object('status', 'saved', 'updated_at', v_now, 'unused', v_gone);
END;
$$;

/** Files of the band no song uses, a hundred at a time. Only a week after they came, or after their song let them go. */
CREATE OR REPLACE FUNCTION public.bw_song_pages_unused(p_band_id uuid)
RETURNS SETOF text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.bw_is_band_admin(p_band_id) THEN
    RAISE EXCEPTION 'Only band admins can tidy the pages' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT o.name::text FROM storage.objects o
     WHERE o.bucket_id = 'song-pages' AND starts_with(o.name, p_band_id::text || '/')
       AND o.created_at < now() - interval '7 days' AND NOT public.bw_song_page_file_used(o.name)
       AND NOT EXISTS (SELECT 1 FROM song_page_files_left l WHERE l.path = o.name AND l.left_at > now() - interval '7 days')
     ORDER BY o.name LIMIT 100;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_save_song_pages(uuid, text, jsonb, jsonb, jsonb, timestamptz), public.bw_song_pages_unused(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_save_song_pages(uuid, text, jsonb, jsonb, jsonb, timestamptz), public.bw_song_pages_unused(uuid) TO authenticated;

INSERT INTO public.app_flags (key, enabled, note) VALUES ('song_pages', true, '2.0: photos and PDFs added to a song''s score, their order, and the places that follow Play')
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
