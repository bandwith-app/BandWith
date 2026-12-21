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
-- The instrument as the reader says it (review of #736, L7): the usual
-- English names in the reader's language; anything else as written. In
-- English it is lowercased inside a sentence ("2 gigs need bass"), except a
-- name in capitals (DJ).
CREATE OR REPLACE FUNCTION public.bw_instrument_text(p_instr text, p_lang text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH i AS (SELECT nullif(btrim(coalesce(p_instr, '')), '') AS raw)
  SELECT CASE
    WHEN i.raw IS NULL THEN NULL
    WHEN coalesce(p_lang, 'en') NOT IN ('it', 'es', 'fr', 'de', 'pt') THEN
      CASE WHEN i.raw = upper(i.raw) THEN i.raw ELSE lower(i.raw) END
    ELSE coalesce(('{
      "vocals": {"it": "Voci", "es": "Voces", "fr": "Voix", "de": "Gesang", "pt": "Vozes"},
      "voice": {"it": "Voci", "es": "Voces", "fr": "Voix", "de": "Gesang", "pt": "Vozes"},
      "guitar": {"it": "Chitarra", "es": "Guitarra", "fr": "Guitare", "de": "Gitarre", "pt": "Guitarra"},
      "bass": {"it": "Basso", "es": "Bajo", "fr": "Basse", "de": "Bass", "pt": "Baixo"},
      "drums": {"it": "Batteria", "es": "Batería", "fr": "Batterie", "de": "Schlagzeug", "pt": "Bateria"},
      "keys": {"it": "Tastiere", "es": "Teclados", "fr": "Claviers", "de": "Keys", "pt": "Teclado"},
      "keyboards": {"it": "Tastiere", "es": "Teclados", "fr": "Claviers", "de": "Keys", "pt": "Teclado"},
      "sax": {"it": "Sax", "es": "Saxo", "fr": "Saxo", "de": "Sax", "pt": "Sax"},
      "saxophone": {"it": "Sax", "es": "Saxo", "fr": "Saxo", "de": "Sax", "pt": "Sax"},
      "piano": {"it": "Piano", "es": "Piano", "fr": "Piano", "de": "Klavier", "pt": "Piano"},
      "trumpet": {"it": "Tromba", "es": "Trompeta", "fr": "Trompette", "de": "Trompete", "pt": "Trompete"},
      "violin": {"it": "Violino", "es": "Violín", "fr": "Violon", "de": "Geige", "pt": "Violino"},
      "cello": {"it": "Violoncello", "es": "Violonchelo", "fr": "Violoncelle", "de": "Cello", "pt": "Violoncelo"},
      "dj": {"it": "DJ", "es": "DJ", "fr": "DJ", "de": "DJ", "pt": "DJ"},
      "producer": {"it": "Produttore", "es": "Productor", "fr": "Producteur", "de": "Produzent", "pt": "Produtor"},
      "percussion": {"it": "Percussioni", "es": "Percusión", "fr": "Percussions", "de": "Percussion", "pt": "Percussão"},
      "trombone": {"it": "Trombone", "es": "Trombón", "fr": "Trombone", "de": "Posaune", "pt": "Trombone"},
      "double bass": {"it": "Contrabbasso", "es": "Contrabajo", "fr": "Contrebasse", "de": "Kontrabass", "pt": "Contrabaixo"}
    }'::jsonb -> lower(i.raw) ->> p_lang), i.raw)
  END
  FROM i
$$;
REVOKE ALL ON FUNCTION public.bw_instrument_text(text, text) FROM PUBLIC, anon, authenticated;

-- The admins' notice, in the reader's language (p_instr: bw_instrument_text).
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
           || coalesce(p_instr, 'a sub') || ': ' || p_list || '.' END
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
        public.bw_left_band_text(CASE WHEN v_removed THEN 'removed' ELSE 'left' END, v_lang, v_name, v_n, public.bw_instrument_text(v_instr, v_lang), v_list),
        public.bw_left_band_text('gigs', v_lang, v_name, v_n, public.bw_instrument_text(v_instr, v_lang), v_list),
        jsonb_build_object('kind', 'left_band', 'member_name', v_name, 'band_name', v_band, 'instrument', v_instr,
                           'count', v_n, 'event_ids', (SELECT jsonb_agg(g -> 'id') FROM jsonb_array_elements(v_gigs) g),
                           'event_id', v_gigs -> 0 ->> 'id', 'event_title', v_gigs -> 0 ->> 'title', 'removed', v_removed),
        (v_gigs -> 0 ->> 'id')::uuid, 'event');
      -- One notice per admin per departure (review of #736, L1): this one
      -- names the gigs, so 046/180's "left the band" (same transaction,
      -- inbox only) goes for them. The members keep theirs.
      DELETE FROM public.notifications n
       WHERE n.user_id = v_to AND n.band_id = r.band_id AND n.type = 'member_left'
         AND n.data ->> 'member_user_id' = r.user_id::text AND n.created_at = now();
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
  -- Re-review of #736, N1: the rate history outlives the band (a deleted band
  -- must not reset the caps): the band goes, the row stays with no band.
  band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL,
  -- Who queued it (auth.uid() at the time): the per-admin daily cap.
  queued_by uuid,
  kind text NOT NULL CHECK (kind IN ('withdrawn')),
  email text NOT NULL CHECK (length(email) <= 200),
  deputy_name text,
  band_name text,
  event_title text,
  event_date date,
  venue text,
  -- L6: the other gigs of the same withdrawal (one email per sub):
  -- [{request_id, title, date, venue}].
  more_gigs jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (request_id, kind)
);
ALTER TABLE public.sub_email_outbox ADD COLUMN IF NOT EXISTS more_gigs jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.sub_email_outbox ADD COLUMN IF NOT EXISTS queued_by uuid;
-- (a database that already ran an earlier 292: the band key no longer cascades)
ALTER TABLE public.sub_email_outbox ALTER COLUMN band_id DROP NOT NULL;
ALTER TABLE public.sub_email_outbox DROP CONSTRAINT IF EXISTS sub_email_outbox_band_id_fkey;
ALTER TABLE public.sub_email_outbox ADD CONSTRAINT sub_email_outbox_band_id_fkey
  FOREIGN KEY (band_id) REFERENCES public.bands(id) ON DELETE SET NULL;
ALTER TABLE public.sub_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_email_outbox FROM PUBLIC, anon, authenticated;
-- The caps (per address, per admin, per band) and the clean-up read these.
DROP INDEX IF EXISTS public.sub_email_outbox_email_created;
CREATE INDEX IF NOT EXISTS sub_email_outbox_lemail_created ON public.sub_email_outbox (lower(email), created_at);
CREATE INDEX IF NOT EXISTS sub_email_outbox_actor_created ON public.sub_email_outbox (queued_by, created_at);
CREATE INDEX IF NOT EXISTS sub_email_outbox_band_created ON public.sub_email_outbox (band_id, created_at);
CREATE INDEX IF NOT EXISTS sub_email_outbox_created ON public.sub_email_outbox (created_at);

-- Queue "no longer needed" for one request of a sub with no account.
-- Review of #736:
--   H1 the email goes only to a sub who answered (p_answered: an answer on
--      record, responded_at, which only the sub's reply can write); a request
--      never answered was only ever sent by the admin's own message. The
--      outbox is not a relay. Re-review N1: the caps count the outbox whatever
--      the band (a band deleted keeps its rows): per address (lower case) 3 an
--      hour and 5 a day across all bands, per admin 20 a day, per band 20 a
--      day; the address is locked while counting, so a burst can't pass them.
--   L6 the requests of one sub withdrawn together (a sub deleted from Subs)
--      make one email naming every gig.
--   L10 rows older than 30 days are cleared as new ones come.
CREATE OR REPLACE FUNCTION public.bw_sub_email_queue(p_request_id uuid, p_answered boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
  v_dep record;
  v_ev record;
  v_band text;
  v_email text;
  v_today date;
  v_id uuid;
  v_gig jsonb;
  v_actor uuid;
BEGIN
  IF NOT coalesce(p_answered, false) THEN RETURN; END IF;
  SELECT q.id, q.band_id, q.event_id, q.deputy_id, q.deputy_name, q.closed_reason INTO v_req
    FROM public.deputy_requests q WHERE q.id = p_request_id;
  IF v_req.id IS NULL OR v_req.closed_reason IS NOT NULL THEN RETURN; END IF;
  -- The band itself is being deleted: nobody to write for.
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v_req.band_id;
  IF v_band IS NULL THEN RETURN; END IF;
  -- On BandWith: 086's push. No address: the app offers the message.
  SELECT d.user_id, lower(btrim(coalesce(d.email, ''))) AS email INTO v_dep FROM public.band_deputies d WHERE d.id = v_req.deputy_id;
  IF v_dep IS NULL OR v_dep.user_id IS NOT NULL OR v_dep.email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN RETURN; END IF;
  v_email := left(v_dep.email, 200);
  SELECT e.title, coalesce(e.event_date, e.date) AS day,
         nullif(concat_ws(', ', nullif(btrim(coalesce(e.venue_name, '')), ''), nullif(btrim(coalesce(e.venue_city, '')), '')), '') AS venue
    INTO v_ev FROM public.events e WHERE e.id = v_req.event_id;
  IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NOT NULL THEN
    v_today := (now() AT TIME ZONE public.bw_band_time_zone(v_req.band_id))::date;
  ELSE
    v_today := current_date;
  END IF;
  -- A gig already played: nothing to call off.
  IF v_ev.day IS NOT NULL AND v_ev.day < v_today THEN RETURN; END IF;

  -- One at a time per address: two cancels at once can't both pass the caps.
  PERFORM pg_advisory_xact_lock(hashtext(lower(v_email)));
  DELETE FROM public.sub_email_outbox WHERE created_at < now() - interval '30 days';
  -- Once per request.
  IF EXISTS (SELECT 1 FROM public.sub_email_outbox o
              WHERE o.request_id = v_req.id OR o.more_gigs @> jsonb_build_array(jsonb_build_object('request_id', v_req.id))) THEN
    RETURN;
  END IF;
  v_gig := jsonb_build_object('request_id', v_req.id, 'title', v_ev.title, 'date', v_ev.day, 'venue', left(v_ev.venue, 200));
  -- Withdrawn together (same transaction), not sent yet: added to that email.
  UPDATE public.sub_email_outbox o
     SET more_gigs = o.more_gigs || jsonb_build_array(v_gig)
   WHERE o.id = (SELECT o2.id FROM public.sub_email_outbox o2
                  WHERE o2.band_id = v_req.band_id AND o2.email = v_email AND o2.kind = 'withdrawn'
                    AND o2.created_at = now() AND o2.sent_at IS NULL
                  ORDER BY o2.id LIMIT 1)
     AND jsonb_array_length(o.more_gigs) < 20
  RETURNING o.id INTO v_id;
  IF v_id IS NOT NULL THEN RETURN; END IF;
  -- The caps (over the whole outbox, whatever the band).
  v_actor := auth.uid();
  IF (SELECT count(*) FROM public.sub_email_outbox o WHERE lower(o.email) = v_email AND o.created_at > now() - interval '1 hour') >= 3
     OR (SELECT count(*) FROM public.sub_email_outbox o WHERE lower(o.email) = v_email AND o.created_at > now() - interval '1 day') >= 5
     OR (v_actor IS NOT NULL AND (SELECT count(*) FROM public.sub_email_outbox o WHERE o.queued_by = v_actor AND o.created_at > now() - interval '1 day') >= 20)
     OR (SELECT count(*) FROM public.sub_email_outbox o WHERE o.band_id = v_req.band_id AND o.created_at > now() - interval '1 day') >= 20 THEN
    RETURN;
  END IF;
  INSERT INTO public.sub_email_outbox (request_id, band_id, queued_by, kind, email, deputy_name, band_name, event_title, event_date, venue)
  VALUES (v_req.id, v_req.band_id, v_actor, 'withdrawn', v_email, v_req.deputy_name, v_band, v_ev.title, v_ev.day, left(v_ev.venue, 200))
  ON CONFLICT (request_id, kind) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL AND to_regprocedure('public.bw_dispatch_email(text, jsonb)') IS NOT NULL THEN
    PERFORM public.bw_dispatch_email('sub_notice', jsonb_build_object('outboxId', v_id));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_queue(uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_deputy_withdrawn_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (NEW.status = 'cancelled' AND OLD.status IN ('pending', 'maybe', 'available')) THEN RETURN NULL; END IF;
  -- "Already covered" (the sub sees it on their page) and a move (the new
  -- request is what they hear about) send nothing.
  IF NEW.closed_reason IS NOT NULL THEN RETURN NULL; END IF;
  IF coalesce(current_setting('bw.deputy_moving', true), '') = '1' THEN RETURN NULL; END IF;
  BEGIN
    -- Read while the sub is still there: a delete from Subs (270) withdraws
    -- their requests in its BEFORE DELETE trigger.
    PERFORM public.bw_sub_email_queue(NEW.id, OLD.responded_at IS NOT NULL);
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

-- Re-review of #736, N1: an answer (responded_at) is written by the sub's own
-- reply only. A band admin can set status (084) but never "the sub answered":
-- that is what the email to a sub with no account hangs on. 270's reply,
-- re-created with one more line (the flag), is the only writer.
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
  -- 292 (re-review N1): the only place an answer is written: the guard below lets
  -- responded_at change in this transaction only.
  PERFORM set_config('bw.deputy_reply', '1', true);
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

CREATE OR REPLACE FUNCTION public.bw_trg_deputy_answer_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.responded_at IS DISTINCT FROM OLD.responded_at
     AND coalesce(current_setting('bw.deputy_reply', true), '') <> '1' THEN
    RAISE EXCEPTION 'An answer is written by the sub only' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_answer_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_deputy_answer_guard ON public.deputy_requests;
CREATE TRIGGER bw_deputy_answer_guard
  BEFORE UPDATE OF responded_at ON public.deputy_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_answer_guard();

-- Review of #736, M2 (case 194): a gig deleted or called off tells its subs
-- with no account who answered (subs on BandWith: 086's push). Deleted: read
-- before the requests go with it.
CREATE OR REPLACE FUNCTION public.bw_trg_event_off_sub_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF lower(coalesce(OLD.status::text, '')) IN ('draft', 'cancelled', 'canceled') THEN RETURN OLD; END IF;
  ELSIF NOT (lower(coalesce(NEW.status::text, '')) IN ('cancelled', 'canceled')
             AND lower(coalesce(OLD.status::text, '')) NOT IN ('cancelled', 'canceled', 'draft')) THEN
    RETURN NULL;
  END IF;
  BEGIN
    FOR r IN SELECT q.id, q.status, q.responded_at FROM public.deputy_requests q
              WHERE q.event_id = OLD.id AND q.status IN ('pending', 'maybe', 'available') AND q.closed_reason IS NULL
              ORDER BY q.created_at LOOP
      PERFORM public.bw_sub_email_queue(r.id, r.responded_at IS NOT NULL);
    END LOOP;
  EXCEPTION WHEN others THEN
    -- Never block the calendar because of an email.
    RAISE WARNING 'bw_trg_event_off_sub_email: %', SQLERRM;
  END;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_event_off_sub_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_event_deleted_sub_email ON public.events;
CREATE TRIGGER bw_event_deleted_sub_email
  BEFORE DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_off_sub_email();
DROP TRIGGER IF EXISTS bw_event_called_off_sub_email ON public.events;
CREATE TRIGGER bw_event_called_off_sub_email
  AFTER UPDATE OF status ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_off_sub_email();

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
