-- ============================================================================
-- 297 · A contract can keep its date when its gig moves (12-20 review M3,
-- block 6, contracts #170).
--
-- The app compares a document's event_date with its linked gig's date and,
-- when they differ, says "The gig moved to {date}." with "Update and send
-- again". The admin may want to keep the date the client agreed (the gig
-- moved only on the band's calendar, or the move is temporary): "Keep this
-- date" stores the gig date it was shown for in contracts.gig_date_kept, and
-- the warning stays away until the gig moves again (to another date).
--
-- Additive: one nullable column, no default, no check beyond its type; no
-- function, trigger or policy changes and no row is changed by the migration.
-- Contracts stay admin-only through 075's policies (contracts_select /
-- contracts_update), which cover the new column like the others. authenticated
-- keeps its table privileges on contracts; the column grant below is stated
-- anyway, as 093 did for version and view_token.
-- ============================================================================
BEGIN;

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS gig_date_kept date;

COMMENT ON COLUMN public.contracts.gig_date_kept IS
  '12-20 review M3 (297): the linked gig''s date the admin chose not to follow ("Keep this date"); NULL = none.';

GRANT SELECT (gig_date_kept), UPDATE (gig_date_kept) ON public.contracts TO authenticated;

COMMIT;
