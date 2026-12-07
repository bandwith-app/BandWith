-- ============================================================================
-- 226: public gigs — the link behind a gig's share card
-- ----------------------------------------------------------------------------
-- Partner request (2026-12-06): share a gig on Facebook / Instagram. The band
-- posts a branded card (drawn on the device) with a short link,
-- bandwith.fun/g/<code>, to a public page: date, start time, venue, band,
-- "Add to calendar". Decided by the owner on 2026-12-06: «A, pagina pubblica».
--
-- What is public, and nothing else:
--   the gig's public title (the band may write one; else the event's title),
--   its date, start and end time, the venue's NAME and TOWN (or the town only
--   when the band hides the venue) and the band's name.
-- Never: fee, deposit, payments, notes, internal notes, the client, the street
-- address, coordinates, the lineup, the setlist, dress code or logistics.
--
-- public_gigs: one row per gig that has (or had) a link.
--   - A table of its own, not columns on events: 081 lets members read events
--     by column, and an app from before 226 keeps loading events untouched.
--   - `code`: 16 hex characters from two random UUIDs (64 bits), unique, made
--     by the database. Not guessable, and never reused for another gig.
--   - `is_public`: OFF until an admin turns it on. Off again = the page says
--     the gig is no longer public; the code stays the gig's.
--   - Read by the active members of the gig's band (they share the card once
--     the gig is public), written by its active admins only. No access for
--     anon. "The gig's band" is the event's band NOW (bw_public_gig_mine): the
--     row keeps no band of its own, so nothing goes stale when a gig is moved
--     to another band (only an admin of both can move it, events' own policy):
--     from then on the new band's admins hold the link and the page names the
--     new band.
--   - `created_by`: who made the link, set by the database; it empties when
--     that account is deleted (and 180's write guard watches it, as on every
--     author column).
--
-- bw_public_gig(code): the ONLY thing a visitor can call. SECURITY DEFINER,
-- returns jsonb:
--   NULL                  unknown or malformed code
--   {status: 'busy'}      too many reads of this code in this minute
--   {status: 'closed'}    the link exists, the gig is not public now (switched
--                         off, not confirmed, cancelled, a rehearsal)
--   {status: 'past', band}            the gig was more than a day ago
--   {status: 'public', title, date, start_time, end_time, venue, city, band}
-- A gig is shown only when its status is confirmed or completed and it is not
-- a rehearsal, read without regard to capitals; an empty or unknown status is
-- closed (events.status and event_type are free text).
-- Limit: 600 reads a minute per code (a shared post opens in bursts, and the
-- limit is there for the database, not to lock a page out). A code is 16 hex
-- characters (64 random bits), so it cannot be guessed; an unknown code costs
-- one index lookup and writes nothing, so a flood of made-up codes neither
-- grows the counters table nor queues on a shared row.
-- public_gig_hits holds those per-minute counters (nothing about the visitor)
-- and is emptied of rows older than a day as it goes.
--
-- Additive: two new tables, two new functions, one trigger function, and
-- 180's existing write-guard function attached to the new table. Nothing
-- existing is changed. New anon EXECUTE grant (bw_public_gig only): applied
-- with the owner's explicit OK (2026-12-06).
-- Needs: events, bands, profiles, bw_is_band_admin / bw_is_band_member;
-- 180's bw_trg_deleting_account_writes when it is there.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.public_gigs (
  event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE
    DEFAULT substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 16)
    CHECK (code ~ '^[0-9a-f]{16}$'),
  is_public boolean NOT NULL DEFAULT false,
  title text CHECK (title IS NULL OR char_length(btrim(title)) BETWEEN 1 AND 80),
  show_venue boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Whether the caller is an active member (p_admin: an active admin) of the
-- band the gig belongs to now. It answers only about the caller; the policies
-- below ask it, so they do not depend on which events the caller may read.
CREATE OR REPLACE FUNCTION public.bw_public_gig_mine(p_event_id uuid, p_admin boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.events e
     WHERE e.id = p_event_id
       AND e.band_id IS NOT NULL
       AND CASE WHEN p_admin THEN public.bw_is_band_admin(e.band_id)
                ELSE public.bw_is_band_member(e.band_id) END);
$$;
REVOKE ALL ON FUNCTION public.bw_public_gig_mine(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_public_gig_mine(uuid, boolean) TO authenticated;

-- A band's gig only; its code, its gig and its author are the database's.
CREATE OR REPLACE FUNCTION public.bw_public_gigs_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.code IS DISTINCT FROM OLD.code THEN
      RAISE EXCEPTION 'A public gig keeps its gig and its code' USING ERRCODE = '42501';
    END IF;
    -- The author cannot be changed, only emptied: that is what the foreign
    -- key does (ON DELETE SET NULL) when their account is deleted.
    IF NEW.created_by IS NOT NULL THEN
      NEW.created_by := OLD.created_by;
    END IF;
    NEW.created_at := OLD.created_at;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.events e WHERE e.id = NEW.event_id AND e.band_id IS NOT NULL) THEN
      RAISE EXCEPTION 'Only a band''s gig can be public' USING ERRCODE = '42501';
    END IF;
    -- The code is the database's: a client cannot choose it. Nor the author.
    NEW.code := substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 16);
    NEW.created_by := auth.uid();
    NEW.created_at := now();
  END IF;
  NEW.title := nullif(btrim(NEW.title), '');
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_public_gigs_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS public_gigs_guard ON public.public_gigs;
CREATE TRIGGER public_gigs_guard
  BEFORE INSERT OR UPDATE ON public.public_gigs
  FOR EACH ROW EXECUTE FUNCTION public.bw_public_gigs_guard();

ALTER TABLE public.public_gigs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_gigs_member_select ON public.public_gigs;
CREATE POLICY public_gigs_member_select ON public.public_gigs
  FOR SELECT TO authenticated USING (public.bw_public_gig_mine(event_id, false));

DROP POLICY IF EXISTS public_gigs_admin_insert ON public.public_gigs;
CREATE POLICY public_gigs_admin_insert ON public.public_gigs
  FOR INSERT TO authenticated WITH CHECK (public.bw_public_gig_mine(event_id, true));
DROP POLICY IF EXISTS public_gigs_admin_update ON public.public_gigs;
CREATE POLICY public_gigs_admin_update ON public.public_gigs
  FOR UPDATE TO authenticated USING (public.bw_public_gig_mine(event_id, true)) WITH CHECK (public.bw_public_gig_mine(event_id, true));
DROP POLICY IF EXISTS public_gigs_admin_delete ON public.public_gigs;
CREATE POLICY public_gigs_admin_delete ON public.public_gigs
  FOR DELETE TO authenticated USING (public.bw_public_gig_mine(event_id, true));

REVOKE ALL ON public.public_gigs FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.public_gigs TO authenticated;

-- 180's write guard: "a later migration that adds such a column attaches it
-- there itself" (as 219 did for its own).
DO $$
BEGIN
  IF to_regprocedure('public.bw_trg_deleting_account_writes()') IS NULL THEN
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS bw_deleting_account_writes ON public.public_gigs;
  CREATE TRIGGER bw_deleting_account_writes AFTER INSERT OR UPDATE OR DELETE ON public.public_gigs
    FOR EACH ROW WHEN (auth.uid() IS NOT NULL)
    EXECUTE FUNCTION public.bw_trg_deleting_account_writes('created_by');
END $$;

-- Per-minute read counters. Nobody reads or writes them but bw_public_gig().
CREATE TABLE IF NOT EXISTS public.public_gig_hits (
  code text NOT NULL,
  minute timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (code, minute)
);
CREATE INDEX IF NOT EXISTS public_gig_hits_minute_idx ON public.public_gig_hits (minute);
ALTER TABLE public.public_gig_hits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_gig_hits FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_public_gig(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gig public.public_gigs%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_band text;
  v_status text;
  v_hits integer;
BEGIN
  IF p_code IS NULL OR p_code !~ '^[0-9a-f]{16}$' THEN
    RETURN NULL;
  END IF;

  -- An unknown code ends here: one index lookup, nothing written.
  SELECT * INTO v_gig FROM public.public_gigs g WHERE g.code = p_code;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- One counter per code and minute.
  INSERT INTO public.public_gig_hits AS h (code, minute, hits)
  VALUES (p_code, date_trunc('minute', now()), 1)
  ON CONFLICT (code, minute) DO UPDATE SET hits = h.hits + 1
  RETURNING h.hits INTO v_hits;
  IF v_hits = 1 THEN
    DELETE FROM public.public_gig_hits WHERE minute < now() - interval '1 day';
  END IF;
  IF v_hits > 600 THEN
    RETURN jsonb_build_object('status', 'busy');
  END IF;

  -- Shown only when every condition is known to hold: an empty status, or
  -- one this page does not know, is closed.
  SELECT * INTO v_event FROM public.events e WHERE e.id = v_gig.event_id;
  v_status := lower(coalesce(v_event.status::text, ''));
  IF (v_gig.is_public
      AND v_event.band_id IS NOT NULL
      AND v_status IN ('confirmed', 'completed')
      AND lower(coalesce(v_event.event_type::text, '')) <> 'rehearsal'
      AND v_event.event_date IS NOT NULL) IS NOT TRUE THEN
    RETURN jsonb_build_object('status', 'closed');
  END IF;

  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v_event.band_id;

  IF v_event.event_date < current_date - 1 OR v_status = 'completed' THEN
    RETURN jsonb_build_object('status', 'past', 'band', v_band);
  END IF;

  RETURN jsonb_build_object(
    'status', 'public',
    'title', coalesce(v_gig.title, v_event.title),
    'date', to_char(v_event.event_date, 'YYYY-MM-DD'),
    'start_time', to_char(v_event.start_time, 'HH24:MI'),
    'end_time', to_char(v_event.end_time, 'HH24:MI'),
    'venue', CASE WHEN v_gig.show_venue THEN nullif(btrim(v_event.venue_name), '') END,
    'city', nullif(btrim(v_event.venue_city), ''),
    'band', v_band
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bw_public_gig(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_public_gig(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
