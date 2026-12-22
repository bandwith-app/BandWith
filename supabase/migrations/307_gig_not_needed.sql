-- ============================================================================
-- 307: what a gig doesn't need
-- ----------------------------------------------------------------------------
-- Owner, Dec 22: a band that never uses riders or contracts must be able to say
-- so, and the app stops asking. "Show readiness" counted "No rider yet" and "No
-- contract yet" as to do on every band gig, so such a band never got to the end.
--
--   events.not_needed   the checks this gig goes without: any of rider,
--                       contract, setlist, lyrics. NULL: nobody chose (every gig
--                       before this one), so everything is asked, as today.
--                       '{}': chosen, and everything is needed.
--
-- The app only leaves a check out while there is nothing there: a rider or a
-- contract that exists is always on the list, whatever this column says.
--
-- Members may read it (081 moved events to column grants, so it gets its SELECT
-- here). Writes go through the events policies as they are: the band's admins.
-- INSERT/UPDATE are table grants, unchanged. No function, no trigger: it says
-- nothing to anybody (the "gig changed" notices compare their own columns, 298).
-- Additive: older apps never name the column.
-- ============================================================================

BEGIN;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS not_needed text[];

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_not_needed_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_not_needed_check
  CHECK (not_needed IS NULL OR (not_needed <@ ARRAY['rider', 'contract', 'setlist', 'lyrics']::text[] AND cardinality(not_needed) <= 4));

COMMENT ON COLUMN public.events.not_needed IS
  'Checks this gig goes without (307): rider, contract, setlist, lyrics. NULL: nobody chose, everything is asked. Only counts while there is nothing there.';

GRANT SELECT (not_needed) ON public.events TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
