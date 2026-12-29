-- ============================================================================
-- 357: a moved night knows the date it took the place of (2.0)
-- ----------------------------------------------------------------------------
-- "Only this date" on a night of a repeating rehearsal, to another day, makes an event of its own and takes the old date out
-- of the series (195). Nothing said which date it was: the old day read "Date canceled" though the band had moved it, and the
-- new one only "Moved from another day".
--
--   events.moved_from   the date of the series this night took the place of. NULL: not a night of a series, or one that left
--                       it before 357 (those keep today's words: there is nothing to read it from).
--
-- Written by bw_move_rehearsal_date alone, also for a night changed where it is (a time, a cost): it can be moved later by an
-- ordinary edit, which leaves the date as it is. A night on that very day isn't a moved one: the app says "Moved from" only
-- when the two days differ.
-- Emptied by bw_restore_rehearsal_date, when that date is put back in the series.
-- When the whole series goes to another weekday, 195's trigger (bw_trg_events_keep_skip_dates) shifts its deleted dates: the
-- dates its nights left follow by the same step, there. Not one gone by on both sides: that night was where it says. To write
-- the nights that function now runs as its owner; it reads and writes nothing else than the row it is given.
--
-- Members of the band read it (081 moved events to column grants, so it gets its SELECT here, as 291 and 307). Nobody writes it:
-- INSERT and UPDATE on events are table grants, so a trigger holds it for the apps' own writes, and the rest of the save is kept.
-- No view and no other function names it: a client, a sub and a calendar feed get lists of columns written out.
-- Nobody is told anything: the notices compare their own columns (298).
--
-- Additive: one nullable column, one trigger, lines in three live bodies. No row changed. Older apps never name it. An app
-- that meets a server without 357 reads the events without it, and says today's words.
-- Idempotent. Needs 195. Run 195 again: run 357 again (after 350 and 356).
-- With 355 and 356 any order, on and off: they change other lines of bw_move_rehearsal_date.
--
-- To take it off (which date each night took the place of is lost):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_357_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_357_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 357: % is not as 357 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_event_moved_from_kept ON public.events;
-- DROP FUNCTION IF EXISTS public.bw_trg_event_moved_from_kept(), public.bw_357_lines();
-- ALTER TABLE public.events DROP COLUMN IF EXISTS moved_from;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/357_moved_from.sql. Test: supabase/tests/moved_from.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)') IS NULL
     OR to_regprocedure('public.bw_restore_rehearsal_date(uuid, date, text)') IS NULL
     OR to_regprocedure('public.bw_trg_events_keep_skip_dates()') IS NULL THEN
    RAISE EXCEPTION '357 needs 195';
  END IF;
END
$guard$;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS moved_from date;

COMMENT ON COLUMN public.events.moved_from IS
  'The date of its series (parent_event_id) this night took the place of (357): moved only when event_date is another day. Written by bw_move_rehearsal_date, shifted with the series'' deleted dates. NULL: not such a night, or one from before 357.';

GRANT SELECT (moved_from) ON public.events TO authenticated;

-- An app's own write leaves it as it is. The functions of ours run as their owner and pass.
CREATE OR REPLACE FUNCTION public.bw_trg_event_moved_from_kept()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $f$
BEGIN
  NEW.moved_from := CASE WHEN TG_OP = 'UPDATE' THEN OLD.moved_from END;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_moved_from_kept() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_moved_from_kept ON public.events;
CREATE TRIGGER bw_event_moved_from_kept
  BEFORE INSERT OR UPDATE OF moved_from ON public.events
  FOR EACH ROW
  WHEN (current_user IN ('authenticated', 'anon'))
  EXECUTE FUNCTION public.bw_trg_event_moved_from_kept();

-- What changes in the live functions. Kept, so the undo and the check read the same lines.
CREATE OR REPLACE FUNCTION public.bw_357_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- Among what the copy never takes from the series or from what was sent. On its own day too.
    ('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)', $a$  v_new := jsonb_populate_record(v_ev, v_row || v_edit || v_set);
$a$, $b$  v_set := v_set || jsonb_build_object('moved_from', p_date); -- 357
  v_new := jsonb_populate_record(v_ev, v_row || v_edit || v_set);
$b$),
    ('public.bw_restore_rehearsal_date(uuid, date, text)', $a$  PERFORM set_config('bw.restore_skip', '', true);
$a$, $b$  PERFORM set_config('bw.restore_skip', '', true);
  UPDATE public.events SET moved_from = NULL WHERE parent_event_id = p_event_id AND moved_from = p_date; -- 357
$b$),
    -- The nights are other rows, and an app's own write can't change this column: as the owner.
    ('public.bw_trg_events_keep_skip_dates()', $a$ LANGUAGE plpgsql
 SET search_path TO 'public'
$a$, $b$ LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
$b$),
    ('public.bw_trg_events_keep_skip_dates()', $a$  NEW.recurrence_rule := NEW.recurrence_rule || jsonb_build_object('skip_dates', v_all);
$a$, $b$  IF v_shift <> 0 OR v_monthly THEN -- 357: the dates its nights left, by the same step
    UPDATE public.events n SET moved_from = s.d
      FROM (SELECT c.id, CASE WHEN v_monthly
                              THEN make_date(extract(year FROM c.moved_from)::int, extract(month FROM c.moved_from)::int,
                                             least(v_day, extract(day FROM (date_trunc('month', c.moved_from) + interval '1 month - 1 day'))::int))
                              ELSE c.moved_from + v_shift END AS d
              FROM public.events c WHERE c.parent_event_id = OLD.id AND c.moved_from IS NOT NULL) s
     WHERE n.id = s.id AND n.moved_from <> s.d AND greatest(n.moved_from, s.d) >= current_date - 1;
  END IF;
  NEW.recurrence_rule := NEW.recurrence_rule || jsonb_build_object('skip_dates', v_all);
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_357_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_357_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '357: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
