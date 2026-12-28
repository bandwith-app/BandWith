-- ============================================================================
-- 354: a date not answered yet says so in the phone's calendar (a member's walk, C5)
-- ----------------------------------------------------------------------------
-- What was there: Calendar sync sent every date of the band the person hadn't said no to, asked or accepted alike, and
-- each one was written as confirmed. Planning from the phone's calendar, a gig nobody had said yes to looked booked.
--
-- Now both functions behind it (bw_member_calendar_feed, and bw_member_calendar_event for "Add to calendar") also say
--   answer_needed   true while the person is on the lineup and hasn't answered; false for who runs the band and isn't on
--                   it, and for a personal gig
-- and `updated_at` is the later of the event's and the answer's, so the calendars take the entry as changed. The page
-- that writes the calendar (member-calendar) puts "Answer needed: …" and TENTATIVE on it. A no takes it off, as before.
-- A member-calendar of before doesn't read the new key; the new one works without 354 as before.
--
-- One line changes in the two live bodies (233's); the rest stays as it is, with its rights. Additive: no row changed,
-- no grant. Idempotent. Needs 233. Run 165, 178, 182 or 233 again: run 354 again.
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
--   IF to_regprocedure('public.bw_354_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_354_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 354: % is not as 354 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_354_lines();
-- COMMIT;
-- @end
-- Check: supabase/checks/354_calendar_answer_needed.sql. Test: supabase/tests/calendar_answer_needed.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_member_calendar_feed(text)') IS NULL OR to_regprocedure('public.bw_member_calendar_event(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '354 needs 233: the member calendar is missing';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.bw_354_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  SELECT x, $a$'updated_at', e.updated_at$a$,
         $b$'answer_needed', (e.band_id IS NOT NULL AND em.id IS NOT NULL AND lower(btrim(coalesce(em.status::text, ''))) <> 'confirmed'), -- 354
           'updated_at', greatest(e.updated_at, em.responded_at)$b$
    FROM unnest(ARRAY['public.bw_member_calendar_feed(text)', 'public.bw_member_calendar_event(uuid, uuid)']) x;
$f$;
REVOKE ALL ON FUNCTION public.bw_354_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_354_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF strpos(v_def, r.was) = 0 THEN RAISE EXCEPTION '354: % is not as expected (233)', r.fn; END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
