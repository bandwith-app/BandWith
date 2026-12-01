-- ============================================================================
-- 205: pro input list (plan docs/plans/rider-stage-finance.md, R2)
-- ----------------------------------------------------------------------------
-- event_stage.input_details: what a sound engineer needs per channel beyond
-- source / mic / who, keyed by the channel's id in event_stage.inputs:
--   { "<channel id>": { "stand": "tall"|"short"|"clip"|"none",
--                       "phantom": true, "notes": "<= 60 chars" }, … }
-- A new column, not new keys inside inputs: apps already installed rebuild
-- inputs through asStageData, which drops keys it does not know, so details
-- kept there would be erased by the next save from an older app. Older apps
-- never write this column (their upsert names only the old ones), so it
-- survives them; a detail whose channel was removed is ignored by the app.
--
-- Reads and writes follow event_stage's RLS (092), unchanged: band members
-- read, admins write. As in 171/203, an explicit column grant keeps it
-- readable/writable for authenticated if event_stage moves to column
-- grants; nothing to anon.
--
-- bw_rider_view (105) also returns it, so the venue page shows the stands,
-- 48 V and notes. Same signature and body as 105 plus that one key; anon
-- keeps EXECUTE only on it, as before.
--
-- Additive, idempotent: safe to run more than once. Applied at release time.
-- ============================================================================

BEGIN;

ALTER TABLE public.event_stage ADD COLUMN IF NOT EXISTS input_details jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'event_stage_input_details_shape') THEN
    ALTER TABLE public.event_stage ADD CONSTRAINT event_stage_input_details_shape CHECK (
      jsonb_typeof(input_details) = 'object' AND pg_column_size(input_details) <= 32768
    );
  END IF;
END $$;

GRANT SELECT (input_details), INSERT (input_details), UPDATE (input_details) ON public.event_stage TO authenticated;

-- --------------------------------------------------------------------
-- The venue page reads the details too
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
