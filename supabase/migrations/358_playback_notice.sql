-- ============================================================================
-- 358: the notice says "playback", as the app does (2.0)
-- ----------------------------------------------------------------------------
-- The app now calls the job "playback" (Regia, Cabina, Régie, Regie, Cabine in the other languages): who runs the tracks
-- and moves everyone's screen in Live. The one notice the database writes about it still said "stage manager", and every
-- version of the app shows the server's words as they are. It now says, in English, "You run playback for Rooftop
-- Session", and the same in the app's other five languages.
--
-- The body began "In Live you play the audio": Live is the word for the real gig only, and the same notice is written
-- for a rehearsal. It now begins "You play the audio", in the six languages.
--
-- Nobody is told of a gig that is called off, already played or still a draft: there is nothing to run.
--
-- The six titles and six bodies of bw_trg_stage_manager_notify (257, 259; 341 patched other lines), that one line, and nothing else: the
-- data ('kind' stays 'stage_manager': apps open the gig by it) and who is told are as they were. Notices already written
-- keep the words they had; no app translates or compares them.
--
-- Additive: thirteen lines in one live body. No row changed. Idempotent. Needs 259 (and runs after 341). Run 257 or
-- 259 again: the whole order is in docs/release-checklist.md, step 1.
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
    ('public.bw_trg_stage_manager_notify()', $a$  IF v_date IS NOT NULL AND v_date < (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date THEN RETURN NEW; END IF;
$a$, $b$  -- 358: called off, played or a draft: nothing to run.
  IF lower(coalesce(NEW.status::text, '')) IN ('cancelled', 'canceled', 'completed', 'draft') THEN RETURN NEW; END IF;
  IF v_date IS NOT NULL AND v_date < (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date THEN RETURN NEW; END IF;
$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Sei lo stage manager di ' || v_title$a$, $b$'La regia è tua: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Eres el stage manager de ' || v_title$a$, $b$'Llevas la cabina: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Tu es le régisseur de ' || v_title$a$, $b$'Tu as la régie : ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Du bist Stage Manager für ' || v_title$a$, $b$'Du hast die Regie: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'Você é o stage manager de ' || v_title$a$, $b$'A cabine é sua: ' || v_title$b$),
    ('public.bw_trg_stage_manager_notify()', $a$    ELSE 'You''re the stage manager for ' || v_title END;
$a$, $b$    ELSE 'You run playback for ' || v_title END; -- 358
$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'In Live fai partire l''audio e muovi lo schermo di tutti.'$a$, $b$'Fai partire l''audio e muovi lo schermo di tutti.'$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'En Live pones el audio y mueves la pantalla de todos.'$a$, $b$'Pones el audio y mueves la pantalla de todos.'$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'En Live, tu lances l''audio et fais avancer l''écran de tout le monde.'$a$, $b$'Tu lances l''audio et tu fais avancer l''écran de tout le monde.'$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'In Live spielst du das Audio ab und steuerst alle Bildschirme.'$a$, $b$'Du spielst das Audio ab und steuerst alle Bildschirme.'$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'No Live você toca o áudio e move a tela de todos.'$a$, $b$'Você toca o áudio e move a tela de todos.'$b$),
    ('public.bw_trg_stage_manager_notify()', $a$'In Live you play the audio and move everyone''s screen.'$a$, $b$'You play the audio and move everyone''s screen.'$b$);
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
