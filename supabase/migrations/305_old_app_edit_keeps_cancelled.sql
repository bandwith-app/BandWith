-- ============================================================================
-- 305 · An edit saved by an older app never puts a cancelled gig back on
--       (final audit before the release, A1).
--
-- The Dec 19 apps' Edit form sends the whole row and always says status
-- 'confirmed', also for a gig that was cancelled when it was opened, or since
-- (and the change may have waited on the phone with no signal). "Cancel gig" is
-- new in this release, so with both versions in one band: an admin cancels, an
-- older app saves an edit, and the whole band reads "Gig back on" (290), with
-- every answer asked again when the date moved too.
--
-- What tells the two apart: that form always writes the title together with the
-- status. The new app's "Put the gig back" and a residency's "Put it back"
-- write the status alone, and its Edit page never writes the status.
--
-- So, for a cancelled event, a signed-in user's own write that names the title
-- and another status: the event stays cancelled, everything else is saved.
-- Database functions (a quote approved, a deposit, a residency) and the server
-- run as their owner and are not touched.
--
-- Additive: one trigger and its function; no table, row or grant changes.
-- Apply it last, after 290. Running it twice is safe.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_event_00_back_on' AND tgrelid = to_regclass('public.events')) THEN
    RAISE EXCEPTION '305 needs 290 (bw_event_00_back_on) first';
  END IF;
END;
$guard$;

-- As the caller, on purpose (no SECURITY DEFINER): current_user is 'authenticated'
-- only for a write that comes straight from an app.
CREATE OR REPLACE FUNCTION public.bw_trg_event_stays_cancelled()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $f$
BEGIN
  -- Final audit A1 (305): the older Edit form's status is not an answer to a cancel.
  IF current_user = 'authenticated' THEN NEW.status := OLD.status; END IF;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_stays_cancelled() FROM PUBLIC, anon, authenticated;

-- "0000": before the other BEFORE triggers (291's locks read the status), so
-- none of them, nor any notice after the write, sees the gig as put back.
DROP TRIGGER IF EXISTS bw_event_0000_stays_cancelled ON public.events;
CREATE TRIGGER bw_event_0000_stays_cancelled
  BEFORE UPDATE OF title ON public.events
  FOR EACH ROW
  WHEN (lower(btrim(OLD.status::text)) IN ('cancelled', 'canceled')
        AND coalesce(lower(btrim(NEW.status::text)), '') NOT IN ('cancelled', 'canceled'))
  EXECUTE FUNCTION public.bw_trg_event_stays_cancelled();

COMMIT;
