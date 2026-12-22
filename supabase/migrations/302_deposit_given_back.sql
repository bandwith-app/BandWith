-- ============================================================================
-- 302 · A deposit given back after the gig was cancelled can be marked as not
-- received (follow-up of 12-20 #118).
--
-- Before: money received on a cancelled gig counts in the year it came in,
-- unless it was given back; but bw_quote_deposit_received (183) refused every
-- call on a cancelled gig, so a deposit given back could not be taken off.
-- After: the same function, signature and grants; on a cancelled gig it still
-- refuses to record a deposit, and lets the band's admin take one off. The
-- gig stays cancelled (only a deposit received confirms a gig).
--
-- No data is written, no column or table changes. Safe to run twice.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'bw_quote_deposit_received'
       AND strpos(p.prosrc, 'deposit_received_currency') > 0
  ) THEN
    RAISE EXCEPTION '302 needs 183 (bw_quote_deposit_received with the amount received)';
  END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.bw_quote_deposit_received(
  p_quote_id uuid,
  p_method text DEFAULT NULL,
  p_amount numeric DEFAULT NULL,
  p_received boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_received boolean := coalesce(p_received, true);
  v_method text := lower(btrim(coalesce(p_method, '')));
  -- Round 4: in cents, as the gig and the receipt store it.
  v_amount numeric := round(p_amount, 2);
  v_quote_status text;
  v_gig uuid;
  v_gig_status text;
  v_was boolean;
  v_confirm jsonb;
  v_version int;
  v_currency text;
BEGIN
  IF v_method NOT IN ('transfer', 'cash', 'other') THEN v_method := 'other'; END IF;
  IF v_amount IS NOT NULL AND (v_amount < 0 OR v_amount > 99999999.99) THEN
    RAISE EXCEPTION 'Invalid amount' USING ERRCODE = '22023';
  END IF;
  -- 183: the quote, then the link, then the gig (the order everywhere).
  SELECT lower(coalesce(q.status, '')), upper(nullif(btrim(q.currency), ''))
    INTO v_quote_status, v_currency
    FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  PERFORM 1 FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  IF v_quote_status <> 'accepted'
     AND NOT EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = p_quote_id AND l.status = 'accepted') THEN
    RAISE EXCEPTION 'The quote is not accepted' USING ERRCODE = '22023';
  END IF;

  v_gig := public.bw_quote_gig_id(p_quote_id);
  IF v_gig IS NULL THEN
    IF NOT v_received THEN
      RETURN jsonb_build_object('event_id', NULL, 'received', false, 'confirmed', false, 'needs_gig', false);
    END IF;
    RETURN jsonb_build_object('event_id', NULL, 'received', false, 'confirmed', false, 'needs_gig', true);
  END IF;
  -- 183: the receipt is in the quote's currency (what the client was asked
  -- in); the gig's only when the quote has none (released builds make the
  -- tentative gig without one, and events.currency defaults to EUR).
  SELECT lower(coalesce(e.status, '')), coalesce(e.deposit_paid, false),
         coalesce(v_currency, upper(nullif(btrim(e.currency), '')))
    INTO v_gig_status, v_was, v_currency
    FROM public.events e WHERE e.id = v_gig FOR UPDATE;
  -- 12-20 #118 (302): a deposit given back after the gig was cancelled can be taken off; none is recorded on it.
  IF v_gig_status = 'cancelled' AND v_received THEN
    RAISE EXCEPTION 'The gig is cancelled' USING ERRCODE = '22023';
  END IF;

  UPDATE public.events e
     SET deposit_paid = v_received,
         deposit_amount = CASE WHEN v_received AND v_amount > 0 THEN v_amount ELSE e.deposit_amount END,
         payment_status = CASE
           WHEN lower(coalesce(e.payment_status, '')) = 'paid' THEN e.payment_status
           WHEN v_received THEN 'partial'
           ELSE 'pending' END
   WHERE e.id = v_gig AND e.band_id = v_band;

  -- 183: what the client's receipt says: the amount typed, in the quote's
  -- currency; nothing typed = no amount (not the amount asked).
  UPDATE public.quote_links l
     SET deposit_received_amount = CASE WHEN v_received AND v_amount > 0 THEN v_amount END,
         deposit_received_currency = CASE WHEN v_received AND v_amount > 0 AND v_currency ~ '^[A-Z]{3}$' THEN v_currency END
   WHERE l.quote_id = p_quote_id;

  IF v_received THEN
    v_confirm := public.bw_quote_confirm_gig(p_quote_id);
  END IF;

  IF v_was IS DISTINCT FROM v_received THEN
    SELECT l.version INTO v_version FROM public.quote_links l WHERE l.quote_id = p_quote_id;
    INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id)
    VALUES (p_quote_id, v_band, CASE WHEN v_received THEN 'deposit_received' ELSE 'deposit_reopened' END,
            CASE WHEN v_received THEN v_method END, coalesce(v_version, 1), auth.uid());
  END IF;

  RETURN jsonb_build_object(
    'event_id', v_gig,
    'received', v_received,
    'confirmed', coalesce((v_confirm ->> 'confirmed')::boolean, v_gig_status = 'confirmed'),
    'needs_gig', false
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_deposit_received(uuid, text, numeric, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_deposit_received(uuid, text, numeric, boolean) TO authenticated;

COMMIT;
