-- ============================================================================
-- 340: a setlist saved with its keys, in one go (2.0)
-- ----------------------------------------------------------------------------
-- What was there: the app saved a setlist with 188 (songs, order, notes, name: one transaction) and wrote the keys
-- of 330 right after, in requests of their own. An entry takes the row its song has already: a song taken out and picked
-- again, to be played in another key, took back its old row with its old key. If the app closed between the two, or
-- another admin saved in the middle, that key stayed: the wrong one on stage, and nobody told.
--
-- Now bw_save_setlist_songs reads one more field of each entry of p_songs:
--   "key"        the key the song is played in, in this setlist only (330), written with the rest or not at all.
--                null or an empty text: the song's own. A text that isn't a key (330's check) refuses the whole save.
--   no "key"     the row keeps the one it has, and a new row starts in the song's own: as before.
-- When the list names at least one key, each of the answer's "rows" has its "key" too, as saved. The app reads there
-- that the keys are in: without it (a database before 340) it writes them after, as before.
--
-- What doesn't change: who may save, the locks, which row an entry keeps, "expected" and the answer of a conflict (keys
-- are not part of it), "previous", the count. An app that sends no key (1.1.0) gets the same rows and the same
-- answer, field by field.
--
-- Eight lines change in the live body, which is 188's (no other migration writes this function); the rest stays as it
-- is, with its rights. Additive: no row changed, no grant given. Idempotent. Needs 188 and 330.
-- Run 188 again: run 340 again (without it nothing breaks: the app goes back to the second write).
--
-- To take it off (the keys in the setlists stay):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text := pg_get_functiondef('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)'::regprocedure);
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF strpos(v_def, 'has_key') = 0 THEN RETURN; END IF;
--   FOR r IN SELECT * FROM (VALUES
--     (1, $o$'has_notes', n.item ? 'notes', 'notes', n.item ->> 'notes')$o$,
--         $n$'has_notes', n.item ? 'notes', 'notes', n.item ->> 'notes',
--            'has_key', n.item ? 'key', 'key', nullif(btrim(n.item ->> 'key'), ''))$n$),
--     (2, $o$notes = CASE WHEN k.has_notes THEN k.notes ELSE ss.notes END$o$,
--         $n$notes = CASE WHEN k.has_notes THEN k.notes ELSE ss.notes END,
--          key = CASE WHEN k.has_key THEN k.key ELSE ss.key END$n$),
--     (3, $o$AS k(id uuid, pos int, set_number int, has_notes boolean, notes text)$o$,
--         $n$AS k(id uuid, pos int, set_number int, has_notes boolean, notes text, has_key boolean, key text)$n$),
--     (4, $o$OR (k.has_notes AND ss.notes IS DISTINCT FROM k.notes));$o$,
--         $n$OR (k.has_notes AND ss.notes IS DISTINCT FROM k.notes)
--           OR (k.has_key AND ss.key IS DISTINCT FROM k.key));$n$),
--     (5, $o$INSERT INTO public.setlist_songs (setlist_id, song_id, position, set_number, notes)$o$,
--         $n$INSERT INTO public.setlist_songs (setlist_id, song_id, position, set_number, notes, key)$n$),
--     (6, $o$k.set_number, CASE WHEN k.has_notes THEN k.notes END$o$,
--         $n$k.set_number, CASE WHEN k.has_notes THEN k.notes END, k.key$n$),
--     (7, $o$AS k(id uuid, song_id uuid, pos int, set_number int, has_notes boolean, notes text)$o$,
--         $n$AS k(id uuid, song_id uuid, pos int, set_number int, has_notes boolean, notes text, key text)$n$),
--     (8, $o$'set_number', coalesce(ss.set_number, 1), 'position', ss.position)$o$,
--         $n$'set_number', coalesce(ss.set_number, 1), 'position', ss.position)
--                        || CASE WHEN (SELECT bool_or((x ->> 'has_key')::boolean) FROM jsonb_array_elements(v_plan) x)
--                                THEN jsonb_build_object('key', ss.key) ELSE '{}'::jsonb END$n$)
--   ) v(n, old, new) ORDER BY n LOOP
--     IF strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION 'undo 340: line % is not as 340 left it', r.n; END IF;
--     v_def := replace(v_def, r.new, r.old);
--   END LOOP;
--   EXECUTE v_def;
-- END
-- $u$;
-- COMMENT ON FUNCTION public.bw_save_setlist_songs(uuid, jsonb, text, jsonb) IS
--   'Save a setlist''s name, songs and count in one transaction, optionally only over the state the editor loaded (188, audit 09 #3). Admins of the band.';
-- COMMIT;
-- @end
-- Check: supabase/checks/340_setlist_keys_saved_together.sql. Test: supabase/tests/setlist_keys_saved_together.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'setlist_songs' AND column_name = 'key') THEN
    RAISE EXCEPTION '340 needs 188 (bw_save_setlist_songs) and 330 (setlist_songs.key)';
  END IF;
END
$guard$;

DO $do$
DECLARE
  r record;
  v_def text := pg_get_functiondef('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)'::regprocedure);
BEGIN
  -- In already: nothing to do.
  IF strpos(v_def, 'has_key') > 0 THEN RETURN; END IF;
  FOR r IN SELECT * FROM (VALUES
    (1, $o$'has_notes', n.item ? 'notes', 'notes', n.item ->> 'notes')$o$,
        $n$'has_notes', n.item ? 'notes', 'notes', n.item ->> 'notes',
           'has_key', n.item ? 'key', 'key', nullif(btrim(n.item ->> 'key'), ''))$n$),
    (2, $o$notes = CASE WHEN k.has_notes THEN k.notes ELSE ss.notes END$o$,
        $n$notes = CASE WHEN k.has_notes THEN k.notes ELSE ss.notes END,
         key = CASE WHEN k.has_key THEN k.key ELSE ss.key END$n$),
    (3, $o$AS k(id uuid, pos int, set_number int, has_notes boolean, notes text)$o$,
        $n$AS k(id uuid, pos int, set_number int, has_notes boolean, notes text, has_key boolean, key text)$n$),
    (4, $o$OR (k.has_notes AND ss.notes IS DISTINCT FROM k.notes));$o$,
        $n$OR (k.has_notes AND ss.notes IS DISTINCT FROM k.notes)
          OR (k.has_key AND ss.key IS DISTINCT FROM k.key));$n$),
    (5, $o$INSERT INTO public.setlist_songs (setlist_id, song_id, position, set_number, notes)$o$,
        $n$INSERT INTO public.setlist_songs (setlist_id, song_id, position, set_number, notes, key)$n$),
    (6, $o$k.set_number, CASE WHEN k.has_notes THEN k.notes END$o$,
        $n$k.set_number, CASE WHEN k.has_notes THEN k.notes END, k.key$n$),
    (7, $o$AS k(id uuid, song_id uuid, pos int, set_number int, has_notes boolean, notes text)$o$,
        $n$AS k(id uuid, song_id uuid, pos int, set_number int, has_notes boolean, notes text, key text)$n$),
    (8, $o$'set_number', coalesce(ss.set_number, 1), 'position', ss.position)$o$,
        $n$'set_number', coalesce(ss.set_number, 1), 'position', ss.position)
                       || CASE WHEN (SELECT bool_or((x ->> 'has_key')::boolean) FROM jsonb_array_elements(v_plan) x)
                               THEN jsonb_build_object('key', ss.key) ELSE '{}'::jsonb END$n$)
  ) v(n, old, new) ORDER BY n LOOP
    -- Each is there once, or this isn't 188's body: nothing is written.
    IF length(v_def) - length(replace(v_def, r.old, '')) <> length(r.old) THEN
      RAISE EXCEPTION '340: line % of bw_save_setlist_songs is not as 188 wrote it', r.n;
    END IF;
    v_def := replace(v_def, r.old, r.new);
  END LOOP;
  EXECUTE v_def;
END
$do$;

-- 188's rights, as they are.
REVOKE ALL ON FUNCTION public.bw_save_setlist_songs(uuid, jsonb, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_save_setlist_songs(uuid, jsonb, text, jsonb) TO authenticated;

COMMENT ON FUNCTION public.bw_save_setlist_songs(uuid, jsonb, text, jsonb) IS
  'Save a setlist''s name, songs, keys and count in one transaction, optionally only over the state the editor loaded (188, audit 09 #3; an entry''s "key": 340). Admins of the band.';

COMMIT;
