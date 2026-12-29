-- 363: who counts the band in.
--
-- 'app' (the default): Play counts one bar on every phone, then the song starts.
-- 'band': the drummer, or whoever leads, counts out loud; Play is pressed on the
-- one and the song starts there, with no numbers.
--
-- The direction of the count (171, count_in_style) is no longer read: the app
-- always counts 1 2 3 4. The column stays, for the apps already installed.
--
-- Additive, idempotent. Needs 080 and 171. Before the app: without it the choice isn't
-- saved and the app counts. Check: supabase/checks/363_who_counts_in.sql.
-- Test: supabase/tests/who_counts_in.pglite.mjs
--
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- ALTER TABLE public.bands DROP COLUMN IF EXISTS count_in_by;
-- COMMENT ON COLUMN public.bands.count_in_style IS 'Count-in on stage: down (4 3 2 1) or up (1 2 3 4) (171).';
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.bands
  ADD COLUMN IF NOT EXISTS count_in_by text NOT NULL DEFAULT 'app'
    CHECK (count_in_by IN ('app', 'band'));

COMMENT ON COLUMN public.bands.count_in_by IS 'Who counts the band in: app, or band (Play is pressed on the one) (363).';
COMMENT ON COLUMN public.bands.count_in_style IS 'Not read since 363: the app always counts up. Before: down (4 3 2 1) or up (1 2 3 4) (171).';

-- bands: SELECT is by column since 080; writes stay with the admins (RLS).
GRANT SELECT (count_in_by), UPDATE (count_in_by) ON public.bands TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
