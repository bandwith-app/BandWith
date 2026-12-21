-- ============================================================================
-- 297 · Contracts, 12-20 block 6 review: "Keep this date" (M3) and the
-- client's contract link (M1, case #167).
--
-- 1. Keep this date (M3, #170). The app compares a document's event_date with
--    its linked gig's date and, when they differ, says "The gig moved to
--    {date}." with "Update and send again". The admin may keep the date the
--    client agreed: "Keep this date" stores the gig date it was shown for in
--    contracts.gig_date_kept, and the warning stays away until the gig moves
--    again (to another date).
--
-- 2. The contract's client link (M1, #167), like a rider's (093):
--    · bw_contract_share_link(contract): band admins only; gives the
--      contract its 64-hex view_token (093's column, unique, checked) the
--      first time, and returns it. Riders keep bw_rider_share_link.
--    · bw_contract_view(token, preview): anyone with the token (the client
--      has no account), SECURITY DEFINER, returns only that contract's
--      printable fields: what its PDF prints (title, band, client, event,
--      dates, notes & terms, status) and the band's stage units (the PDF's
--      paper). Not the client's email (the page's PDF leaves that row out),
--      never another contract, never a rider, never the band's other data. A contract changed after sending (Draft again,
--      with its sent_at) returns only {updating, title, band_name}: the page says the band is
--      updating it. The first open by someone outside the band (not a
--      preview) marks it Viewed, as a rider's.
--    · contracts.emailed_at: when send-email last emailed the link (the
--      `contract` type), for the quote emails' rule of one email a minute.
--      Written by the server only (service role); readable by admins.
--
-- Additive: two nullable columns with no default, two new functions; no
-- table, policy or trigger is changed and no row is changed by the migration.
-- Contracts stay admin-only through 075's policies, which cover the new
-- columns like the others. authenticated keeps its table privileges on
-- contracts; the column grants below are stated anyway, as 093 did.
-- ============================================================================
BEGIN;

-- 1. Keep this date ---------------------------------------------------------
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS gig_date_kept date;

COMMENT ON COLUMN public.contracts.gig_date_kept IS
  '12-20 review M3 (297): the linked gig''s date the admin chose not to follow ("Keep this date"); NULL = none.';

GRANT SELECT (gig_date_kept), UPDATE (gig_date_kept) ON public.contracts TO authenticated;

-- 2. The client's link ------------------------------------------------------
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS emailed_at timestamptz;

COMMENT ON COLUMN public.contracts.emailed_at IS
  '12-20 review M1 (297): when send-email last emailed the client the contract link (one a minute); server only.';

GRANT SELECT (emailed_at) ON public.contracts TO authenticated;

-- The admin: the contract's link token (made once, then the same).
CREATE OR REPLACE FUNCTION public.bw_contract_share_link(p_contract_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
  v_type text;
  v_token text;
BEGIN
  SELECT c.band_id, c.type, c.view_token INTO v_band, v_type, v_token
    FROM public.contracts c WHERE c.id = p_contract_id;
  -- 12-20 review M1 (297): admins of the contract's band only.
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_type = 'rider' THEN
    RAISE EXCEPTION 'A rider has its own web link' USING ERRCODE = '22023';
  END IF;
  IF v_token IS NULL THEN
    -- 64 hex characters from two random UUIDs (244 random bits), as 084 and 093.
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    UPDATE public.contracts SET view_token = v_token, updated_at = now() WHERE id = p_contract_id;
  END IF;
  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_contract_share_link(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_contract_share_link(uuid) TO authenticated;

-- The client's page (no account): only this contract's printable fields.
CREATE OR REPLACE FUNCTION public.bw_contract_view(p_token text, p_preview boolean DEFAULT false)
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
  SELECT * INTO v_c FROM public.contracts c WHERE c.view_token = p_token AND c.type <> 'rider';
  IF v_c.id IS NULL THEN RETURN NULL; END IF;

  -- 12-20 review M1 (297): changed after sending (#168: Draft again, sent_at kept), the band is updating it; none of its text until it is sent again.
  IF v_c.status = 'draft' AND v_c.sent_at IS NOT NULL THEN
    RETURN (SELECT jsonb_build_object('updating', true, 'title', v_c.title, 'band_name', b.name)
              FROM public.bands b WHERE b.id = v_c.band_id);
  END IF;

  -- Viewed: the first time someone outside the band opens it (not the band's preview).
  IF NOT coalesce(p_preview, false) AND (auth.uid() IS NULL OR NOT public.bw_is_band_member(v_c.band_id)) THEN
    UPDATE public.contracts c
       SET viewed_at = coalesce(c.viewed_at, now()),
           status = CASE WHEN c.status = 'sent' THEN 'viewed' ELSE c.status END,
           updated_at = CASE WHEN c.viewed_at IS NULL THEN now() ELSE c.updated_at END
     WHERE c.id = v_c.id
    RETURNING * INTO v_c;
  END IF;

  SELECT jsonb_build_object(
           'title', v_c.title,
           'type', 'contract',
           'status', v_c.status,
           'band_name', b.name,
           'client_name', v_c.client_name,
           'event_name', v_c.event_name,
           'event_date', v_c.event_date,
           'expires_at', v_c.expires_at,
           'content', v_c.content,
           'sent_at', v_c.sent_at,
           'signed_at', v_c.signed_at,
           'updated_at', v_c.updated_at,
           -- The PDF's paper (US Letter when imperial), as bw_rider_view (209) derives the units.
           'stage_units', CASE
             WHEN b.settings ->> 'stage_units' IN ('metric', 'imperial') THEN b.settings ->> 'stage_units'
             WHEN nullif(btrim(coalesce(b.pricing_settings ->> 'country', '')), '') IS NOT NULL
               THEN CASE WHEN upper(btrim(b.pricing_settings ->> 'country')) = 'US' THEN 'imperial' ELSE 'metric' END
             WHEN upper(btrim(coalesce(b.pricing_currency, ''))) = 'USD' THEN 'imperial'
             ELSE 'metric'
           END
         )
    INTO v
    FROM public.bands b
   WHERE b.id = v_c.band_id;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_contract_view(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_contract_view(text, boolean) TO anon, authenticated;

COMMIT;
