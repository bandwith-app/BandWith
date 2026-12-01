-- ============================================================================
-- 206: a stage plot a venue can act on, and the day-of-show details
--      (plan docs/plans/rider-stage-finance.md, R3 + R4 + R5)
-- ----------------------------------------------------------------------------
-- event_stage.plot_extras: what venues ask about most, keyed by plot id:
--   { "<plot id>": [ { "id", "kind": "riser"|"power"|"stand"|"iem",
--                      "x", "y" (0–1), "label"?,
--                      riser: "width_m"?, "depth_m"?, "height_m"?,
--                      power: "count" (outlets), "amps"? }, … ] }
-- A new column, not new kinds inside plots: apps already installed rebuild
-- plots through asStageData and turn a kind they don't know into a musician,
-- so a riser kept there would come back as a player after an older app's
-- save. Older apps never write this column (their upsert names only the old
-- ones), so it survives them; extras of a removed plot are ignored.
--
-- event_stage.show_info: who the venue calls on the day and the times the
-- event row doesn't have:
--   { "contact_name"?, "contact_phone"?, "contact_role"?,
--     "doors"? "HH:MM", "curfew"? "HH:MM" }
--
-- Reads and writes follow event_stage's RLS (092), unchanged: band members
-- read, admins write. As in 171/203/205, explicit column grants keep them
-- readable/writable for authenticated if event_stage moves to column
-- grants; nothing to anon.
--
-- bw_rider_view (105, 205) also returns them, so the venue page shows the
-- riser, the power drops and the day-of-show contact. Same signature and
-- body as 205 plus those two keys; anon keeps EXECUTE only on it, as before.
-- The venue already reads the band's rider through this page; the contact is
-- the person the band chose to put on it.
--
-- Additive, idempotent: safe to run more than once. Applied at release time.
-- ============================================================================

BEGIN;

ALTER TABLE public.event_stage ADD COLUMN IF NOT EXISTS plot_extras jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.event_stage ADD COLUMN IF NOT EXISTS show_info jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_plot_extras_shape') THEN
    ALTER TABLE public.event_stage ADD CONSTRAINT event_stage_plot_extras_shape CHECK (
      jsonb_typeof(plot_extras) = 'object' AND pg_column_size(plot_extras) <= 32768
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_show_info_shape') THEN
    ALTER TABLE public.event_stage ADD CONSTRAINT event_stage_show_info_shape CHECK (
      jsonb_typeof(show_info) = 'object' AND pg_column_size(show_info) <= 2048
    );
  END IF;
END $$;

GRANT SELECT (plot_extras, show_info), INSERT (plot_extras, show_info), UPDATE (plot_extras, show_info) ON public.event_stage TO authenticated;

-- --------------------------------------------------------------------
-- The venue page reads them too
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
           'stage', CASE WHEN s.event_id IS NULL THEN NULL ELSE jsonb_build_object(
             'plots', s.plots,
             'inputs', s.inputs,
             'input_details', s.input_details,
             'plot_extras', s.plot_extras,
             'show_info', s.show_info,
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

COMMIT;
