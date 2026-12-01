-- ============================================================================
-- 209: monitor mixes, and the venue page in the band's units
--      (plan docs/plans/rider-stage-finance.md, R7; decision D1)
-- ----------------------------------------------------------------------------
-- event_stage.monitor_mixes and band_stage.monitor_mixes: the mix list of a
-- gig and of the band rider (208). Mix # is the place in the list:
--   [ { "id", "kind": "wedge" | "iem", "who", "wants" (free text, e.g.
--       "More vox, kick"), "items": [ids of the wedges / IEM packs on the
--       plots that carry this mix] }, ... ]
-- A new column, not keys inside plots: apps already installed rebuild plot
-- items with the keys they know (a mix number kept on a wedge would be
-- erased by an older app's save) and never write this column, so it
-- survives them. A link to a monitor that is no longer on a plot is ignored.
--
-- Reads and writes follow each table's RLS, unchanged (092, 208): band
-- members read, admins write. Explicit column grants as in 205 / 206;
-- nothing to anon.
--
-- bw_rider_view (105, 205, 206): same signature and body as 206 plus two
-- keys, so the venue page shows the mixes and speaks the band's units:
--   stage.monitor_mixes   the gig's mix list
--   stage_units           'metric' | 'imperial', the band's stage units
--                         (its choice in bands.settings.stage_units, else
--                         the country in bands.pricing_settings, else its
--                         currency). pricing_settings is admin-only: only
--                         the derived word leaves the function.
-- anon keeps EXECUTE only on this token-scoped function, as before.
--
-- bw_trg_event_copy_band_stage (208): same body plus monitor_mixes, so a
-- new gig starts with the band's mixes too. As in 208: a band without a
-- rider returns before the exception block, and a copy that fails raises a
-- warning with the error.
--
-- Order: after 206 (bw_rider_view returns its columns) and after 208
-- (band_stage must exist: this migration raises without it).
--
-- Additive, idempotent: safe to run more than once. Applied at release time.
-- ============================================================================

BEGIN;

ALTER TABLE public.event_stage ADD COLUMN IF NOT EXISTS monitor_mixes jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.band_stage ADD COLUMN IF NOT EXISTS monitor_mixes jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_monitor_mixes_shape') THEN
    ALTER TABLE public.event_stage ADD CONSTRAINT event_stage_monitor_mixes_shape CHECK (
      jsonb_typeof(monitor_mixes) = 'array' AND jsonb_array_length(monitor_mixes) <= 24 AND pg_column_size(monitor_mixes) <= 16384
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'band_stage_monitor_mixes_shape') THEN
    ALTER TABLE public.band_stage ADD CONSTRAINT band_stage_monitor_mixes_shape CHECK (
      jsonb_typeof(monitor_mixes) = 'array' AND jsonb_array_length(monitor_mixes) <= 24 AND pg_column_size(monitor_mixes) <= 16384
    );
  END IF;
END $$;

GRANT SELECT (monitor_mixes), INSERT (monitor_mixes), UPDATE (monitor_mixes) ON public.event_stage TO authenticated;
GRANT SELECT (monitor_mixes), INSERT (monitor_mixes), UPDATE (monitor_mixes) ON public.band_stage TO authenticated;

-- --------------------------------------------------------------------
-- The venue page reads the mixes and the band's units
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_rider_view(p_token text, p_preview boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v jsonb;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_c FROM public.contracts c WHERE c.view_token = p_token AND c.type = 'rider';
  IF v_c.id IS NULL THEN RETURN NULL; END IF;

  -- Seen: the first time someone outside the band opens it (not a preview).
  IF NOT coalesce(p_preview, false) AND (auth.uid() IS NULL OR NOT public.bw_is_band_member(v_c.band_id)) THEN
    UPDATE public.contracts c
       SET viewed_at = coalesce(c.viewed_at, now()),
           sent_at = coalesce(c.sent_at, now()),
           status = CASE WHEN c.status IN ('draft', 'sent') THEN 'viewed' ELSE c.status END,
           updated_at = CASE WHEN c.viewed_at IS NULL THEN now() ELSE c.updated_at END
     WHERE c.id = v_c.id
    RETURNING * INTO v_c;
  END IF;

  SELECT jsonb_build_object(
           'title', v_c.title,
           'version', v_c.version,
           'notes', v_c.content,
           'band_name', b.name,
           'event_title', coalesce(e.title, v_c.event_name),
           'event_date', coalesce(e.event_date, e.date, v_c.event_date),
           'start_time', coalesce(e.start_time, e.time),
           'end_time', e.end_time,
           'load_in_time', e.load_in_time,
           'soundcheck_time', e.soundcheck_time,
           'venue_name', coalesce(e.venue_name, e.venue),
           'venue_city', e.venue_city,
           -- The band's stage units (decision D1), as src/lib/stageUnits.ts derives
           -- them: its choice in Band settings, else the country it invoices from,
           -- else its currency. Only 'metric' or 'imperial' leaves the function.
           'stage_units', CASE
             WHEN b.settings ->> 'stage_units' IN ('metric', 'imperial') THEN b.settings ->> 'stage_units'
             WHEN nullif(btrim(coalesce(b.pricing_settings ->> 'country', '')), '') IS NOT NULL
               THEN CASE WHEN upper(btrim(b.pricing_settings ->> 'country')) = 'US' THEN 'imperial' ELSE 'metric' END
             WHEN upper(btrim(coalesce(b.pricing_currency, ''))) = 'USD' THEN 'imperial'
             ELSE 'metric'
           END,
           'stage', CASE WHEN s.event_id IS NULL THEN NULL ELSE jsonb_build_object(
             'plots', s.plots,
             'inputs', s.inputs,
             'input_details', s.input_details,
             'plot_extras', s.plot_extras,
             'show_info', s.show_info,
             'monitor_mixes', s.monitor_mixes,
             'mixer', s.mixer,
             'band_brings', s.band_brings,
             'venue_provides', s.venue_provides,
             'venue_agreed', s.venue_agreed
           ) END
         )
    INTO v
    FROM public.bands b
    LEFT JOIN public.events e ON e.id = v_c.event_id
    LEFT JOIN public.event_stage s ON s.event_id = v_c.event_id
   WHERE b.id = v_c.band_id;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_rider_view(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_rider_view(text, boolean) TO anon, authenticated;


-- --------------------------------------------------------------------
-- New gigs start with the band's mixes too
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
    INSERT INTO public.event_stage (event_id, band_id, plots, inputs, input_details, plot_extras, mixer, band_brings, venue_provides, monitor_mixes)
    SELECT NEW.id, b.band_id, b.plots, b.inputs, b.input_details, b.plot_extras, b.mixer, b.band_brings, b.venue_provides, b.monitor_mixes
      FROM public.band_stage b
     WHERE b.band_id = NEW.band_id
       AND (jsonb_array_length(b.plots) > 0 OR jsonb_array_length(b.inputs) > 0
            OR jsonb_array_length(b.band_brings) > 0 OR jsonb_array_length(b.venue_provides) > 0
            OR jsonb_array_length(b.monitor_mixes) > 0)
    ON CONFLICT (event_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- The gig matters more than its starting rider: say what went wrong, and go on.
    RAISE WARNING 'bw_trg_event_copy_band_stage: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_trg_event_copy_band_stage() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
