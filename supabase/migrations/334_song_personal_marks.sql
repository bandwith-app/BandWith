-- ============================================================================
-- 334: my pencil on a song (Repertoire 2.0, block 10)
-- ----------------------------------------------------------------------------
-- song_personal_marks: what a person writes on a song for themselves, one row
-- a mark: a breath, a circle, a highlight, a few words, a line drawn by hand.
-- `mark` is read and written by the app (src/lib/songPage/anchors.ts):
--   {"a": where it is held (the words of its line and which one, a bar, a note,
--         a point of a page), "k": which tool, "t": words or color,
--    "to": its other end, "d": a line drawn, "f": the file it is on (its ref: a song brought to My songs gives its files new ids)}
-- One row each, with an id made on the device: two devices of one person that
-- write with no signal keep both what they wrote, and the same change sent
-- twice is one.
--
-- Today's notes (109) stay where they are, as they are: the new app draws them
-- with the pencil's marks, and an app from before 2.0 goes on reading and
-- writing them. Nothing is copied, cut or deleted here.
--
-- Only its author reads or writes it: no admin exception. Only on a song of a
-- band the person is in (109's rule), or of their own.
-- A song brought to My songs (326) brings the author's marks with their notes:
-- one statement more in the live body of bw_bring_songs.
--
-- Additive, idempotent, no row is written. Needs 109 and 326. The app without
-- it keeps the marks on the device and sends them when it is there.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off (every pencil mark goes with it; the notes of 109 stay). Quiet hour too: for a moment
-- it locks songs and profiles:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   v_def text := pg_get_functiondef(to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)'));
--   v_more text := $n$
--         INSERT INTO song_personal_marks (song_id, user_id, mark, created_at)
--         SELECT v_mine, v_uid, n.mark, n.created_at FROM song_personal_marks n WHERE n.song_id = v_id AND n.user_id = v_uid ORDER BY n.created_at;$n$;
-- BEGIN
--   IF strpos(v_def, v_more) > 0 THEN EXECUTE replace(v_def, v_more, ''); END IF;
--   IF strpos(pg_get_functiondef(to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)')), 'song_personal_marks') > 0 THEN
--     RAISE EXCEPTION '334: bw_bring_songs still names the marks: take that statement out first';
--   END IF;
-- END
-- $u$;
-- DROP TABLE IF EXISTS public.song_personal_marks;
-- DROP FUNCTION IF EXISTS public.bw_trg_personal_mark();
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regprocedure('public.bw_song_in_my_bands(uuid)') IS NULL
     OR to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)') IS NULL THEN
    RAISE EXCEPTION '334 needs 109 and 326 first';
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.song_personal_marks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id    uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  mark       jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- 2,000 letters of a long note are up to 8,000 bytes, a line drawn by hand up to a few thousand.
  CONSTRAINT song_personal_marks_shape CHECK (
    jsonb_typeof(mark) = 'object'
    AND coalesce(jsonb_typeof(mark -> 'a') = 'string' AND jsonb_typeof(mark -> 'k') = 'string', false)
    AND char_length(coalesce(mark ->> 't', '')) <= 2000
    AND octet_length(mark::text) <= 16384
  )
);
COMMENT ON TABLE public.song_personal_marks IS 'What a person writes on a song for themselves, one row a mark. Its author only (334, src/lib/songPage/anchors.ts).';

CREATE INDEX IF NOT EXISTS song_personal_marks_user_song_idx ON public.song_personal_marks (user_id, song_id);
-- A song deleted takes its marks: found by the song.
CREATE INDEX IF NOT EXISTS song_personal_marks_song_idx ON public.song_personal_marks (song_id);

-- Whose it is and the song it is on never change; five hundred on a song, for each person.
CREATE OR REPLACE FUNCTION public.bw_trg_personal_mark()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.user_id := OLD.user_id;
    NEW.song_id := OLD.song_id;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
    RETURN NEW;
  END IF;
  -- Sent again after a lost answer: it is one of the five hundred already.
  IF (SELECT count(*) FROM song_personal_marks m WHERE m.user_id = NEW.user_id AND m.song_id = NEW.song_id AND m.id <> NEW.id) >= 500 THEN
    RAISE EXCEPTION 'too_many_marks' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_personal_mark() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS song_personal_marks_keep ON public.song_personal_marks;
CREATE TRIGGER song_personal_marks_keep BEFORE INSERT OR UPDATE ON public.song_personal_marks
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_personal_mark();

ALTER TABLE public.song_personal_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_personal_marks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.song_personal_marks TO authenticated;
GRANT ALL ON public.song_personal_marks TO service_role;

DROP POLICY IF EXISTS song_personal_marks_own_select ON public.song_personal_marks;
DROP POLICY IF EXISTS song_personal_marks_own_insert ON public.song_personal_marks;
DROP POLICY IF EXISTS song_personal_marks_own_update ON public.song_personal_marks;
DROP POLICY IF EXISTS song_personal_marks_own_delete ON public.song_personal_marks;
CREATE POLICY song_personal_marks_own_select ON public.song_personal_marks
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY song_personal_marks_own_insert ON public.song_personal_marks
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND public.bw_song_in_my_bands(song_id));
CREATE POLICY song_personal_marks_own_update ON public.song_personal_marks
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND public.bw_song_in_my_bands(song_id));
CREATE POLICY song_personal_marks_own_delete ON public.song_personal_marks
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- A song brought to My songs: my marks come with my notes. In the live body, once.
DO $do$
DECLARE
  v_fn constant regprocedure := to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)');
  v_def text := pg_get_functiondef(v_fn);
  v_old constant text := $o$SELECT v_mine, v_uid, n.anchor, n.body FROM song_personal_notes n WHERE n.song_id = v_id AND n.user_id = v_uid ORDER BY n.created_at;$o$;
  v_more constant text := $n$
        INSERT INTO song_personal_marks (song_id, user_id, mark, created_at)
        SELECT v_mine, v_uid, n.mark, n.created_at FROM song_personal_marks n WHERE n.song_id = v_id AND n.user_id = v_uid ORDER BY n.created_at;$n$;
BEGIN
  IF strpos(v_def, v_more) > 0 THEN RETURN; END IF;
  IF strpos(v_def, v_old) = 0 THEN RAISE EXCEPTION '334: the notes are not where they were in bw_bring_songs'; END IF;
  EXECUTE replace(v_def, v_old, v_old || v_more);
END
$do$;

-- PostgREST sees the change at once.
NOTIFY pgrst, 'reload schema';

COMMIT;
