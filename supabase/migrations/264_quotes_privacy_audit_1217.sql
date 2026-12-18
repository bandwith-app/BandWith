-- ============================================================================
-- 264 · Codex delta review 12-17: quotes, money and privacy (B1, B2, H4, H5,
-- H6, M1, M2), with the fixes of Codex's second pass on them (rev 2).
-- Function bodies, two read policies, one index, one trigger's WHEN, one new
-- admin RPC, the UPDATE grant of notifications narrowed to the read state,
-- and quotes.vat_rate widened to three decimals. No row changed.
--
--   · B1  bw_quote_link_respond (261): an option with no price (0 or none)
--         can't be accepted ('BWQ02', nothing written). The client's record
--         said 0 while the quote kept its own total.
--   · B2  bw_quote_link_respond (261): an option priced with tax or a deposit
--         the quote no longer has (VAT exempt / reverse charge / deposit off
--         turned on after it) answers "stale", as a page behind the stored
--         option: 183's totals trigger follows the quote's switches, so the
--         band would record other terms than the page shows.
--   · H4  bw_event_booked_subs (253): the lineup branch needs an active member
--         of the gig's band (231 keeps the lineup rows of who left).
--   · H5  notifications_select_own (073): the admins' private notices
--         (data.kind payout_flagged, payout_received, join_request: another
--         member's payout and note, an applicant's email) are read only by a
--         current admin of their band. Rows stay; a handover, a demotion or
--         leaving the band hides them.
--   · M1  bw_trg_payout_sent, bw_trg_payout_received, bw_flag_payout (254):
--         a payout notice is in its gig's currency (events.currency), the
--         band's only when the gig has none (new bw_payout_note_money).
--   · H6  bw_band_files_member_select on storage.objects (255): a member
--         reads a band-files object only while its band_files row exists (a
--         deleted file whose storage removal failed stays unreadable); the
--         band's admins still read every object of their band (upload, delete
--         … returning, orphan clean-up). New index band_files (ref).
--   · M2  trigger bw_notifications_server_text (262): a residency summary
--         (250, data.series_summary = 'true') is already in the reader's
--         language and skips the generic translator.
--
--   Rev 2 (Codex's second pass, 12-17):
--   · #1 #2 bw_quote_link_respond: what the band records is what the client
--         accepts, to the cent. After the quote takes the option, its total
--         and deposit (183's totals trigger) are checked against the page's
--         choice; a difference (a page published before 261, or one made from
--         other numbers) answers "stale" and nothing of the acceptance is kept.
--         The option's deposit percent keeps its decimals.
--   · #2  quotes.vat_rate numeric(5,2) -> numeric(6,3): 8.875% (New York City's
--         sales tax, offered by the editor) was stored as 8.88, so the band's
--         total moved by cents from the client's. Widened only, every value
--         kept (owner OK needed: a column type change).
--   · #3 #8 bw_event_confirm_as_gig (new, signed-in users; owner OK needed:
--         a new grant): Event Detail's "Confirm as Gig" in one transaction. The
--         date's quotes are locked before the date (an acceptance's order), an
--         accepted one goes through 168/261's bw_quote_confirm_gig (its total
--         and currency) and must confirm this very date; only a date on hold
--         is confirmed (a cancelled one stays cancelled).
--   · #4  notifications: signed-in users update only read and read_at (owner
--         OK needed: a grant change). Rewriting data, band_id or the recipient
--         of an own row turned a hidden admin notice readable again.
--   · join requests (band-files agent, round 2, item 4): a pending join
--         request (256) ends with its invitation. 256's bw_decide_join_request
--         wrote "cancelled"/"expired" and then raised, which rolled the write
--         back, so the request and the admins' card stayed open for good. New
--         trigger band_invitations_join_requests_follow (AFTER UPDATE OF status):
--         an invitation that stops being pending expires (invitation expired)
--         or cancels (any other end) its pending requests and marks the
--         admins' join_request cards read. From now on only: production has no
--         stranded request (12-17), so no row is changed here.
--
--   Run-4 (Codex's targeted round, 12-17):
--   · #1  bw_quote_link_respond: a page listing options without choices is
--         accepted as one offer only while its total, deposit and currency are
--         still the quote's ("stale" otherwise, nothing kept).
--   · #2  bw_quote_link_respond: an option priced at another tax or deposit
--         rate than the quote's own answers "stale" (the acceptance would put
--         the option's rates on the quote and drop the band's deposit or tax).
--   · #4  bw_event_unconfirm_gig (new, signed-in users; owner OK needed: a
--         new grant): Undo after "Confirm as Gig" in one transaction, only
--         while the date is still the confirmed gig; a quote the client
--         accepted on their page keeps its acceptance.
--
--   Codex r7 (last targeted round, 12-17):
--   · #1 #2 bw_quote_link_respond: a page with options but no choices is
--         also compared on subtotal, discount, net, tax and deposit rate, and
--         refused (BWQ01) on a date already booked at other terms.
--   · #6 #7 bw_event_confirm_as_gig returns what it changed; the toast's Undo
--         (bw_event_unconfirm_gig(uuid, jsonb)) undoes only that confirm
--         (the date unchanged since) and restores the recorded statuses.
--   · #3 #5 bw_quote_balance_publish_checked (new, signed-in users; owner
--         OK needed: a new grant): Final balance publishes only on the link
--         and balance its sheet read.
--
--   Codex r8 (12-18):
--   · #5 #6 bw_quote_link_respond: every acceptance without a choice is
--         refused (BWQ01) on a booked date whose fee or currency is not the
--         page's; a page with options but no choices compares the tax rate too.
--   Codex r9 (12-18): the balance on the basis the admin picked (the gig's
--   fee only when picked) and to the cent; every acceptance without a choice
--   compared with the stored quote and the booked date; the effective tax
--   rate compared whenever the page carries it. Codex r10 #2: a page with no
--   total is behind (it is sent again before a yes).
--   · #4  bw_event_confirm_as_gig records its quotes as it left them, and
--         bw_event_unconfirm_gig's Undo does nothing when any of them was
--         answered or changed since (a later phone acceptance stands).
--   · #1 #2 #3 #7 bw_quote_balance_publish_checked(uuid, jsonb, jsonb, jsonb):
--         the balance worked out again under the locks from the agreed total,
--         the deposit as the gig has it and the other payments typed; sent
--         only when it is the sheet's, recorded in the same transaction, and
--         the token for the message read at the end.
--
-- Hard order: 253, 254, 255, 261 and 262 before this one (the guard raises
-- without them; 256's band_join_requests too; 168's bw_quote_confirm_gig and 071's bw_can_manage_event are
-- live since before the release); applied after it, their files would put the
-- old bodies, and 262 the old WHEN, back (redefined_functions.sql shows it).
-- Apply it before the web build that calls bw_event_confirm_as_gig and bw_event_unconfirm_gig.
-- ============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'bw_quote_link_respond'
                      AND strpos(pg_get_functiondef(p.oid), '{src,grossFee}') > 0)
     OR to_regprocedure('public.bw_event_booked_subs(uuid)') IS NULL
     OR to_regprocedure('public.bw_flag_payout(uuid,text)') IS NULL
     OR to_regprocedure('public.bw_payout_note_amount(numeric,uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_confirm_gig(uuid)') IS NULL
     OR to_regprocedure('public.bw_can_manage_event(uuid,uuid)') IS NULL
     OR to_regclass('public.band_files') IS NULL
     OR to_regclass('public.band_join_requests') IS NULL
     OR to_regprocedure('public.bw_quote_snapshot_choosable(jsonb)') IS NULL
     OR to_regprocedure('public.bw_email_invite_sweep()') IS NULL
     OR to_regprocedure('public.bw_quote_balance_publish(uuid,jsonb)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_policy pl WHERE pl.polname = 'bw_band_files_member_select'
                      AND pl.polrelid = to_regclass('storage.objects'))
     OR NOT EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_notifications_server_text'
                      AND tg.tgrelid = to_regclass('public.notifications')
                      AND strpos(pg_get_triggerdef(tg.oid), 'payout_received') > 0) THEN
    RAISE EXCEPTION '264 needs 253, 254, 255, 256, 261 and 262 first';
  END IF;
END $$;

-- 0. Rev 2 #2: three decimals of tax (and r3 #2: a deposit's hundredths) ----
-- The editor offers 8.875% (New York City); numeric(5,2) kept 8.88, and the
-- quote's total (183's trigger) moved by cents from the client's choice.
-- Widened only: every stored value stays as it is.
DO $$
BEGIN
  IF (SELECT c.numeric_scale FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = 'quotes' AND c.column_name = 'vat_rate') < 3 THEN
    ALTER TABLE public.quotes ALTER COLUMN vat_rate TYPE numeric(6,3);
  END IF;
  -- r3 #2: a deposit percentage keeps its hundredths (12.5%), as the live
  -- column already does (numeric(5,2)); only an older integer column is widened.
  IF (SELECT c.numeric_scale FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = 'quotes' AND c.column_name = 'deposit_percentage') < 2 THEN
    ALTER TABLE public.quotes ALTER COLUMN deposit_percentage TYPE numeric(5,2);
  END IF;
END $$;
-- end of 0.

-- 1. B1, B2 -----------------------------------------------------------------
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
  RETURN public.bw_quote_link_respond(p_token => p_token, p_action => p_action, p_name => p_name,
                                      p_reason => p_reason, p_version => p_version, p_option => NULL::text);
END;
$$;

-- 2. H4 ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_event_booked_subs(p_event_id uuid)
RETURNS TABLE (request_id uuid, deputy_name text, role text, instrument text, replaces_user_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
BEGIN
  SELECT e.band_id INTO v_band FROM public.events e WHERE e.id = p_event_id;
  IF v_band IS NULL THEN RETURN; END IF;
  -- The band's admins, and the gig's own lineup (not a member left out of it).
  -- 264 (Codex delta 12-17 H4): a lineup row counts only while its person is
  -- an active member of the band (231 keeps the rows of who left).
  IF NOT (public.bw_is_band_admin(v_band, auth.uid())
          OR (public.bw_is_band_member(v_band, auth.uid())
              AND EXISTS (SELECT 1 FROM public.event_members em WHERE em.event_id = p_event_id AND em.user_id = auth.uid()))) THEN
    RETURN;
  END IF;
  IF public.bw_event_deputy_hidden(p_event_id) THEN RETURN; END IF;
  RETURN QUERY
    SELECT r.id, r.deputy_name, r.role, nullif(btrim(coalesce(d.instrument, '')), ''), r.replaces_user_id
      FROM public.deputy_requests r
      LEFT JOIN public.band_deputies d ON d.id = r.deputy_id
     WHERE r.event_id = p_event_id AND r.status = 'available' AND r.deputy_id IS NOT NULL
     ORDER BY r.responded_at NULLS LAST, r.created_at;
END;
$$;

-- 3. H5 ---------------------------------------------------------------------
-- 073's read policy, plus: the admins' private notices only while the reader
-- is an admin of that band. Everything else as before (own rows).
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  AS PERMISSIVE FOR SELECT TO public
  USING (user_id = auth.uid()
         AND (coalesce(data ->> 'kind', '') NOT IN ('payout_flagged', 'payout_received', 'join_request')
              OR (band_id IS NOT NULL AND public.bw_is_band_admin(band_id, auth.uid()))));

-- Rev 2 #4: the read rule above trusts data.kind and band_id, so a recipient
-- can't rewrite them: signed-in users update only the read state of their
-- rows (the app's only update; servers use the service role).
REVOKE UPDATE ON public.notifications FROM anon, authenticated;
GRANT UPDATE (read, read_at) ON public.notifications TO authenticated;
-- end of 3.

-- 4. M1 ---------------------------------------------------------------------
-- "$200", "€150", "200 CHF": the gig's currency; the band's (254's
-- bw_payout_note_amount) when the gig has none.
CREATE OR REPLACE FUNCTION public.bw_payout_note_money(p_amount numeric, p_band_id uuid, p_event_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c text;
  n text;
BEGIN
  SELECT upper(btrim(e.currency::text)) INTO c FROM public.events e WHERE e.id = p_event_id;
  IF c IS NULL OR c !~ '^[A-Z]{3}$' THEN
    RETURN public.bw_payout_note_amount(p_amount, p_band_id);
  END IF;
  n := CASE WHEN coalesce(p_amount, 0) = trunc(coalesce(p_amount, 0)) THEN to_char(coalesce(p_amount, 0), 'FM999G999G990')
            ELSE to_char(p_amount, 'FM999G999G990D00') END;
  RETURN CASE c WHEN 'USD' THEN '$' || n WHEN 'CAD' THEN '$' || n WHEN 'AUD' THEN '$' || n
                WHEN 'EUR' THEN '€' || n WHEN 'GBP' THEN '£' || n ELSE n || ' ' || c END;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_payout_note_money(numeric, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 254's three payout notices, each with the gig's currency (the rest as 254).
CREATE OR REPLACE FUNCTION public.bw_trg_payout_sent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_band uuid;
  v_title text;
  v_lang text;
  v_method text;
BEGIN
  IF OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL THEN
    INSERT INTO payout_notes AS n (event_id, user_id, paid_by, flagged_at, flag_note, flag_notified_at)
    VALUES (NEW.event_id, NEW.user_id, v_actor, NULL, NULL, NULL)
    ON CONFLICT (event_id, user_id) DO UPDATE
      SET paid_by = EXCLUDED.paid_by, flagged_at = NULL, flag_note = NULL, flag_notified_at = NULL;

    SELECT e.band_id, nullif(btrim(e.title::text), '') INTO v_band, v_title FROM events e WHERE e.id = NEW.event_id;
    IF v_band IS NOT NULL AND (v_actor IS NULL OR v_actor <> NEW.user_id) THEN
      v_lang := public.bw_payout_note_lang(NEW.user_id);
      v_method := CASE NEW.paid_method
        WHEN 'zelle' THEN 'Zelle' WHEN 'venmo' THEN 'Venmo' WHEN 'cashapp' THEN 'Cash App' WHEN 'paypal' THEN 'PayPal'
        WHEN 'interac' THEN 'Interac' WHEN 'bizum' THEN 'Bizum' WHEN 'satispay' THEN 'Satispay' WHEN 'revolut' THEN 'Revolut'
        WHEN 'wise' THEN 'Wise' WHEN 'payid' THEN 'PayID' WHEN 'upi' THEN 'UPI' ELSE NULL END;
      INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
      VALUES (
        NEW.user_id, v_band, 'fee_changed',
        left(public.bw_payout_note_text('sent.title', v_lang, jsonb_build_object(
          'name', CASE WHEN v_actor IS NULL THEN public.bw_payout_note_text('someone', v_lang)
                       ELSE public.bw_payout_note_name(v_actor, v_lang, 'someone') END,
          'amount', public.bw_payout_note_money(NEW.fee, v_band, NEW.event_id))), 255),
        public.bw_payout_note_text('sent.body', v_lang, jsonb_build_object(
          'gig', coalesce(v_title, ''),
          'method', CASE WHEN v_method IS NULL THEN '' WHEN v_title IS NULL THEN v_method ELSE ' · ' || v_method END)),
        jsonb_build_object('server', true, 'kind', 'payout_sent', 'event_id', NEW.event_id, 'band_id', v_band,
                           'channel_id', 'bandwith_finance', 'tag', 'payout-' || NEW.event_id),
        false);
    END IF;
  ELSIF NEW.paid_at IS NULL AND OLD.paid_at IS NOT NULL THEN
    UPDATE payout_notes n SET paid_by = NULL WHERE n.event_id = NEW.event_id AND n.user_id = NEW.user_id;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- Never block the payout itself.
  RAISE WARNING 'bw_trg_payout_sent: %', SQLERRM;
  RETURN NULL;
END;
$$;

-- "Received" by the member: the flag goes; the admin who sent it is told, quietly.
CREATE OR REPLACE FUNCTION public.bw_trg_payout_received()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_by uuid;
  v_band uuid;
  v_title text;
  v_fee numeric;
  v_lang text;
BEGIN
  IF NEW.confirmed_by IS NULL OR NEW.confirmed_by <> NEW.user_id THEN
    RETURN NULL;
  END IF;
  UPDATE payout_notes n SET flagged_at = NULL, flag_note = NULL, flag_notified_at = NULL
   WHERE n.event_id = NEW.event_id AND n.user_id = NEW.user_id
  RETURNING n.paid_by INTO v_by;
  IF v_by IS NULL OR v_by = NEW.user_id THEN
    RETURN NULL;
  END IF;
  SELECT e.band_id, nullif(btrim(e.title::text), '') INTO v_band, v_title FROM events e WHERE e.id = NEW.event_id;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band, v_by) THEN
    RETURN NULL;
  END IF;
  v_fee := coalesce(NEW.amount, (SELECT em.fee FROM event_members em WHERE em.event_id = NEW.event_id AND em.user_id = NEW.user_id));
  v_lang := public.bw_payout_note_lang(v_by);
  INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
  VALUES (
    v_by, v_band, 'payment_received',
    left(public.bw_payout_note_text('received.title', v_lang, jsonb_build_object(
      'name', public.bw_payout_note_name(NEW.user_id, v_lang, 'member'),
      'amount', public.bw_payout_note_money(v_fee, v_band, NEW.event_id))), 255),
    coalesce(v_title, ''),
    jsonb_build_object('server', true, 'kind', 'payout_received', 'event_id', NEW.event_id, 'user_id', NEW.user_id,
                       'band_id', v_band, 'channel_id', 'bandwith_finance'),
    false);
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_payout_received: %', SQLERRM;
  RETURN NULL;
END;
$$;

-- "I haven't received this": the member's own payout of a gig already played.
CREATE OR REPLACE FUNCTION public.bw_flag_payout(p_event_id uuid, p_note text DEFAULT NULL)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_fee numeric;
  v_band uuid;
  v_date date;
  v_title text;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  v_last timestamptz;
  v_at timestamptz := now();
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Sign in to ask about a payout' USING ERRCODE = '42501';
  END IF;
  SELECT em.fee, e.band_id, e.event_date, nullif(btrim(e.title::text), '')
    INTO v_fee, v_band, v_date, v_title
    FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE em.event_id = p_event_id AND em.user_id = v_me
     AND lower(coalesce(em.status::text, '')) = 'confirmed'
     AND coalesce(em.fee, 0) > 0
     AND e.band_id IS NOT NULL
     AND lower(coalesce(e.status::text, '')) IN ('confirmed', 'completed');
  IF NOT FOUND OR NOT public.bw_is_band_member(v_band, v_me) THEN
    RAISE EXCEPTION 'No payout of yours on this gig' USING ERRCODE = 'P0002';
  END IF;
  -- Played (the day after, as everywhere: the band's day can be behind UTC).
  IF v_date IS NULL OR v_date > (now() AT TIME ZONE 'utc')::date THEN
    RAISE EXCEPTION 'The gig has not been played yet' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = p_event_id AND r.user_id = v_me) THEN
    RAISE EXCEPTION 'This payout is already closed' USING ERRCODE = '22023';
  END IF;

  SELECT n.flag_notified_at INTO v_last FROM payout_notes n WHERE n.event_id = p_event_id AND n.user_id = v_me;
  INSERT INTO payout_notes AS n (event_id, user_id, flagged_at, flag_note)
  VALUES (p_event_id, v_me, v_at, v_note)
  ON CONFLICT (event_id, user_id) DO UPDATE SET flagged_at = EXCLUDED.flagged_at, flag_note = coalesce(EXCLUDED.flag_note, n.flag_note);

  -- The band's admins, at most once a day for the same payout.
  IF v_last IS NULL OR v_last < v_at - interval '20 hours' THEN
    INSERT INTO notifications (user_id, band_id, type, title, body, data, read)
    SELECT bm.user_id, v_band, 'payment_due',
           left(public.bw_payout_note_text('flag.title', l.lang, jsonb_build_object(
             'name', public.bw_payout_note_name(v_me, l.lang, 'member'),
             'amount', public.bw_payout_note_money(v_fee, v_band, p_event_id))), 255),
           public.bw_payout_note_text('flag.body', l.lang, jsonb_build_object(
             'gig', concat_ws(' · ', v_title, to_char(v_date, 'YYYY-MM-DD')),
             'note', CASE WHEN v_note IS NULL THEN '' ELSE ' “' || v_note || '”' END)),
           jsonb_build_object('server', true, 'kind', 'payout_flagged', 'event_id', p_event_id, 'user_id', v_me,
                              'band_id', v_band, 'channel_id', 'bandwith_finance', 'tag', 'payout-flag-' || p_event_id || '-' || v_me),
           false
      FROM (SELECT DISTINCT bm0.user_id FROM band_members bm0
             WHERE bm0.band_id = v_band AND bm0.role::text = 'admin'
               AND coalesce(bm0.is_active, true) AND bm0.user_id IS NOT NULL AND bm0.user_id <> v_me) bm
      CROSS JOIN LATERAL (SELECT public.bw_payout_note_lang(bm.user_id) AS lang) l;
    UPDATE payout_notes n SET flag_notified_at = v_at WHERE n.event_id = p_event_id AND n.user_id = v_me;
  END IF;
  RETURN v_at;
END;
$$;

-- 5. M2 ---------------------------------------------------------------------
-- 262's trigger, plus: a residency summary (250's bw_series_notify) keeps
-- its own words. 263 (#701) re-creates bw_series_notify with the same
-- series_summary mark and doesn't touch this trigger, so its notices keep
-- theirs in either order: every one 263 writes goes through bw_series_notify
-- (fee change, cancellation, end early, off the lineup, time, answer, invite;
-- hub 12-17, 12-18: payout_notices_untranslated.pglite.mjs runs 263 then 264
-- and checks each in Spanish and Italian).
DROP TRIGGER IF EXISTS bw_notifications_server_text ON public.notifications;
CREATE TRIGGER bw_notifications_server_text
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN ((NEW.type IN ('event_cancelled', 'event_confirmed', 'event_update', 'member_joined', 'member_left',
                      'fee_changed', 'payment_received', 'setlist_updated')
         AND NEW.data ->> 'server' = 'true'
         -- 262: 254's payout notices are written in the recipient's language already.
         AND coalesce(NEW.data ->> 'kind', '') NOT IN ('payout_sent', 'payout_received')
         -- 264: so is a residency's summary (250).
         AND coalesce(NEW.data ->> 'series_summary', '') <> 'true')
        OR NEW.type = 'invite_received')
  EXECUTE FUNCTION public.bw_trg_server_notification_text();

-- 6. H6 ---------------------------------------------------------------------
-- 255's read policy on the bucket, plus: a member reads an object only while
-- its row is there (ref = sb://band-files/<band id>/<file>, the object's name
-- after the prefix). The band's admins read every object of their band.
CREATE INDEX IF NOT EXISTS band_files_ref_idx ON public.band_files (ref);
DROP POLICY IF EXISTS bw_band_files_member_select ON storage.objects;
CREATE POLICY bw_band_files_member_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'band-files'
    AND (storage.foldername(name))[1] = ANY (public.bw_my_band_ids())
    AND (public.bw_is_band_admin(((storage.foldername(name))[1])::uuid)
         OR EXISTS (SELECT 1 FROM public.band_files f WHERE f.ref = 'sb://band-files/' || storage.objects.name))
  );

-- 7. Rev 2 #3 #8: Event Detail's "Confirm as Gig" ---------------------------
CREATE OR REPLACE FUNCTION public.bw_event_confirm_as_gig(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- 264: Event Detail's "Confirm as Gig" in one step, an accepted quote at its price.
DECLARE
  v_band uuid;
  v_quote_ref uuid;
  v_status text;
  v_type text;
  v_quote uuid;
  v_res jsonb;
  v_before jsonb := '[]'::jsonb;
  v_after jsonb := '[]'::jsonb;
  v_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR p_event_id IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can confirm a gig' USING ERRCODE = '42501';
  END IF;
  SELECT e.band_id, e.quote_id INTO v_band, v_quote_ref FROM public.events e WHERE e.id = p_event_id;
  -- The date's quotes first, then the date: an acceptance locks them in that
  -- order (183, 187), so one waits for the other and reads what it wrote.
  PERFORM 1 FROM public.quotes q
    WHERE q.band_id = v_band
      AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref)
    ORDER BY q.id
    FOR UPDATE;
  SELECT lower(coalesce(e.status, '')), e.event_type INTO v_status, v_type
    FROM public.events e WHERE e.id = p_event_id FOR UPDATE;
  v_type := CASE WHEN v_type IS NULL OR v_type IN ('quote', 'rehearsal') THEN 'gig' ELSE v_type END;
  -- Only a date on hold (the button's own state): a cancelled or a confirmed one stays as it is.
  IF v_status NOT IN ('tentative', 'quoted', 'quote') THEN
    -- loop r3 #6: 'changed' false: this call did nothing (the app offers no Undo).
    RETURN jsonb_build_object('event_id', p_event_id, 'confirmed', v_status IN ('confirmed', 'completed'), 'event_type', v_type, 'changed', false);
  END IF;
  SELECT q.id INTO v_quote FROM public.quotes q
   WHERE q.band_id = v_band
     AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref)
     AND lower(coalesce(q.status, '')) = 'accepted'
     AND public.bw_quote_gig_id(q.id) = p_event_id
   ORDER BY q.accepted_at DESC NULLS LAST, q.id
   LIMIT 1;
  IF v_quote IS NOT NULL THEN
    -- 168/261's step: the accepted total and currency, from a date on hold.
    IF v_status <> 'tentative' THEN
      UPDATE public.events e SET status = 'tentative' WHERE e.id = p_event_id;
    END IF;
    v_res := public.bw_quote_confirm_gig(v_quote);
    IF (v_res ->> 'event_id') IS DISTINCT FROM p_event_id::text OR NOT coalesce((v_res ->> 'confirmed')::boolean, false) THEN
      RAISE EXCEPTION 'The gig could not be confirmed' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.events e SET event_type = v_type WHERE e.id = p_event_id;
  ELSE
    -- r3 #3: the client can still choose one of several prices on their page
    -- (a link with options, not accepted, not turned off): confirming now would
    -- keep the date's fee while their choice could set another. The quotes are
    -- locked above, so an acceptance can't land in between.
    IF EXISTS (
         SELECT 1 FROM public.quote_links l
           JOIN public.quotes q ON q.id = l.quote_id
          WHERE q.band_id = v_band
            AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref)
            AND l.revoked_at IS NULL AND l.status NOT IN ('accepted', 'draft')
            AND public.bw_quote_snapshot_choosable(l.snapshot)
            -- loop r3 #7: not past its "valid until" (187's rule, a day of slack): the client can't accept it.
            AND NOT coalesce(pg_input_is_valid(nullif(l.snapshot ->> 'validUntil', ''), 'date')
                     AND (l.snapshot ->> 'validUntil')::date < current_date - 1, false)) THEN
      RAISE EXCEPTION 'The client can still choose an option on their page' USING ERRCODE = 'BWQ10';
    END IF;
    -- Codex r7 #6: what this confirm changes, as it was, for its Undo.
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'responded_at', q.responded_at,
                                                 'response_type', q.response_type)), '[]'::jsonb)
      INTO v_before
      FROM public.quotes q
     WHERE q.band_id = v_band AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id)
       AND lower(coalesce(q.status, '')) <> 'accepted';
    UPDATE public.events e SET status = 'confirmed', event_type = v_type WHERE e.id = p_event_id;
    UPDATE public.quotes q
       SET status = 'accepted', responded_at = now(), response_type = 'accepted'
     WHERE q.band_id = v_band AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id);
  END IF;
  -- Codex r7 #7: the date as this confirm left it (its updated_at): the
  -- toast's Undo undoes this confirm only, never a newer one.
  SELECT e.updated_at INTO v_at FROM public.events e WHERE e.id = p_event_id;
  -- Codex r8 #4: and the date's quotes as it left them: a later answer (a
  -- yes taken by phone on another screen) leaves the date confirmed, so its
  -- updated_at alone can't tell; Undo compares these too.
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'status', q.status, 'responded_at', q.responded_at,
                                               'response_type', q.response_type, 'accepted_at', q.accepted_at) ORDER BY q.id), '[]'::jsonb)
    INTO v_after
    FROM public.quotes q
   WHERE q.band_id = v_band AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref);
  RETURN jsonb_build_object('event_id', p_event_id, 'confirmed', true, 'event_type', v_type, 'quote_id', v_quote, 'changed', true,
                            'undo', jsonb_build_object('event_status', v_status, 'at', v_at, 'quotes', v_before, 'after', v_after));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_event_confirm_as_gig(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_confirm_as_gig(uuid) TO authenticated;

-- Run-4 #4: its Undo, one step too. The date goes back on hold only while it
-- is still the confirmed gig; a quote the client accepted on their page stays
-- accepted (their yes stands, the next "Confirm as Gig" uses it).
-- Codex r7 #6 #7: the toast's Undo passes what its confirm returned (p_undo):
-- only that confirm is undone (the date unchanged since, else nothing), and
-- only the quotes it changed get back their recorded status. Without p_undo
-- (Event Detail's own "Revert to quote"), a quote the band marked accepted
-- goes back to Viewed, Sent or Draft.
CREATE OR REPLACE FUNCTION public.bw_event_unconfirm_gig(p_event_id uuid, p_undo jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- 264: Undo after "Confirm as Gig", never over the client's own yes.
DECLARE
  v_band uuid;
  v_quote_ref uuid;
  v_status text;
  v_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR p_event_id IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can change a gig' USING ERRCODE = '42501';
  END IF;
  SELECT e.band_id, e.quote_id INTO v_band, v_quote_ref FROM public.events e WHERE e.id = p_event_id;
  -- The confirm's order: the date's quotes, then the date.
  PERFORM 1 FROM public.quotes q
    WHERE q.band_id = v_band
      AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref)
    ORDER BY q.id
    FOR UPDATE;
  SELECT lower(coalesce(e.status, '')), e.updated_at INTO v_status, v_at FROM public.events e WHERE e.id = p_event_id FOR UPDATE;
  IF v_status <> 'confirmed'
     OR (jsonb_typeof(p_undo) = 'object' AND v_at IS DISTINCT FROM nullif(p_undo ->> 'at', '')::timestamptz) THEN
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', false);
  END IF;
  -- Codex r8 #4: any of the date's quotes answered or changed since this
  -- confirm (a yes taken by phone, another admin's edit): nothing is undone.
  IF jsonb_typeof(p_undo) = 'object' AND jsonb_typeof(p_undo -> 'after') = 'array' AND EXISTS (
       SELECT 1
         FROM jsonb_to_recordset(p_undo -> 'after')
              AS a(id uuid, status text, responded_at timestamptz, response_type text, accepted_at timestamptz)
         LEFT JOIN public.quotes q ON q.id = a.id AND q.band_id = v_band
        WHERE q.id IS NULL
           OR q.status IS DISTINCT FROM a.status
           OR q.responded_at IS DISTINCT FROM a.responded_at
           OR q.response_type IS DISTINCT FROM a.response_type
           OR q.accepted_at IS DISTINCT FROM a.accepted_at) THEN
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', false, 'changed', true);
  END IF;
  IF jsonb_typeof(p_undo) = 'object' THEN
    UPDATE public.events e
       SET status = CASE WHEN p_undo ->> 'event_status' IN ('quoted', 'quote') THEN p_undo ->> 'event_status' ELSE 'tentative' END
     WHERE e.id = p_event_id;
    UPDATE public.quotes q
       SET status = b.status, responded_at = b.responded_at, response_type = b.response_type
      FROM jsonb_to_recordset(CASE WHEN jsonb_typeof(p_undo -> 'quotes') = 'array' THEN p_undo -> 'quotes' ELSE '[]'::jsonb END)
           AS b(id uuid, status text, responded_at timestamptz, response_type text)
     WHERE q.id = b.id AND q.band_id = v_band
       AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id)
       AND lower(coalesce(q.status, '')) = 'accepted'
       AND lower(coalesce(b.status, '')) IN ('draft', 'sent', 'viewed', 'declined', 'expired', 'negotiating', 'archived')
       AND NOT EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = q.id AND l.status = 'accepted');
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', true);
  END IF;
  UPDATE public.events e SET status = 'tentative' WHERE e.id = p_event_id;
  UPDATE public.quotes q
     SET status = CASE WHEN q.viewed_at IS NOT NULL THEN 'viewed' WHEN q.sent_at IS NOT NULL THEN 'sent' ELSE 'draft' END,
         responded_at = NULL, response_type = NULL
   WHERE q.band_id = v_band
     AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id)
     AND lower(coalesce(q.status, '')) = 'accepted'
     AND NOT EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = q.id AND l.status = 'accepted');
  RETURN jsonb_build_object('event_id', p_event_id, 'undone', true);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_event_unconfirm_gig(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_unconfirm_gig(uuid, jsonb) TO authenticated;
-- end of 7.

-- 8. Join requests end with their invitation ---------------------------------
-- (#705's round 2, item 4; Codex r3 #7, #8, #10.) A pending join request
-- follows its invitation: it ends when the invitation stops being pending
-- (accepted, expired, revoked) or is deleted (bw_cancel_invitation), and its
-- expiry moves with the invitation's (the 7-day renewal, a resend).
CREATE OR REPLACE FUNCTION public.bw_trg_join_requests_follow_invite()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
-- 264: a pending join request ends with its invitation; the admins' cards with it.
DECLARE
  v_ids uuid[];
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- The cascade removes the requests; their admins' cards are done first.
    SELECT array_agg(r.id) INTO v_ids FROM band_join_requests r
     WHERE r.invitation_id = OLD.id AND r.status = 'pending';
  ELSIF OLD.status = 'pending' AND NEW.status IS DISTINCT FROM 'pending' THEN
    WITH done AS (
      UPDATE band_join_requests
         SET status = CASE WHEN NEW.status = 'expired' THEN 'expired' ELSE 'cancelled' END,
             decided_at = now()
       WHERE invitation_id = NEW.id AND status = 'pending'
      RETURNING id
    )
    SELECT array_agg(id) INTO v_ids FROM done;
  ELSIF NEW.status = 'pending' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR OLD.status IS DISTINCT FROM 'pending'
       OR (NEW.expires_at IS DISTINCT FROM OLD.expires_at AND OLD.expires_at <= now()
           AND NOT (OLD.reminder_sent_at IS NULL AND NEW.reminder_sent_at IS NOT NULL)) THEN
      -- r4 #2: another role, or an ended / run-out invitation sent again: a
      -- new invitation. Requests made on the old one end (never approved
      -- into the new role).
      WITH done AS (
        UPDATE band_join_requests SET status = 'cancelled', decided_at = now()
         WHERE invitation_id = NEW.id AND status = 'pending'
        RETURNING id
      )
      SELECT array_agg(id) INTO v_ids FROM done;
    ELSIF NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
      -- The same invitation for longer (the sweep's one renewal, a resend
      -- before it ran out): its requests wait as long.
      UPDATE band_join_requests SET expires_at = NEW.expires_at
       WHERE invitation_id = NEW.id AND status = 'pending';
    ELSIF OLD.expiry_notified_at IS NULL AND NEW.expiry_notified_at IS NOT NULL
          AND NEW.expires_at IS NOT NULL AND NEW.expires_at <= now() THEN
      -- r4 #6: the sweep's last word (230: "expired" told, status left
      -- pending): its requests expire with it.
      WITH done AS (
        UPDATE band_join_requests SET status = 'expired', decided_at = now()
         WHERE invitation_id = NEW.id AND status = 'pending'
        RETURNING id
      )
      SELECT array_agg(id) INTO v_ids FROM done;
    END IF;
  END IF;
  IF v_ids IS NOT NULL THEN
    UPDATE notifications SET read = true
     WHERE type = 'system' AND data ->> 'kind' = 'join_request'
       AND data ->> 'request_id' = ANY (SELECT unnest(v_ids)::text);
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_trg_join_requests_follow_invite() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS band_invitations_join_requests_follow ON public.band_invitations;
CREATE TRIGGER band_invitations_join_requests_follow
  AFTER UPDATE OF status, expires_at, role, expiry_notified_at ON public.band_invitations
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_join_requests_follow_invite();
DROP TRIGGER IF EXISTS band_invitations_join_requests_gone ON public.band_invitations;
CREATE TRIGGER band_invitations_join_requests_gone
  BEFORE DELETE ON public.band_invitations
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_join_requests_follow_invite();

-- 256's decision, re-created: the invitation locked before the request (the
-- order of an invitation's own end and of the trigger above: no deadlock),
-- and an invitation that ended or expired ends the request for good (its
-- writes kept, answered with the status) instead of raising after writing,
-- which rolled them back and left the request open.
CREATE OR REPLACE FUNCTION public.bw_decide_join_request(p_request_id uuid, p_approve boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
-- 264: the invitation locked first; an ended invitation ends the request (no raise after writing).
DECLARE
  v_uid uuid := auth.uid();
  v_req band_join_requests%ROWTYPE;
  v_inv band_invitations%ROWTYPE;
  v_inv_id uuid;
  v_band text;
  v_lang text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT r.invitation_id INTO v_inv_id FROM band_join_requests r WHERE r.id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'join_request_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_inv FROM band_invitations bi WHERE bi.id = v_inv_id FOR UPDATE;
  SELECT * INTO v_req FROM band_join_requests r WHERE r.id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'join_request_not_found' USING ERRCODE = 'P0002';
  END IF;
  -- Only an active admin of that band decides (also hides other bands' requests).
  IF NOT public.bw_is_band_admin(v_req.band_id, v_uid) THEN
    RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501';
  END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('status', v_req.status, 'band_id', v_req.band_id);
  END IF;

  IF v_inv.id IS NULL OR v_inv.status <> 'pending' THEN
    UPDATE band_join_requests SET status = 'cancelled', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    UPDATE notifications SET read = true
     WHERE type = 'system' AND data ->> 'kind' = 'join_request' AND data ->> 'request_id' = v_req.id::text;
    RETURN jsonb_build_object('status', 'cancelled', 'band_id', v_req.band_id);
  END IF;
  IF v_inv.expires_at IS NOT NULL AND v_inv.expires_at <= now() THEN
    -- The request ends; the invitation is left to the sweep (loop r3 #9: it
    -- may still get its one renewal for the person it was sent to).
    UPDATE band_join_requests SET status = 'expired', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    UPDATE notifications SET read = true
     WHERE type = 'system' AND data ->> 'kind' = 'join_request' AND data ->> 'request_id' = v_req.id::text;
    RETURN jsonb_build_object('status', 'expired', 'band_id', v_req.band_id);
  END IF;

  SELECT b.name INTO v_band FROM bands b WHERE b.id = v_req.band_id;
  v_lang := public.bw_user_lang(v_req.user_id);

  IF p_approve THEN
    -- As bw_accept_invitation adds an invitee.
    INSERT INTO band_members (band_id, user_id, role, is_active, left_at, instrument)
    VALUES (
      v_inv.band_id, v_req.user_id, COALESCE(v_inv.role, 'member')::user_role, true, NULL,
      (SELECT nullif(btrim(p.instrument), '') FROM profiles p WHERE p.id = v_req.user_id)
    )
    ON CONFLICT (band_id, user_id) DO UPDATE
      SET is_active = true,
          left_at = NULL,
          role = CASE WHEN band_members.role = 'admin' THEN 'admin' ELSE EXCLUDED.role END,
          instrument = coalesce(nullif(btrim(band_members.instrument), ''), EXCLUDED.instrument);
    UPDATE band_invitations SET status = 'accepted', accepted_at = now(), accepted_by = v_req.user_id WHERE id = v_inv.id;
    UPDATE profiles SET user_mode = 'member' WHERE id = v_req.user_id AND (user_mode IS NULL OR user_mode = 'solo');
    UPDATE band_join_requests SET status = 'approved', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    PERFORM public.bw_join_request_notify(
      v_req.user_id, v_req.band_id, 'join_request_approved',
      public.bw_join_request_text('approved.title', v_lang, jsonb_build_object('band', v_band)),
      public.bw_join_request_text('approved.body', v_lang, '{}'::jsonb),
      jsonb_build_object('request_id', v_req.id, 'band_name', v_band));
  ELSE
    UPDATE band_join_requests SET status = 'declined', decided_at = now(), decided_by = v_uid WHERE id = v_req.id;
    PERFORM public.bw_join_request_notify(
      v_req.user_id, NULL, 'join_request_declined',
      public.bw_join_request_text('declined.title', v_lang, '{}'::jsonb),
      public.bw_join_request_text('declined.body', v_lang, jsonb_build_object('band', v_band, 'email', v_req.accepted_email)),
      jsonb_build_object('request_id', v_req.id, 'band_name', v_band));
  END IF;

  -- The other admins' cards for this request are done.
  UPDATE notifications SET read = true
   WHERE type = 'system' AND data->>'kind' = 'join_request' AND data->>'request_id' = v_req.id::text;

  RETURN jsonb_build_object('status', CASE WHEN p_approve THEN 'approved' ELSE 'declined' END, 'band_id', v_req.band_id);
END;
$function$;
-- 230's invite sweep, re-created (loop r3 #8): after its renewal and its
-- "expired" email (only for an invitation someone sent), every invitation
-- still run out has had its chance: its pending join requests expire and
-- the admins' cards are read, inviter or not.
CREATE OR REPLACE FUNCTION public.bw_email_invite_sweep()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  FOR v_id IN
    UPDATE public.band_invitations
    SET reminder_sent_at = now(),
        expires_at = now() + interval '7 days'
    WHERE status = 'pending'
      AND reminder_sent_at IS NULL
      AND expiry_notified_at IS NULL
      AND expires_at <= now()
      AND expires_at > now() - interval '3 days'
    RETURNING id
  LOOP
    PERFORM public.bw_dispatch_email('onboarding_reminder', jsonb_build_object('invitationId', v_id));
  END LOOP;

  FOR v_id IN
    UPDATE public.band_invitations
    SET expiry_notified_at = now()
    WHERE status = 'pending'
      AND expiry_notified_at IS NULL
      AND invited_by IS NOT NULL
      AND expires_at <= now()
      AND expires_at > now() - interval '3 days'
    RETURNING id
  LOOP
    PERFORM public.bw_dispatch_email('invite_expired', jsonb_build_object('invitationId', v_id));
  END LOOP;

  -- 264: whatever is still run out keeps no join request waiting.
  WITH done AS (
    UPDATE public.band_join_requests r
       SET status = 'expired', decided_at = now()
      FROM public.band_invitations i
     WHERE r.invitation_id = i.id AND r.status = 'pending'
       AND i.status = 'pending' AND i.expires_at IS NOT NULL AND i.expires_at <= now()
    RETURNING r.id
  )
  UPDATE public.notifications n SET read = true
   WHERE n.type = 'system' AND n.data ->> 'kind' = 'join_request'
     AND n.data ->> 'request_id' IN (SELECT id::text FROM done);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_email_invite_sweep() FROM PUBLIC, anon, authenticated;
-- end of 8.

-- 9. Codex r7 #3 #5, r8 #1 #2 #3 #7: Final balance, worked out and sent in one transaction
-- 185's bw_quote_balance_publish(uuid, jsonb) and bw_quote_balance_mark_sent
-- stay as they are (older builds). This new function takes the balance the
-- sheet shows, what the sheet read (p_expect: the link's version, status,
-- accepted version, token, balance version and paid state) and the send to
-- record (p_send: kind, channel, pending). Under the quote's, the link's and
-- the gig's locks (185's order) it:
--   · compares what the sheet read (BW_QUOTE_CHANGED otherwise);
--   · refuses a balance already paid (the sheet never asks for one);
--   · works the balance out again from the rows as they are now: the agreed
--     total (the quote's, and the accepted page's when there is one) or the
--     gig's fee, in the quote's currency, less the deposit when the gig has it
--     as received (its amount on the gig, else the quote's deposit), less the
--     other payments the admin typed. The sheet's amount must be that one:
--     a client's acceptance at another price, a deposit recorded or a fee
--     changed meanwhile refuses it (BW_QUOTE_CHANGED), nothing written;
--   · publishes through 185's publish and records the send through 185's
--     mark sent in the same transaction (r8 #3: no payment can land between
--     them), and returns the link's token as it is at the end (r8 #7: the
--     message is made from that one, never from the sheet's copy).
CREATE OR REPLACE FUNCTION public.bw_quote_balance_publish_checked(p_quote_id uuid, p_balance jsonb, p_expect jsonb, p_send jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- 264: the balance published only on the link its sheet read.
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_link public.quote_links;
  v_gig uuid;
  v_q_total numeric;
  v_q_cur text;
  v_q_dep numeric;
  v_e_fee numeric;
  v_e_dep_paid boolean;
  v_e_dep numeric;
  v_e_pay text;
  v_total numeric;
  v_other numeric;
  v_received numeric;
  v_dep numeric;
  v_res jsonb;
  v_kind text;
  v_token text;
BEGIN
  PERFORM 1 FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  v_gig := public.bw_quote_gig_id(p_quote_id);
  IF v_gig IS NOT NULL THEN
    SELECT e.fee, coalesce(e.deposit_paid, false), e.deposit_amount, lower(coalesce(e.payment_status, ''))
      INTO v_e_fee, v_e_dep_paid, v_e_dep, v_e_pay
      FROM public.events e WHERE e.id = v_gig AND e.band_id = v_band FOR UPDATE;
  END IF;
  IF jsonb_typeof(p_expect) = 'object' AND v_link.id IS NOT NULL AND (
       (p_expect ? 'version' AND v_link.version IS DISTINCT FROM (p_expect ->> 'version')::int)
    OR (p_expect ? 'accepted_version' AND v_link.accepted_version IS DISTINCT FROM (p_expect ->> 'accepted_version')::int)
    OR (p_expect ? 'status' AND v_link.status IS DISTINCT FROM p_expect ->> 'status')
    OR (p_expect ? 'token' AND v_link.token IS DISTINCT FROM p_expect ->> 'token')
    OR (p_expect ? 'balance_version' AND coalesce(v_link.balance_version, 0) IS DISTINCT FROM coalesce((p_expect ->> 'balance_version')::int, 0))
    OR (p_expect ? 'paid' AND (v_link.balance_paid_at IS NOT NULL) IS DISTINCT FROM (p_expect ->> 'paid')::boolean)) THEN
    RAISE EXCEPTION 'BW_QUOTE_CHANGED: the quote or its balance changed since this sheet read it' USING ERRCODE = 'P0001';
  END IF;
  -- Paid (on the link or on the gig): nothing is asked any more.
  IF v_link.balance_paid_at IS NOT NULL OR v_e_pay = 'paid' THEN
    RAISE EXCEPTION 'BW_QUOTE_CHANGED: the balance was marked paid meanwhile' USING ERRCODE = 'P0001';
  END IF;

  -- r8 #1 #2: the amount, worked out again from the rows as they are now.
  SELECT round(coalesce(q.total, 0), 2), upper(coalesce(nullif(trim(q.currency), ''), 'EUR')),
         CASE WHEN NOT coalesce(q.deposit_required, true) THEN 0 ELSE round(coalesce(q.deposit_amount, 0), 2) END
    INTO v_q_total, v_q_cur, v_q_dep
    FROM public.quotes q WHERE q.id = p_quote_id;
  v_total := round(public.bw_quote_num(p_balance ->> 'total'), 2);
  v_other := round(greatest(coalesce(public.bw_quote_num(p_balance ->> 'other'), 0), 0), 2);
  SELECT round(coalesce(sum(public.bw_quote_num(x ->> 'amount')), 0), 2) INTO v_received
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_balance -> 'received') = 'array' THEN p_balance -> 'received' ELSE '[]'::jsonb END) x;
  v_dep := CASE WHEN NOT coalesce(v_e_dep_paid, false) THEN 0
                WHEN coalesce(v_e_dep, 0) > 0 THEN round(v_e_dep, 2) ELSE v_q_dep END;
  IF v_total IS NULL
     OR upper(coalesce(p_balance ->> 'currency', '')) IS DISTINCT FROM v_q_cur
     -- Codex r9 #1: the total on the basis the admin picked: the agreed one
     -- (the quote's, and the accepted page's too), or the gig's fee only when
     -- "the gig's fee" was picked (p_expect.basis = 'gig').
     OR NOT (CASE WHEN p_expect ->> 'basis' = 'gig'
                 THEN coalesce(v_e_fee, 0) > 0 AND v_total = round(v_e_fee, 2)
                 ELSE v_total = v_q_total
                      AND (v_link.status IS DISTINCT FROM 'accepted'
                           OR public.bw_quote_num(v_link.accepted_snapshot ->> 'total') IS NULL
                           OR round(public.bw_quote_num(v_link.accepted_snapshot ->> 'total'), 2) = v_q_total) END)
     -- Codex r9 #3: the deposit counted to the cent as the gig has it, and the
     -- amount worked out from the locked rows, never from the sheet's figures.
     OR round(v_received - v_other, 2) <> v_dep
     OR round(coalesce(public.bw_quote_num(p_balance ->> 'amount'), -1), 2) <> round(greatest(v_total - v_dep - v_other, 0), 2) THEN
    RAISE EXCEPTION 'BW_QUOTE_CHANGED: the balance does not match the quote, its deposit or its payments now' USING ERRCODE = 'P0001';
  END IF;

  v_res := public.bw_quote_balance_publish(p_quote_id, p_balance);
  -- r8 #3: the send recorded in the same transaction (185's record).
  IF jsonb_typeof(p_send) = 'object' THEN
    v_kind := public.bw_quote_balance_mark_sent(
      p_quote_id,
      CASE WHEN p_send ->> 'kind' = 'reminded' THEN 'reminded' ELSE 'sent' END,
      p_send ->> 'channel',
      (v_res ->> 'balance_version')::int,
      CASE WHEN jsonb_typeof(p_send -> 'pending') = 'boolean' THEN (p_send ->> 'pending')::boolean END);
  END IF;
  -- r8 #7: the token the message must carry, read at the end (the link is locked).
  SELECT l.token INTO v_token FROM public.quote_links l WHERE l.quote_id = p_quote_id;
  RETURN v_res || jsonb_build_object('token', v_token, 'kind', v_kind,
                                     'pending', jsonb_typeof(p_send) = 'object' AND p_send ->> 'pending' = 'true');
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_balance_publish_checked(uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_balance_publish_checked(uuid, jsonb, jsonb, jsonb) TO authenticated;
-- end of 9.

NOTIFY pgrst, 'reload schema';

COMMIT;
