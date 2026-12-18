-- ============================================================================
-- 266 · Final audit (12-18) #1: a client could accept a quote's page for
-- another date than the band's.
--
--   · #1  bw_quote_link_respond (264's six-argument body, one check added):
--         an acceptance whose page shows another date, start or end time than
--         the quote answers "stale" and writes nothing. An admin who moved a
--         sent quote from Friday to Saturday saved the quote and its event
--         before the page was published again; a yes given meanwhile (or after
--         that publish failed) was recorded on Friday's page while the band's
--         notice said Saturday. The client reads "The quote was just updated"
--         and accepts the new version. Re-audit #1: and while the quote's
--         gig disagrees with the quote on a date or time the quote sets (a
--         gig moved on its own, or a quote whose gig failed to follow), it is
--         stale too: the app asks the admin to make them match first.
--
-- Function body only: same signature, grants and every line of 264's body
-- (its markers stay true). No table, policy, grant or row changed. On
-- 12-18 the one open page with a date (a test band's) matched its quote; the
-- other (a test band's, earlier build, no date) is behind already under 264.
--
-- Hard order: 264 before this one (the guard raises without its body);
-- applied after it, 264's file would put the old body back
-- (redefined_functions.sql shows it).
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'bw_quote_link_respond'
                      AND strpos(pg_get_functiondef(p.oid), 'Codex r10 #3') > 0)
     OR to_regclass('public.quotes') IS NULL THEN
    RAISE EXCEPTION '266 needs 264 first';
  END IF;
END $$;

-- 1. Final audit #1 ----------------------------------------------------------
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
-- 261: the six-argument respond checks the stored option.
-- 264: a choosable option needs its price, and the quote's tax and deposit as they are now.
-- 266: the page's date and times must still be the quote's.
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

    -- 266 (final audit #1): the page's date and times must still be the
    -- quote's. A quote moved to another day or time is saved before its event
    -- and its page; while the new version is not out (or failed to go out),
    -- the old page is behind: "stale", nothing written, as for its money.
    -- A page with no date for a dated quote (earlier builds) is behind too.
    -- Re-audit #1 (round 3): and the quote's gig, once it has one, must
    -- not disagree with it. A gig moved on its own in Event Detail, or a
    -- quote moved whose gig failed to follow, leaves two dates: the band
    -- doesn't know which one the client is accepting, so it is "stale" until
    -- the admin makes them match (saving the quote moves its gig) and the
    -- page is published again. Only what the quote has counts: a quote with
    -- no start time got a gig at 8 PM by default, and a gig with no end or
    -- date says nothing.
    IF EXISTS (
         SELECT 1
           FROM public.quotes q
           LEFT JOIN public.events e ON e.id = public.bw_quote_gig_id(q.id)
          WHERE q.id = v_link.quote_id
            AND (nullif(btrim(v_link.snapshot ->> 'date'), '') IS DISTINCT FROM to_char(q.event_date, 'YYYY-MM-DD')
              OR left(nullif(btrim(v_link.snapshot ->> 'start'), ''), 5) IS DISTINCT FROM to_char(q.event_time_start, 'HH24:MI')
              OR left(nullif(btrim(v_link.snapshot ->> 'end'), ''), 5) IS DISTINCT FROM to_char(q.event_time_end, 'HH24:MI')
              OR (q.event_date IS NOT NULL AND coalesce(e.event_date, e.date) <> q.event_date)
              OR (q.event_time_start IS NOT NULL
                  AND to_char(coalesce(e.start_time, e."time"), 'HH24:MI') <> to_char(q.event_time_start, 'HH24:MI'))
              OR (q.event_time_end IS NOT NULL AND to_char(e.end_time, 'HH24:MI') <> to_char(q.event_time_end, 'HH24:MI')))) THEN
      RETURN v_view || jsonb_build_object('stale', true);
    END IF;

    -- 245: options to choose from: the acceptance is one of them.
    IF public.bw_quote_snapshot_choosable(v_link.snapshot) THEN
      SELECT o INTO v_opt
        FROM jsonb_array_elements(v_link.snapshot -> 'options') o
       WHERE o ->> 'id' = v_option
       LIMIT 1;
      IF v_opt IS NULL THEN
        RAISE EXCEPTION 'Choose one of the options to accept' USING ERRCODE = 'BWQ02';
      END IF;
      -- 261: the stored option (Codex audit 12-17 02 #3, #7). Gone from the
      -- quote: no option to accept.
      SELECT o INTO v_qopt
        FROM public.quotes q,
             jsonb_array_elements(CASE WHEN jsonb_typeof(q.options) = 'array' THEN q.options ELSE '[]'::jsonb END) o
       WHERE q.id = v_link.quote_id AND o ->> 'id' = v_opt ->> 'id'
       LIMIT 1;
      IF v_qopt IS NULL THEN
        RAISE EXCEPTION 'Choose one of the options to accept' USING ERRCODE = 'BWQ02';
      END IF;
      -- #3: the page's option was made from other numbers than the stored
      -- one (the band saved, the page's new version is not in yet): the
      -- client accepts only the price they see, so the page is behind.
      -- A page published before 261 carries no 'src' and is accepted as before.
      -- Loop r3 #3: a page whose choice carries no 'src' (published before 261)
      -- can't show which rates it was priced at: behind, as above (the live
      -- database had none open with choices on 12-17).
      IF jsonb_typeof(v_opt -> 'src') IS DISTINCT FROM 'object' OR (
           round(public.bw_quote_num(v_opt #>> '{src,grossFee}'), 2) <> round(public.bw_quote_num(v_qopt ->> 'grossFee'), 2)
        -- loop r3 #2: at the precision the quote keeps (an option saved before the app rounded its rates).
        OR round(public.bw_quote_num(v_opt #>> '{src,discountPercent}'), 2) <> round(public.bw_quote_num(v_qopt ->> 'discountPercent'), 2)
        OR round(public.bw_quote_num(v_opt #>> '{src,vatRate}'), 3) <> round(public.bw_quote_num(v_qopt ->> 'vatRate'), 3)
        OR round(public.bw_quote_num(v_opt #>> '{src,depositPercentage}'), 2) <> round(public.bw_quote_num(v_qopt ->> 'depositPercentage'), 2)) THEN
        RETURN v_view || jsonb_build_object('stale', true);
      END IF;
      -- 264 (Codex delta 12-17 B2): the option was priced with the tax and
      -- deposit of an earlier moment (VAT exempt / reverse charge / no deposit
      -- turned on after it). 183's totals trigger follows the quote's switches,
      -- so the band would record other terms than the page shows: the page is
      -- behind, as above. Checked on the stored option and on the page's choice.
      IF EXISTS (
           SELECT 1 FROM public.quotes q
            WHERE q.id = v_link.quote_id
              AND (((coalesce(q.vat_exempt, false) OR coalesce(q.reverse_charge, false))
                    AND (public.bw_quote_num(v_qopt ->> 'vatRate') > 0
                         OR public.bw_quote_num(v_opt #>> '{choice,vat}') > 0))
                OR (NOT coalesce(q.deposit_required, true)
                    AND (public.bw_quote_num(v_qopt ->> 'depositPercentage') > 0
                         OR public.bw_quote_num(v_opt #>> '{choice,deposit,amount}') > 0))
                -- Run-4 #2: the acceptance takes the option's rates as the
                -- quote's (below). An option priced at another tax or deposit
                -- rate than the quote's own (an older proposal shared as it
                -- was) would drop the band's deposit or tax: behind as well.
                OR (coalesce(q.deposit_required, true) AND q.deposit_percentage IS NOT NULL AND v_qopt ? 'depositPercentage'
                    AND round(public.bw_quote_num(v_qopt ->> 'depositPercentage'), 2) <> round(q.deposit_percentage, 2))
                OR (NOT coalesce(q.vat_exempt, false) AND NOT coalesce(q.reverse_charge, false)
                    AND q.vat_rate IS NOT NULL AND v_qopt ? 'vatRate'
                    AND round(public.bw_quote_num(v_qopt ->> 'vatRate'), 3) <> round(q.vat_rate, 3)))) THEN
        RETURN v_view || jsonb_build_object('stale', true);
      END IF;
      -- #7: every option includes the quote's extras (travel, production,
      -- added items). A fee below them has no total to accept it at (the
      -- lineup fee would go below zero), so it can't be chosen.
      -- 264 (Codex delta 12-17 B1): and an option with no price (0, or none)
      -- has nothing to accept: the client's record would say 0 while the
      -- quote kept its own total. Refused before anything is written.
      v_gross := round(public.bw_quote_num(v_qopt ->> 'grossFee'), 2);
      IF v_gross <= 0 OR EXISTS (
           SELECT 1 FROM public.quotes q
            WHERE q.id = v_link.quote_id
              AND v_gross < round(coalesce(q.subtotal, 0) - coalesce(q.base_fee, 0), 2)) THEN
        RAISE EXCEPTION 'Choose one of the options to accept' USING ERRCODE = 'BWQ02';
      END IF;
    END IF;

    IF v_opt IS NULL THEN
      -- Run-4 #1: a page listing options without choices (published before
      -- 245) is accepted as one offer. Its total, deposit and currency must
      -- still be the quote's (VAT exempt or no deposit saved since, the new
      -- version not in yet): otherwise the page is behind, nothing written.
      -- (The live one, a draft, matched its quote on 12-17.)
      -- Codex r9 #2: every acceptance without a choice (one offer too): the
      -- page must still be the quote (a revised quote saved while its new
      -- version was not out yet). Codex r10 #2: a page with no numeric total
      -- can't be compared, so it is behind too and goes out again before a yes
      -- (on 12-18 one open link, a test band's, had none).
      IF nullif(trim(v_link.snapshot ->> 'total'), '') IS NULL OR EXISTS (
           SELECT 1 FROM public.quotes q
            WHERE q.id = v_link.quote_id
              AND (round(coalesce(q.total, 0), 2) <> round(coalesce(public.bw_quote_num(v_link.snapshot ->> 'total'), 0), 2)
                OR CASE WHEN NOT coalesce(q.deposit_required, true) THEN 0 ELSE round(coalesce(q.deposit_amount, 0), 2) END
                   <> round(coalesce(public.bw_quote_num(v_link.snapshot #>> '{deposit,amount}'), 0), 2)
                OR (nullif(trim(v_link.snapshot ->> 'currency'), '') IS NOT NULL
                    AND upper(coalesce(nullif(trim(q.currency), ''), 'EUR')) <> upper(trim(v_link.snapshot ->> 'currency')))
                -- Codex r7 #1: the whole breakdown, as for a chosen option
                -- (the same total can hide another net and tax).
                OR (v_link.snapshot ? 'subtotal' AND round(coalesce(q.subtotal, 0), 2) <> round(public.bw_quote_num(v_link.snapshot ->> 'subtotal'), 2))
                OR (v_link.snapshot ? 'discount' AND round(coalesce(q.discount_amount, 0), 2) <> round(public.bw_quote_num(v_link.snapshot ->> 'discount'), 2))
                OR (v_link.snapshot ? 'net' AND round(coalesce(q.net_amount, 0), 2) <> round(public.bw_quote_num(v_link.snapshot ->> 'net'), 2))
                OR (v_link.snapshot ? 'vat' AND round(coalesce(q.vat_amount, 0), 2) <> round(public.bw_quote_num(v_link.snapshot ->> 'vat'), 2))
                OR (coalesce(q.deposit_required, true) AND nullif(v_link.snapshot #>> '{deposit,percent}', '') IS NOT NULL
                    AND round(coalesce(q.deposit_percentage, 0), 2) <> round(public.bw_quote_num(v_link.snapshot #>> '{deposit,percent}'), 2))
                -- Codex r8 #6, r9 #4: and the effective tax rate (8.88% and 8.875%
                -- can give the same tax; 0.01% and 0.012% both $0.00), when the
                -- page carries it (the app does since r9). A page with options
                -- made before 245 carries none: with a positive rate it goes
                -- out again before a yes.
                -- (bw_quote_num reads a missing value as 0: the key is checked.)
                OR (nullif(trim(v_link.snapshot ->> 'vatRate'), '') IS NOT NULL
                    AND CASE WHEN coalesce(q.vat_exempt, false) OR coalesce(q.reverse_charge, false) THEN 0
                             ELSE round(coalesce(q.vat_rate, 0), 3) END
                        <> round(public.bw_quote_num(v_link.snapshot ->> 'vatRate'), 3))
                -- Codex r10 #3: any page (one offer too) with no rate, against a
                -- positive one.
                OR (nullif(trim(v_link.snapshot ->> 'vatRate'), '') IS NULL
                    AND NOT coalesce(q.vat_exempt, false) AND NOT coalesce(q.reverse_charge, false)
                    AND coalesce(q.vat_rate, 0) > 0))) THEN
        RETURN v_view || jsonb_build_object('stale', true);
      END IF;
      -- Codex r8 #5: any acceptance without a choice (an accepted quote
      -- shared again as one offer included): refused on a date already booked
      -- (confirmed or played) whose recorded fee or currency is not the
      -- page's.
      IF EXISTS (
           SELECT 1 FROM public.events e, public.quotes q
            WHERE e.id = public.bw_quote_gig_id(v_link.quote_id) AND q.id = v_link.quote_id
              AND lower(coalesce(e.status, '')) IN ('confirmed', 'completed')
              AND ((e.fee IS NOT NULL AND public.bw_quote_num(v_link.snapshot ->> 'total') IS NOT NULL
                    AND round(e.fee, 2) <> round(public.bw_quote_num(v_link.snapshot ->> 'total'), 2))
                OR (nullif(trim(e.currency), '') IS NOT NULL
                    AND upper(trim(e.currency)) <> upper(coalesce(nullif(trim(v_link.snapshot ->> 'currency'), ''),
                                                                   nullif(trim(q.currency), ''), 'EUR'))))) THEN
        RAISE EXCEPTION 'This date is already booked at other terms' USING ERRCODE = 'BWQ01';
      END IF;
      -- Codex r7 #2: nor against a date already booked (confirmed or played)
      -- at another fee or currency, as for a chosen option (r4 #1); Codex r9
      -- #2: for every acceptance without a choice (a booked date with no fee
      -- or currency refuses too, as for a choice).
      IF EXISTS (
           SELECT 1 FROM public.events e, public.quotes q
            WHERE e.id = public.bw_quote_gig_id(v_link.quote_id) AND q.id = v_link.quote_id
              AND lower(coalesce(e.status, '')) IN ('confirmed', 'completed')
              AND (e.fee IS NULL OR round(e.fee, 2) <> round(coalesce(q.total, 0), 2)
                OR nullif(trim(e.currency), '') IS NULL
                OR upper(trim(e.currency)) <> upper(coalesce(nullif(trim(q.currency), ''), 'EUR')))) THEN
        RAISE EXCEPTION 'This date is already booked at other terms' USING ERRCODE = 'BWQ01';
      END IF;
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
      -- 264 rev 2: the writes of an acceptance in a block of their own, so a
      -- page behind the quote (below) leaves nothing written.
      BEGIN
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
                                       THEN least(100, greatest(0, round(public.bw_quote_num(v_qopt ->> 'depositPercentage'), 2)))
                                       ELSE q.deposit_percentage END,
             presentation = coalesce(CASE WHEN jsonb_typeof(q.presentation) = 'object' THEN q.presentation END, '{}'::jsonb)
                            || jsonb_build_object('acceptedOptionId', v_opt ->> 'id', 'includeProposalSummary', false)
       WHERE q.id = v_link.quote_id;
      -- 264 rev 2 (Codex #1, #2; r3 #1): the band records what the client
      -- accepts, to the cent: every figure 183's trigger just computed (the
      -- subtotal, discount, net, tax, total and deposit) against the page's
      -- choice, in the page's currency. A page published before 261 (no 'src')
      -- or made from other numbers is behind: "stale", the block's writes roll back.
      IF EXISTS (
           SELECT 1 FROM public.quotes q
            WHERE q.id = v_link.quote_id
              AND (round(coalesce(q.total, 0), 2) <> round(public.bw_quote_num(v_final ->> 'total'), 2)
                OR CASE WHEN NOT coalesce(q.deposit_required, true) THEN 0 ELSE round(coalesce(q.deposit_amount, 0), 2) END
                   <> round(coalesce(public.bw_quote_num(v_final #>> '{deposit,amount}'), 0), 2)
                OR (v_final ? 'subtotal' AND round(coalesce(q.subtotal, 0), 2) <> round(public.bw_quote_num(v_final ->> 'subtotal'), 2))
                OR (v_final ? 'discount' AND round(coalesce(q.discount_amount, 0), 2) <> round(public.bw_quote_num(v_final ->> 'discount'), 2))
                OR (v_final ? 'net' AND round(coalesce(q.net_amount, 0), 2) <> round(public.bw_quote_num(v_final ->> 'net'), 2))
                OR (v_final ? 'vat' AND round(coalesce(q.vat_amount, 0), 2) <> round(public.bw_quote_num(v_final ->> 'vat'), 2))
                -- r4 #5: the deposit's rate too (30% and 30.01% can round to one amount).
                OR (coalesce(q.deposit_required, true) AND nullif(v_final #>> '{deposit,percent}', '') IS NOT NULL
                    AND round(coalesce(q.deposit_percentage, 0), 2) <> round(public.bw_quote_num(v_final #>> '{deposit,percent}'), 2))
                OR (nullif(trim(v_final ->> 'currency'), '') IS NOT NULL
                    AND upper(coalesce(nullif(trim(q.currency), ''), 'EUR')) <> upper(trim(v_final ->> 'currency'))))) THEN
        RAISE EXCEPTION 'The client''s page is behind the quote' USING ERRCODE = 'BWQ09';
      END IF;
      -- r4 #1: the date is already a gig (confirmed or played) at another fee
      -- or currency (confirmed while the choice was still open: a draft link
      -- sent later, a new link after the old one was turned off). The choice
      -- can't change a booked gig's price: refused, nothing kept, and the
      -- client's page says the date is no longer available (BWQ01).
      IF EXISTS (
           SELECT 1 FROM public.events e, public.quotes q
            WHERE e.id = public.bw_quote_gig_id(v_link.quote_id) AND q.id = v_link.quote_id
              AND lower(coalesce(e.status, '')) IN ('confirmed', 'completed')
              -- loop r3 #4: a booked gig with no fee or currency can't show it matches either.
              AND (e.fee IS NULL OR round(e.fee, 2) <> round(coalesce(q.total, 0), 2)
                OR nullif(trim(e.currency), '') IS NULL
                OR upper(trim(e.currency)) <> upper(coalesce(nullif(trim(q.currency), ''), 'EUR')))) THEN
        RAISE EXCEPTION 'This date is already booked at other terms' USING ERRCODE = 'BWQ01';
      END IF;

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
      EXCEPTION WHEN SQLSTATE 'BWQ09' THEN
        RETURN v_view || jsonb_build_object('stale', true);
      END;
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
  -- 261: the six-argument respond checks the stored option.
  -- 264: a choosable option needs its price, and the quote's tax and deposit as they are now.
  -- 266: the page's date and times must still be the quote's.
  RETURN public.bw_quote_link_respond(p_token => p_token, p_action => p_action, p_name => p_name,
                                      p_reason => p_reason, p_version => p_version, p_option => NULL::text);
END;
$$;
-- end of 1.

NOTIFY pgrst, 'reload schema';

COMMIT;
