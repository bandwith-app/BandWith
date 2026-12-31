-- ============================================================================
-- 366: a set's own name, and the spares (songs kept in reserve)
-- ----------------------------------------------------------------------------
-- setlist_songs.set_name: what the band calls the set this row is in ("Warm-up"), 1 to 40 letters. NULL: "Set 1".
-- setlist_songs.spare: this row is in the Spares (true). NULL or false: in a set. Spares are their own set number,
-- so an app that knows neither column shows them as one more set.
--
-- Kept on each row, not in a table of sets (a set is nothing but its rows' set_number): every copy of a whole setlist
-- (195 and the app's duplicates, offline copies, live packs) takes them along, and an app that doesn't know them
-- updates rows in place and can't lose them. NULL allowed: an older app's bulk insert sends no value.
--
-- bw_save_setlist_songs (188, 340) reads two more fields of each entry:
--   "set_name", "spare"   written with the rest. Sent: an entry that has either key says both.
-- A list that names neither (an older app) keeps a name with its set (the set now holding most of its songs), so a
-- set moved, or a song added or moved, keeps it. The Spares are one with every other set exactly as it was and
-- their own number still last (whatever songs were swapped in them); else they are kept only where no played song
-- went in (in doubt a song is played). There is never more than one.
-- A list that names no row (an older app) keeps each song's row in its own set before another copy's.
-- "expected" entries that carry them are checked too (another admin named the set meanwhile: a conflict).
--
-- Subs' pages get them (298's extras, 291's rehearsal page); songs taken into another band keep them (326). The
-- members' offline copies are "not ready" when they change (235, 330).
--
-- Additive: no row changed. Idempotent. Needs 188, 330, 340, 291, 298, 326. Can ship before the app.
-- Run 188 or 340 again: run 366 again (without it names are still kept row by row; only the save stops writing them).
--
-- To take it off (the names and the spares marks go with the columns; the songs stay, in the same sets):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   FOR r IN SELECT * FROM (VALUES
--     ('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
--        $o$'key', nullif(btrim(n.item ->> 'key'), ''))$o$,
--        $n$'key', nullif(btrim(n.item ->> 'key'), ''),
--            'has_marks', n.item ? 'set_name' OR n.item ? 'spare', 'set_name', nullif(btrim(left(btrim(n.item ->> 'set_name'), 40)), ''),
--            'spare', CASE WHEN n.item ->> 'spare' = 'true' THEN true END)$n$),
--     ('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
--        $o$'vocal_parts', ss.vocal_parts)$o$,
--        $n$'vocal_parts', ss.vocal_parts) || jsonb_strip_nulls(jsonb_build_object('set_name', ss.set_name, 'spare', ss.spare))$n$),
--     ('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
--        $o$OR (e.item ? 'vocal_parts'$o$,
--        $n$OR (e.item ? 'set_name' AND (a.r ->> 'set_name') IS DISTINCT FROM nullif(e.item ->> 'set_name', ''))
--                    OR (e.item ? 'spare' AND coalesce(a.r ->> 'spare', 'false') IS DISTINCT FROM coalesce(e.item ->> 'spare', 'false'))
--                    OR (e.item ? 'vocal_parts'$n$),
--     ('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
--        $o$SELECT ss.id, ss.song_id, ss.position, coalesce(ss.set_number, 1) AS set_number,$o$,
--        $n$SELECT ss.id, ss.song_id, ss.position, coalesce(ss.set_number, 1) AS set_number, ss.set_name, ss.spare,$n$),
--     ('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
--        $o$UPDATE public.setlists$o$,
--        $n$PERFORM public.bw_setlist_set_marks(p_setlist_id, v_plan, v_prev);
--
--   UPDATE public.setlists$n$),
--     ('public.bw_deputy_request_extras(text)',
--        $o$'set', ss.set_number$o$, $n$'set', ss.set_number, 'set_name', ss.set_name, 'spare', ss.spare$n$),
--     ('public.bw_deputy_request_rehearsal(text)',
--        $o$'set', coalesce(ss.set_number, 1))$o$, $n$'set', coalesce(ss.set_number, 1), 'set_name', ss.set_name, 'spare', ss.spare)$n$),
--     ('public.bw_bring_songs(uuid, uuid[], uuid)',
--        $o$('set_number', 'notes', 'arrangement', 'key')$o$, $n$('set_number', 'notes', 'arrangement', 'key', 'set_name', 'spare')$n$),
--     ('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
--        $o$  ), by_id AS (
--     SELECT DISTINCT ON (p.id) n.pos, p.id
--       FROM n JOIN prev p ON p.id = n.want AND p.song_id = n.song_id
--      ORDER BY p.id, n.pos
-- $o$,
--        $n$  ), named AS (
--     SELECT DISTINCT ON (p.id) n.pos, p.id
--       FROM n JOIN prev p ON p.id = n.want AND p.song_id = n.song_id
--      ORDER BY p.id, n.pos
--   ), by_id AS (
--     -- An entry naming no row keeps the one of its song in its own set, before any other copy of that song.
--     SELECT pos, id FROM named
--     UNION ALL
--     SELECT a.pos, b.id
--       FROM (SELECT n.pos, n.song_id, n.set_number, row_number() OVER (PARTITION BY n.song_id, n.set_number ORDER BY n.pos) AS occ
--               FROM n WHERE NOT EXISTS (SELECT 1 FROM named x WHERE x.pos = n.pos)) a
--       JOIN (SELECT p.id, p.song_id, p.set_number, row_number() OVER (PARTITION BY p.song_id, p.set_number ORDER BY p.position, p.id) AS occ
--               FROM prev p WHERE NOT EXISTS (SELECT 1 FROM named x WHERE x.id = p.id)) b
--         ON b.song_id = a.song_id AND b.set_number = a.set_number AND b.occ = a.occ
-- $n$)
--   ) v(fn, old, new) LOOP
--     v_def := pg_get_functiondef(to_regprocedure(r.fn));
--     CONTINUE WHEN strpos(v_def, r.new) = 0;
--     EXECUTE replace(v_def, r.new, r.old);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_setlist_set_marks(uuid, jsonb, jsonb);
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
--      OR OLD.arrangement IS DISTINCT FROM NEW.arrangement
--      OR OLD.key IS DISTINCT FROM NEW.key)
--   EXECUTE FUNCTION public.bw_trg_live_pack_stale_setlist_songs();
-- ALTER TABLE public.setlist_songs DROP COLUMN IF EXISTS set_name, DROP COLUMN IF EXISTS spare;
-- COMMIT;
-- @end
-- Check: supabase/checks/366_set_names.sql. Test: supabase/tests/set_names.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)') IS NULL
     OR strpos(pg_get_functiondef('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)'::regprocedure), 'has_key') = 0
     OR to_regprocedure('public.bw_deputy_request_extras(text)') IS NULL
     OR to_regprocedure('public.bw_deputy_request_rehearsal(text)') IS NULL
     OR to_regprocedure('public.bw_bring_songs(uuid, uuid[], uuid)') IS NULL THEN
    RAISE EXCEPTION '366 needs 188, 340, 291, 298 and 326';
  END IF;
END
$guard$;

ALTER TABLE public.setlist_songs
  ADD COLUMN IF NOT EXISTS set_name text,
  ADD COLUMN IF NOT EXISTS spare boolean;
ALTER TABLE public.setlist_songs DROP CONSTRAINT IF EXISTS setlist_songs_set_name_check;
ALTER TABLE public.setlist_songs ADD CONSTRAINT setlist_songs_set_name_check
  CHECK (set_name IS NULL OR char_length(set_name) BETWEEN 1 AND 40);
COMMENT ON COLUMN public.setlist_songs.set_name IS 'What the band calls the set this row is in (366). NULL: by its number.';
COMMENT ON COLUMN public.setlist_songs.spare IS 'The row is in the setlist''s Spares, songs kept in reserve (366).';
GRANT SELECT (set_name, spare), INSERT (set_name, spare), UPDATE (set_name, spare) ON public.setlist_songs TO authenticated;

-- 330's trigger, with the two.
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
     OR OLD.key IS DISTINCT FROM NEW.key
     OR OLD.set_name IS DISTINCT FROM NEW.set_name
     OR OLD.spare IS DISTINCT FROM NEW.spare)
  EXECUTE FUNCTION public.bw_trg_live_pack_stale_setlist_songs();

-- Called by bw_save_setlist_songs, after its rows are written (positions 1..n, as p_plan's).
CREATE OR REPLACE FUNCTION public.bw_setlist_set_marks(p_setlist_id uuid, p_plan jsonb, p_prev jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_old int[] := '{}';
  v_marks jsonb := '{}';
  v_spare int;
BEGIN
  -- The list says: as sent.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_plan) x WHERE (x ->> 'has_marks')::boolean) THEN
    UPDATE public.setlist_songs ss
       SET set_name = k.set_name, spare = k.spare
      FROM jsonb_to_recordset(p_plan) AS k(pos int, has_marks boolean, set_name text, spare boolean)
     WHERE ss.setlist_id = p_setlist_id AND ss.position = k.pos AND k.has_marks
       AND (ss.set_name IS DISTINCT FROM k.set_name OR ss.spare IS DISTINCT FROM k.spare);
    RETURN;
  END IF;
  -- No mark to keep.
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_prev) x WHERE x ->> 'set_name' IS NOT NULL OR x ->> 'spare' = 'true') THEN
    RETURN;
  END IF;
  -- Names follow the songs: each set of before that was not the Spares goes with the set now holding most of them,
  -- one to one; one with none of its songs left anywhere, with the set of the same number.
  FOR r IN
    WITH was AS (
      SELECT p.id, p.set_number, p.set_name
        FROM jsonb_to_recordset(p_prev) AS p(id uuid, set_number int, set_name text, spare boolean)
       WHERE p.spare IS NOT TRUE
    ), o AS (
      SELECT w.set_number AS n, mode() WITHIN GROUP (ORDER BY w.set_name) AS set_name
        FROM was w GROUP BY w.set_number
    ), now_sets AS (
      SELECT DISTINCT coalesce(ss.set_number, 1) AS n FROM public.setlist_songs ss WHERE ss.setlist_id = p_setlist_id
    ), pairs AS (
      SELECT o.n AS old_n, s.n AS new_n, o.set_name,
             (SELECT count(*) FROM was w JOIN public.setlist_songs ss ON ss.id = w.id
               WHERE w.set_number = o.n AND ss.setlist_id = p_setlist_id AND coalesce(ss.set_number, 1) = s.n) AS shared
        FROM o CROSS JOIN now_sets s
    )
    SELECT * FROM pairs WHERE shared > 0 OR old_n = new_n
     ORDER BY (shared > 0) DESC, shared DESC, (old_n = new_n) DESC, new_n, old_n
  LOOP
    CONTINUE WHEN r.old_n = ANY (v_old) OR v_marks ? r.new_n::text;
    v_old := v_old || r.old_n;
    v_marks := v_marks || jsonb_build_object(r.new_n::text, r.set_name);
  END LOOP;
  -- The same block: every other one exactly as it was, and the last keeps the Spares' own number. It stays the
  -- Spares, whatever songs were swapped in it.
  SELECT p.set_number INTO v_spare
    FROM jsonb_to_recordset(p_prev) AS p(set_number int, spare boolean)
   WHERE p.spare
     AND p.set_number = (SELECT max(coalesce(ss.set_number, 1)) FROM public.setlist_songs ss WHERE ss.setlist_id = p_setlist_id)
     AND (SELECT jsonb_agg(jsonb_build_array(coalesce(ss.set_number, 1), ss.id) ORDER BY ss.set_number, ss.position)
            FROM public.setlist_songs ss
           WHERE ss.setlist_id = p_setlist_id AND coalesce(ss.set_number, 1) <> p.set_number)
         IS NOT DISTINCT FROM
         (SELECT jsonb_agg(jsonb_build_array(o.set_number, o.id) ORDER BY o.set_number, o.position)
            FROM jsonb_to_recordset(p_prev) AS o(id uuid, set_number int, position int)
           WHERE o.set_number <> p.set_number)
   LIMIT 1;
  IF v_spare IS NULL THEN
  -- In doubt a song is played (the spares are not): a set is the Spares only when it has songs that were spares and
  -- none that was played. A mix of the two is a normal set. Never two: the one with most of them, then the last.
  SELECT coalesce(ss.set_number, 1) INTO v_spare
    FROM public.setlist_songs ss
    LEFT JOIN jsonb_to_recordset(p_prev) AS p(id uuid, spare boolean) ON p.id = ss.id
   WHERE ss.setlist_id = p_setlist_id
   GROUP BY 1
  HAVING count(*) FILTER (WHERE p.spare) > 0 AND count(*) FILTER (WHERE p.id IS NOT NULL AND p.spare IS NOT TRUE) = 0
   ORDER BY count(*) FILTER (WHERE p.spare) DESC, 1 DESC
   LIMIT 1;
  END IF;
  UPDATE public.setlist_songs ss
     SET set_name = CASE WHEN coalesce(ss.set_number, 1) IS DISTINCT FROM v_spare THEN v_marks ->> coalesce(ss.set_number, 1)::text END,
         spare = CASE WHEN coalesce(ss.set_number, 1) = v_spare THEN true END
   WHERE ss.setlist_id = p_setlist_id
     AND (ss.set_name IS DISTINCT FROM CASE WHEN coalesce(ss.set_number, 1) IS DISTINCT FROM v_spare THEN v_marks ->> coalesce(ss.set_number, 1)::text END
       OR ss.spare IS DISTINCT FROM CASE WHEN coalesce(ss.set_number, 1) = v_spare THEN true END);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_setlist_set_marks(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- A few lines change in each live body; the rest stays as it is, with its rights. A line in already: skipped. A line
-- not found exactly once: nothing at all is written.
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
       $o$'key', nullif(btrim(n.item ->> 'key'), ''))$o$,
       $n$'key', nullif(btrim(n.item ->> 'key'), ''),
           'has_marks', n.item ? 'set_name' OR n.item ? 'spare', 'set_name', nullif(btrim(left(btrim(n.item ->> 'set_name'), 40)), ''),
           'spare', CASE WHEN n.item ->> 'spare' = 'true' THEN true END)$n$),
    (2, 'public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
       $o$'vocal_parts', ss.vocal_parts)$o$,
       $n$'vocal_parts', ss.vocal_parts) || jsonb_strip_nulls(jsonb_build_object('set_name', ss.set_name, 'spare', ss.spare))$n$),
    (3, 'public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
       $o$OR (e.item ? 'vocal_parts'$o$,
       $n$OR (e.item ? 'set_name' AND (a.r ->> 'set_name') IS DISTINCT FROM nullif(e.item ->> 'set_name', ''))
                   OR (e.item ? 'spare' AND coalesce(a.r ->> 'spare', 'false') IS DISTINCT FROM coalesce(e.item ->> 'spare', 'false'))
                   OR (e.item ? 'vocal_parts'$n$),
    (4, 'public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
       $o$SELECT ss.id, ss.song_id, ss.position, coalesce(ss.set_number, 1) AS set_number,$o$,
       $n$SELECT ss.id, ss.song_id, ss.position, coalesce(ss.set_number, 1) AS set_number, ss.set_name, ss.spare,$n$),
    (5, 'public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
       $o$UPDATE public.setlists$o$,
       $n$PERFORM public.bw_setlist_set_marks(p_setlist_id, v_plan, v_prev);

  UPDATE public.setlists$n$),
    (6, 'public.bw_deputy_request_extras(text)',
       $o$'set', ss.set_number$o$, $n$'set', ss.set_number, 'set_name', ss.set_name, 'spare', ss.spare$n$),
    (7, 'public.bw_deputy_request_rehearsal(text)',
       $o$'set', coalesce(ss.set_number, 1))$o$, $n$'set', coalesce(ss.set_number, 1), 'set_name', ss.set_name, 'spare', ss.spare)$n$),
    (8, 'public.bw_bring_songs(uuid, uuid[], uuid)',
       $o$('set_number', 'notes', 'arrangement', 'key')$o$, $n$('set_number', 'notes', 'arrangement', 'key', 'set_name', 'spare')$n$),
    (9, 'public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)',
       $o$  ), by_id AS (
    SELECT DISTINCT ON (p.id) n.pos, p.id
      FROM n JOIN prev p ON p.id = n.want AND p.song_id = n.song_id
     ORDER BY p.id, n.pos
$o$,
       $n$  ), named AS (
    SELECT DISTINCT ON (p.id) n.pos, p.id
      FROM n JOIN prev p ON p.id = n.want AND p.song_id = n.song_id
     ORDER BY p.id, n.pos
  ), by_id AS (
    -- An entry naming no row keeps the one of its song in its own set, before any other copy of that song.
    SELECT pos, id FROM named
    UNION ALL
    SELECT a.pos, b.id
      FROM (SELECT n.pos, n.song_id, n.set_number, row_number() OVER (PARTITION BY n.song_id, n.set_number ORDER BY n.pos) AS occ
              FROM n WHERE NOT EXISTS (SELECT 1 FROM named x WHERE x.pos = n.pos)) a
      JOIN (SELECT p.id, p.song_id, p.set_number, row_number() OVER (PARTITION BY p.song_id, p.set_number ORDER BY p.position, p.id) AS occ
              FROM prev p WHERE NOT EXISTS (SELECT 1 FROM named x WHERE x.id = p.id)) b
        ON b.song_id = a.song_id AND b.set_number = a.set_number AND b.occ = a.occ
$n$)
  ) v(n, fn, old, new) ORDER BY n LOOP
    v_def := pg_get_functiondef(to_regprocedure(r.fn));
    CONTINUE WHEN strpos(v_def, r.new) > 0;
    IF length(v_def) - length(replace(v_def, r.old, '')) <> length(r.old) THEN
      RAISE EXCEPTION '366: line % of % is not as expected', r.n, r.fn;
    END IF;
    EXECUTE replace(v_def, r.old, r.new);
  END LOOP;
END
$do$;

COMMENT ON FUNCTION public.bw_save_setlist_songs(uuid, jsonb, text, jsonb) IS
  'Save a setlist''s name, songs, keys, set names, spares and count in one transaction, optionally only over the state the editor loaded (188, audit 09 #3; "key": 340; "set_name", "spare": 366). Admins of the band.';

COMMIT;
