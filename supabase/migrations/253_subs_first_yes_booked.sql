-- ============================================================================
-- 253 · Subs: the first yes is booked, the others "Already covered" (audit
--       12-15 D-13, D-16, D-17)
-- ----------------------------------------------------------------------------
-- Owner decisions, 2026-12-15:
--   D-13  The admin asks several subs at once. The FIRST sub to say yes is
--         booked; the others get "Already covered, thanks".
--   D-16  A booked sub sees the setlist of that gig, and nothing else of the
--         band.
--   D-17  (audit fix) The band learns who the sub is: name and part in the
--         lineup, no fee; the member who is replaced is told.
--
-- Before: bw_deputy_request_reply (084, last 233) set the reply on that one
-- request. Three bass players could each say yes and each page said
-- "You're in."; the admin had to cancel the extra ones by hand.
--
-- After:
--  1. deputy_requests.closed_reason ('covered'): a request closed because
--     another sub took the spot. A trigger clears it when an admin reopens
--     the request.
--  2. bw_deputy_request_reply (233's body, plus): one spot = the requests of
--     the same gig for the same replaced member (no member: the same part).
--     A yes takes the spot when nobody holds it: the request is booked
--     ('available', as before) and the open ones of the spot (asked, will
--     confirm later) close as covered, with a push to the subs on BandWith.
--     A yes when someone already holds the spot closes this request as
--     covered: its page says "Already covered, thanks". A transaction-level
--     advisory lock per spot, taken BEFORE the request row is locked, keeps
--     two yeses at the same instant from both getting it.
--     The member who is replaced gets "{name} will cover for you" (push,
--     their language).
--  3. bw_deputy_request_extras(token): what the page adds to 182's view
--     (unchanged): 'covered' and, for the booked sub while the gig is on,
--     'setlist': titles, artist, key, BPM and set of that gig's setlist.
--     Nothing else of the band. The reply and 086's bw_my_deputy_gigs (the
--     in-app Sub gigs list, re-created as it was) return the view with them.
--  4. bw_event_booked_subs(event): who covers whom on a gig (name, part, the
--     replaced member), for the gig's lineup and the band's admins. No fee,
--     no contact.
--  5. The push to a covered sub on BandWith ('deputy_gig_changed', kind
--     'covered') in their language: a BEFORE INSERT trigger named after 088's
--     (so it runs after it) writes title and body.
--
-- The fee the sub sees is the one the admin sets in the sheet (fee_offered,
-- already sent by bw_deputy_request_open since 084): the app no longer fills
-- it with the replaced member's fee (D-14, client side).
--
-- Additive: one column, one trigger, new functions, two re-created ones
-- (reply: 233's body kept).
-- Safe to run more than once.
-- ============================================================================

BEGIN;

-- 1 ---------------------------------------------------------------------------
ALTER TABLE public.deputy_requests ADD COLUMN IF NOT EXISTS closed_reason text;
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deputy_requests_closed_reason_check'
                   AND conrelid = 'public.deputy_requests'::regclass) THEN
    ALTER TABLE public.deputy_requests
      ADD CONSTRAINT deputy_requests_closed_reason_check CHECK (closed_reason IS NULL OR closed_reason = 'covered');
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION public.bw_trg_deputy_request_reopen()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Reopened by an admin (or any other status): no longer "covered".
  IF NEW.status <> 'cancelled' THEN NEW.closed_reason := NULL; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_request_reopen() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS deputy_requests_reopen ON public.deputy_requests;
CREATE TRIGGER deputy_requests_reopen
  BEFORE UPDATE OF status ON public.deputy_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_request_reopen();

-- 2 ---------------------------------------------------------------------------
-- The spot a request is for: same gig, same replaced member, or (none) the same part.
CREATE OR REPLACE FUNCTION public.bw_deputy_same_spot(a public.deputy_requests, b public.deputy_requests)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT a.event_id = b.event_id
     AND a.replaces_user_id IS NOT DISTINCT FROM b.replaces_user_id
     AND (a.replaces_user_id IS NOT NULL
          OR lower(btrim(coalesce(a.role, ''))) = lower(btrim(coalesce(b.role, ''))));
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_same_spot(public.deputy_requests, public.deputy_requests) FROM PUBLIC, anon, authenticated;

-- A covered sub on BandWith hears it (the page says it to the others).
CREATE OR REPLACE FUNCTION public.bw_deputy_covered_notify(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
  v_uid uuid;
  v_band text;
  v_title text;
  v_date date;
BEGIN
  SELECT * INTO v_req FROM public.deputy_requests WHERE id = p_request_id;
  IF v_req.id IS NULL OR v_req.deputy_id IS NULL THEN RETURN 0; END IF;
  SELECT d.user_id INTO v_uid FROM public.band_deputies d WHERE d.id = v_req.deputy_id;
  IF v_uid IS NULL THEN RETURN 0; END IF;
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v_req.band_id;
  SELECT coalesce(e.title, 'Gig'), coalesce(e.event_date, e.date) INTO v_title, v_date
    FROM public.events e WHERE e.id = v_req.event_id;
  RETURN public.bw_notify(
    ARRAY[v_uid], NULL, 'deputy_gig_changed',
    coalesce(v_band, 'The band') || ' found a sub',
    v_title || ' · ' || coalesce(to_char(v_date, 'Dy, Mon DD'), 'date TBD') || ': already covered, thanks.',
    jsonb_build_object('deputy_request_id', v_req.id, 'kind', 'covered', 'band_name', v_band,
                       'event_title', v_title, 'event_date', v_date),
    v_req.id, 'deputy_request', NULL
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_covered_notify(uuid) FROM PUBLIC, anon, authenticated;

-- The replaced member hears who covers for them, in their language.
CREATE OR REPLACE FUNCTION public.bw_deputy_booked_notify(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
  v_lang text;
  v_title text;
  v_date date;
  v_when text;
  v_head text;
BEGIN
  SELECT * INTO v_req FROM public.deputy_requests WHERE id = p_request_id;
  IF v_req.id IS NULL OR v_req.replaces_user_id IS NULL THEN RETURN 0; END IF;
  -- Still in the band (a member who left hears nothing more of it).
  IF NOT EXISTS (SELECT 1 FROM public.band_members bm WHERE bm.band_id = v_req.band_id
                   AND bm.user_id = v_req.replaces_user_id AND coalesce(bm.is_active, true)) THEN
    RETURN 0;
  END IF;
  SELECT lower(left(btrim(coalesce(p.preferred_language, '')), 2)) INTO v_lang FROM public.profiles p WHERE p.id = v_req.replaces_user_id;
  SELECT coalesce(e.title, 'Gig'), coalesce(e.event_date, e.date) INTO v_title, v_date
    FROM public.events e WHERE e.id = v_req.event_id;
  v_when := CASE WHEN v_lang IN ('it', 'es', 'fr', 'de', 'pt') THEN public.bw_i18n_short_date(v_date, v_lang)
                 ELSE coalesce(to_char(v_date, 'Dy, Mon DD'), 'date TBD') END;
  v_head := CASE v_lang
    WHEN 'it' THEN v_req.deputy_name || ' suonerà al posto tuo'
    WHEN 'es' THEN v_req.deputy_name || ' tocará en tu lugar'
    WHEN 'fr' THEN v_req.deputy_name || ' jouera à ta place'
    WHEN 'de' THEN v_req.deputy_name || ' spielt für dich'
    WHEN 'pt' THEN v_req.deputy_name || ' vai tocar no teu lugar'
    ELSE v_req.deputy_name || ' will cover for you' END;
  -- Inserted here, not through bw_notify: its 'server' flag would let 089's
  -- server text trigger replace this line with a generic "Gig updated".
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  VALUES (v_req.replaces_user_id, v_req.band_id, 'event_update', left(v_head, 255), v_title || ' · ' || v_when,
          jsonb_build_object('event_id', v_req.event_id, 'kind', 'sub_booked', 'deputy_name', v_req.deputy_name),
          false, v_req.id, 'deputy_request');
  RETURN 1;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_booked_notify(uuid) FROM PUBLIC, anon, authenticated;

-- 233's reply, with the spot taken by the first yes.
CREATE OR REPLACE FUNCTION public.bw_deputy_request_reply(p_token text, p_answer text, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_view jsonb;
  v_row public.deputy_requests;
  v_spot public.deputy_requests;
  v_holder uuid;
  v_other uuid;
  v_new text := lower(btrim(coalesce(p_answer, '')));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_title text;
  v_date date;
  v_snap jsonb;
  v_ack boolean;
  v_booked boolean := false;
BEGIN
  IF v_new NOT IN ('available', 'maybe', 'unavailable') THEN
    RAISE EXCEPTION 'Answer must be available, maybe or unavailable' USING ERRCODE = '22023';
  END IF;
  -- 253: the spot's lock first (before any row lock: two subs answering at
  -- once wait here, in turn, and never hold each other's rows).
  SELECT * INTO v_spot FROM public.deputy_requests WHERE token = p_token;
  IF v_spot.id IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'bw_deputy_spot:' || v_spot.event_id::text || ':' || coalesce(v_spot.replaces_user_id::text, lower(btrim(coalesce(v_spot.role, '')))), 0));
  -- 233 (P11): lock first, then read. A withdrawal committed while this
  -- waited is seen (the view below runs after the lock), and the locked row's
  -- own status is checked: a reply never reopens a withdrawn request.
  SELECT * INTO v_row FROM public.deputy_requests WHERE token = p_token FOR UPDATE;
  v_view := public.bw_deputy_request_view(p_token);
  IF v_view IS NULL OR v_row.id IS NULL THEN RETURN NULL; END IF;
  IF (v_view->>'closed')::boolean OR v_row.status = 'cancelled' THEN
    RETURN v_view || coalesce(public.bw_deputy_request_extras(p_token), '{}'::jsonb);
  END IF;

  -- 253: a yes when another sub already holds the spot: "Already covered".
  IF v_new = 'available' AND v_row.status <> 'available' THEN
    SELECT r.id INTO v_holder FROM public.deputy_requests r
     WHERE r.id <> v_row.id AND r.status = 'available' AND public.bw_deputy_same_spot(r, v_row)
     LIMIT 1;
    IF v_holder IS NOT NULL THEN
      UPDATE public.deputy_requests
         SET status = 'cancelled', closed_reason = 'covered', reply_note = v_note,
             responded_at = now(), updated_at = now()
       WHERE id = v_row.id;
      RETURN public.bw_deputy_request_view(p_token) || coalesce(public.bw_deputy_request_extras(p_token), '{}'::jsonb);
    END IF;
    v_booked := true;
  END IF;

  v_snap := CASE WHEN v_new = 'unavailable' THEN NULL ELSE public.bw_deputy_event_snapshot(v_row.event_id) END;
  -- Same answer again after the gig changed = "still OK with the new details".
  v_ack := v_row.status = v_new AND v_new <> 'unavailable'
           AND jsonb_array_length(coalesce(v_view->'changes', '[]'::jsonb)) > 0;
  IF v_row.status = v_new AND v_row.reply_note IS NOT DISTINCT FROM v_note AND NOT v_ack THEN
    RETURN v_view || coalesce(public.bw_deputy_request_extras(p_token), '{}'::jsonb);
  END IF;

  UPDATE public.deputy_requests
     SET status = v_new, reply_note = v_note, answer_snapshot = v_snap,
         responded_at = now(), updated_at = now()
   WHERE id = v_row.id;

  -- 253: booked: the spot's other open requests close as covered.
  IF v_booked THEN
    FOR v_other IN
      SELECT r.id FROM public.deputy_requests r
       WHERE r.id <> v_row.id AND r.status IN ('pending', 'maybe') AND public.bw_deputy_same_spot(r, v_row)
       ORDER BY r.id
         FOR UPDATE
    LOOP
      UPDATE public.deputy_requests
         SET status = 'cancelled', closed_reason = 'covered', updated_at = now()
       WHERE id = v_other;
      PERFORM public.bw_deputy_covered_notify(v_other);
    END LOOP;
    PERFORM public.bw_deputy_booked_notify(v_row.id);
  END IF;

  -- Tell the band's admins when the answer changes or the deputy confirms
  -- the new details (not for a note edit).
  IF v_row.status IS DISTINCT FROM v_new OR v_ack THEN
    SELECT e.title, coalesce(e.event_date, e.date) INTO v_title, v_date FROM public.events e WHERE e.id = v_row.event_id;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
    SELECT bm.user_id, v_row.band_id, 'deputy_reply',
           CASE WHEN v_ack AND v_new = 'available' THEN v_row.deputy_name || ' is OK with the changes'
                WHEN v_ack THEN v_row.deputy_name || ' saw the changes, will confirm later'
                WHEN v_new = 'available' THEN v_row.deputy_name || ' said yes: booked'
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
             'booked', v_booked,
             'eventTitle', v_title
           )
      FROM public.band_members bm
     WHERE bm.band_id = v_row.band_id AND bm.role = 'admin' AND coalesce(bm.is_active, true);
  END IF;

  RETURN public.bw_deputy_request_view(p_token) || coalesce(public.bw_deputy_request_extras(p_token), '{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_reply(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_reply(text, text, text) TO anon, authenticated;

-- 3 ---------------------------------------------------------------------------
-- What the page adds to 182's view (left as it is): 'covered' and, for the
-- booked sub while the gig is on, 'setlist'. 182's view stays the gate: no
-- view (wrong token, orphaned, hidden), nothing here either.
CREATE OR REPLACE FUNCTION public.bw_deputy_request_extras(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
  v_row public.deputy_requests;
  v_list uuid;
  v_out jsonb;
BEGIN
  v := public.bw_deputy_request_view(p_token);
  IF v IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM public.deputy_requests WHERE token = p_token;
  -- Closed because another sub took the spot.
  v_out := jsonb_build_object('covered', v_row.status = 'cancelled' AND v_row.closed_reason = 'covered');
  -- D-16: the booked sub sees that gig's setlist while the gig is on (182's
  -- view closes a past, cancelled, hidden or orphaned request).
  IF v_row.status = 'available' AND NOT coalesce((v->>'closed')::boolean, false) AND (v->>'status') = 'available' THEN
    SELECT e.setlist_id INTO v_list FROM public.events e WHERE e.id = v_row.event_id;
    v_out := v_out || jsonb_build_object('setlist', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'title', s.title,
               'artist', nullif(btrim(coalesce(s.artist, '')), ''),
               'key', nullif(btrim(coalesce(s.key, '')), ''),
               'bpm', s.bpm,
               'set', ss.set_number
             ) ORDER BY ss.set_number NULLS FIRST, ss.position)
        FROM public.setlist_songs ss
        JOIN public.songs s ON s.id = ss.song_id
       WHERE v_list IS NOT NULL AND ss.setlist_id = v_list
    ), '[]'::jsonb));
  END IF;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_extras(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_extras(text) TO anon, authenticated;

-- 086's in-app Sub gigs list, with the same extras on every gig.
CREATE OR REPLACE FUNCTION public.bw_my_deputy_gigs()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'bands', coalesce((
      SELECT jsonb_agg(DISTINCT jsonb_build_object('band_name', b.name, 'deputy_name', d.name))
        FROM public.band_deputies d JOIN public.bands b ON b.id = d.band_id
       WHERE d.user_id = v_uid
    ), '[]'::jsonb),
    'gigs', coalesce((
      SELECT jsonb_agg(public.bw_deputy_request_view(r.token) || jsonb_build_object('id', r.id, 'token', r.token)
                         || coalesce(public.bw_deputy_request_extras(r.token), '{}'::jsonb)
                       ORDER BY coalesce(e.event_date, e.date), coalesce(e.start_time, e.time), r.created_at)
        FROM public.deputy_requests r
        JOIN public.band_deputies d ON d.id = r.deputy_id
        JOIN public.events e ON e.id = r.event_id
       WHERE d.user_id = v_uid
         AND coalesce(e.status, '') <> 'draft'
         AND (coalesce(e.event_date, e.date) IS NULL OR coalesce(e.event_date, e.date) >= current_date - 30)
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bw_my_deputy_gigs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_deputy_gigs() TO authenticated;

-- 4 ---------------------------------------------------------------------------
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
  IF NOT (public.bw_is_band_admin(v_band, auth.uid())
          OR EXISTS (SELECT 1 FROM public.event_members em WHERE em.event_id = p_event_id AND em.user_id = auth.uid())) THEN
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
REVOKE ALL ON FUNCTION public.bw_event_booked_subs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_booked_subs(uuid) TO authenticated;

-- 5 ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_covered_text()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_lang text;
  v_band text := coalesce(nullif(d ->> 'band_name', ''), 'The band');
  v_title text := coalesce(nullif(d ->> 'event_title', ''), 'Gig');
  v_date date;
  v_when text;
BEGIN
  IF coalesce(d ->> 'kind', '') <> 'covered' THEN RETURN NEW; END IF;
  SELECT lower(left(btrim(coalesce(p.preferred_language, '')), 2)) INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
  IF v_lang IS NULL OR v_lang NOT IN ('it', 'es', 'fr', 'de', 'pt') THEN
    RETURN NEW;
  END IF;
  BEGIN
    v_date := nullif(d ->> 'event_date', '')::date;
  EXCEPTION WHEN others THEN v_date := NULL;
  END;
  v_when := public.bw_i18n_short_date(v_date, v_lang);
  NEW.title := left(CASE v_lang
    WHEN 'it' THEN v_band || ' ha trovato un sostituto'
    WHEN 'es' THEN v_band || ' encontró un sustituto'
    WHEN 'fr' THEN v_band || ' a trouvé un remplaçant'
    WHEN 'de' THEN v_band || ' hat eine Vertretung gefunden'
    ELSE v_band || ' encontrou um substituto' END, 255);
  NEW.body := v_title || ' · ' || v_when || CASE v_lang
    WHEN 'it' THEN ': posto già coperto, grazie.'
    WHEN 'es' THEN ': ya está cubierto, gracias.'
    WHEN 'fr' THEN ' : c’est déjà couvert, merci.'
    WHEN 'de' THEN ': schon besetzt, danke.'
    ELSE ': já está coberto, obrigado.' END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_covered_text() FROM PUBLIC, anon, authenticated;

-- After 088's bw_notifications_deputy_text (BEFORE triggers run by name).
DROP TRIGGER IF EXISTS bw_notifications_deputy_text_covered ON public.notifications;
CREATE TRIGGER bw_notifications_deputy_text_covered
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type = 'deputy_gig_changed')
  EXECUTE FUNCTION public.bw_trg_deputy_covered_text();

NOTIFY pgrst, 'reload schema';

COMMIT;
