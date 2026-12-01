-- ============================================================================
-- 208: the band rider, a template every new gig starts from
--      (plan docs/plans/rider-stage-finance.md, R6, decision D2)
-- ----------------------------------------------------------------------------
-- band_stage: one row per band, the same shapes as event_stage (092, 205,
-- 206) without what belongs to one gig (venue_agreed, show_info):
--   plots, inputs, input_details, plot_extras, mixer, band_brings,
--   venue_provides.
--
-- band_stage_terms: one row per band, the band's usual hospitality / notes
-- text, the starting "Notes & terms" of a gig's rider document. Its own
-- table because it is admin-only, like the text of a contract
-- (contracts.content): a column of band_stage would be readable by every
-- member.
--
-- Copied, never linked (D2): a gig keeps its own event_stage row, so a rider
-- already sent to a venue does not change when the band rider does. The app
-- compares the two ("2 changes for this gig") and, on "Update gigs coming
-- up", rewrites a gig's copy only when an admin says so, giving a rider
-- already sent a new version.
--
-- Who: every active member of the band reads band_stage (logistics, like
-- event_stage); only band admins write it. Only band admins read or write
-- band_stage_terms. Nothing to anon.
--
-- New gigs: a trigger on events copies the band rider into event_stage when
-- a band gig (not a rehearsal) is created, whichever screen or app version
-- made it. It never replaces an existing row, copies nothing when the band
-- rider is empty, and a failure in it never blocks creating the gig (it
-- raises a warning with the error). A band without a rider returns before
-- the exception block, so most gig inserts open no subtransaction.
--
-- Additive, idempotent: safe to run more than once. Applied at release time.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.band_stage (
  band_id uuid PRIMARY KEY REFERENCES public.bands(id) ON DELETE CASCADE,
  plots jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(plots) = 'array' AND jsonb_array_length(plots) <= 6),
  inputs jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(inputs) = 'array' AND jsonb_array_length(inputs) <= 96),
  input_details jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(input_details) = 'object' AND pg_column_size(input_details) <= 32768),
  plot_extras jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(plot_extras) = 'object' AND pg_column_size(plot_extras) <= 32768),
  mixer text CHECK (mixer IS NULL OR length(mixer) <= 60),
  band_brings jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(band_brings) = 'array' AND jsonb_array_length(band_brings) <= 40),
  venue_provides jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(venue_provides) = 'array' AND jsonb_array_length(venue_provides) <= 40),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (pg_column_size(plots) + pg_column_size(inputs) + pg_column_size(band_brings) + pg_column_size(venue_provides) < 200000)
);

-- Who changed it last, and when (never trusted from the client).
CREATE OR REPLACE FUNCTION public.bw_trg_band_stage_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
  ELSE
    NEW.created_at := OLD.created_at;
    -- The row stays on its band.
    NEW.band_id := OLD.band_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS band_stage_touch ON public.band_stage;
CREATE TRIGGER band_stage_touch
  BEFORE INSERT OR UPDATE ON public.band_stage
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_stage_touch();

ALTER TABLE public.band_stage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS band_stage_select ON public.band_stage;
DROP POLICY IF EXISTS band_stage_insert ON public.band_stage;
DROP POLICY IF EXISTS band_stage_update ON public.band_stage;
DROP POLICY IF EXISTS band_stage_delete ON public.band_stage;

-- Every active member of the band reads it.
CREATE POLICY band_stage_select ON public.band_stage
  FOR SELECT TO authenticated
  USING (public.bw_is_band_member(band_id));

-- Only the band's admins write it.
CREATE POLICY band_stage_insert ON public.band_stage
  FOR INSERT TO authenticated
  WITH CHECK (public.bw_is_band_admin(band_id));

CREATE POLICY band_stage_update ON public.band_stage
  FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id))
  WITH CHECK (public.bw_is_band_admin(band_id));

CREATE POLICY band_stage_delete ON public.band_stage
  FOR DELETE TO authenticated
  USING (public.bw_is_band_admin(band_id));

REVOKE ALL ON public.band_stage FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.band_stage TO authenticated;

REVOKE ALL ON FUNCTION public.bw_trg_band_stage_touch() FROM PUBLIC, anon, authenticated;

-- --------------------------------------------------------------------
-- Hospitality & notes: band admins only
-- --------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.band_stage_terms (
  band_id uuid PRIMARY KEY REFERENCES public.bands(id) ON DELETE CASCADE,
  terms text CHECK (terms IS NULL OR length(terms) <= 8000),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Who changed it last, and when (never trusted from the client).
CREATE OR REPLACE FUNCTION public.bw_trg_band_stage_terms_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'UPDATE' THEN
    -- The row stays on its band.
    NEW.band_id := OLD.band_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS band_stage_terms_touch ON public.band_stage_terms;
CREATE TRIGGER band_stage_terms_touch
  BEFORE INSERT OR UPDATE ON public.band_stage_terms
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_stage_terms_touch();

ALTER TABLE public.band_stage_terms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS band_stage_terms_select ON public.band_stage_terms;
DROP POLICY IF EXISTS band_stage_terms_insert ON public.band_stage_terms;
DROP POLICY IF EXISTS band_stage_terms_update ON public.band_stage_terms;
DROP POLICY IF EXISTS band_stage_terms_delete ON public.band_stage_terms;

-- Band admins only, reading included (members read band_stage, not this).
CREATE POLICY band_stage_terms_select ON public.band_stage_terms
  FOR SELECT TO authenticated
  USING (public.bw_is_band_admin(band_id));

CREATE POLICY band_stage_terms_insert ON public.band_stage_terms
  FOR INSERT TO authenticated
  WITH CHECK (public.bw_is_band_admin(band_id));

CREATE POLICY band_stage_terms_update ON public.band_stage_terms
  FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id))
  WITH CHECK (public.bw_is_band_admin(band_id));

CREATE POLICY band_stage_terms_delete ON public.band_stage_terms
  FOR DELETE TO authenticated
  USING (public.bw_is_band_admin(band_id));

REVOKE ALL ON public.band_stage_terms FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.band_stage_terms TO authenticated;

REVOKE ALL ON FUNCTION public.bw_trg_band_stage_terms_touch() FROM PUBLIC, anon, authenticated;

-- --------------------------------------------------------------------
-- New gigs start from the band rider
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_trg_event_copy_band_stage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.band_id IS NULL OR lower(coalesce(NEW.event_type::text, '')) = 'rehearsal' THEN
    RETURN NEW;
  END IF;
  -- Most gigs: a band without a rider. They return here, with no subtransaction.
  IF NOT EXISTS (SELECT 1 FROM public.band_stage b WHERE b.band_id = NEW.band_id) THEN
    RETURN NEW;
  END IF;
  BEGIN
    INSERT INTO public.event_stage (event_id, band_id, plots, inputs, input_details, plot_extras, mixer, band_brings, venue_provides)
    SELECT NEW.id, b.band_id, b.plots, b.inputs, b.input_details, b.plot_extras, b.mixer, b.band_brings, b.venue_provides
      FROM public.band_stage b
     WHERE b.band_id = NEW.band_id
       AND (jsonb_array_length(b.plots) > 0 OR jsonb_array_length(b.inputs) > 0
            OR jsonb_array_length(b.band_brings) > 0 OR jsonb_array_length(b.venue_provides) > 0)
    ON CONFLICT (event_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- The gig matters more than its starting rider: say what went wrong, and go on.
    RAISE WARNING 'bw_trg_event_copy_band_stage: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS events_copy_band_stage ON public.events;
CREATE TRIGGER events_copy_band_stage
  AFTER INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_copy_band_stage();

REVOKE ALL ON FUNCTION public.bw_trg_event_copy_band_stage() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
