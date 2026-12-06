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
--   - Read by the band's active members (they share the card once the gig is
--     public), written by its active admins only. No access for anon.
--
-- bw_public_gig(code): the ONLY thing a visitor can call. SECURITY DEFINER,
-- returns jsonb:
--   NULL                  unknown or malformed code
--   {status: 'busy'}      too many reads of this code in this minute
--   {status: 'closed'}    the link exists, the gig is not public now (switched
--                         off, not confirmed, cancelled, a rehearsal)
--   {status: 'past', band}            the gig was more than a day ago
--   {status: 'public', title, date, start_time, end_time, venue, city, band}
-- Limit: 120 reads a minute per code. A code is 16 hex characters (64 random
-- bits), so it cannot be guessed; unknown codes are counted on one shared row,
-- so a flood of made-up codes cannot grow the counters table.
-- public_gig_hits holds those per-minute counters (nothing about the visitor)
-- and is emptied of rows older than a day as it goes.
--
-- Additive: two new tables, one new function, one trigger function. Nothing
-- existing is changed. New anon EXECUTE grant: applied with the owner's
-- explicit OK (2026-12-06).
-- Needs: events, bands, profiles, bw_is_band_admin / bw_is_band_member.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.public_gigs (
  event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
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
CREATE INDEX IF NOT EXISTS public_gigs_band_idx ON public.public_gigs (band_id);

-- The row belongs to the event's own band, and its code and gig never change.
CREATE OR REPLACE FUNCTION public.bw_public_gigs_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.code IS DISTINCT FROM OLD.code THEN
      RAISE EXCEPTION 'A public gig keeps its gig and its code' USING ERRCODE = '42501';
    END IF;
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  ELSE
    -- The code is the database's: a client cannot choose it.
    NEW.code := substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 16);
  END IF;
  SELECT e.band_id INTO v_band FROM public.events e WHERE e.id = NEW.event_id;
  IF v_band IS NULL THEN
    RAISE EXCEPTION 'Only a band''s gig can be public' USING ERRCODE = '42501';
  END IF;
  NEW.band_id := v_band;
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
  FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));

-- band_id is set by the guard from the event, so the checks below are about
-- the event's own band whatever the client sent.
DROP POLICY IF EXISTS public_gigs_admin_insert ON public.public_gigs;
CREATE POLICY public_gigs_admin_insert ON public.public_gigs
  FOR INSERT TO authenticated WITH CHECK (public.bw_is_band_admin(band_id));
DROP POLICY IF EXISTS public_gigs_admin_update ON public.public_gigs;
CREATE POLICY public_gigs_admin_update ON public.public_gigs
  FOR UPDATE TO authenticated USING (public.bw_is_band_admin(band_id)) WITH CHECK (public.bw_is_band_admin(band_id));
DROP POLICY IF EXISTS public_gigs_admin_delete ON public.public_gigs;
CREATE POLICY public_gigs_admin_delete ON public.public_gigs
  FOR DELETE TO authenticated USING (public.bw_is_band_admin(band_id));

REVOKE ALL ON public.public_gigs FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.public_gigs TO authenticated;

-- Per-minute read counters. Nobody reads or writes them but bw_public_gig().
CREATE TABLE IF NOT EXISTS public.public_gig_hits (
  code text NOT NULL,
  minute timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (code, minute)
);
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
  v_key text;
  v_hits integer;
BEGIN
  IF p_code IS NULL OR p_code !~ '^[0-9a-f]{16}$' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_gig FROM public.public_gigs g WHERE g.code = p_code;

  -- One counter per known code; every unknown code shares '?'.
  v_key := CASE WHEN v_gig.event_id IS NULL THEN '?' ELSE p_code END;
  INSERT INTO public.public_gig_hits AS h (code, minute, hits)
  VALUES (v_key, date_trunc('minute', now()), 1)
  ON CONFLICT (code, minute) DO UPDATE SET hits = h.hits + 1
  RETURNING h.hits INTO v_hits;
  IF v_hits = 1 THEN
    DELETE FROM public.public_gig_hits WHERE minute < now() - interval '1 day';
  END IF;

  IF v_gig.event_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF v_hits > 120 THEN
    RETURN jsonb_build_object('status', 'busy');
  END IF;

  SELECT * INTO v_event FROM public.events e WHERE e.id = v_gig.event_id;
  IF NOT v_gig.is_public
     OR v_event.id IS NULL
     OR v_event.band_id IS NULL
     OR v_event.status::text NOT IN ('confirmed', 'completed')
     OR v_event.event_type::text = 'rehearsal'
     OR v_event.event_date IS NULL THEN
    RETURN jsonb_build_object('status', 'closed');
  END IF;

  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v_event.band_id;

  IF v_event.event_date < current_date - 1 OR v_event.status::text = 'completed' THEN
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
