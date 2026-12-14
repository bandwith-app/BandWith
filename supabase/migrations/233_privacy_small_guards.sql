-- 233: small privacy and integrity guards (external review 12-13, privacy
-- P2, P5, P7, Q4, P8, P12 + Q5). Each one closes a door the app never uses.
--
-- P2  A musician could delete their own lineup row by hand-made API call; a
--     paid one took its payout receipt with it (ON DELETE CASCADE) and the
--     band's books lost a confirmed payout. Now only who manages the gig
--     (band admins; the creator of a personal gig) deletes lineup rows. The
--     app never deletes a member's own row on a band gig: declining keeps it.
-- P7  A removed member whose lineup row was kept could still change its RSVP
--     and note (the admin saw a false "confirmed"). Answering now needs active
--     membership of the gig's band (a personal gig: its creator, as before).
-- P5  A band admin could save a rider whose event belongs to another band;
--     its public link then showed that other band's gig (title, date, times,
--     venue, stage data). A contract's event must be one of its own band's.
--     (Prod 12-13: no such contract.)
-- Q4  bw_event_rider_answer still answered on a gig turned back into a private
--     quote; it now hides it like bw_event_rider does.
-- P8  The quote-notification text trigger filled in the client's name for any
--     self-addressed notification with a quote id; now only for an admin of
--     that quote's band (who it is for).
-- Q3  The calendar feed and the one-gig calendar kept a gig (address, load-in,
--     soundcheck) for a member taken off it as dropped out or removed; only
--     declined was excluded. Now all three, as bw_is_event_participant does.
-- P11 A deputy's reply racing the band's withdrawal read "open" before taking
--     the row lock, then overwrote "cancelled" (the street address and the
--     calendar came back). It now locks first and checks the locked row.
-- P12 / Q5  get_user_band_ids, is_user_band_admin, bw_is_band_member,
--     bw_is_band_admin, bw_shares_band and bw_has_pending_invite were callable
--     by anon (PUBLIC or an explicit grant, live on prod 12-13): anyone with a
--     user id could list that user's bands. Revoked from PUBLIC and anon;
--     signed-in users keep them (the RLS policies call them).
--
-- What changes for people: nothing in the app.
--
-- Test: supabase/tests/privacy_small_guards.pglite.mjs.

BEGIN;

-- P2: lineup rows are removed by who manages the gig.
DROP POLICY IF EXISTS event_members_delete ON public.event_members;
CREATE POLICY event_members_delete ON public.event_members
  AS PERMISSIVE FOR DELETE TO authenticated
  USING (public.bw_can_manage_event(event_id));

-- P7: answering needs to be in the band (178's quote rule kept).
DROP POLICY IF EXISTS event_members_update_own ON public.event_members;
CREATE POLICY event_members_update_own ON public.event_members
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id)
    AND (public.bw_event_band_id(event_id) IS NULL OR public.bw_is_band_member(public.bw_event_band_id(event_id)))
  )
  WITH CHECK (
    user_id = auth.uid() AND NOT public.bw_event_quote_hidden(event_id)
    AND (public.bw_event_band_id(event_id) IS NULL OR public.bw_is_band_member(public.bw_event_band_id(event_id)))
  );

-- P5: a contract's event is one of its band's.
DROP POLICY IF EXISTS contracts_insert ON public.contracts;
CREATE POLICY contracts_insert ON public.contracts
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_band_admin(band_id)
    AND (event_id IS NULL OR public.bw_event_band_id(event_id) IS NOT DISTINCT FROM band_id)
  );
DROP POLICY IF EXISTS contracts_update ON public.contracts;
CREATE POLICY contracts_update ON public.contracts
  FOR UPDATE TO authenticated
  USING (public.bw_is_band_admin(band_id))
  WITH CHECK (
    public.bw_is_band_admin(band_id)
    AND (event_id IS NULL OR public.bw_event_band_id(event_id) IS NOT DISTINCT FROM band_id)
  );

-- Q4: the venue's answer follows the rider: hidden on a private quote.
CREATE OR REPLACE FUNCTION public.bw_event_rider_answer(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  -- 233: a gig back at quote stage is the admins' only (Q4), as in bw_event_rider.
  IF public.bw_event_quote_hidden(p_event_id) THEN RETURN NULL; END IF;
  -- The same rider bw_event_rider (093) returns.
  SELECT * INTO v_c FROM public.contracts c
   WHERE c.event_id = p_event_id AND c.type = 'rider'
   ORDER BY c.version DESC, c.created_at DESC
   LIMIT 1;
  IF v_c.id IS NULL OR NOT public.bw_is_band_member(v_c.band_id) THEN RETURN NULL; END IF;
  v := public.bw_rider_answer_state(v_c.id) -> 'answer';
  IF v IS NULL OR jsonb_typeof(v) <> 'object' THEN RETURN NULL; END IF;
  -- Who answered and what they wrote: admins only.
  IF NOT public.bw_is_band_admin(v_c.band_id) THEN
    v := v - 'name' - 'role' - 'note';
  END IF;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_event_rider_answer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_rider_answer(uuid) TO authenticated;

-- P8: the client's name only for an admin of the quote's band.
CREATE OR REPLACE FUNCTION public.bw_trg_quote_notification_text()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_lang text;
  v_kind text := d ->> 'kind';
  v_name text;
  v_title text;
  v_head text;
  v_body text;
BEGIN
  SELECT lower(left(btrim(p.preferred_language), 2)) INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
  IF v_lang IS NULL OR v_lang NOT IN ('it', 'es', 'fr', 'de', 'pt') OR v_kind IS NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    -- 233: the recipient must run the quote's band (P8).
    SELECT q.client_name INTO v_name FROM public.quotes q
     WHERE q.id = nullif(d ->> 'quote_id', '')::uuid
       AND public.bw_is_band_admin(q.band_id, NEW.user_id);
  EXCEPTION WHEN others THEN v_name := NULL;
  END;
  v_name := coalesce(nullif(btrim(v_name), ''), public.bw_quote_text('client', v_lang));
  v_title := coalesce(nullif(d ->> 'eventTitle', ''), public.bw_quote_text('quote', v_lang));
  v_head := public.bw_quote_text(v_kind, v_lang, jsonb_build_object('name', v_name));
  v_body := CASE v_kind
    WHEN 'viewed' THEN v_title || coalesce(' · ' || nullif(d ->> 'ref', ''), '')
    WHEN 'accepted' THEN v_title || coalesce(' · ' || nullif(d ->> 'total', ''), '')
                         || coalesce(' · ' || public.bw_quote_text('accepted_by', v_lang, jsonb_build_object('who', nullif(d ->> 'accepted_name', ''))), '')
    WHEN 'declined' THEN v_title || coalesce(' · "' || nullif(d ->> 'reason', '') || '"', '')
    WHEN 'message' THEN v_title || ': "' || coalesce(d ->> 'excerpt', '') || '"'
  END;
  NEW.title := left(coalesce(v_head, NEW.title), 255);
  NEW.body := coalesce(v_body, NEW.body);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_notification_text() FROM PUBLIC, anon, authenticated;

-- Q3: the member calendar feed and the single-gig calendar drop a gig where
-- the person is off the lineup as dropped out or removed, not only declined
-- (bw_is_event_participant's rule, 181). 178's and 182's bodies otherwise
-- unchanged.
CREATE OR REPLACE FUNCTION public.bw_member_calendar_feed(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT user_id INTO v_uid FROM public.calendar_feeds WHERE token = p_token;
  IF v_uid IS NULL THEN RETURN NULL; END IF;

  RETURN jsonb_build_object(
    'language', (SELECT p.preferred_language FROM public.profiles p WHERE p.id = v_uid),
    'events', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', e.id,
               'type', CASE WHEN lower(coalesce(e.event_type::text, '')) = 'rehearsal' THEN 'rehearsal'
                            WHEN e.band_id IS NULL THEN 'personal'
                            ELSE 'gig' END,
               'title', e.title,
               'band_name', b.name,
               'event_date', coalesce(e.event_date, e.date),
               'start_time', coalesce(e.start_time, e.time),
               'end_time', e.end_time,
               'load_in_time', e.load_in_time,
               'soundcheck_time', e.soundcheck_time,
               'venue_name', coalesce(e.venue_name, e.venue),
               'venue_city', e.venue_city,
               'venue_address', coalesce(e.venue_address, e.address),
               'role', em.role,
               'recurrence', CASE WHEN e.is_recurring THEN e.recurrence_rule END,
               'updated_at', e.updated_at
             ) ORDER BY coalesce(e.event_date, e.date))
        FROM public.events e
        LEFT JOIN public.bands b ON b.id = e.band_id
        LEFT JOIN public.band_members bm
          ON bm.band_id = e.band_id AND bm.user_id = v_uid
         AND coalesce(bm.is_active, true) AND bm.left_at IS NULL
        LEFT JOIN public.event_members em ON em.event_id = e.id AND em.user_id = v_uid
       WHERE coalesce(e.event_date, e.date) IS NOT NULL
         -- Recurring rehearsals stay while they repeat; one-offs from 60 days back.
         AND (coalesce(e.event_date, e.date) >= current_date - 60 OR e.is_recurring)
         -- Never quotes, drafts or cancelled events (AuthenticatedApp isQuote rule).
         AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled', 'draft', 'pending')
         AND NOT (
           (e.quote_id IS NOT NULL OR lower(coalesce(e.event_type::text, '')) = 'quote'
             OR lower(coalesce(e.status::text, '')) IN ('tentative', 'quoted', 'quote'))
           AND lower(coalesce(e.status::text, '')) NOT IN ('confirmed', 'completed')
         )
         -- 178: nor a gig that is (back to) a private quote.
         AND (e.band_id IS NULL OR NOT public.bw_event_deputy_hidden(e.id))
         AND (
           (e.band_id IS NULL AND e.created_by = v_uid)
           -- 233 (Q3): off the gig like declined: dropped out, removed (181).
           OR (bm.role::text = 'admin' AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed'))
           OR (bm.id IS NOT NULL AND em.id IS NOT NULL AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed'))
         )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bw_member_calendar_feed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_member_calendar_feed(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_member_calendar_event(p_uid uuid, p_event_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
           'id', e.id,
           'type', CASE WHEN lower(coalesce(e.event_type, '')) = 'rehearsal' THEN 'rehearsal'
                        WHEN e.band_id IS NULL THEN 'personal'
                        ELSE 'gig' END,
           'title', e.title,
           'band_name', b.name,
           'event_date', coalesce(e.event_date, e.date),
           'start_time', coalesce(e.start_time, e.time),
           'end_time', e.end_time,
           'load_in_time', e.load_in_time,
           'soundcheck_time', e.soundcheck_time,
           'venue_name', coalesce(e.venue_name, e.venue),
           'venue_city', e.venue_city,
           'venue_address', coalesce(e.venue_address, e.address),
           'role', em.role,
           'recurrence', CASE WHEN e.is_recurring THEN e.recurrence_rule END,
           'updated_at', e.updated_at
         )
    FROM public.events e
    LEFT JOIN public.bands b ON b.id = e.band_id
    LEFT JOIN public.band_members bm
      ON bm.band_id = e.band_id AND bm.user_id = p_uid
     AND coalesce(bm.is_active, true) AND bm.left_at IS NULL
    LEFT JOIN public.event_members em ON em.event_id = e.id AND em.user_id = p_uid
   WHERE e.id = p_event_id AND p_uid IS NOT NULL
     AND coalesce(e.event_date, e.date) IS NOT NULL
     AND (coalesce(e.event_date, e.date) >= current_date - 60 OR e.is_recurring)
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled', 'draft', 'pending')
     AND NOT (
       (e.quote_id IS NOT NULL OR lower(coalesce(e.event_type, '')) = 'quote'
         OR lower(coalesce(e.status, '')) IN ('tentative', 'quoted', 'quote'))
       AND lower(coalesce(e.status, '')) NOT IN ('confirmed', 'completed')
     )
     AND (
       (e.band_id IS NULL AND e.created_by = p_uid)
       -- 233 (Q3): off the gig like declined: dropped out, removed (181).
       OR (bm.role::text = 'admin' AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed'))
       OR (bm.id IS NOT NULL AND em.id IS NOT NULL AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed'))
     )
     -- A gig reverted to a private quote (#294's 178): nothing for whoever
     -- may not read it, as everywhere a link or token reads an event.
     AND NOT public.bw_event_quote_hidden(e.id, p_uid)
   LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.bw_member_calendar_event(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- P11: a deputy's reply in the same instant as the withdrawal no longer
-- reopens the request (084's body otherwise unchanged).
CREATE OR REPLACE FUNCTION public.bw_deputy_request_reply(p_token text, p_answer text, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_view jsonb;
  v_row public.deputy_requests;
  v_new text := lower(btrim(coalesce(p_answer, '')));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_title text;
  v_date date;
  v_snap jsonb;
  v_ack boolean;
BEGIN
  IF v_new NOT IN ('available', 'maybe', 'unavailable') THEN
    RAISE EXCEPTION 'Answer must be available, maybe or unavailable' USING ERRCODE = '22023';
  END IF;
  -- 233 (P11): lock first, then read. A withdrawal committed while this
  -- waited is seen (the view below runs after the lock), and the locked row's
  -- own status is checked: a reply never reopens a withdrawn request.
  SELECT * INTO v_row FROM public.deputy_requests WHERE token = p_token FOR UPDATE;
  v_view := public.bw_deputy_request_view(p_token);
  IF v_view IS NULL OR v_row.id IS NULL THEN RETURN NULL; END IF;
  IF (v_view->>'closed')::boolean OR v_row.status = 'cancelled' THEN RETURN v_view; END IF;
  v_snap := CASE WHEN v_new = 'unavailable' THEN NULL ELSE public.bw_deputy_event_snapshot(v_row.event_id) END;
  -- Same answer again after the gig changed = "still OK with the new details".
  v_ack := v_row.status = v_new AND v_new <> 'unavailable'
           AND jsonb_array_length(coalesce(v_view->'changes', '[]'::jsonb)) > 0;
  IF v_row.status = v_new AND v_row.reply_note IS NOT DISTINCT FROM v_note AND NOT v_ack THEN
    RETURN v_view;
  END IF;

  UPDATE public.deputy_requests
     SET status = v_new, reply_note = v_note, answer_snapshot = v_snap,
         responded_at = now(), updated_at = now()
   WHERE id = v_row.id;

  -- Tell the band's admins when the answer changes or the deputy confirms
  -- the new details (not for a note edit).
  IF v_row.status IS DISTINCT FROM v_new OR v_ack THEN
    SELECT e.title, coalesce(e.event_date, e.date) INTO v_title, v_date FROM public.events e WHERE e.id = v_row.event_id;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
    SELECT bm.user_id, v_row.band_id, 'deputy_reply',
           CASE WHEN v_ack AND v_new = 'available' THEN v_row.deputy_name || ' is OK with the changes'
                WHEN v_ack THEN v_row.deputy_name || ' saw the changes, will confirm later'
                WHEN v_new = 'available' THEN v_row.deputy_name || ' is available'
                WHEN v_new = 'maybe' THEN v_row.deputy_name || ' will confirm later'
                ELSE v_row.deputy_name || ' can''t make it' END,
           coalesce(v_title, 'Gig') || coalesce(' · ' || to_char(v_date, 'Dy DD Mon'), '')
             || coalesce(' · "' || v_note || '"', ''),
           jsonb_build_object(
             'event_id', v_row.event_id,
             'deputy_request_id', v_row.id,
             'deputy_name', v_row.deputy_name,
             'answer', v_new,
             'acknowledged', v_ack,
             'eventTitle', v_title
           )
      FROM public.band_members bm
     WHERE bm.band_id = v_row.band_id AND bm.role = 'admin' AND coalesce(bm.is_active, true);
  END IF;

  RETURN public.bw_deputy_request_view(p_token);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_reply(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_reply(text, text, text) TO anon, authenticated;

-- P12 / Q5: membership helpers for signed-in users only.
DO $do$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN ('get_user_band_ids', 'is_user_band_admin', 'bw_is_band_member', 'bw_is_band_admin', 'bw_shares_band', 'bw_has_pending_invite')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
