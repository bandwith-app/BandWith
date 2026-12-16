-- ============================================================================
-- 247: a gig's estimated guests and performance duration, saved for real
-- ----------------------------------------------------------------------------
-- The gig wizard has always asked for "Estimated guests" and "Performance
-- duration", but nothing stored them (ux-gigs walkthrough, 12-15). Owner,
-- Dec 15: keep both fields and save them.
--
--   events.estimated_guests     how many people are expected (NULL: not set)
--   events.performance_minutes  how long the band plays, in minutes (NULL:
--                               not set; the app shows the start-to-end time)
--
-- performance_minutes is not duration_hours: 178 and 195 read duration_hours
-- as the event's length when there is no end time, so a set shorter than the
-- evening must not end the date early there.
--
-- Members may read both (logistics, no money): 081 moved events to column
-- grants, so each new column gets its SELECT here. Writes go through the
-- events INSERT/UPDATE policies as they are (the band's admins, the creator
-- of a personal gig); INSERT/UPDATE are table grants, unchanged.
-- Additive: nothing reads the columns until the app that writes them ships.
-- ============================================================================

BEGIN;

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS estimated_guests integer;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS performance_minutes integer;

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_estimated_guests_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_estimated_guests_check CHECK (estimated_guests IS NULL OR estimated_guests >= 0);

ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_performance_minutes_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_performance_minutes_check CHECK (performance_minutes IS NULL OR performance_minutes >= 0);

COMMENT ON COLUMN public.events.estimated_guests IS
  'Expected audience for a gig, from the wizard''s Estimated guests (247). NULL: not set.';
COMMENT ON COLUMN public.events.performance_minutes IS
  'How long the band plays, in minutes (247). NULL: not set (the app shows start to end). Not duration_hours, which 178/195 read as the event''s length.';

-- 081: members read events by column.
GRANT SELECT (estimated_guests, performance_minutes) ON public.events TO authenticated;

COMMIT;
