-- ============================================================================
-- 369: a club or pub gig is a gig; who runs playback hears when a draft is confirmed
-- ----------------------------------------------------------------------------
-- a) The invite to a club or pub gig read "New event" (Nuovo evento...) to who reads the app in another language: the
--    kinds 'club' and 'pub' weren't in 288's list and fell into 'other'. They now read as a gig. (The English text is the
--    app's own, fixed with it.)
-- b) 358 tells nobody who is named to run playback on a draft gig: there is nothing to run yet. Nothing told them later
--    either. A second trigger calls the same function when the gig leaves draft with them still named; one line of the
--    function lets that call through. Named and confirmed in one save: the first trigger alone, one notice.
--
-- Additive: two lines in two live bodies, one trigger. No row changed, no grant. Idempotent. Needs 288 and 358. Run
-- 090, 257, 259, 273 or 288 again: the whole order is in docs/release-checklist.md, step 1.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_stage_manager_notify_confirmed ON public.events;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_369_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_369_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 369: % is not as 369 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_369_lines();
-- COMMIT;
-- @end
-- Check: supabase/checks/369_notice_kind_and_playback_confirmed.sql. Test: supabase/tests/notice_kind_playback_confirmed.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_trg_app_notification_text()') IS NULL
     OR to_regprocedure('public.bw_358_lines()') IS NULL THEN
    RAISE EXCEPTION '369 needs 288 and 358';
  END IF;
END
$guard$;

-- What changes in the live functions. Kept, so the undo and the check read the same lines.
CREATE OR REPLACE FUNCTION public.bw_369_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_trg_app_notification_text()',
     $a$IF v_type NOT IN ('gig', 'rehearsal', 'wedding', 'corporate', 'private', 'festival') THEN v_type := 'other'; END IF;$a$,
     $b$IF v_type IN ('club', 'pub') THEN v_type := 'gig'; END IF; -- 369
  IF v_type NOT IN ('gig', 'rehearsal', 'wedding', 'corporate', 'private', 'festival') THEN v_type := 'other'; END IF;$b$),
    ('public.bw_trg_stage_manager_notify()',
     $a$IF v_who IS NULL OR v_who IS NOT DISTINCT FROM OLD.stage_manager_user_id THEN RETURN NEW; END IF;$a$,
     $b$IF v_who IS NULL OR (v_who IS NOT DISTINCT FROM OLD.stage_manager_user_id AND lower(coalesce(OLD.status::text, '')) <> 'draft') THEN RETURN NEW; END IF; -- 369$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_369_lines() FROM PUBLIC, anon, authenticated;

-- A line in already: skipped. A line not found exactly once: nothing at all is written.
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_369_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF length(v_def) - length(replace(v_def, r.was, '')) <> length(r.was) THEN
      RAISE EXCEPTION '369: % is not as expected', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

DROP TRIGGER IF EXISTS bw_stage_manager_notify_confirmed ON public.events;
CREATE TRIGGER bw_stage_manager_notify_confirmed
  AFTER UPDATE OF status ON public.events
  FOR EACH ROW
  WHEN (lower(coalesce(OLD.status::text, '')) = 'draft'
    AND lower(coalesce(NEW.status::text, '')) NOT IN ('draft', 'cancelled', 'canceled', 'completed')
    AND NEW.stage_manager_user_id IS NOT NULL
    AND NEW.stage_manager_user_id IS NOT DISTINCT FROM OLD.stage_manager_user_id)
  EXECUTE FUNCTION public.bw_trg_stage_manager_notify();

COMMIT;
