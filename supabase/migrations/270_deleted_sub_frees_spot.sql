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
--     accepted requests (pending, will confirm later, yes): every spot they
--     held is open again. A BEFORE DELETE trigger, so it runs while the sub's
--     row is still there: 086's cancel trigger tells a sub on BandWith that
--     the request was withdrawn, as when an admin cancels it.
--  2. bw_deputy_request_reply (253's body, two changes): a spot is held only
--     by a request whose sub still exists (deputy_id not null), so a request
--     left 'available' by a sub deleted before 270 no longer blocks a yes; and
--     when a yes takes the spot, such a leftover of that spot closes
--     (cancelled, nobody to tell), so the gig lists one sub for it.
--
-- No row is changed by the migration itself (leftovers close when the next
-- sub takes their spot). Same signature and grants as 253. No table, column,
-- policy or grant change. Safe to run more than once.
-- Needs 253 (bw_deputy_same_spot, bw_deputy_covered_notify,
-- bw_deputy_booked_notify, bw_deputy_request_extras, closed_reason).
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_deputy_same_spot(public.deputy_requests, public.deputy_requests)') IS NULL
     OR to_regprocedure('public.bw_deputy_covered_notify(uuid)') IS NULL
     OR to_regprocedure('public.bw_deputy_booked_notify(uuid)') IS NULL
     OR to_regprocedure('public.bw_deputy_request_extras(text)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                      AND table_name = 'deputy_requests' AND column_name = 'closed_reason') THEN
    RAISE EXCEPTION '270 needs 253 (bw_deputy_same_spot, bw_deputy_covered_notify, bw_deputy_booked_notify, bw_deputy_request_extras, deputy_requests.closed_reason)';
  END IF;
END
$g$;

-- 1 ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_deleted_free_spots()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- urgent 12-20 #296: the sub's open and accepted requests are withdrawn,
  -- so each spot they held is open again for the next yes.
  UPDATE public.deputy_requests
     SET status = 'cancelled', updated_at = now()
   WHERE deputy_id = OLD.id AND status IN ('pending', 'maybe', 'available');
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_deleted_free_spots() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_deputy_deleted_free_spots ON public.band_deputies;
CREATE TRIGGER bw_deputy_deleted_free_spots
  BEFORE DELETE ON public.band_deputies
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_deleted_free_spots();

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
