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
-- Subs' pages and lists show the key the band plays that night: one line
-- changes in the live bodies of bw_deputy_request_extras (298) and
-- bw_deputy_request_rehearsal (291).
--
-- Older installed apps read setlist_songs with * and ignore the column: they
-- show the song's own key and chords, as today, and can't lose or change it.
--
-- Additive, idempotent. Needs 188, 202, 235, 291, 298. Can ship before the app.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off (the keys chosen for single setlists go with it; songs keep theirs):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_live_pack_stale_setlist_songs_upd ON public.setlist_songs;
-- CREATE TRIGGER bw_live_pack_stale_setlist_songs_upd
--   AFTER UPDATE ON public.setlist_songs
--   FOR EACH ROW
--   WHEN (OLD.setlist_id IS DISTINCT FROM NEW.setlist_id
--      OR OLD.song_id IS DISTINCT FROM NEW.song_id
--      OR OLD.position IS DISTINCT FROM NEW.position
--      OR OLD.set_number IS DISTINCT FROM NEW.set_number
--      OR OLD.notes IS DISTINCT FROM NEW.notes
--      OR OLD.start_cue IS DISTINCT FROM NEW.start_cue
--      OR OLD.arrangement IS DISTINCT FROM NEW.arrangement)
--   EXECUTE FUNCTION public.bw_trg_live_pack_stale_setlist_songs();
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM (VALUES
--     ('bw_deputy_request_extras', $o$'key', nullif(btrim(coalesce(s.key, '')), '')$o$, $n$'key', coalesce(ss.key, nullif(btrim(coalesce(s.key, '')), ''))$n$),
--     ('bw_deputy_request_rehearsal', $o$'key', s.key$o$, $n$'key', coalesce(ss.key, s.key)$n$)
--   ) v(fn, old, new) LOOP
--     v_def := pg_get_functiondef(to_regprocedure('public.' || r.fn || '(text)'));
--     CONTINUE WHEN strpos(v_def, r.new) = 0 AND strpos(v_def, r.old) > 0;
--     IF v_def IS NULL OR strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION 'undo 330: the key is not where it was in %', r.fn; END IF;
--     EXECUTE replace(v_def, r.new, r.old);
--   END LOOP;
-- END
-- $u$;
-- ALTER TABLE public.setlist_songs DROP COLUMN IF EXISTS key;
-- COMMIT;
-- @end
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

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

-- What a sub reads: the key the band plays that night, else the song's. Only that line changes in the live
-- bodies (298's extras, 291's rehearsal page); run twice: nothing to do.
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('bw_deputy_request_extras', $o$'key', nullif(btrim(coalesce(s.key, '')), '')$o$, $n$'key', coalesce(ss.key, nullif(btrim(coalesce(s.key, '')), ''))$n$),
    ('bw_deputy_request_rehearsal', $o$'key', s.key$o$, $n$'key', coalesce(ss.key, s.key)$n$)
  ) v(fn, old, new) LOOP
    v_def := pg_get_functiondef(to_regprocedure('public.' || r.fn || '(text)'));
    CONTINUE WHEN strpos(v_def, r.new) > 0;
    IF v_def IS NULL OR strpos(v_def, r.old) = 0 THEN RAISE EXCEPTION '330: the song''s key is not where it was in %', r.fn; END IF;
    EXECUTE replace(v_def, r.old, r.new);
  END LOOP;
END
$do$;

COMMIT;
