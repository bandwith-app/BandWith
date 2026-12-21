-- ============================================================================
-- 292 · Lineup spots: who leaves frees their gigs, a sub's yes keeps its pay,
--       a move never loses the first request, a sub with no account is told
--       (Dec 20 feedback, block 5 H2: cases 192, 196, 197, 282, 289)
-- ----------------------------------------------------------------------------
-- 1. 197 · An accepted fee stays. bw_deputy_request_open (178's body) reused a
--    live request for the same sub and gig and wrote the fee sent with the
--    call over it, whatever the sub had answered: "Find a sub" opened on a slow
--    connection showed a sub who had said yes for $300 as never asked, and a
--    tap sent the usual $200 over the agreed $300, still 'available', telling
--    nobody. Now a request the sub said yes to ('available') keeps its fee,
--    part and spot: the call returns it as it is.
-- 2. 196 · Moving a sub's request to another musician's spot of the same gig
--    is one step: bw_deputy_request_move(request, spot, part, fee) withdraws
--    the old request and opens the new one in the same transaction. If the new
--    one can't be made (the gig became a quote, the sub was deleted...), the
--    whole call fails and the first request stays as it was (before: the app
--    cancelled first, then the create failed, and the sub lost both). The sub
--    hears it once: the new request (086's push for a sub on BandWith); the
--    old one goes quietly (270's flag, as a delete).
-- 3. 192 / 289 · Someone leaves the band (removed by an admin or leaving
--    themselves; the row deleted or set inactive): their answers for the
--    band's events still to come (the band's today, 216's zone) become
--    'declined', so the gig no longer counts them as playing and "Find a sub"
--    is offered for their spot (the row stays: role and part are the spot's).
--    A gig already played keeps its lineup (fees, payouts, history). The
--    band's other admins get a push naming the gigs that now need someone
--    ("Jonah left the band · 2 gigs need bass: Club night (Jan 15), ..."), in
--    their language, as a member_dropped_out notice (pushed since 068); the
--    admin who removed them already saw the list in the app. Nothing for a
--    band being deleted or an account being deleted (180 tells the band).
-- 4. 282 / 193 · A sub with no BandWith account is told by email when a
--    request of theirs is withdrawn (cancelled from pending, will confirm
--    later or yes; not "Already covered", not a move): taken off the lineup,
--    the request cancelled in "Find a sub", or the sub deleted from Subs
--    (270's delete cancels them). Before, only a sub on BandWith heard it.
--    The email waits in sub_email_outbox (server only: what is sent, to whom,
--    once) and send-email (type sub_notice) sends it after commit; a leaked
--    dispatch secret can only send a row already queued, once.
--
-- Additive: one table (server only, RLS on, no policy, no grant), functions
-- and triggers. No row is changed by the migration itself. Safe to run more
-- than once. Needs 178 (bw_event_deputy_hidden), 086 (bw_deputy_notify), 270
-- (bw.deputy_deleting); uses 216's bw_band_time_zone, 088's
-- bw_i18n_short_date and 063's bw_dispatch_email when they are there.
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_event_deputy_hidden(uuid)') IS NULL
     OR to_regprocedure('public.bw_deputy_notify(uuid, text, text[])') IS NULL
     OR to_regprocedure('public.bw_trg_deputy_deleted_free_spots()') IS NULL THEN
    RAISE EXCEPTION '292 needs 178 (bw_event_deputy_hidden), 086 (bw_deputy_notify) and 270 (bw_trg_deputy_deleted_free_spots)';
  END IF;
END
$g$;

-- 1 ---------------------------------------------------------------------------
-- 178's body; a request the sub said yes to is returned as it is (197).
CREATE OR REPLACE FUNCTION public.bw_deputy_request_open(
  p_event_id uuid,
  p_deputy_id uuid,
  p_replaces_user_id uuid DEFAULT NULL,
  p_role text DEFAULT NULL,
  p_fee numeric DEFAULT NULL
)
RETURNS TABLE (id uuid, token text, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
  v_currency text;
  v_name text;
  v_row public.deputy_requests;
BEGIN
  SELECT e.band_id, e.currency INTO v_band, v_currency FROM public.events e WHERE e.id = p_event_id;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF public.bw_event_deputy_hidden(p_event_id) THEN
    RAISE EXCEPTION 'This gig is still a quote: ask a deputy once it is confirmed' USING ERRCODE = '42501';
  END IF;
  SELECT d.name INTO v_name FROM public.band_deputies d WHERE d.id = p_deputy_id AND d.band_id = v_band;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Deputy not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT r.* INTO v_row FROM public.deputy_requests r
   WHERE r.event_id = p_event_id AND r.deputy_id = p_deputy_id AND r.status <> 'cancelled'
   ORDER BY r.created_at DESC LIMIT 1;

  IF v_row.id IS NULL THEN
    INSERT INTO public.deputy_requests (band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered, currency, created_by)
    VALUES (v_band, p_event_id, p_deputy_id, v_name, p_replaces_user_id, nullif(left(btrim(coalesce(p_role, '')), 120), ''),
            CASE WHEN p_fee >= 0 THEN p_fee END, left(v_currency, 8), auth.uid())
    RETURNING * INTO v_row;
    PERFORM public.bw_deputy_notify(v_row.id, 'request');
  ELSIF v_row.status = 'available' THEN
    -- 292 (case 197): the sub said yes to this fee, part and spot: they stay.
    -- Another fee is a new request, after this one is cancelled.
    NULL;
  ELSE
    UPDATE public.deputy_requests r
       SET deputy_name = v_name,
           replaces_user_id = coalesce(p_replaces_user_id, r.replaces_user_id),
           role = coalesce(nullif(left(btrim(coalesce(p_role, '')), 120), ''), r.role),
           fee_offered = CASE WHEN p_fee >= 0 THEN p_fee ELSE r.fee_offered END,
           updated_at = now()
     WHERE r.id = v_row.id
    RETURNING * INTO v_row;
  END IF;

  RETURN QUERY SELECT v_row.id, v_row.token, v_row.status;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_open(uuid, uuid, uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_open(uuid, uuid, uuid, text, numeric) TO authenticated;

-- 2 ---------------------------------------------------------------------------
-- A sub asked for one musician's spot, asked for another's on the same gig
-- instead (196): all or nothing. The open reuses a live request of the same
-- sub and gig, so the old one is withdrawn first, inside this call: if the new
-- one fails, the withdrawal is rolled back with it.
CREATE OR REPLACE FUNCTION public.bw_deputy_request_move(
  p_request_id uuid,
  p_replaces_user_id uuid,
  p_role text DEFAULT NULL,
  p_fee numeric DEFAULT NULL
)
RETURNS TABLE (id uuid, token text, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.deputy_requests;
  v_deleting text := current_setting('bw.deputy_deleting', true);
  v_moving text := current_setting('bw.deputy_moving', true);
BEGIN
  SELECT * INTO v_old FROM public.deputy_requests r WHERE r.id = p_request_id FOR UPDATE;
  IF v_old.id IS NULL OR NOT public.bw_is_band_admin(v_old.band_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_old.deputy_id IS NULL THEN
    RAISE EXCEPTION 'Deputy not found' USING ERRCODE = 'P0002';
  END IF;
  -- A yes is a booking: cancelled on purpose first, never moved by this.
  IF v_old.status NOT IN ('pending', 'maybe', 'unavailable') THEN
    RAISE EXCEPTION 'Only a request not yet accepted can move' USING ERRCODE = '22023';
  END IF;
  -- Quiet: 086's cancel trigger (270's flag) sends no "withdrawn", and 292's
  -- email to a sub with no account (bw.deputy_moving) sends nothing. The sub
  -- hears of the new request only.
  PERFORM set_config('bw.deputy_deleting', '1', true);
  PERFORM set_config('bw.deputy_moving', '1', true);
  UPDATE public.deputy_requests r SET status = 'cancelled', updated_at = now() WHERE r.id = v_old.id;
  PERFORM set_config('bw.deputy_deleting', coalesce(v_deleting, ''), true);
  PERFORM set_config('bw.deputy_moving', coalesce(v_moving, ''), true);
  RETURN QUERY SELECT o.id, o.token, o.status
    FROM public.bw_deputy_request_open(v_old.event_id, v_old.deputy_id, p_replaces_user_id, p_role, p_fee) o;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_move(uuid, uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_move(uuid, uuid, text, numeric) TO authenticated;

-- 3 ---------------------------------------------------------------------------
-- The admins' notice, in the reader's language.
CREATE OR REPLACE FUNCTION public.bw_left_band_text(p_key text, p_lang text, p_name text, p_n int, p_instr text, p_list text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE p_key
    WHEN 'left' THEN CASE p_lang
      WHEN 'it' THEN p_name || ' ha lasciato la band'
      WHEN 'es' THEN p_name || ' dejó la banda'
      WHEN 'fr' THEN p_name || ' a quitté le groupe'
      WHEN 'de' THEN p_name || ' hat die Band verlassen'
      WHEN 'pt' THEN p_name || ' saiu da banda'
      ELSE p_name || ' left the band' END
    WHEN 'removed' THEN CASE p_lang
      WHEN 'it' THEN p_name || ' non è più nella band'
      WHEN 'es' THEN p_name || ' ya no está en la banda'
      WHEN 'fr' THEN p_name || ' ne fait plus partie du groupe'
      WHEN 'de' THEN p_name || ' ist nicht mehr in der Band'
      WHEN 'pt' THEN p_name || ' não está mais na banda'
      ELSE p_name || ' is no longer in the band' END
    ELSE CASE p_lang
      WHEN 'it' THEN CASE WHEN p_n = 1 THEN '1 gig da coprire' ELSE p_n || ' gig da coprire' END
                     || coalesce(' (' || p_instr || ')', '') || ': ' || p_list || '.'
      WHEN 'es' THEN CASE WHEN p_n = 1 THEN '1 concierto por cubrir' ELSE p_n || ' conciertos por cubrir' END
                     || coalesce(' (' || p_instr || ')', '') || ': ' || p_list || '.'
      WHEN 'fr' THEN CASE WHEN p_n = 1 THEN '1 concert à couvrir' ELSE p_n || ' concerts à couvrir' END
                     || coalesce(' (' || p_instr || ')', '') || ' : ' || p_list || '.'
      WHEN 'de' THEN CASE WHEN p_n = 1 THEN '1 Gig braucht Ersatz' ELSE p_n || ' Gigs brauchen Ersatz' END
                     || coalesce(' (' || p_instr || ')', '') || ': ' || p_list || '.'
      WHEN 'pt' THEN CASE WHEN p_n = 1 THEN '1 show para cobrir' ELSE p_n || ' shows para cobrir' END
                     || coalesce(' (' || p_instr || ')', '') || ': ' || p_list || '.'
      ELSE CASE WHEN p_n = 1 THEN '1 gig needs ' ELSE p_n || ' gigs need ' END
           || coalesce(lower(p_instr), 'a sub') || ': ' || p_list || '.' END
  END
$$;
REVOKE ALL ON FUNCTION public.bw_left_band_text(text, text, text, int, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_band_member_left_spots()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_actor uuid := auth.uid();
  v_today date;
  v_band text;
  v_name text;
  v_instr text;
  v_gigs jsonb;
  v_n int;
  v_to uuid;
  v_lang text;
  v_list text;
  v_removed boolean;
  v_gone boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    r := OLD;
    IF NOT coalesce(OLD.is_active, true) THEN RETURN NULL; END IF;
  ELSE
    r := NEW;
    IF coalesce(NEW.is_active, true) OR NOT coalesce(OLD.is_active, true) THEN RETURN NULL; END IF;
  END IF;
  IF r.user_id IS NULL THEN RETURN NULL; END IF;
  -- The band itself is being deleted: nothing to free.
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = r.band_id;
  IF v_band IS NULL THEN RETURN NULL; END IF;
  -- Still in the band through another row: nothing left.
  IF EXISTS (SELECT 1 FROM public.band_members bm
              WHERE bm.band_id = r.band_id AND bm.user_id = r.user_id AND coalesce(bm.is_active, true)) THEN
    RETURN NULL;
  END IF;
  IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NOT NULL THEN
    v_today := (now() AT TIME ZONE public.bw_band_time_zone(r.band_id))::date;
  ELSE
    v_today := current_date;
  END IF;

  -- 292 (cases 192, 289): their answers for the band's events still to come
  -- become "can't make it": the gig no longer counts them, and "Find a sub"
  -- is offered for their spot. A gig already played keeps its lineup.
  WITH freed AS (
    UPDATE public.event_members em
       SET status = 'declined', responded_at = now()
      FROM public.events e
     WHERE em.event_id = e.id AND em.user_id = r.user_id AND e.band_id = r.band_id
       AND lower(btrim(coalesce(em.status::text, ''))) <> 'declined'
       AND lower(btrim(coalesce(e.status::text, ''))) NOT IN ('cancelled', 'canceled', 'completed')
       AND (coalesce(e.event_date, e.date) IS NULL OR coalesce(e.event_date, e.date) >= v_today)
    RETURNING e.id, e.title, coalesce(e.event_date, e.date) AS day, lower(coalesce(e.event_type::text, 'gig')) AS kind
  )
  SELECT jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'date', f.day) ORDER BY f.day NULLS LAST, f.title)
    INTO v_gigs
    FROM freed f WHERE f.kind <> 'rehearsal';

  v_n := coalesce(jsonb_array_length(v_gigs), 0);
  IF v_n = 0 THEN RETURN NULL; END IF;
  -- An account being deleted: 180 tells the band (with no name); nothing more.
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = r.user_id) THEN RETURN NULL; END IF;
  IF to_regclass('public.account_deletions_pending') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.account_deletions_pending d WHERE d.user_id = $1 AND d.committed_at IS NOT NULL)'
      INTO v_gone USING r.user_id;
    IF v_gone THEN RETURN NULL; END IF;
  END IF;

  -- The admins (not the one who removed them: they saw the gigs in the app)
  -- get a push naming the gigs that need someone. A notice that fails never
  -- blocks the removal.
  BEGIN
    v_name := coalesce(public.bw_display_name(r.user_id), 'A member');
    v_instr := nullif(btrim(coalesce(r.instrument::text, '')), '');
    v_removed := v_actor IS NOT NULL AND v_actor <> r.user_id;
    FOR v_to, v_lang IN
      SELECT bm.user_id, lower(left(btrim(coalesce(p.preferred_language, '')), 2))
        FROM public.band_members bm
        LEFT JOIN public.profiles p ON p.id = bm.user_id
       WHERE bm.band_id = r.band_id AND bm.role = 'admin' AND coalesce(bm.is_active, true)
         AND bm.user_id <> r.user_id AND bm.user_id IS DISTINCT FROM v_actor
    LOOP
      -- US English "Jan 15"; the other languages as 088 writes their dates.
      SELECT string_agg(g ->> 'title' || coalesce(' (' || CASE
                WHEN v_lang IN ('it', 'es', 'fr', 'de', 'pt') AND to_regprocedure('public.bw_i18n_short_date(date, text)') IS NOT NULL
                  THEN public.bw_i18n_short_date((g ->> 'date')::date, v_lang)
                ELSE to_char((g ->> 'date')::date, 'Mon FMDD') END || ')', ''), ', ' ORDER BY o)
             || CASE WHEN v_n > 3 THEN ', …' ELSE '' END
        INTO v_list
        FROM jsonb_array_elements(v_gigs) WITH ORDINALITY AS x(g, o) WHERE o <= 3;
      PERFORM public.bw_notify(
        ARRAY[v_to], r.band_id, 'member_dropped_out',
        public.bw_left_band_text(CASE WHEN v_removed THEN 'removed' ELSE 'left' END, v_lang, v_name, v_n, v_instr, v_list),
        public.bw_left_band_text('gigs', v_lang, v_name, v_n, v_instr, v_list),
        jsonb_build_object('kind', 'left_band', 'member_name', v_name, 'band_name', v_band, 'instrument', v_instr,
                           'count', v_n, 'event_ids', (SELECT jsonb_agg(g -> 'id') FROM jsonb_array_elements(v_gigs) g),
                           'event_id', v_gigs -> 0 ->> 'id', 'event_title', v_gigs -> 0 ->> 'title', 'removed', v_removed),
        (v_gigs -> 0 ->> 'id')::uuid, 'event');
    END LOOP;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'bw_trg_band_member_left_spots notice: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_band_member_left_spots() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_band_member_left_spots ON public.band_members;
CREATE TRIGGER bw_band_member_left_spots
  AFTER DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_member_left_spots();

-- 4 ---------------------------------------------------------------------------
-- What send-email sends a sub with no account, once (server only).
CREATE TABLE IF NOT EXISTS public.sub_email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- No key: the request may go later (a gig deleted), the email still names it.
  request_id uuid NOT NULL,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('withdrawn')),
  email text NOT NULL CHECK (length(email) <= 200),
  deputy_name text,
  band_name text,
  event_title text,
  event_date date,
  venue text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (request_id, kind)
);
ALTER TABLE public.sub_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_email_outbox FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_deputy_withdrawn_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dep record;
  v_ev record;
  v_band text;
  v_today date;
  v_id uuid;
BEGIN
  IF NOT (NEW.status = 'cancelled' AND OLD.status IN ('pending', 'maybe', 'available')) THEN RETURN NULL; END IF;
  -- "Already covered" (the sub sees it on their page) and a move (the new
  -- request is what they hear about) send nothing.
  IF NEW.closed_reason IS NOT NULL THEN RETURN NULL; END IF;
  IF coalesce(current_setting('bw.deputy_moving', true), '') = '1' THEN RETURN NULL; END IF;
  BEGIN
    -- Read while the sub is still there: a delete from Subs (270) withdraws
    -- their requests in its BEFORE DELETE trigger.
    SELECT d.user_id, btrim(coalesce(d.email, '')) AS email INTO v_dep FROM public.band_deputies d WHERE d.id = NEW.deputy_id;
    -- On BandWith: 086's push. No address: the app offers the message.
    IF v_dep IS NULL OR v_dep.user_id IS NOT NULL OR v_dep.email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN RETURN NULL; END IF;
    SELECT e.title, coalesce(e.event_date, e.date) AS day,
           nullif(concat_ws(', ', nullif(btrim(coalesce(e.venue_name, '')), ''), nullif(btrim(coalesce(e.venue_city, '')), '')), '') AS venue
      INTO v_ev FROM public.events e WHERE e.id = NEW.event_id;
    IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NOT NULL THEN
      v_today := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;
    ELSE
      v_today := current_date;
    END IF;
    -- A gig already played: nothing to call off.
    IF v_ev.day IS NOT NULL AND v_ev.day < v_today THEN RETURN NULL; END IF;
    SELECT b.name INTO v_band FROM public.bands b WHERE b.id = NEW.band_id;
    INSERT INTO public.sub_email_outbox (request_id, band_id, kind, email, deputy_name, band_name, event_title, event_date, venue)
    VALUES (NEW.id, NEW.band_id, 'withdrawn', left(v_dep.email, 200), NEW.deputy_name, v_band, v_ev.title, v_ev.day, left(v_ev.venue, 200))
    ON CONFLICT (request_id, kind) DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NOT NULL AND to_regprocedure('public.bw_dispatch_email(text, jsonb)') IS NOT NULL THEN
      PERFORM public.bw_dispatch_email('sub_notice', jsonb_build_object('outboxId', v_id));
    END IF;
  EXCEPTION WHEN others THEN
    -- An email that can't be queued never blocks the withdrawal.
    RAISE WARNING 'bw_trg_deputy_withdrawn_email: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_withdrawn_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_deputy_withdrawn_email ON public.deputy_requests;
CREATE TRIGGER bw_deputy_withdrawn_email
  AFTER UPDATE OF status ON public.deputy_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_withdrawn_email();

-- send-email (service role) reads a queued row and marks it sent, once.
CREATE OR REPLACE FUNCTION public.bw_sub_email_claim(p_id uuid)
RETURNS SETOF public.sub_email_outbox
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.sub_email_outbox SET sent_at = now()
   WHERE id = p_id AND sent_at IS NULL
  RETURNING *;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_claim(uuid) TO service_role;

-- When the email could not go out, the row is claimable again.
CREATE OR REPLACE FUNCTION public.bw_sub_email_release(p_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.sub_email_outbox SET sent_at = NULL WHERE id = p_id;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_release(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_release(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
