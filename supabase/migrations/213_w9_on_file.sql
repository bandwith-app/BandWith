-- ============================================================================
-- 213: "W-9 on file" per musician (plan docs/plans/rider-stage-finance.md,
--      F7, decision D7)
-- ----------------------------------------------------------------------------
-- The year-end pack of a US band lists what each musician and deputy was
-- paid and, next to each, whether the band has their W-9 on file. BandWith
-- keeps only that yes / no (and the day it was ticked): no form, no tax id,
-- no address. A helper for the band's own bookkeeping, never tax advice.
--
-- What is added
--   band_payee_tax          one row per band and payee: a member of the band
--                           (payee_kind 'member', payee_id = their user id)
--                           or one of its deputies ('deputy', payee_id =
--                           band_deputies.id). Admins of the band read it
--                           (RLS); nobody writes it directly. Members and
--                           deputies never see it, not even their own row.
--   bw_set_w9_on_file(band, kind, payee, on)
--                           admins of the band only: ticks or unticks the
--                           flag for a member (current or former) or a
--                           deputy of that band.
--
--   The day the flag was ticked is 211's bw_money_today(): the day where
--   the acting admin is (the device's zone when the calling function set
--   bw.user_tz, 195; else profiles.timezone, which the app keeps in step
--   with the device), else America/New_York. Never UTC. Bands store no time
--   zone of their own. 211 must be applied first: this migration stops if
--   the function is missing.
--
-- Additive and idempotent. Nothing existing is changed.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.band_payee_tax (
  band_id          uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  payee_kind       text NOT NULL CHECK (payee_kind IN ('member', 'deputy')),
  payee_id         uuid NOT NULL,
  w9_on_file       boolean NOT NULL DEFAULT false,
  w9_on_file_since date,
  updated_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (band_id, payee_kind, payee_id)
);

COMMENT ON TABLE public.band_payee_tax IS
  'Per band and payee (member or deputy): whether the band has their W-9 on file (213). A yes / no only. Admins read (RLS); written by bw_set_w9_on_file.';

ALTER TABLE public.band_payee_tax ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS band_payee_tax_admin_select ON public.band_payee_tax;
CREATE POLICY band_payee_tax_admin_select ON public.band_payee_tax
  FOR SELECT TO authenticated USING (public.bw_is_band_admin(band_id));

-- Read by the band's admins (the policy above); every write goes through the function.
REVOKE ALL ON public.band_payee_tax FROM PUBLIC;
REVOKE ALL ON public.band_payee_tax FROM anon, authenticated;
GRANT SELECT ON public.band_payee_tax TO authenticated;

-- "Today" where the acting admin is comes from 211 (bw_money_today).
DO $$
BEGIN
  IF to_regprocedure('public.bw_money_today()') IS NULL THEN
    RAISE EXCEPTION '213: bw_money_today() is missing; apply 211 first';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.bw_set_w9_on_file(p_band_id uuid, p_kind text, p_payee_id uuid, p_on boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_on boolean := coalesce(p_on, false);
  v_today date := public.bw_money_today();
BEGIN
  IF auth.uid() IS NULL OR p_band_id IS NULL OR NOT public.bw_is_band_admin(p_band_id, auth.uid()) THEN
    RAISE EXCEPTION 'Only band admins can change the W-9 flag' USING ERRCODE = '42501';
  END IF;
  IF p_payee_id IS NULL OR p_kind IS NULL OR p_kind NOT IN ('member', 'deputy') THEN
    RAISE EXCEPTION 'Unknown payee' USING ERRCODE = '22023';
  END IF;
  -- The payee belongs to this band: a member (current or former) or one of its deputies.
  IF p_kind = 'member' AND NOT EXISTS (SELECT 1 FROM band_members bm WHERE bm.band_id = p_band_id AND bm.user_id = p_payee_id) THEN
    RAISE EXCEPTION 'No such musician in this band' USING ERRCODE = 'P0002';
  END IF;
  IF p_kind = 'deputy' AND NOT EXISTS (SELECT 1 FROM band_deputies d WHERE d.band_id = p_band_id AND d.id = p_payee_id) THEN
    RAISE EXCEPTION 'No such deputy in this band' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO band_payee_tax AS t (band_id, payee_kind, payee_id, w9_on_file, w9_on_file_since, updated_by, updated_at)
  VALUES (p_band_id, p_kind, p_payee_id, v_on, CASE WHEN v_on THEN v_today END, auth.uid(), now())
  ON CONFLICT (band_id, payee_kind, payee_id) DO UPDATE
    SET w9_on_file = v_on,
        -- The day it was first ticked stays while it stays ticked.
        w9_on_file_since = CASE WHEN v_on THEN coalesce(t.w9_on_file_since, v_today) END,
        updated_by = auth.uid(),
        updated_at = now();
  RETURN v_on;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_set_w9_on_file(uuid, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_set_w9_on_file(uuid, text, uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
