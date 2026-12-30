-- ============================================================================
-- 365: the pencil for the whole band
-- ----------------------------------------------------------------------------
-- song_band_pencil_marks: what a band's admins write on a song for everyone,
-- with the pencil each member has for themselves (334). One row a mark, the
-- same `mark` as there, with an id made on the device: two admins who write at
-- once, or with no signal, keep both.
--
-- Whoever reads the song reads its marks (the row security of songs decides);
-- only an admin of its band writes, changes or rubs one out. `written_by` is
-- who wrote it first, never the app's to say (a copy made by the database keeps
-- it): a deleted account leaves the mark to the band.
--
-- songs.band_marks (333, the signs made in the editor) stays as it is, and so do
-- everyone's own marks. Copies carry the band's marks as they carry band_marks:
--   * to another band (284): the copy gets them;
--   * to My songs (326): they arrive as the person's own marks, after theirs,
--     as far as five hundred on a song allow. Nobody else sees a song there.
-- One statement more in the live body of each of the two functions.
--
-- Additive, idempotent, no row is written. Needs 334 and 360. Apply it before
-- the app that writes the marks goes out; an app from before goes on as today.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off (the band's pencil marks go with it):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   v_bring regprocedure := to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)');
--   v_copy regprocedure := to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)');
--   v_of_bring text := $n$
--         INSERT INTO song_personal_marks (song_id, user_id, mark, created_at)
--         SELECT v_mine, v_uid, b.mark, b.created_at FROM song_band_pencil_marks b WHERE b.song_id = v_id ORDER BY b.created_at
--         LIMIT greatest(0, 500 - (SELECT count(*) FROM song_personal_marks m WHERE m.song_id = v_mine AND m.user_id = v_uid));$n$;
--   v_of_copy text := $n$INSERT INTO public.song_band_pencil_marks (song_id, written_by, mark, created_at)
--   SELECT v_new, b.written_by, b.mark, b.created_at FROM public.song_band_pencil_marks b WHERE b.song_id = p_song_id ORDER BY b.created_at;
--   $n$;
-- BEGIN
--   EXECUTE replace(pg_get_functiondef(v_bring), v_of_bring, '');
--   EXECUTE replace(pg_get_functiondef(v_copy), v_of_copy, '');
--   IF strpos(pg_get_functiondef(v_bring), 'song_band_pencil_marks') > 0 OR strpos(pg_get_functiondef(v_copy), 'song_band_pencil_marks') > 0 THEN
--     RAISE EXCEPTION '365: a copy still names the band''s marks: take that statement out first';
--   END IF;
-- END
-- $u$;
-- DROP TABLE IF EXISTS public.song_band_pencil_marks;
-- DROP FUNCTION IF EXISTS public.bw_trg_band_pencil_mark();
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.song_personal_marks') IS NULL
     OR to_regprocedure('public.bw_is_band_admin(uuid, uuid)') IS NULL
     OR to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)') IS NULL
     OR to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)') IS NULL THEN
    RAISE EXCEPTION '365 needs 284 and 334 first';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.song_band_pencil_marks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id    uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  written_by uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  mark       jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT song_band_pencil_marks_shape CHECK (
    jsonb_typeof(mark) = 'object'
    AND coalesce(jsonb_typeof(mark -> 'a') = 'string' AND jsonb_typeof(mark -> 'k') = 'string', false)
    AND char_length(coalesce(mark ->> 't', '')) <= 2000
    AND octet_length(mark::text) <= 16384
  )
);
COMMENT ON TABLE public.song_band_pencil_marks IS 'What a band''s admins write on a song with the pencil, for everyone who reads it (365, src/lib/songPage/myMarks.ts).';

CREATE INDEX IF NOT EXISTS song_band_pencil_marks_song_idx ON public.song_band_pencil_marks (song_id);
-- An account deleted leaves its marks: found by who wrote them.
CREATE INDEX IF NOT EXISTS song_band_pencil_marks_writer_idx ON public.song_band_pencil_marks (written_by);

-- The song a mark is on never changes, nor who wrote it (only an account deleted empties that);
-- five hundred on a song.
CREATE OR REPLACE FUNCTION public.bw_trg_band_pencil_mark()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Emptied only by the account being deleted: its profile is gone by then.
    IF NEW.written_by IS NOT NULL OR current_user = 'authenticated' THEN
      NEW.written_by := OLD.written_by;
    -- Asked apart: the app may not read profiles.
    ELSIF EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.written_by) THEN
      NEW.written_by := OLD.written_by;
    END IF;
    NEW.song_id := OLD.song_id;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- From the app it is whoever is signed in; the copy to another band (security definer) keeps the first writer.
  IF current_user = 'authenticated' THEN NEW.written_by := auth.uid(); END IF;
  -- Sent again after a lost answer: it is one of the five hundred already.
  IF (SELECT count(*) FROM song_band_pencil_marks m WHERE m.song_id = NEW.song_id AND m.id <> NEW.id) >= 500 THEN
    RAISE EXCEPTION 'too_many_marks' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_band_pencil_mark() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS song_band_pencil_marks_keep ON public.song_band_pencil_marks;
CREATE TRIGGER song_band_pencil_marks_keep BEFORE INSERT OR UPDATE ON public.song_band_pencil_marks
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_pencil_mark();

ALTER TABLE public.song_band_pencil_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_band_pencil_marks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.song_band_pencil_marks TO authenticated;
GRANT ALL ON public.song_band_pencil_marks TO service_role;

DROP POLICY IF EXISTS song_band_pencil_marks_read ON public.song_band_pencil_marks;
DROP POLICY IF EXISTS song_band_pencil_marks_admin_insert ON public.song_band_pencil_marks;
DROP POLICY IF EXISTS song_band_pencil_marks_admin_update ON public.song_band_pencil_marks;
DROP POLICY IF EXISTS song_band_pencil_marks_admin_delete ON public.song_band_pencil_marks;
-- The songs I can read, by their own row security (118, 327).
CREATE POLICY song_band_pencil_marks_read ON public.song_band_pencil_marks
  FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id));
CREATE POLICY song_band_pencil_marks_admin_insert ON public.song_band_pencil_marks
  FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id AND public.bw_is_band_admin(s.band_id, (SELECT auth.uid()))));
CREATE POLICY song_band_pencil_marks_admin_update ON public.song_band_pencil_marks
  FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id AND public.bw_is_band_admin(s.band_id, (SELECT auth.uid()))))
  WITH CHECK (EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id AND public.bw_is_band_admin(s.band_id, (SELECT auth.uid()))));
CREATE POLICY song_band_pencil_marks_admin_delete ON public.song_band_pencil_marks
  FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.songs s WHERE s.id = song_id AND public.bw_is_band_admin(s.band_id, (SELECT auth.uid()))));

-- A song brought to My songs: the band's marks come as my own. In the live body, once.
DO $do$
DECLARE
  v_fn constant regprocedure := to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)');
  v_def text := pg_get_functiondef(v_fn);
  v_old constant text := $o$SELECT v_mine, v_uid, n.mark, n.created_at FROM song_personal_marks n WHERE n.song_id = v_id AND n.user_id = v_uid ORDER BY n.created_at;$o$;
  v_more constant text := $n$
        INSERT INTO song_personal_marks (song_id, user_id, mark, created_at)
        SELECT v_mine, v_uid, b.mark, b.created_at FROM song_band_pencil_marks b WHERE b.song_id = v_id ORDER BY b.created_at
        LIMIT greatest(0, 500 - (SELECT count(*) FROM song_personal_marks m WHERE m.song_id = v_mine AND m.user_id = v_uid));$n$;
BEGIN
  IF strpos(v_def, v_more) > 0 THEN RETURN; END IF;
  IF strpos(v_def, v_old) = 0 THEN RAISE EXCEPTION '365: the pencil marks are not where they were in bw_bring_songs'; END IF;
  EXECUTE replace(v_def, v_old, v_old || v_more);
END
$do$;

-- A song copied to another band: the copy gets the band's marks, as it gets band_marks. In the live body, once.
DO $do$
DECLARE
  v_fn constant regprocedure := to_regprocedure('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)');
  v_def text := pg_get_functiondef(v_fn);
  v_old constant text := 'RETURN v_new;';
  v_more constant text := $n$INSERT INTO public.song_band_pencil_marks (song_id, written_by, mark, created_at)
  SELECT v_new, b.written_by, b.mark, b.created_at FROM public.song_band_pencil_marks b WHERE b.song_id = p_song_id ORDER BY b.created_at;
  $n$;
BEGIN
  IF strpos(v_def, v_more) > 0 THEN RETURN; END IF;
  IF strpos(v_def, v_old) = 0 THEN RAISE EXCEPTION '365: bw_copy_song_to_band does not end as it did'; END IF;
  EXECUTE replace(v_def, v_old, v_more || v_old);
END
$do$;

-- Written while a member is reading: theirs is told (row security applies).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'song_band_pencil_marks') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.song_band_pencil_marks;
  END IF;
END;
$$;

-- PostgREST sees the change at once.
NOTIFY pgrst, 'reload schema';

COMMIT;
