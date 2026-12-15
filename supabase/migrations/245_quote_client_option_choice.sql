-- ====================================================================
-- 245: the client chooses an option, and that is the acceptance
--      (point 8, owner's decision "choice = acceptance", 12-15)
--
-- A quote can offer packages side by side (the wizard's options, kept in
-- quotes.options). Until now the client's page listed them read-only and
-- "I accept" accepted the quote's main content, whatever the client wanted.
-- Now, when the summary on the link carries choosable options (the app's
-- snapshot: every option has an "id" and a "choice" with its own rows,
-- totals, tax and deposit, built in the client's language), the client
-- picks one card and accepts it in the same step:
--
--   bw_quote_link_respond(token, 'accept', name, NULL, version, option id)
--
-- 1. A six-argument respond with p_option, next to 187's five-argument one,
--    which stays (same signature and grants: anon, authenticated) as a thin
--    wrapper that calls the new one with no option: pages already open or
--    cached keep working before and after the web deploy. No parameter of
--    the new one has a default, so a call with five (or fewer) named
--    arguments only matches the five-argument version, and a call with
--    p_option only the six-argument one: no ambiguous overload.
-- 2. On a summary with choosable options, an accept needs one of them
--    (SQLSTATE BWQ02, nothing written; the page asks the client to choose).
--    A summary without them (older builds, a single offer) is accepted as
--    before; p_option is then ignored. Decline and messages do not change.
-- 3. The acceptance is the chosen option. In the same transaction:
--    - the link gets a new, final version (version + 1, in
--      quote_link_versions too): the summary without the other options,
--      with the chosen option's rows, totals, tax, deposit and lineup, and
--      "chosenOption" (id, label, how many were offered). That version is
--      the accepted one (accepted_version, accepted_snapshot); the PDF of
--      the multi-option version is not the accepted PDF (accepted_pdf_url
--      stays empty, the band makes the final one from the app). version_at
--      is kept: the page does not show the acceptance as an "update";
--    - the quote takes the option as its main content: the subtotal becomes
--      the option's all-in fee (the lineup fee moves by the difference, so
--      183's totals trigger computes discount, tax, total and deposit with
--      the app's math from the stored parts), the option's discount, tax
--      rate and deposit percentage; quotes.presentation gets
--      acceptedOptionId and stops offering the options (no new column: the
--      members' privacy rule is unchanged, nothing new is readable);
--    - the admins are told "<client> chose <option> · <total> — accepted"
--      (bw_quote_notify, type quote_accepted);
--    - the client is emailed the final quote (bw_dispatch_email
--      'quote_final' -> send-email, after commit through pg_net). Without
--      the dispatcher (a local database) nothing is sent and nothing fails.
--
-- Additive: one helper, a new six-argument respond from 187's body (its
-- checks, lock order and replies unchanged: the link is written before the
-- quote, and bw_quote_notify sends 'quote_accepted' with source quote_link,
-- which 246's trigger relies on), 187's respond kept as its wrapper. Nothing
-- is dropped, no grant changes. Runs after 187 only; safe
-- to run more than once.
-- ====================================================================

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'quote_links' AND column_name = 'event_removed_at') THEN
    RAISE EXCEPTION '245 needs 187 (quote page lock) first';
  END IF;
END $$;

-- --------------------------------------------------------------------
-- 1. Choosable options on a summary
-- --------------------------------------------------------------------

-- More than one option, each with an id and the content it would accept.
CREATE OR REPLACE FUNCTION public.bw_quote_snapshot_choosable(p jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_typeof(p -> 'options') = 'array'
     AND jsonb_array_length(p -> 'options') > 1
     AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(p -> 'options') o
        WHERE jsonb_typeof(o) <> 'object'
           OR nullif(btrim(coalesce(o ->> 'id', '')), '') IS NULL
           OR jsonb_typeof(o -> 'choice') IS DISTINCT FROM 'object');
$$;
REVOKE ALL ON FUNCTION public.bw_quote_snapshot_choosable(jsonb) FROM PUBLIC, anon, authenticated;

-- --------------------------------------------------------------------
-- 2. Accept / decline, with the option chosen (187's respond + p_option)
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_quote_link_respond(
  p_token text,
  p_action text,
  p_name text,
  p_reason text,
  p_version int,
  p_option text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link public.quote_links;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_name text := nullif(left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 120), '');
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 1000), '');
  v_option text := nullif(left(btrim(coalesce(p_option, '')), 80), '');
  v_view jsonb;
  v_title text;
  v_client text;
  v_gone boolean;
  v_opt jsonb;
  v_final jsonb;
  v_total_label text;
  v_qopt jsonb;
  v_gross numeric;
BEGIN
  IF v_action NOT IN ('accept', 'decline') THEN
    RAISE EXCEPTION 'Action must be accept or decline' USING ERRCODE = '22023';
  END IF;
  -- 183: an acceptance is given on one version, the one the client saw.
  IF v_action = 'accept' AND p_version IS NULL THEN
    RAISE EXCEPTION 'The version shown is needed to accept' USING ERRCODE = '22023';
  END IF;
  -- 187: the link row locked, then the checks: a revoke or a new link
  -- that commits while this waits is seen here, and nothing is written.
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  -- 183: the quote first, then the link (the order of a save of the quote: no deadlock).
  PERFORM public.bw_quote_lock_for_token(p_token);
  SELECT * INTO v_link FROM public.quote_links l WHERE l.token = p_token FOR UPDATE;
  IF v_link.id IS NULL OR v_link.revoked_at IS NOT NULL OR v_link.snapshot IS NULL THEN RETURN NULL; END IF;
  v_view := public.bw_quote_link_view(p_token);
  IF v_view IS NULL THEN RETURN NULL; END IF;
  IF v_link.status = 'accepted' THEN RETURN v_view; END IF;
  -- The same decline again (a second tap, a reload) records and tells nothing.
  IF v_action = 'decline' AND v_link.status = 'declined'
     AND coalesce(v_link.decline_reason, '') = coalesce(v_reason, '') THEN
    RETURN v_view;
  END IF;
  IF p_version IS NOT NULL AND p_version <> v_link.version THEN
    RETURN v_view || jsonb_build_object('stale', true);
  END IF;
  v_title := v_link.snapshot ->> 'title';
  SELECT q.client_name INTO v_client FROM public.quotes q WHERE q.id = v_link.quote_id;

  IF v_action = 'accept' THEN
    -- 187 round 12: the event row locked (quote -> link -> event), then the
    -- check in a statement of its own (see 187 for the whole reasoning).
    PERFORM 1 FROM public.events e
      WHERE e.id = public.bw_quote_gig_id(v_link.quote_id)
        FOR NO KEY UPDATE;
    SELECT public.bw_quote_date_unavailable(v_link.quote_id, v_link.event_removed_at, v_link.version_at) INTO v_gone;
    IF v_gone THEN
      RAISE EXCEPTION 'This date is no longer available' USING ERRCODE = 'BWQ01';
    END IF;
    IF v_name IS NULL OR length(v_name) < 2 THEN
      RAISE EXCEPTION 'Type your name to accept' USING ERRCODE = '22023';
    END IF;
    IF (v_view ->> 'expired')::boolean THEN RETURN v_view; END IF;

    -- 245: options to choose from: the acceptance is one of them.
    IF public.bw_quote_snapshot_choosable(v_link.snapshot) THEN
      SELECT o INTO v_opt
        FROM jsonb_array_elements(v_link.snapshot -> 'options') o
       WHERE o ->> 'id' = v_option
       LIMIT 1;
      IF v_opt IS NULL THEN
        RAISE EXCEPTION 'Choose one of the options to accept' USING ERRCODE = 'BWQ02';
      END IF;
    END IF;

    IF v_opt IS NULL THEN
      -- One offer: accepted as before (187).
      UPDATE public.quote_links l
         SET status = 'accepted', responded_at = now(), accepted_name = v_name,
             accepted_version = l.version, accepted_snapshot = l.snapshot,
             accepted_pdf_url = CASE WHEN l.pdf_version = l.version THEN l.pdf_url END,
             decline_reason = NULL, updated_at = now()
       WHERE l.id = v_link.id;
      INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version)
      VALUES (v_link.quote_id, v_link.band_id, 'accepted', v_name, v_link.version);
      UPDATE public.quotes q
         SET status = 'accepted', accepted_at = now(), responded_at = now(), response_type = 'accepted',
             rejection_reason = NULL, updated_at = now()
       WHERE q.id = v_link.quote_id;
      PERFORM public.bw_quote_notify(v_link.quote_id, 'quote_accepted',
        coalesce(v_client, 'The client') || ' accepted the quote',
        coalesce(v_title, 'Quote') || coalesce(' · ' || (v_link.snapshot ->> 'totalLabel'), ''),
        jsonb_build_object('kind', 'accepted', 'eventTitle', v_title, 'ref', v_link.snapshot ->> 'ref',
                           'accepted_name', v_name, 'total', v_link.snapshot ->> 'totalLabel'));
    ELSE
      -- The final version: the summary with the chosen option as its content.
      v_final := (v_link.snapshot - 'options')
        || coalesce((SELECT jsonb_object_agg(e.k, e.v)
                       FROM jsonb_each(v_opt -> 'choice') AS e(k, v)
                      WHERE e.k IN ('items', 'subtotal', 'discount', 'discountNote', 'net', 'vatLabel', 'vat',
                                    'total', 'totalLabel', 'deposit', 'lineup', 'sets')), '{}'::jsonb)
        || jsonb_build_object(
             'chosenOption', jsonb_build_object('id', v_opt ->> 'id', 'label', v_opt ->> 'label', 'detail', v_opt -> 'detail',
                                                'of', jsonb_array_length(v_link.snapshot -> 'options')),
             'contentKey', coalesce(v_link.snapshot ->> 'contentKey', '') || '/' || (v_opt ->> 'id'));
      v_total_label := coalesce(v_final ->> 'totalLabel', '');
      UPDATE public.quote_links l
         SET status = 'accepted', responded_at = now(), accepted_name = v_name,
             version = l.version + 1, snapshot = v_final,
             accepted_version = l.version + 1, accepted_snapshot = v_final,
             accepted_pdf_url = NULL,
             decline_reason = NULL, updated_at = now()
       WHERE l.id = v_link.id;
      INSERT INTO public.quote_link_versions (quote_id, band_id, version, snapshot, pdf_url)
      VALUES (v_link.quote_id, v_link.band_id, v_link.version + 1, v_final, NULL)
      ON CONFLICT ON CONSTRAINT quote_link_versions_pkey DO UPDATE SET snapshot = EXCLUDED.snapshot, pdf_url = NULL;
      INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version)
      VALUES (v_link.quote_id, v_link.band_id, 'accepted', v_name, v_link.version + 1);

      -- The quote takes the option as its main content (the band's stored
      -- option, not the page's numbers). 183's totals trigger computes the
      -- rest from the stored parts: the lineup fee moves by the difference,
      -- so the subtotal is the option's all-in fee.
      SELECT o INTO v_qopt
        FROM public.quotes q,
             jsonb_array_elements(CASE WHEN jsonb_typeof(q.options) = 'array' THEN q.options ELSE '[]'::jsonb END) o
       WHERE q.id = v_link.quote_id AND o ->> 'id' = v_opt ->> 'id'
       LIMIT 1;
      v_gross := CASE WHEN v_qopt IS NOT NULL THEN round(public.bw_quote_num(v_qopt ->> 'grossFee'), 2) END;
      UPDATE public.quotes q
         SET status = 'accepted', accepted_at = now(), responded_at = now(), response_type = 'accepted',
             rejection_reason = NULL, updated_at = now(),
             base_fee = CASE WHEN v_gross > 0
                             THEN greatest(0, round(coalesce(q.base_fee, 0) + v_gross - coalesce(q.subtotal, 0), 2))
                             ELSE q.base_fee END,
             discount_type = CASE WHEN v_gross > 0
                                  THEN CASE WHEN public.bw_quote_num(v_qopt ->> 'discountPercent') > 0 THEN 'percentage' ELSE 'none' END
                                  ELSE q.discount_type END,
             discount_value = CASE WHEN v_gross > 0
                                   THEN least(100, greatest(0, public.bw_quote_num(v_qopt ->> 'discountPercent')))
                                   ELSE q.discount_value END,
             vat_rate = CASE WHEN v_gross > 0 AND v_qopt ? 'vatRate'
                                  AND NOT coalesce(q.vat_exempt, false) AND NOT coalesce(q.reverse_charge, false)
                             THEN greatest(0, public.bw_quote_num(v_qopt ->> 'vatRate'))
                             ELSE q.vat_rate END,
             deposit_percentage = CASE WHEN v_gross > 0 AND v_qopt ? 'depositPercentage'
                                            AND coalesce(q.deposit_required, true)
                                       THEN least(100, greatest(0, round(public.bw_quote_num(v_qopt ->> 'depositPercentage'))))::int
                                       ELSE q.deposit_percentage END,
             presentation = coalesce(CASE WHEN jsonb_typeof(q.presentation) = 'object' THEN q.presentation END, '{}'::jsonb)
                            || jsonb_build_object('acceptedOptionId', v_opt ->> 'id', 'includeProposalSummary', false)
       WHERE q.id = v_link.quote_id;

      PERFORM public.bw_quote_notify(v_link.quote_id, 'quote_accepted',
        coalesce(v_client, 'The client') || ' chose ' || coalesce(nullif(v_opt ->> 'label', ''), 'an option')
          || coalesce(' · ' || nullif(v_total_label, ''), '') || ' — accepted',
        coalesce(v_title, 'Quote') || coalesce(' · ' || nullif(v_total_label, ''), ''),
        -- 'total' carries the option too: 099 rewrites the title in the
        -- reader's language and keeps the total in the body.
        jsonb_build_object('kind', 'accepted', 'eventTitle', v_title, 'ref', v_final ->> 'ref',
                           'accepted_name', v_name,
                           'total', concat_ws(' · ', nullif(v_opt ->> 'label', ''), nullif(v_total_label, '')),
                           'option', v_opt ->> 'label', 'option_id', v_opt ->> 'id'));
      -- The final quote to the client, once this commits (pg_net sends after commit).
      IF to_regprocedure('public.bw_dispatch_email(text,jsonb)') IS NOT NULL THEN
        PERFORM public.bw_dispatch_email('quote_final',
          jsonb_build_object('linkId', v_link.id, 'version', v_link.version + 1));
      END IF;
    END IF;
  ELSE
    UPDATE public.quote_links l
       SET status = 'declined', responded_at = now(), decline_reason = v_reason, updated_at = now()
     WHERE l.id = v_link.id;
    INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version)
    VALUES (v_link.quote_id, v_link.band_id, 'declined', v_reason, v_link.version);
    UPDATE public.quotes q
       SET status = 'declined', responded_at = now(), response_type = 'declined',
           rejection_reason = v_reason, updated_at = now()
     WHERE q.id = v_link.quote_id;
    PERFORM public.bw_quote_notify(v_link.quote_id, 'quote_declined',
      coalesce(v_client, 'The client') || ' declined the quote',
      coalesce(v_title, 'Quote') || coalesce(' · "' || left(v_reason, 140) || '"', ''),
      jsonb_build_object('kind', 'declined', 'eventTitle', v_title, 'ref', v_link.snapshot ->> 'ref',
                         'reason', left(v_reason, 140)));
  END IF;
  RETURN public.bw_quote_link_view(p_token);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_link_respond(text, text, text, text, int, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_quote_link_respond(text, text, text, text, int, text) TO anon, authenticated;

-- 187's five-argument respond, kept: the same call with no option chosen.
CREATE OR REPLACE FUNCTION public.bw_quote_link_respond(
  p_token text,
  p_action text,
  p_name text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_version int DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.bw_quote_link_respond(p_token => p_token, p_action => p_action, p_name => p_name,
                                      p_reason => p_reason, p_version => p_version, p_option => NULL::text);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_link_respond(text, text, text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_quote_link_respond(text, text, text, text, int) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
