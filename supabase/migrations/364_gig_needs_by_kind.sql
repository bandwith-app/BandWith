-- 364: what a new gig needs, by kind of gig.
--
-- A wedding, a corporate event and a festival ask for a rider and a contract,
-- a private party for a contract, any other gig for neither: the app's own start. Here is only what the band
-- changed, for each kind: {"club": ["rider"]} = a club gig goes without a rider
-- (and asks for a contract). The keys are the ones of events.not_needed (307).
-- Gigs already there are not touched.
--
-- Additive, idempotent. Needs 080. Before or after the app: without it the choice stays on each device.
-- Check: supabase/checks/364_gig_needs_by_kind.sql. Test: supabase/tests/gig_needs_by_kind.pglite.mjs
--
-- To take it off (what each band changed is lost):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- ALTER TABLE public.bands DROP COLUMN IF EXISTS gig_not_needed;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.bands
  ADD COLUMN IF NOT EXISTS gig_not_needed jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT bands_gig_not_needed_check CHECK (jsonb_typeof(gig_not_needed) = 'object' AND octet_length(gig_not_needed::text) <= 2000);

COMMENT ON COLUMN public.bands.gig_not_needed IS 'By kind of gig, the checks a new gig goes without, where the band changed the app''s start (364).';

-- bands: SELECT is by column since 080; writes stay with the admins (RLS).
GRANT SELECT (gig_not_needed), UPDATE (gig_not_needed) ON public.bands TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
