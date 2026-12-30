-- ====================================================================
-- 367: another client name on a sent quote makes a new link
--
-- Until now a new name alone (no other email or phone) kept the link, so
-- whoever had it read the quote under somebody else's name (183 round 5
-- took it for a typo fix). The owner's choice: a changed client name on a
-- quote already sent takes the road a new email or phone already takes,
-- in the same transaction as the save: the old link is retired and shows
-- nothing, a new empty one waits for the band to send it, the quote goes
-- back to draft and the timeline says so. Apps in the stores need no
-- update: they already read "link_rotated / recipient_changed".
--
--   - spaces and letter case alone keep the link;
--   - a quote never sent keeps it; so does one that had no name ("Client");
--   - an accepted quote keeps its link and its acceptance, as before: the
--     page keeps the name it was accepted under. A new email or phone there
--     is still refused (BW_QUOTE_ACCEPTED);
--   - contracts made from the quote keep the name written on them, and
--     their own links.
--
-- One function, 183's body with the lines marked 367. No table, column,
-- row or grant changes. Needs 183. Safe to run more than once. After
-- running 183 again, run this again. Check: supabase/checks/
-- 367_quote_new_name_new_link.sql. Undo: run 183's CREATE OR REPLACE of
-- this function again.
-- ====================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.quote_link_retired') IS NULL
     OR to_regprocedure('public.bw_trg_quote_recipient_changed()') IS NULL THEN
    RAISE EXCEPTION '367 needs 183 (a new recipient gets a new link): run 183 first';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.bw_trg_quote_recipient_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_flags text := coalesce(current_setting('bw.quote_listed', true), '');
  v_listed text[];
  v_full boolean;
  c text;
  -- What an older build's screen holds next to what the quote holds now.
  v_guarded text[] := ARRAY['client_name', 'client_email', 'client_phone', 'client_company',
    'base_fee', 'travel_fee', 'accommodation_fee', 'meals_fee', 'sound_fee', 'lights_fee', 'backline_fee',
    'custom_items', 'discount_type', 'discount_value', 'vat_rate', 'vat_exempt', 'reverse_charge', 'currency',
    'subtotal', 'discount_amount', 'net_amount', 'vat_amount', 'total',
    'deposit_required', 'deposit_percentage', 'deposit_amount'];
  v_guard jsonb;
  v_new jsonb;
  v_cur jsonb;
  v_old_name text;
  v_new_name text;
  v_old_email text;
  v_new_email text;
  v_old_phone text;
  v_new_phone text;
  v_renamed boolean;
  v_no_name boolean;
  v_new_recipient boolean;
  v_accepted boolean;
  v_sent boolean;
  v_link public.quote_links;
  v_new_link uuid;
  v_base timestamptz;
  v_changed_at timestamptz;
BEGIN
  PERFORM set_config('bw.quote_listed', '', true);
  -- Round 4: a newer build's edit says when its screen read the quote; never stored.
  v_base := NEW.edit_base_at;
  NEW.edit_base_at := NULL;
  v_listed := CASE WHEN split_part(v_flags, ':', 1) = NEW.id::text
                   THEN string_to_array(split_part(v_flags, ':', 2), ',') ELSE ARRAY[]::text[] END;
  -- A full save is an older build's: newer builds (they send edit_base_at)
  -- write only the fields that changed, and what they leave out stays.
  v_full := v_base IS NULL AND v_listed @> ARRAY['client_name', 'base_fee', 'custom_items'];

  -- Round 4: an edit made on a screen that read the quote before it went
  -- to a new client: refused, whatever the save sends (newer builds send no
  -- status; the guard below needs one). Codex 11-22: not only an edit of
  -- the contact. Notes typed for the previous client would be saved and
  -- then published on the new client's page. Only a save that says when
  -- its screen read the quote (edit_base_at): older builds send none and
  -- are never refused here.
  IF v_base IS NOT NULL THEN
    SELECT l.recipient_changed_at INTO v_changed_at FROM public.quote_links l WHERE l.quote_id = NEW.id;
    IF v_changed_at > v_base THEN
      RAISE EXCEPTION '%', public.bw_quote_stale_message() USING ERRCODE = '40001';
    END IF;
  END IF;

  -- An older build's full save leaves a cleared field out: the form has it
  -- empty, so it is cleared here too, as newer builds send it (null), and
  -- the old client's address, company or notes never stay on the new
  -- client's quote. Only on a full save: an update that does not write the
  -- client name and the prices clears nothing.
  IF v_full THEN
    -- Round 5: not the billing address (older builds have no field for it,
    -- so a full save never carries it: it is not a cleared field).
    FOREACH c IN ARRAY ARRAY['client_email', 'client_phone', 'client_company',
                             'vat_number', 'fiscal_code', 'client_notes'] LOOP
      IF NOT (c = ANY (v_listed)) AND to_jsonb(NEW) ? c AND to_jsonb(NEW) ->> c IS NOT NULL THEN
        NEW := jsonb_populate_record(NEW, jsonb_build_object(c, NULL));
      END IF;
    END LOOP;
  END IF;

  -- Round 5: an older build's full save echoes the status its screen was
  -- opened with: an acceptance that came in meanwhile stays.
  IF v_full AND lower(coalesce(OLD.status, '')) = 'accepted'
     AND lower(coalesce(NEW.status, '')) IS DISTINCT FROM 'accepted' THEN
    NEW.status := OLD.status;
    NEW.responded_at := OLD.responded_at;
    NEW.response_type := OLD.response_type;
  END IF;

  -- An older build's screen opened before the quote went to a new client
  -- writes back the old client's viewed / negotiating / declined (older
  -- builds send the status they were opened with; newer ones never do).
  -- What it typed is kept and its status is not: the quote keeps the one
  -- it has now. Refused (40001, in the admin's language) only when the save
  -- would undo what changed since that screen read the quote: the client,
  -- the prices, the amounts.
  IF v_full AND 'status' = ANY (v_listed)
     AND lower(coalesce(NEW.status, '')) IN ('viewed', 'negotiating', 'declined')
     AND lower(coalesce(NEW.status, '')) IS DISTINCT FROM lower(coalesce(OLD.status, ''))
     AND NEW.response_type IS NOT DISTINCT FROM OLD.response_type THEN
    SELECT l.reassign_guard INTO v_guard FROM public.quote_links l WHERE l.quote_id = NEW.id;
    IF v_guard IS NOT NULL AND lower(coalesce(NEW.status, '')) = v_guard ->> 'status' THEN
      v_new := to_jsonb(NEW);
      v_cur := to_jsonb(OLD);
      FOREACH c IN ARRAY v_guarded LOOP
        CONTINUE WHEN NOT (v_cur ? c);
        IF (v_new -> c) IS DISTINCT FROM (v_cur -> c)
           AND ((v_new -> c) IS NOT DISTINCT FROM (v_guard -> 'before' -> c)
                OR (v_cur -> c) IS DISTINCT FROM (v_guard -> 'after' -> c)) THEN
          RAISE EXCEPTION '%', public.bw_quote_stale_message() USING ERRCODE = '40001';
        END IF;
      END LOOP;
      NEW.status := OLD.status;
    END IF;
  END IF;

  IF OLD.client_name IS NOT DISTINCT FROM NEW.client_name AND OLD.client_email IS NOT DISTINCT FROM NEW.client_email
     AND OLD.client_phone IS NOT DISTINCT FROM NEW.client_phone THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = NEW.id FOR UPDATE;
  -- Round 5: accepted on the link, or by phone (no link at all).
  v_accepted := coalesce(v_link.status, '') = 'accepted' OR lower(coalesce(OLD.status, '')) = 'accepted';

  v_old_name := lower(regexp_replace(btrim(coalesce(OLD.client_name, '')), '\s+', ' ', 'g'));
  v_new_name := lower(regexp_replace(btrim(coalesce(NEW.client_name, '')), '\s+', ' ', 'g'));
  v_old_email := lower(btrim(coalesce(OLD.client_email, '')));
  v_new_email := lower(btrim(coalesce(NEW.client_email, '')));
  v_old_phone := regexp_replace(coalesce(OLD.client_phone, ''), '\D', '', 'g');
  v_new_phone := regexp_replace(coalesce(NEW.client_phone, ''), '\D', '', 'g');
  -- 367: spaces (the no-break ones too) and letter case are no other name.
  v_renamed := regexp_replace(v_new_name, '[\s\u00a0\u202f]', '', 'g') <> regexp_replace(v_old_name, '[\s\u00a0\u202f]', '', 'g');
  -- The wizard saves an empty name as "Client": that is no name.
  v_no_name := v_old_name IN ('', 'client');
  -- 367: their link went to somebody: sent, opened, answered. A link still a
  -- draft that was never recorded as sent keeps a name being put right.
  v_sent := v_link.id IS NOT NULL AND (v_link.status IS DISTINCT FROM 'draft' OR v_link.sent_at IS NOT NULL
    OR lower(coalesce(OLD.status, '')) IN ('sent', 'viewed', 'negotiating', 'declined'));
  v_new_recipient :=
    -- a. a contact on file replaced or cleared
    (v_old_email <> '' AND v_new_email <> v_old_email)
    OR (v_old_phone <> '' AND NOT public.bw_same_phone(OLD.client_phone, NEW.client_phone))
    -- b. another name and a contact added
    OR (v_renamed AND ((v_old_email = '' AND v_new_email <> '') OR (v_old_phone = '' AND v_new_phone <> '')))
    -- c. no contact on file (sent with Copy link): a contact given to a
    --    quote with no name (whose link it is, unknown). Never on an
    --    accepted quote.
    OR (v_old_email = '' AND v_old_phone = '' AND NOT v_accepted
        AND v_no_name AND (v_new_email <> '' OR v_new_phone <> ''))
    -- d. 367: another client name on a quote already sent. Not where there
    --    was no name yet ("Client" -> the real name), and not on an accepted
    --    quote: its link, its acceptance and the name it was accepted under
    --    stay (183's accepted_client_name: the signer never sees the new one).
    OR (v_renamed AND NOT v_no_name AND v_sent AND NOT v_accepted);
  -- Round 5: a typo in the email of an accepted quote, fixed before the
  -- balance was asked: the same client (same name, same phone), the link
  -- and the acceptance stay, the emails go to the address as fixed.
  IF v_new_recipient AND v_accepted AND v_link.id IS NOT NULL AND NOT v_renamed
     AND v_new_email <> '' AND v_link.balance_sent_at IS NULL
     AND (v_old_phone = '' AND v_new_phone = '' OR public.bw_same_phone(OLD.client_phone, NEW.client_phone)) THEN
    v_new_recipient := false;
  END IF;
  -- Round 5: no link (accepted by phone, never shared): nothing to rotate,
  -- but an accepted quote still keeps its client.
  IF v_link.id IS NULL THEN
    IF v_new_recipient AND v_accepted THEN
      RAISE EXCEPTION '%', public.bw_quote_accepted_message() USING ERRCODE = 'P0001', HINT = 'BW_QUOTE_ACCEPTED';
    END IF;
    RETURN NEW;
  END IF;
  IF NOT v_new_recipient THEN
    -- Round 4: the same client, written another way (a name fixed, the
    -- phone with its country code, the email's case): the link's recipient
    -- follows, so its emails reach them as they are written now.
    IF v_link.recipient_email IS NOT NULL OR v_link.recipient_name IS NOT NULL THEN
      UPDATE public.quote_links l
         SET recipient_email = nullif(lower(btrim(coalesce(NEW.client_email, ''))), ''),
             recipient_name = nullif(btrim(coalesce(NEW.client_name, '')), '')
       WHERE l.id = v_link.id;
    END IF;
    RETURN NEW;
  END IF;
  -- Round 4: an accepted quote keeps its client: the acceptance, the
  -- signature, the deposit and the balance are theirs. To send it to
  -- someone else, the band duplicates it.
  IF v_accepted THEN
    RAISE EXCEPTION '%', public.bw_quote_accepted_message() USING ERRCODE = 'P0001', HINT = 'BW_QUOTE_ACCEPTED';
  END IF;

  -- A new recipient, whatever the link's state (draft, sent, viewed...):
  -- the old link is revoked (its token kept in quote_link_retired opens
  -- nothing) and a new, empty one takes its place, all in this
  -- transaction. Empty: no summary, PDF, balance, payment note, signature
  -- or conversation of the old client (a new row: every column, also the
  -- ones added later, starts from its default). Unpublished: the page
  -- shows nothing until the new client's version is published, and the app
  -- shares nothing until then. Kept: the version count (the old client's
  -- versions stay in quote_link_versions), the language, the plan's send.
  INSERT INTO public.quote_link_retired (link_id, quote_id, band_id, token, status, sent_at)
  VALUES (v_link.id, v_link.quote_id, v_link.band_id, v_link.token, v_link.status, v_link.sent_at)
  ON CONFLICT (link_id) DO NOTHING;
  DELETE FROM public.quote_links l WHERE l.id = v_link.id;
  INSERT INTO public.quote_links (quote_id, band_id, lang, version, status, recipient_changed_at, reassign_guard)
  VALUES (NEW.id, v_link.band_id, v_link.lang, v_link.version, 'draft', now(),
          -- Round 5: only the guarded columns (never the old client's
          -- notes, address or anything else of theirs).
          jsonb_build_object('status', lower(coalesce(OLD.status, '')),
                             -- Round 6: who the link was last published for
                             -- (an older build's summary names nobody).
                             'published', CASE WHEN v_link.recipient_email IS NOT NULL OR v_link.recipient_name IS NOT NULL
                                               THEN jsonb_build_object('name', v_link.recipient_name, 'email', v_link.recipient_email)
                                               WHEN jsonb_typeof(v_link.reassign_guard -> 'published') = 'object'
                                               THEN v_link.reassign_guard -> 'published' END,
                             'before', (SELECT jsonb_object_agg(k, to_jsonb(OLD) -> k) FROM unnest(v_guarded) k WHERE to_jsonb(OLD) ? k),
                             'after', (SELECT jsonb_object_agg(k, to_jsonb(NEW) -> k) FROM unnest(v_guarded) k WHERE to_jsonb(NEW) ? k)))
  RETURNING id INTO v_new_link;
  INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id, link_id)
  VALUES (NEW.id, v_link.band_id, 'link_rotated', 'recipient_changed', v_link.version, auth.uid(), v_new_link);

  -- Where the quote stood with the old client: not sent to the new one yet.
  IF lower(coalesce(NEW.status, '')) IN ('sent', 'viewed', 'negotiating', 'declined') THEN
    NEW.status := 'draft';
    NEW.sent_at := NULL;
    NEW.viewed_at := NULL;
    NEW.responded_at := NULL;
    NEW.response_type := NULL;
    NEW.rejection_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_recipient_changed() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
