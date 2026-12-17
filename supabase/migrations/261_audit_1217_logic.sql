-- ============================================================================
-- 261 · Codex audit 12-17: five logic fixes, server-side, and one guard (owner 12-17: "Ok a
-- tutte e 3": logic-only DB fixes for confirmed audit bugs, no change to
-- data, grants, tables or columns).
--
--   · 02 #2  bw_quote_confirm_gig (168): the gig is confirmed at the accepted
--            quote's price and currency (an option the client chose changed
--            the quote's total; the date on hold kept the old fee).
--   · 02 #5  bw_close_unconfirmed_payout (221): a payout the musician flagged
--            as not arrived (254) can't be closed as paid ('BW223').
--   · 02 #3  bw_quote_link_respond (245): the option the client accepts must
--            be the stored one. The page's option carries the numbers it was
--            made from ('src', quoteLinks.ts); other numbers stored = the page
--            is behind ('stale', as a version mismatch).
--   · 02 #7  bw_quote_link_respond (245): an option whose fee is below the
--            quote's extras can't be accepted ('BWQ02'), instead of flooring
--            the lineup fee at 0 (two different accepted totals).
--   · 01 #12 bw_band_free_slots (248): a day a member marked busy is busy from
--            its midnight, so the night before's late window counts them.
--
-- 1–4 are function bodies only: CREATE OR REPLACE with the same signatures,
-- which keeps each function's owner and grants as they are (no REVOKE / GRANT
-- on them). Hard order: 168, 221, 245, 248 (and 254's payout_notes) before
-- this one: the guard below raises without them.
--
--   · 5 (hub 12-17, found by fix-comms) a band event is in its band's
--            currency. events.currency defaults to EUR and the app named a
--            currency only for a quote's gig, so every other event of a USD
--            band was stored as EUR: its fee notices (195's translator), the
--            fee offered to a deputy and the money exports read "€". New: one
--            trigger function and its BEFORE INSERT trigger on events. From
--            now on only: no existing row is changed, no column, no default.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.bw_quote_confirm_gig(uuid)') IS NULL
     OR to_regprocedure('public.bw_close_unconfirmed_payout(uuid,uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)') IS NULL
     OR to_regclass('public.payout_notes') IS NULL
     OR to_regclass('public.member_busy_days') IS NULL THEN
    RAISE EXCEPTION '261 needs 168, 221, 245, 248 and 254 first';
  END IF;
END $$;

-- 1. 02 #2 ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_quote_confirm_gig(p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_gig uuid := public.bw_quote_gig_id(p_quote_id);
  v_status text;
BEGIN
  IF v_gig IS NULL THEN
    RETURN jsonb_build_object('event_id', NULL, 'confirmed', false);
  END IF;
  -- 261 (Codex audit 12-17 02 #2): the gig is confirmed at the accepted
  -- quote's price. An option the client chose changes the quote's total
  -- server-side (245), and the date on hold still had the old one. Only the
  -- quote's own gig, only on its way from tentative; lineup fees untouched.
  UPDATE public.events e
     SET status = 'confirmed',
         fee = CASE WHEN q.total IS NOT NULL AND lower(coalesce(q.status, '')) = 'accepted' THEN q.total ELSE e.fee END,
         currency = CASE WHEN lower(coalesce(q.status, '')) = 'accepted' AND coalesce(q.currency, '') ~ '^[A-Za-z]{3}$'
                         THEN upper(q.currency) ELSE e.currency END
    FROM public.quotes q
   WHERE q.id = p_quote_id
     AND e.id = v_gig AND e.band_id = v_band AND lower(coalesce(e.status, '')) = 'tentative';
  SELECT lower(coalesce(e.status, '')) INTO v_status FROM public.events e WHERE e.id = v_gig;
  RETURN jsonb_build_object('event_id', v_gig, 'confirmed', v_status = 'confirmed');
END;
$$;

-- 2. 02 #5 ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_close_unconfirmed_payout(p_event_id uuid, p_user_id uuid)
RETURNS TABLE (event_id uuid, user_id uuid, received_at timestamptz, by_member boolean, by_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  c_after CONSTANT interval := interval '30 days';
  v_me uuid := auth.uid();
  v_fee numeric;
  v_sent timestamptz;
BEGIN
  IF v_me IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can close a payout' USING ERRCODE = '42501';
  END IF;
  SELECT em.fee, em.paid_at INTO v_fee, v_sent
    FROM event_members em
   WHERE em.event_id = p_event_id AND em.user_id = p_user_id AND em.paid_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No payout sent to close on this event' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = p_event_id AND r.user_id = p_user_id) THEN
    -- 261 (Codex audit 12-17 02 #5): the musician said this payout has not
    -- arrived (254's flag). It stays open until a new payout or their "Received".
    IF EXISTS (SELECT 1 FROM payout_notes n
                WHERE n.event_id = p_event_id AND n.user_id = p_user_id AND n.flagged_at IS NOT NULL) THEN
      RAISE EXCEPTION 'The musician says this payout has not arrived' USING ERRCODE = 'BW223';
    END IF;
    IF v_sent > now() - c_after THEN
      RAISE EXCEPTION 'A payout can be closed 30 days after it was sent' USING ERRCODE = 'BW222';
    END IF;
    INSERT INTO payout_receipts (event_id, user_id, received_at, confirmed_by, amount)
    VALUES (p_event_id, p_user_id, now(), v_me, v_fee)
    ON CONFLICT ON CONSTRAINT payout_receipts_pkey DO NOTHING;
  END IF;
  RETURN QUERY
    SELECT r.event_id, r.user_id, r.received_at,
           r.confirmed_by IS NOT NULL AND r.confirmed_by = r.user_id,
           r.confirmed_by IS NOT NULL AND r.confirmed_by <> r.user_id
      FROM payout_receipts r
     WHERE r.event_id = p_event_id AND r.user_id = p_user_id;
END;
$$;


-- 3. 02 #3, #7 --------------------------------------------------------------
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
      IF jsonb_typeof(v_opt -> 'src') = 'object' AND (
           round(public.bw_quote_num(v_opt #>> '{src,grossFee}'), 2) <> round(public.bw_quote_num(v_qopt ->> 'grossFee'), 2)
        OR public.bw_quote_num(v_opt #>> '{src,discountPercent}') <> public.bw_quote_num(v_qopt ->> 'discountPercent')
        OR public.bw_quote_num(v_opt #>> '{src,vatRate}') <> public.bw_quote_num(v_qopt ->> 'vatRate')
        OR public.bw_quote_num(v_opt #>> '{src,depositPercentage}') <> public.bw_quote_num(v_qopt ->> 'depositPercentage')) THEN
        RETURN v_view || jsonb_build_object('stale', true);
      END IF;
      -- #7: every option includes the quote's extras (travel, production,
      -- added items). A fee below them has no total to accept it at (the
      -- lineup fee would go below zero), so it can't be chosen.
      v_gross := round(public.bw_quote_num(v_qopt ->> 'grossFee'), 2);
      IF v_gross > 0 AND EXISTS (
           SELECT 1 FROM public.quotes q
            WHERE q.id = v_link.quote_id
              AND v_gross < round(coalesce(q.subtotal, 0) - coalesce(q.base_fee, 0), 2)) THEN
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
  RETURN public.bw_quote_link_respond(p_token => p_token, p_action => p_action, p_name => p_name,
                                      p_reason => p_reason, p_version => p_version, p_option => NULL::text);
END;
$$;

-- 4. 01 #12 -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_band_free_slots(
  p_band_id uuid,
  p_from date,
  p_to date,
  p_start time DEFAULT NULL,
  p_end time DEFAULT NULL,
  p_slot_minutes integer DEFAULT NULL,
  p_exclude_event uuid DEFAULT NULL
)
RETURNS TABLE (
  day date,
  slot_start time,
  free_count integer,
  total_count integer
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH allowed AS (
    SELECT auth.uid() IS NOT NULL
       AND public.bw_is_band_member(p_band_id, auth.uid())
       AND p_from IS NOT NULL AND p_to IS NOT NULL
       AND p_to >= p_from
       AND p_to - p_from <= 62 AS ok
  ),
  members AS (
    SELECT DISTINCT bm.user_id
    FROM band_members bm, allowed a
    WHERE a.ok
      AND bm.band_id = p_band_id
      AND bm.user_id IS NOT NULL
      AND coalesce(bm.is_active, true)
      AND bm.left_at IS NULL
  ),
  days AS (
    SELECT d::date AS day
    FROM allowed a, generate_series(p_from, p_to, interval '1 day') d
    WHERE a.ok
  ),
  win AS (
    SELECT
      (extract(epoch FROM p_start) / 60)::int AS ws,
      CASE
        WHEN p_end IS NULL THEN NULL
        WHEN p_end <= p_start THEN (extract(epoch FROM p_end) / 60)::int + 1440
        ELSE (extract(epoch FROM p_end) / 60)::int
      END AS we
  ),
  slots AS (
    -- One row per day (whole window) or per slot inside the window.
    SELECT d.day,
           CASE WHEN w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15
                THEN s.m ELSE w.ws END AS s_from,
           CASE WHEN w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15
                THEN least(s.m + p_slot_minutes, w.we) ELSE w.we END AS s_to
    FROM days d
    CROSS JOIN win w
    CROSS JOIN LATERAL (
      SELECT generate_series(w.ws, w.we - 1, greatest(coalesce(p_slot_minutes, 0), 15)) AS m
      WHERE w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15
      UNION ALL
      SELECT NULL::int
      WHERE NOT (w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15)
    ) s
  ),
  busy_pairs AS (
    -- On the lineup of a gig or rehearsal (not a quote), or their own
    -- personal event.
    SELECT m.user_id, e.id AS event_id
      FROM members m
      JOIN events e
        ON coalesce(e.event_date, e.date) BETWEEN p_from AND p_to
       AND (p_exclude_event IS NULL OR e.id <> p_exclude_event)
       AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled', 'quote', 'quoted')
       AND NOT (coalesce(e.recurrence_rule -> 'skip_dates', '[]'::jsonb) ? coalesce(to_char(coalesce(e.event_date, e.date), 'YYYY-MM-DD'), ''))
       AND (e.band_id IS NULL OR NOT public.bw_event_is_quote(e.status::text, e.event_type::text, e.quote_id))
       AND (
         EXISTS (
           SELECT 1 FROM event_members em
           WHERE em.event_id = e.id
             AND em.user_id = m.user_id
             AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed')
         )
         OR (e.band_id IS NULL AND e.created_by = m.user_id)
       )
    UNION
    -- A date on hold in one of their bands (178): kept free for a possible gig.
    SELECT m.user_id, e.id
      FROM members m
      JOIN band_members hb
        ON hb.user_id = m.user_id AND coalesce(hb.is_active, true) AND hb.left_at IS NULL
      JOIN events e
        ON e.band_id = hb.band_id
       AND coalesce(e.event_date, e.date) BETWEEN p_from AND p_to
       AND (p_exclude_event IS NULL OR e.id <> p_exclude_event)
       AND public.bw_event_is_quote(e.status::text, e.event_type::text, e.quote_id)
       AND NOT (coalesce(e.recurrence_rule -> 'skip_dates', '[]'::jsonb) ? coalesce(to_char(coalesce(e.event_date, e.date), 'YYYY-MM-DD'), ''))
       AND public.bw_date_hold_live(e.id)
  ),
  busy_events AS (
    -- Every commitment of every member in the range, with its time span in minutes.
    SELECT x.user_id, x.event_date, x.e_from,
           CASE
             WHEN x.e_from IS NULL THEN NULL
             WHEN x.e_to IS NULL THEN x.e_from + 180
             WHEN x.e_to <= x.e_from THEN x.e_to + 1440
             ELSE x.e_to
           END AS e_to
    FROM (
      SELECT p.user_id,
             coalesce(e.event_date, e.date) AS event_date,
             (extract(epoch FROM coalesce(e.start_time, e."time")) / 60)::int AS e_from,
             coalesce(
               (extract(epoch FROM e.end_time) / 60)::int,
               CASE WHEN e.duration_hours IS NOT NULL AND coalesce(e.start_time, e."time") IS NOT NULL
                    THEN (extract(epoch FROM coalesce(e.start_time, e."time")) / 60)::int + (e.duration_hours * 60)::int
               END
             ) AS e_to
      FROM busy_pairs p
      JOIN events e ON e.id = p.event_id
    ) x
    UNION ALL
    -- A day the member marked busy themself (248): busy the whole day.
    SELECT d.user_id, d.day, NULL::int, NULL::int
      FROM members m
      JOIN public.member_busy_days d ON d.user_id = m.user_id AND d.day BETWEEN p_from AND p_to
    UNION ALL
    -- 261 (Codex audit 12-17 01 #12): busy from that day's midnight, so a
    -- window of the day before that runs past midnight meets it (Friday
    -- 11 PM–1 AM with Saturday marked). Minutes 1440–2880 of the day before;
    -- a whole-day count of the day before doesn't take it (below).
    SELECT d.user_id, (d.day - 1)::date, 1440, 2880
      FROM members m
      JOIN public.member_busy_days d ON d.user_id = m.user_id AND d.day - 1 BETWEEN p_from AND p_to
  ),
  busy AS (
    SELECT DISTINCT s.day, s.s_from, b.user_id
    FROM slots s
    JOIN busy_events b ON b.event_date = s.day
    WHERE (s.s_from IS NULL AND (b.e_from IS NULL OR b.e_from < 1440))
       OR (s.s_from IS NOT NULL AND (b.e_from IS NULL OR (b.e_from < s.s_to AND s.s_from < b.e_to)))
  )
  SELECT s.day,
         CASE WHEN s.s_from IS NULL THEN NULL
              ELSE make_time(((s.s_from / 60) % 24)::int, (s.s_from % 60)::int, 0) END AS slot_start,
         ((SELECT count(*) FROM members)
           - (SELECT count(*) FROM busy b WHERE b.day = s.day AND b.s_from IS NOT DISTINCT FROM s.s_from))::int AS free_count,
         (SELECT count(*) FROM members)::int AS total_count
  FROM slots s
  ORDER BY s.day, s.s_from NULLS FIRST;
$$;


-- 5. A band event is in its band's currency --------------------------------
-- The column's default can't tell "not named" from "EUR": so only a band
-- event still on the default whose band has another currency takes the
-- band's. A currency the app names (a quote's gig, a residency night) that is
-- not the default is kept; an event made with its quote keeps the quote's;
-- a personal event (no band) is left alone.
CREATE OR REPLACE FUNCTION public.bw_trg_event_band_currency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cur text;
BEGIN
  IF NEW.band_id IS NULL OR NEW.quote_id IS NOT NULL
     OR upper(coalesce(NEW.currency::text, 'EUR')) <> 'EUR' THEN
    RETURN NEW;
  END IF;
  SELECT upper(btrim(b.pricing_currency)) INTO v_cur FROM public.bands b WHERE b.id = NEW.band_id;
  IF v_cur ~ '^[A-Z]{3}$' THEN
    NEW.currency := v_cur;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_event_band_currency() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_band_currency ON public.events;
CREATE TRIGGER bw_event_band_currency
  BEFORE INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_band_currency();

NOTIFY pgrst, 'reload schema';

COMMIT;
