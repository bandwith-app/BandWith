-- ============================================================================
-- 358: the notice says "playback", as the app does (2.0)
-- ----------------------------------------------------------------------------
-- The app now calls the job "playback" (Regia, Cabina, Régie, Regie, Cabine in the other languages): who runs the tracks
-- and moves everyone's screen in Live. The one notice the database writes about it still said "stage manager", and every
-- version of the app shows the server's words as they are. It now says, in English, "You run playback for Rooftop
-- Session", and the same in the app's other five languages.
--
-- The six titles of bw_trg_stage_manager_notify (257, 259; 341 patched other lines) and nothing else: the body, the data
-- ('kind' stays 'stage_manager': apps open the gig by it) and who is told are as they were. Notices already written keep
-- the words they had; no app translates or compares them.
--
-- Additive: six lines in one live body. No row changed. Idempotent. Needs 259 (and runs after 341). Run 259 again: run 341
-- and 358 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_358_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_358_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 358: % is not as 358 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_358_lines();
-- COMMIT;
-- @end
-- Check: supabase/checks/358_playback_notice.sql. Test: supabase/tests/playback_notice.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_trg_stage_manager_notify()') IS NULL THEN
    RAISE EXCEPTION '358 needs 257 and 259';
  END IF;
END
$guard$;

-- What changes in the live function. Kept, so the undo and the check read the same line.
CREATE OR REPLACE FUNCTION public.bw_358_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_trg_stage_manager_notify()', $a$'Sei lo stage manager di ' || v_title$a$, $b$'La regia è tua: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Eres el stage manager de ' || v_title$a$, $b$'Llevas la cabina: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Tu es le régisseur de ' || v_title$a$, $b$'Tu as la régie : ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Du bist Stage Manager für ' || v_title$a$, $b$'Du hast die Regie: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Você é o stage manager de ' || v_title$a$, $b$'A cabine é sua: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$    ELSE 'You''re the stage manager for ' || v_title END;
$a$, $b$    ELSE 'You run playback for ' || v_title END; -- 358
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_358_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_358_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '358: % is not as expected (%)', r.fn, r.was;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
