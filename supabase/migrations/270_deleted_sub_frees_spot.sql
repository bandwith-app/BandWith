-- ============================================================================
-- 270 · A sub deleted from Subs frees every spot they held (urgent 12-20 #296,
--       X-sub-slot)
-- ----------------------------------------------------------------------------
-- Before: deputy_requests.deputy_id is ON DELETE SET NULL (084). Nina (sub)
-- said yes for Marta's spot; the admin deleted Nina from Subs; her request
-- stayed 'available' with no sub attached. Sam, asked for the same spot,
-- pressed yes: 253's reply found Nina's request holding the spot and closed
-- Sam's as covered ("Already covered"). Nothing in the app frees that row.
--
-- After:
--  1. Deleting a sub (band_deputies) first cancels that sub's open and
--     accepted requests (pending, will confirm later, yes) for gigs still to
--     come (the band's today, 216's zone): every spot they held is open
--     again, each spot taken with 253's lock first. A gig already played
--     keeps its booking (fees, history). A BEFORE DELETE trigger, so it runs
--     while the sub's row is still there, named bw_band_deputy_delete_free_
--     spots so it fires before 182's bw_band_deputy_delete_rotate (which
--     row-locks the same requests): spot locks, then rows, as the reply, so
--     the two never deadlock. A sub on BandWith hears it once: 086's cancel
--     trigger is re-created to stay quiet while a sub is being deleted
--     (transaction-local flag bw.deputy_deleting), and the delete sends one
--     notice for the requests it really withdrew (one: 086's "withdrawn";
--     several: one line, in their language; none: nothing). A notice that
--     fails never blocks the delete.
--  2. bw_deputy_request_reply (253's body, three changes): a spot is held
--     only by a request whose sub still exists (deputy_id not null), so a
--     request left 'available' by a sub deleted before 270 no longer blocks a
--     yes; when a yes takes the spot, such a leftover of that spot closes
--     (cancelled, nobody to tell), so the gig lists one sub for it; and a
--     leftover's own link answers withdrawn, never "You're in".
--
-- No row is changed by the migration itself (leftovers close when the next
-- sub takes their spot). Same signatures and grants as 253 and 086. No
-- table, column, policy or grant change. Safe to run more than once.
-- Needs 253 (bw_deputy_same_spot, bw_deputy_covered_notify,
-- bw_deputy_booked_notify, bw_deputy_request_extras, closed_reason) and
-- 086 (bw_deputy_notify). Uses 216's bw_band_time_zone when it is there.
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_deputy_same_spot(public.deputy_requests, public.deputy_requests)') IS NULL
     OR to_regprocedure('public.bw_deputy_covered_notify(uuid)') IS NULL
     OR to_regprocedure('public.bw_deputy_booked_notify(uuid)') IS NULL
     OR to_regprocedure('public.bw_deputy_request_extras(text)') IS NULL
     OR to_regprocedure('public.bw_deputy_notify(uuid, text, text[])') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                      AND table_name = 'deputy_requests' AND column_name = 'closed_reason') THEN
    RAISE EXCEPTION '270 needs 253 (bw_deputy_same_spot, bw_deputy_covered_notify, bw_deputy_booked_notify, bw_deputy_request_extras, deputy_requests.closed_reason)';
  END IF;
END
$g$;

-- 1 ---------------------------------------------------------------------------
-- 086's cancel trigger, unchanged but for one line: while a sub is being
-- deleted (270's flag, transaction-local) it sends nothing; the delete sends
-- one notice for all of that sub's withdrawn requests.
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_request_cancelled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 270: a sub deleted from Subs hears it once (bw_trg_deputy_deleted_free_spots).
  IF coalesce(current_setting('bw.deputy_deleting', true), '') = '1' THEN RETURN NEW; END IF;
  IF NEW.status = 'cancelled' AND OLD.status IN ('pending', 'available', 'maybe') THEN
    PERFORM public.bw_deputy_notify(NEW.id, 'withdrawn');
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_deputy_request_cancelled: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_request_cancelled() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_deputy_deleted_free_spots()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date;
  v_asked uuid[];
  v_ids uuid[];
  v_spot text;
  v_uid uuid;
  v_band text;
  v_flag text := current_setting('bw.deputy_deleting', true);
BEGIN
  -- urgent 12-20 #296: the sub's open and accepted requests for gigs still
  -- to come are withdrawn, so each spot they held is open again for the next
  -- yes. A gig already played keeps its booking (fees, history, profit).
  -- The band's today where 216's zone is there, else the server's.
  IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NOT NULL THEN
    v_today := (now() AT TIME ZONE public.bw_band_time_zone(OLD.band_id))::date;
  ELSE
    v_today := current_date;
  END IF;
  -- The spots to lock: 'unavailable' too, as 253's reply can still turn it
  -- to yes (third review); the update below reads again after the locks.
  SELECT array_agg(r.id ORDER BY r.id) INTO v_asked
    FROM public.deputy_requests r
    JOIN public.events e ON e.id = r.event_id
   WHERE r.deputy_id = OLD.id AND r.status IN ('pending', 'maybe', 'available', 'unavailable')
     AND (coalesce(e.event_date, e.date) IS NULL OR coalesce(e.event_date, e.date) >= v_today);
  IF v_asked IS NULL THEN RETURN OLD; END IF;
  -- 253's lock of each spot, in one order, before any row (as the reply).
  -- This trigger's name sorts before 182's bw_band_deputy_delete_rotate,
  -- which row-locks the sub's requests: BEFORE triggers fire by name, so
  -- the spot locks come first here too, and a yes for the same spot at the
  -- same time waits instead of deadlocking (second review of 270).
  FOR v_spot IN
    SELECT DISTINCT 'bw_deputy_spot:' || r.event_id::text || ':' || coalesce(r.replaces_user_id::text, lower(btrim(coalesce(r.role, ''))))
      FROM public.deputy_requests r WHERE r.id = ANY (v_asked)
     ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_spot, 0));
  END LOOP;
  -- 086's cancel trigger stays quiet for these: one notice below.
  PERFORM set_config('bw.deputy_deleting', '1', true);
  -- Only the rows this delete really withdrew (one changed meanwhile, e.g.
  -- answered no, is neither written nor counted).
  WITH done AS (
    UPDATE public.deputy_requests
       SET status = 'cancelled', updated_at = now()
     WHERE id = ANY (v_asked) AND status IN ('pending', 'maybe', 'available')
    RETURNING id
  )
  SELECT array_agg(id ORDER BY id) INTO v_ids FROM done;
  PERFORM set_config('bw.deputy_deleting', coalesce(v_flag, ''), true);
  -- A sub on BandWith hears it once: one request as 086 says it, several in
  -- one line; none withdrawn, nothing. A notice that fails never blocks the
  -- delete (as 086's cancel trigger).
  BEGIN
    IF cardinality(v_ids) = 1 THEN
      PERFORM public.bw_deputy_notify(v_ids[1], 'withdrawn');
    ELSIF cardinality(v_ids) > 1 AND OLD.user_id IS NOT NULL THEN
      v_uid := OLD.user_id;
      SELECT b.name INTO v_band FROM public.bands b WHERE b.id = OLD.band_id;
      PERFORM public.bw_notify(
        ARRAY[v_uid], NULL, 'deputy_gig_changed',
        coalesce(v_band, 'The band') || ' no longer needs you',
        'Your requests for ' || cardinality(v_ids) || ' gigs were withdrawn.',
        jsonb_build_object('kind', 'sub_removed', 'band_name', v_band, 'count', cardinality(v_ids)),
        NULL, NULL, NULL);
    END IF;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_trg_deputy_deleted_free_spots notice: %', SQLERRM;
  END;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_deleted_free_spots() FROM PUBLIC, anon, authenticated;

-- Named to fire before 182's bw_band_deputy_delete_rotate (BEFORE triggers
-- fire in name order): the spot locks before that trigger's row locks.
DROP TRIGGER IF EXISTS bw_deputy_deleted_free_spots ON public.band_deputies;
DROP TRIGGER IF EXISTS bw_band_deputy_delete_free_spots ON public.band_deputies;
CREATE TRIGGER bw_band_deputy_delete_free_spots
  BEFORE DELETE ON public.band_deputies
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_deleted_free_spots();

-- The one notice in the reader's language (088 rewrites deputy pushes by
-- kind and knows no 'sub_removed'; this runs after it, by name, as 253's).
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_removed_text()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_lang text;
  v_band text := coalesce(nullif(d ->> 'band_name', ''), 'The band');
  v_n text := coalesce(nullif(d ->> 'count', ''), '?');
BEGIN
  IF coalesce(d ->> 'kind', '') <> 'sub_removed' THEN RETURN NEW; END IF;
  SELECT lower(left(btrim(coalesce(p.preferred_language, '')), 2)) INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
  NEW.title := left(CASE v_lang
    WHEN 'it' THEN v_band || ' non ha più bisogno di te'
    WHEN 'es' THEN v_band || ' ya no te necesita'
    WHEN 'fr' THEN v_band || ' n''a plus besoin de toi'
    WHEN 'de' THEN v_band || ' braucht dich nicht mehr'
    WHEN 'pt' THEN v_band || ' não precisa mais de você'
    ELSE v_band || ' no longer needs you' END, 255);
  NEW.body := CASE v_lang
    WHEN 'it' THEN 'Le tue richieste per ' || v_n || ' date sono state ritirate.'
    WHEN 'es' THEN 'Tus solicitudes para ' || v_n || ' fechas se han retirado.'
    WHEN 'fr' THEN 'Tes demandes pour ' || v_n || ' dates ont été retirées.'
    WHEN 'de' THEN 'Deine Anfragen für ' || v_n || ' Termine wurden zurückgezogen.'
    WHEN 'pt' THEN 'Seus pedidos para ' || v_n || ' datas foram retirados.'
    ELSE 'Your requests for ' || v_n || ' gigs were withdrawn.' END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_removed_text() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_deputy_text_removed ON public.notifications;
CREATE TRIGGER bw_notifications_deputy_text_removed
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type = 'deputy_gig_changed')
  EXECUTE FUNCTION public.bw_trg_deputy_removed_text();

-- 2 ---------------------------------------------------------------------------
-- 253's reply: a spot is held only by a sub who still exists.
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
  -- 270: the sub was deleted from Subs (before 270, so the row is still
  -- open): withdrawn, nothing written, never "You're in".
  IF v_row.deputy_id IS NULL THEN
    RETURN v_view || jsonb_build_object('closed', true, 'removed', true)
           || coalesce(public.bw_deputy_request_extras(p_token), '{}'::jsonb);
  END IF;

  -- 253: a yes when another sub already holds the spot: "Already covered".
  -- 270 (urgent 12-20 #296): only a sub who still exists holds it. A request
  -- left 'available' by a sub deleted from Subs before 270 (no sub attached)
  -- no longer blocks the next yes.
  IF v_new = 'available' AND v_row.status <> 'available' THEN
    SELECT r.id INTO v_holder FROM public.deputy_requests r
     WHERE r.id <> v_row.id AND r.status = 'available' AND r.deputy_id IS NOT NULL
       AND public.bw_deputy_same_spot(r, v_row)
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
    -- 270: the spot's request still marked booked for a sub deleted before
    -- 270 closes too (nobody to tell): the gig's subs and fees list one sub.
    UPDATE public.deputy_requests r
       SET status = 'cancelled', updated_at = now()
     WHERE r.id <> v_row.id AND r.status = 'available' AND r.deputy_id IS NULL
       AND public.bw_deputy_same_spot(r, v_row);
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

NOTIFY pgrst, 'reload schema';

COMMIT;
