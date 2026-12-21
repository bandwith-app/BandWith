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
-- 4. 282 / 193 · A sub with no BandWith account who answered is told by email
--    ('withdrawn') when a request of theirs is withdrawn (cancelled from
--    pending, will confirm later or yes; not "Already covered", not a move):
--    taken off the lineup, cancelled in "Find a sub", deleted from Subs (270),
--    or the gig deleted or called off. The email goes only to the address the
--    request was answered from (deputy_requests.answered_email).
-- 5. The gate every email to a sub with no account goes through, 291's and
--    298's too: one outbox (server only) with bw_sub_email_reserve / update /
--    drop / flush / claim / sent / release, the caps, a queue-wide lock, the
--    "Stop these emails" table and RPCs, bw_sub_email_results for the band's
--    admins, bw_sub_email_text for typed text, and the cron job
--    bw-sub-email-flush (every minute: retries, 30-day pruning).
-- 6. A sub deleted from Subs while booked on a gig that repeats is withdrawn
--    and told: 270's bw_trg_deputy_deleted_free_spots, one line changed. And
--    264's read policy on notifications keeps two more of the admins' private
--    notices to current admins ('sub_not_emailed', 293's 'invite_declined').
--
-- Additive: one column (deputy_requests.answered_email, no client write), two
-- tables (server only, RLS on, no policy, no grant), functions, triggers and
-- one cron job. One backfill: answered_email of the requests already answered,
-- from the sub's address now, once, when the column is added. Safe to run more
-- than once. answered_email has no grant of its own, but 084 grants SELECT on
-- the whole table: the band's admins (RLS) can read it, accepted (security
-- review of #736, L3). Needs 178 (bw_event_deputy_hidden), 086 (bw_deputy_notify), 270
-- (bw.deputy_deleting); uses 216's bw_band_time_zone, 088's
-- bw_i18n_short_date, 063's bw_dispatch_email and pg_cron when they are there.
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_event_deputy_hidden(uuid)') IS NULL
     OR to_regprocedure('public.bw_deputy_notify(uuid, text, text[])') IS NULL
     OR to_regprocedure('public.bw_trg_deputy_deleted_free_spots()') IS NULL
     OR to_regprocedure('public.bw_calendar_next_occurrence(jsonb, date, date)') IS NULL THEN
    RAISE EXCEPTION '292 needs 178 (bw_event_deputy_hidden), 086 (bw_deputy_notify), 270 (bw_trg_deputy_deleted_free_spots) and 182 (bw_calendar_next_occurrence)';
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
  v_answering text := current_setting('bw.deputy_reply', true);
  v_new record;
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
  SELECT o.id, o.token, o.status INTO v_new
    FROM public.bw_deputy_request_open(v_old.event_id, v_old.deputy_id, p_replaces_user_id, p_role, p_fee) o;
  -- L3 (third review of #736): "will confirm later" is still their answer on the
  -- new spot, from the same address.
  IF v_old.status = 'maybe' AND v_old.responded_at IS NOT NULL THEN
    PERFORM set_config('bw.deputy_reply', 'move', true);
    UPDATE public.deputy_requests r SET responded_at = v_old.responded_at, answered_email = v_old.answered_email
     WHERE r.id = v_new.id AND r.responded_at IS NULL;
    PERFORM set_config('bw.deputy_reply', coalesce(v_answering, ''), true);
  END IF;
  RETURN QUERY SELECT v_new.id, v_new.token, v_new.status;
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
       AND (coalesce(e.event_date, e.date) IS NULL
            OR public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today) >= v_today)
    RETURNING e.id, e.title, public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today) AS day, lower(coalesce(e.event_type::text, 'gig')) AS kind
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
-- M1 (third review of #736): the address a request was answered from. Written
-- by the sub's own reply (the guard below), never by a client (no write grant;
-- the band's admins can read it through 084's table grant: accepted, L3).
-- Requests answered before this migration: the address on file now, recorded
-- once, when the column is added, so nobody who already said yes loses the email.
DO $b$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'deputy_requests' AND column_name = 'answered_email') THEN
    ALTER TABLE public.deputy_requests ADD COLUMN answered_email text;
    UPDATE public.deputy_requests r
       SET answered_email = nullif(left(lower(btrim(coalesce(d.email, ''))), 200), '')
      FROM public.band_deputies d
     WHERE d.id = r.deputy_id AND r.responded_at IS NOT NULL;
  END IF;
END
$b$;

-- 5 ---------------------------------------------------------------------------
-- Every email to a sub with NO account goes through one outbox and one gate
-- (contract: #736, used by 291 and 298 too). What is bounded here: who may be
-- written to, how often, and what typed text the email may carry. An admin
-- holds a request's reply link and can answer it himself, so "answered" means
-- "answered through the link, from the address on file": the caps and the
-- stop link are what protect a stranger.

-- One inbox, one key: lower case, "+tag" removed; Gmail also ignores the dots
-- and googlemail.com is gmail.com (security review of #736, H1).
CREATE OR REPLACE FUNCTION public.bw_sub_email_address_key(p_email text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN split_part(k, '@', 2) IN ('gmail.com', 'googlemail.com')
              THEN replace(split_part(k, '@', 1), '.', '') || '@gmail.com' ELSE k END
    FROM (SELECT regexp_replace(lower(btrim(coalesce(p_email, ''))), '\+[^@]*@', '@') AS k) x
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_address_key(text) FROM PUBLIC, anon, authenticated;

-- Typed text (band, gig, place, sub's name) as an email may carry it: one line,
-- no URL, address or phone number, and nothing a mail app would turn into a
-- link ("evil.com" becomes "evil. com"; "J.J. Trio" and "St. Mark's" stay).
CREATE OR REPLACE FUNCTION public.bw_sub_email_text(p_text text, p_max integer DEFAULT 80)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  -- NFKC first: full-width letters and digits, look-alike dots and dashes
  -- become plain (security review of #736, M4).
  v text := translate(normalize(coalesce(p_text, ''), NFKC), U&'\3002\FF0E\FF61\FF20', '...@');
BEGIN
  -- Invisible and direction characters: they hide a link, or turn the fixed words round.
  v := regexp_replace(v, '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]', '', 'g');
  v := regexp_replace(v, '[[:cntrl:]\u0085\u2028\u2029]+', ' ', 'g');
  v := regexp_replace(v, '[a-z][a-z0-9+.-]*://\S*', ' ', 'gi');
  v := regexp_replace(v, '(mailto|tel|sms):\S*', ' ', 'gi');
  v := regexp_replace(v, '\S*@\S*', ' ', 'g');
  v := regexp_replace(v, 'www\.\S*', ' ', 'gi');
  -- 9 digits or more with only punctuation or spaces between: a phone number.
  v := regexp_replace(v, '\+?\(?\d(?:[^[:alnum:]]*\d){8,}', ' ', 'g');
  v := regexp_replace(v, '\d{1,3}(?:\.\d{1,3}){3}', ' ', 'g');
  v := regexp_replace(v, '([^[:space:].])\.(?=[[:alpha:]]{2})', '\1. ', 'g');
  v := btrim(regexp_replace(v, '\s+', ' ', 'g'));
  RETURN nullif(btrim(left(v, greatest(coalesce(p_max, 80), 0))), '');
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_text(text, integer) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.sub_email_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- No key: the request may go later (a gig deleted), the row still names it.
  request_id uuid NOT NULL,
  -- The caps outlive the band: the band goes, the row stays with no band.
  band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL,
  -- The sub, to check the address again at claim. No key, as request_id.
  deputy_id uuid,
  -- auth.uid() at the time: the per-admin caps.
  queued_by uuid,
  kind text NOT NULL CHECK (kind IN ('withdrawn', 'changed', 'cancelled', 'reminder', 'rehearsal')),
  email text CHECK (length(email) <= 200),
  address_key text,
  dedupe text,
  event_day date,
  answered boolean NOT NULL DEFAULT false,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  stop_token uuid,
  -- Set: not sent (refused at once or at claim; 'obsolete': the email no
  -- longer made sense at claim). Never counted by a cap.
  reason text,
  -- Set: dropped by its caller before it went. Never counted, never listed.
  replaced_at timestamptz,
  send_after timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  claimed_at timestamptz,
  sent_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A failed send waits this long before the next try.
  next_try_at timestamptz,
  -- Set: the band's admins were told it never went (M2), once.
  told_at timestamptz,
  -- What that notice says, kept as the gig and the sub may be gone by then.
  event_id uuid,
  event_title text,
  venue text,
  sub_name text,
  sub_role text
);
ALTER TABLE public.sub_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_email_outbox FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS sub_email_outbox_address_created ON public.sub_email_outbox (address_key, created_at);
CREATE INDEX IF NOT EXISTS sub_email_outbox_actor_created ON public.sub_email_outbox (queued_by, created_at);
CREATE INDEX IF NOT EXISTS sub_email_outbox_band_created ON public.sub_email_outbox (band_id, created_at);
CREATE INDEX IF NOT EXISTS sub_email_outbox_request ON public.sub_email_outbox (request_id);
CREATE INDEX IF NOT EXISTS sub_email_outbox_gigs ON public.sub_email_outbox USING gin ((payload -> 'gigs'));
CREATE INDEX IF NOT EXISTS sub_email_outbox_waiting ON public.sub_email_outbox (send_after)
  WHERE reason IS NULL AND replaced_at IS NULL AND sent_at IS NULL;

-- One per address, kept after the outbox rows go: the address only as a hash.
CREATE TABLE IF NOT EXISTS public.sub_email_stops (
  address_hash text PRIMARY KEY,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  stopped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sub_email_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sub_email_stops FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_sub_email_hash(p_email text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT encode(sha256(convert_to(public.bw_sub_email_address_key(p_email), 'UTF8')), 'hex')
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_hash(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_sub_email_today(p_band_id uuid)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_band_id IS NOT NULL AND to_regprocedure('public.bw_band_time_zone(uuid)') IS NOT NULL THEN
    RETURN (now() AT TIME ZONE public.bw_band_time_zone(p_band_id))::date;
  END IF;
  RETURN current_date;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_today(uuid) FROM PUBLIC, anon, authenticated;

-- An event's day: a repeating one that is still going has its next date, not
-- its first (block 8, 12-21: every email about it was refused as past). One
-- that has ended keeps its first date, so it is past.
CREATE OR REPLACE FUNCTION public.bw_event_next_day(p_first date, p_repeats boolean, p_rule jsonb, p_today date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN coalesce(p_repeats, false) AND p_first < p_today
              THEN coalesce(public.bw_calendar_next_occurrence(p_rule, p_first, p_today), p_first)
              ELSE p_first END
$$;
REVOKE ALL ON FUNCTION public.bw_event_next_day(date, boolean, jsonb, date) FROM PUBLIC, anon, authenticated;

-- The day a payload is good until: its latest gig, else payload.day.
CREATE OR REPLACE FUNCTION public.bw_sub_email_last_day(p_payload jsonb)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT coalesce(
    (SELECT max((g ->> 'date')::date)
       FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_payload -> 'gigs') = 'array' THEN p_payload -> 'gigs' ELSE '[]'::jsonb END) g
      WHERE g ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$'),
    CASE WHEN p_payload ->> 'day' ~ '^\d{4}-\d{2}-\d{2}$' THEN (p_payload ->> 'day')::date END)
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_last_day(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_sub_email_dispatch(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kind text;
BEGIN
  IF to_regprocedure('public.bw_dispatch_email(text, jsonb)') IS NULL THEN RETURN; END IF;
  UPDATE public.sub_email_outbox SET dispatched_at = now() WHERE id = p_id RETURNING kind INTO v_kind;
  IF v_kind IS NULL THEN RETURN; END IF;
  PERFORM public.bw_dispatch_email(
    CASE v_kind WHEN 'withdrawn' THEN 'sub_withdrawn' WHEN 'rehearsal' THEN 'sub_rehearsal' ELSE 'sub_notice' END,
    jsonb_build_object('outboxId', p_id));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_dispatch(uuid) FROM PUBLIC, anon, authenticated;

-- Reserve one email: {"id", "reason": null}, or {"id": null, "reason"} and it
-- is not sent. Caps, over the whole outbox (every kind and caller), under one
-- queue-wide lock: per address 3 an hour, 5 a day and 10 in 7 days, per admin
-- 20 a day, per band 20 a day; to someone who has not answered also per address
-- 2 a day and 4 in 7 days, per admin and per band 10 a day, per request 3 in
-- all. 'cancelled' and 'withdrawn' have one place more per address and per
-- request (GATE section 10). Call it after your own row locks.
-- p_gig set (bw_sub_email_reserve_gig): the gig joins the row this transaction
-- already holds for that address and kind, past every check but the caps.
CREATE OR REPLACE FUNCTION public.bw_sub_email_gate(
  p_request_id uuid,
  p_kind text,
  p_dedupe text,
  p_day date,
  p_send_after timestamptz,
  p_payload jsonb,
  p_gig jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q record;
  v_dep record;
  v_ev record;
  v_day date;
  v_email text;
  v_key text;
  v_answered boolean;
  v_reason text;
  v_actor uuid := auth.uid();
  v_after timestamptz := coalesce(p_send_after, now());
  v_token uuid;
  v_id uuid;
  v_gig jsonb;
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  v_row uuid;
  -- The extra place of a call-off.
  v_extra integer := CASE WHEN p_kind IN ('cancelled', 'withdrawn') THEN 1 ELSE 0 END;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('withdrawn', 'changed', 'cancelled', 'reminder', 'rehearsal') THEN
    RAISE EXCEPTION 'Unknown sub email kind' USING ERRCODE = '22023';
  END IF;
  IF p_gig IS NOT NULL THEN
    v_gig := p_gig || jsonb_build_object('request_id', p_request_id);
    v_payload := v_payload || jsonb_build_object('gigs', jsonb_build_array(v_gig));
  END IF;
  SELECT q.id, q.band_id, q.event_id, q.deputy_id, q.deputy_name, q.role, q.status, q.closed_reason, q.responded_at, q.answered_email INTO v_q
    FROM public.deputy_requests q WHERE q.id = p_request_id;
  IF v_q.id IS NULL THEN RETURN jsonb_build_object('id', NULL, 'reason', 'no_request'); END IF;
  SELECT d.user_id, lower(btrim(coalesce(d.email, ''))) AS email, btrim(coalesce(d.email, '')) AS typed, d.name INTO v_dep
    FROM public.band_deputies d WHERE d.id = v_q.deputy_id;
  IF v_dep.user_id IS NOT NULL THEN RETURN jsonb_build_object('id', NULL, 'reason', 'has_account'); END IF;

  -- The gig's own day decides if it is past, never a date in the payload.
  SELECT coalesce(p_day, public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                                  public.bw_sub_email_today(v_q.band_id))) AS day, e.title,
         concat_ws(', ', nullif(btrim(coalesce(e.venue_name, '')), ''), nullif(btrim(coalesce(e.venue_city, '')), '')) AS venue
    INTO v_ev FROM public.events e WHERE e.id = v_q.event_id;
  v_day := v_ev.day;
  -- Plain ASCII only, as typed (H1: no look-alike letter or hidden character
  -- makes a second spelling of an inbox), and nothing that could add a second
  -- recipient or a display name. Anything else: the admin writes to them.
  IF length(v_dep.typed) <= 200 AND v_dep.typed ~ '^[!-~]+$'
     AND v_dep.email ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$' THEN
    v_email := v_dep.email;
    v_key := public.bw_sub_email_address_key(v_email);
  END IF;
  v_answered := v_email IS NOT NULL AND v_q.responded_at IS NOT NULL AND v_q.answered_email IS NOT DISTINCT FROM v_email;

  IF v_email IS NULL THEN
    v_reason := 'no_address';
  ELSIF v_day < public.bw_sub_email_today(v_q.band_id) THEN
    v_reason := 'past';
  ELSIF public.bw_event_deputy_hidden(v_q.event_id) THEN
    v_reason := 'hidden';
  ELSIF NOT v_answered
        AND NOT (p_kind IN ('changed', 'cancelled') AND v_q.status = 'pending' AND v_q.closed_reason IS NULL) THEN
    v_reason := CASE WHEN v_q.responded_at IS NOT NULL AND v_q.answered_email IS DISTINCT FROM v_email
                     THEN 'address_changed' ELSE 'not_answered' END;
  END IF;

  -- One lock for the whole queue, before anything is counted.
  PERFORM pg_advisory_xact_lock(hashtext('bw_sub_email_outbox'));

  IF v_reason IS NULL AND EXISTS (SELECT 1 FROM public.sub_email_stops s
                                   WHERE s.address_hash = public.bw_sub_email_hash(v_email) AND s.stopped_at IS NOT NULL) THEN
    v_reason := 'stopped';
  END IF;
  IF v_reason IS NULL AND EXISTS (
       SELECT 1 FROM public.sub_email_outbox o
        WHERE (o.request_id = p_request_id
               OR o.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request_id)))
          AND o.reason IS NULL AND o.replaced_at IS NULL
          AND ((p_dedupe IS NOT NULL AND o.kind = p_kind AND o.dedupe = p_dedupe)
               -- One burst, one email: unless it went to another address, or
               -- they heard since that the gig is on (re-review L2, L3).
               OR (p_kind IN ('cancelled', 'withdrawn') AND o.kind IN ('cancelled', 'withdrawn')
                   AND o.created_at > now() - interval '10 minutes'
                   AND o.email = v_email
                   AND NOT EXISTS (
                     SELECT 1 FROM public.sub_email_outbox n
                      WHERE (n.request_id = p_request_id
                             OR n.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request_id)))
                        AND n.kind = 'changed' AND n.reason IS NULL AND n.replaced_at IS NULL
                        AND n.created_at > o.created_at)))) THEN
    RETURN jsonb_build_object('id', NULL, 'reason', 'duplicate');
  END IF;
  -- Another gig of the same transaction: no new email, no cap counted.
  IF v_reason IS NULL AND v_gig IS NOT NULL THEN
    UPDATE public.sub_email_outbox o
       SET payload = jsonb_set(o.payload, '{gigs}', (o.payload -> 'gigs') || jsonb_build_array(v_gig)),
           event_day = coalesce(public.bw_sub_email_last_day(
             jsonb_set(o.payload, '{gigs}', (o.payload -> 'gigs') || jsonb_build_array(v_gig))), o.event_day)
     WHERE o.id = (SELECT j.id FROM public.sub_email_outbox j
                    WHERE j.band_id = v_q.band_id AND j.address_key = v_key AND j.kind = p_kind AND j.created_at = now()
                      AND j.reason IS NULL AND j.replaced_at IS NULL AND j.sent_at IS NULL AND j.attempts = 0
                      AND jsonb_typeof(j.payload -> 'gigs') = 'array' AND jsonb_array_length(j.payload -> 'gigs') < 100
                    ORDER BY j.id LIMIT 1)
    RETURNING o.id INTO v_row;
    IF v_row IS NOT NULL THEN RETURN jsonb_build_object('id', v_row, 'reason', NULL, 'joined', true); END IF;
  END IF;
  IF v_reason IS NULL AND (
       (SELECT count(*) FILTER (WHERE o.created_at > now() - interval '1 hour') >= 3 + v_extra
               OR count(*) FILTER (WHERE o.created_at > now() - interval '1 day') >= 5 + v_extra
               -- In 7 days, all kinds, answered or not (M1: an admin can answer for them).
               OR count(*) >= 10
               OR (NOT v_answered AND (count(*) FILTER (WHERE NOT o.answered AND o.created_at > now() - interval '1 day') >= 2 + v_extra
                                       OR count(*) FILTER (WHERE NOT o.answered) >= 4 + v_extra))
          FROM public.sub_email_outbox o
         WHERE o.address_key = v_key AND o.reason IS NULL AND o.replaced_at IS NULL AND o.created_at > now() - interval '7 days')
       OR (v_actor IS NOT NULL AND (
         SELECT count(*) >= 20 OR (NOT v_answered AND count(*) FILTER (WHERE NOT o.answered) >= 10)
           FROM public.sub_email_outbox o
          WHERE o.queued_by = v_actor AND o.reason IS NULL AND o.replaced_at IS NULL AND o.created_at > now() - interval '1 day'))
       OR (SELECT count(*) >= 20 OR (NOT v_answered AND count(*) FILTER (WHERE NOT o.answered) >= 10)
             FROM public.sub_email_outbox o
            WHERE o.band_id = v_q.band_id AND o.reason IS NULL AND o.replaced_at IS NULL AND o.created_at > now() - interval '1 day')
       OR (NOT v_answered AND (
         SELECT count(*) >= 3 + v_extra FROM public.sub_email_outbox o
          WHERE o.request_id = p_request_id AND NOT o.answered AND o.reason IS NULL AND o.replaced_at IS NULL))) THEN
    v_reason := 'cap';
  END IF;

  IF v_reason IS NULL THEN
    INSERT INTO public.sub_email_stops (address_hash) VALUES (public.bw_sub_email_hash(v_email)) ON CONFLICT (address_hash) DO NOTHING;
    SELECT s.token INTO v_token FROM public.sub_email_stops s WHERE s.address_hash = public.bw_sub_email_hash(v_email);
  END IF;
  -- The same refusal again within 10 minutes is not written again (L4).
  IF v_reason IS NOT NULL AND EXISTS (SELECT 1 FROM public.sub_email_outbox o
                                       WHERE o.request_id = p_request_id AND o.kind = p_kind AND o.reason = v_reason
                                         AND o.created_at > now() - interval '10 minutes') THEN
    RETURN jsonb_build_object('id', NULL, 'reason', v_reason);
  END IF;
  INSERT INTO public.sub_email_outbox (request_id, band_id, deputy_id, queued_by, kind, email, address_key, dedupe, event_day, answered, payload, stop_token, reason, send_after,
                                       event_id, event_title, venue, sub_name, sub_role)
  VALUES (p_request_id, v_q.band_id, v_q.deputy_id, v_actor, p_kind, v_email, v_key, p_dedupe, coalesce(CASE WHEN v_gig IS NOT NULL THEN public.bw_sub_email_last_day(v_payload) END, v_day),
          v_answered, v_payload, v_token, v_reason, v_after,
          v_q.event_id, v_ev.title, nullif(v_ev.venue, ''), coalesce(nullif(btrim(v_dep.name), ''), v_q.deputy_name), v_q.role)
  RETURNING id INTO v_id;
  IF v_reason IS NOT NULL THEN RETURN jsonb_build_object('id', NULL, 'reason', v_reason); END IF;
  IF v_after <= now() THEN PERFORM public.bw_sub_email_dispatch(v_id); END IF;
  RETURN jsonb_build_object('id', v_id, 'reason', NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_gate(uuid, text, text, date, timestamptz, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_sub_email_reserve(
  p_request_id uuid,
  p_kind text,
  p_dedupe text DEFAULT NULL,
  p_day date DEFAULT NULL,
  p_send_after timestamptz DEFAULT now(),
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.bw_sub_email_gate(p_request_id, p_kind, p_dedupe, p_day, p_send_after, p_payload, NULL)
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_reserve(uuid, text, text, date, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;

-- Several gigs, one email (GATE section 10): call it once per gig. p_gig is
-- {title, date (YYYY-MM-DD), venue, ...}, its texts already through
-- bw_sub_email_text. The first call's p_payload stays.
CREATE OR REPLACE FUNCTION public.bw_sub_email_reserve_gig(
  p_request_id uuid,
  p_kind text,
  p_gig jsonb,
  p_payload jsonb DEFAULT '{}'::jsonb,
  p_send_after timestamptz DEFAULT now(),
  p_dedupe text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('withdrawn', 'changed', 'cancelled') THEN
    RAISE EXCEPTION 'Unknown sub email kind' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('joined', false)
         || public.bw_sub_email_gate(p_request_id, p_kind, p_dedupe, NULL, p_send_after, p_payload, coalesce(p_gig, '{}'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_reserve_gig(uuid, text, jsonb, jsonb, timestamptz, text) FROM PUBLIC, anon, authenticated;

-- The row still waiting for this request, as its own or among its gigs; under
-- the queue lock, so a merge through bw_sub_email_update loses no gig.
CREATE OR REPLACE FUNCTION public.bw_sub_email_waiting(p_request_id uuid, p_kind text)
RETURNS TABLE (id uuid, payload jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bw_sub_email_outbox'));
  RETURN QUERY
    SELECT o.id, o.payload FROM public.sub_email_outbox o
     WHERE o.kind = p_kind
       AND (o.request_id = p_request_id OR o.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request_id)))
       AND o.reason IS NULL AND o.replaced_at IS NULL AND o.sent_at IS NULL AND o.attempts = 0
       AND o.send_after > now() - interval '24 hours'
     ORDER BY o.created_at DESC, o.id LIMIT 1;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_waiting(uuid, text) FROM PUBLIC, anon, authenticated;

-- One gig out of a waiting row; the last one drops the row. The row's own
-- request taken out: the row passes to the next gig.
CREATE OR REPLACE FUNCTION public.bw_sub_email_drop_gig(p_request_id uuid, p_kind text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.sub_email_outbox;
  v_id uuid;
  v_left jsonb;
  v_next uuid;
  v_event record;
BEGIN
  SELECT w.id INTO v_id FROM public.bw_sub_email_waiting(p_request_id, p_kind) w;
  IF v_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO v_row FROM public.sub_email_outbox WHERE id = v_id;
  SELECT coalesce(jsonb_agg(g.v ORDER BY g.n), '[]'::jsonb) INTO v_left
    FROM jsonb_array_elements(coalesce(v_row.payload -> 'gigs', '[]'::jsonb)) WITH ORDINALITY AS g(v, n)
   WHERE g.v ->> 'request_id' IS DISTINCT FROM p_request_id::text;
  IF jsonb_array_length(v_left) = 0 THEN RETURN public.bw_sub_email_drop(v_id); END IF;
  IF NOT public.bw_sub_email_update(v_id, jsonb_set(v_row.payload, '{gigs}', v_left)) THEN RETURN false; END IF;
  IF v_row.request_id = p_request_id THEN
    v_next := (v_left -> 0 ->> 'request_id')::uuid;
    SELECT q.event_id, q.role, e.title,
           nullif(concat_ws(', ', nullif(btrim(coalesce(e.venue_name, '')), ''), nullif(btrim(coalesce(e.venue_city, '')), '')), '') AS venue
      INTO v_event
      FROM public.deputy_requests q LEFT JOIN public.events e ON e.id = q.event_id WHERE q.id = v_next;
    UPDATE public.sub_email_outbox
       SET request_id = v_next, event_id = v_event.event_id, sub_role = v_event.role,
           event_title = coalesce(v_event.title, v_left -> 0 ->> 'title'),
           venue = coalesce(v_event.venue, v_left -> 0 ->> 'venue')
     WHERE id = v_id;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_drop_gig(uuid, text) FROM PUBLIC, anon, authenticated;

-- A waiting row takes a new payload, or is dropped ("replaced"): false once
-- it was claimed or sent.
CREATE OR REPLACE FUNCTION public.bw_sub_email_update(p_id uuid, p_payload jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.sub_email_outbox
     SET payload = coalesce(p_payload, '{}'::jsonb), event_day = coalesce(public.bw_sub_email_last_day(p_payload), event_day)
   WHERE id = p_id AND reason IS NULL AND replaced_at IS NULL AND sent_at IS NULL AND attempts = 0
     AND send_after > now() - interval '24 hours';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_update(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_sub_email_drop(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.sub_email_outbox SET replaced_at = now()
   WHERE id = p_id AND reason IS NULL AND replaced_at IS NULL AND sent_at IS NULL AND attempts = 0
     AND send_after > now() - interval '24 hours';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_drop(uuid) FROM PUBLIC, anon, authenticated;

-- M2 (security review of #736): an email that was queued and never goes (5
-- failures, a day with no send, stopped or a changed address at claim) tells
-- the band's admins once, so they write to the sub themselves. The app opens
-- the ready message from the notice's data.
CREATE OR REPLACE FUNCTION public.bw_sub_email_unsent(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v public.sub_email_outbox;
  v_dep record;
  v_band text;
  v_data jsonb;
  v_lang text;
  v_name text;
  v_title text;
  v_body text;
  v_user uuid;
  v_id uuid;
  v_more integer;
BEGIN
  UPDATE public.sub_email_outbox SET told_at = now()
   WHERE id = p_id AND told_at IS NULL AND replaced_at IS NULL AND sent_at IS NULL AND band_id IS NOT NULL
  RETURNING * INTO v;
  IF v.id IS NULL THEN RETURN; END IF;
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v.band_id;
  IF v_band IS NULL THEN RETURN; END IF;
  SELECT nullif(btrim(d.name), '') AS name, nullif(btrim(d.phone), '') AS phone, nullif(btrim(d.email), '') AS email INTO v_dep
    FROM public.band_deputies d WHERE d.id = v.deputy_id;
  v_name := coalesce(v_dep.name, v.sub_name, '');
  v_data := jsonb_build_object('kind', 'sub_not_emailed', 'server', true, 'email_kind', v.kind,
    'request_id', v.request_id, 'event_id', v.event_id, 'band_id', v.band_id, 'band_name', v_band,
    'deputy_id', v.deputy_id, 'deputy_name', v_name, 'email', coalesce(v_dep.email, v.email), 'phone', v_dep.phone,
    'event_title', v.event_title, 'event_date', v.event_day, 'venue', v.venue, 'role', v.sub_role,
    'gigs', v.payload -> 'gigs');
  v_more := greatest(coalesce(jsonb_array_length(v.payload -> 'gigs'), 1) - 1, 0);
  FOR v_user IN SELECT DISTINCT m.user_id FROM public.band_members m
                 WHERE m.band_id = v.band_id AND m.role::text = 'admin' AND coalesce(m.is_active, true) AND m.user_id IS NOT NULL LOOP
    SELECT lower(left(btrim(p.preferred_language), 2)) INTO v_lang FROM public.profiles p WHERE p.id = v_user;
    v_title := CASE coalesce(v_lang, '')
      WHEN 'it' THEN 'Non siamo riusciti a scrivere a {name}'
      WHEN 'es' THEN 'No pudimos enviar un email a {name}'
      WHEN 'fr' THEN 'Nous n’avons pas pu envoyer d’e-mail à {name}'
      WHEN 'de' THEN 'Wir konnten {name} keine E-Mail schicken'
      WHEN 'pt' THEN 'Não conseguimos enviar email para {name}'
      ELSE 'We couldn’t email {name}' END;
    v_body := CASE coalesce(v_lang, '')
      WHEN 'it' THEN '{event}: mandagli un messaggio.'
      WHEN 'es' THEN '{event}: envíale un mensaje.'
      WHEN 'fr' THEN '{event} : envoie-lui un message.'
      WHEN 'de' THEN '{event}: Schick eine Nachricht.'
      WHEN 'pt' THEN '{event}: envie uma mensagem.'
      ELSE '{event}: send them a message.' END;
    v_title := left(replace(v_title, '{name}', v_name), 255);
    v_body := replace(v_body, '{event}', coalesce(nullif(btrim(v.event_title), ''), v_band) || CASE WHEN v_more = 0 THEN '' ELSE ' ' ||
      replace(CASE coalesce(v_lang, '')
        WHEN 'it' THEN 'e altre {n}' WHEN 'es' THEN 'y {n} más' WHEN 'fr' THEN 'et {n} de plus'
        WHEN 'de' THEN 'und {n} weitere' WHEN 'pt' THEN 'e mais {n}' ELSE 'and {n} more' END, '{n}', v_more::text) END);
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, priority, created_at)
    VALUES (v_user, v.band_id, 'system', v_title, v_body, v_data, false, 'high', now())
    RETURNING id INTO v_id;
    -- 293's push, when it is there.
    IF to_regprocedure('public.bw_invite_role_push(uuid, text, text, jsonb)') IS NOT NULL THEN
      -- Ids only (re-review L1): the sub's address and phone stay in the notice.
      PERFORM public.bw_invite_role_push(v_user, v_title, v_body, jsonb_build_object('type', 'system', 'kind', 'sub_not_emailed', 'server', true,
        'band_id', v.band_id, 'event_id', v.event_id, 'request_id', v.request_id, 'notification_id', v_id));
    END IF;
  END LOOP;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_sub_email_unsent: %', SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_unsent(uuid) FROM PUBLIC, anon, authenticated;

-- An email nobody misses any more: the sub is on BandWith now, or the request
-- it is about is gone. Never a call-off or a withdrawal: they need no request,
-- and the account came after it, so the app did not say it (review L-a).
CREATE OR REPLACE FUNCTION public.bw_sub_email_moot(v public.sub_email_outbox)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.kind NOT IN ('cancelled', 'withdrawn') AND (
      EXISTS (SELECT 1 FROM public.band_deputies d WHERE d.id = v.deputy_id AND d.user_id IS NOT NULL)
      -- Several gigs: only when none of them has a live request.
      OR (v.kind = 'changed' AND NOT EXISTS (
            SELECT 1 FROM public.deputy_requests q
             WHERE q.id IN (SELECT v.request_id
                            UNION SELECT (g ->> 'request_id')::uuid
                              FROM jsonb_array_elements(coalesce(v.payload -> 'gigs', '[]'::jsonb)) g)
               AND q.closed_reason IS NULL AND q.status IN ('pending', 'available', 'maybe')))
      OR (v.kind IN ('reminder', 'rehearsal') AND NOT EXISTS (
            SELECT 1 FROM public.deputy_requests q
             WHERE q.id = v.request_id AND q.closed_reason IS NULL
               AND (q.status = 'available' OR (v.kind = 'rehearsal' AND q.status = 'maybe')))))
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_moot(public.sub_email_outbox) FROM PUBLIC, anon, authenticated;

-- send-email takes a due row, once. It checks again that the email still makes
-- sense ('changed': still asked or booked; 'reminder': still booked;
-- 'rehearsal': still booked or "will confirm later"; the gig day not past;
-- 'withdrawn' and 'cancelled' need no request), and that the address did not
-- stop and is unchanged; no row = don't send, and the row is settled. An
-- attempt is counted here, so a sender that doesn't know a type uses none.
CREATE OR REPLACE FUNCTION public.bw_sub_email_claim(p_id uuid)
RETURNS SETOF public.sub_email_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v public.sub_email_outbox;
  v_dep record;
  v_reason text;
BEGIN
  SELECT * INTO v FROM public.sub_email_outbox WHERE id = p_id FOR UPDATE;
  IF v.id IS NULL OR v.reason IS NOT NULL OR v.replaced_at IS NOT NULL OR v.sent_at IS NOT NULL OR v.attempts >= 5
     OR v.send_after > now() OR v.send_after <= now() - interval '24 hours'
     OR v.claimed_at > now() - interval '10 minutes' OR v.next_try_at > now() THEN
    RETURN;
  END IF;
  -- The sub's row may be gone (removed from Subs): then the address reserved.
  SELECT lower(btrim(coalesce(d.email, ''))) AS email INTO v_dep
    FROM public.band_deputies d WHERE d.id = v.deputy_id;
  IF v.event_day < public.bw_sub_email_today(v.band_id)
     OR public.bw_sub_email_moot(v) THEN
    v_reason := 'obsolete';
  ELSIF v_dep.email IS NOT NULL AND v_dep.email <> v.email THEN
    v_reason := 'address_changed';
  ELSIF EXISTS (SELECT 1 FROM public.sub_email_stops s
                 WHERE s.address_hash = public.bw_sub_email_hash(v.email) AND s.stopped_at IS NOT NULL) THEN
    v_reason := 'stopped';
  END IF;
  IF v_reason IS NOT NULL THEN
    UPDATE public.sub_email_outbox SET reason = v_reason WHERE id = v.id;
    -- 'obsolete': nobody missed anything, but a call-off not sent by the gig day.
    IF v_reason <> 'obsolete' OR v.kind IN ('cancelled', 'withdrawn') THEN PERFORM public.bw_sub_email_unsent(v.id); END IF;
    RETURN;
  END IF;
  RETURN QUERY UPDATE public.sub_email_outbox SET claimed_at = now(), attempts = attempts + 1 WHERE id = v.id RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_claim(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.bw_sub_email_sent(p_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.sub_email_outbox SET sent_at = now() WHERE id = p_id AND sent_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_sent(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_sent(uuid) TO service_role;

-- It failed: the flush tries again after 2, 10, 60 and 240 minutes, 5 attempts
-- in all; after the 5th the admins are told.
CREATE OR REPLACE FUNCTION public.bw_sub_email_release(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempts integer;
BEGIN
  UPDATE public.sub_email_outbox
     SET claimed_at = NULL,
         next_try_at = now() + CASE attempts WHEN 1 THEN interval '2 minutes' WHEN 2 THEN interval '10 minutes'
                                             WHEN 3 THEN interval '60 minutes' ELSE interval '240 minutes' END
   WHERE id = p_id AND sent_at IS NULL AND claimed_at IS NOT NULL
  RETURNING attempts INTO v_attempts;
  IF v_attempts >= 5 THEN PERFORM public.bw_sub_email_unsent(p_id); END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_release(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_release(uuid) TO service_role;

-- Every minute: rows older than 30 days go (L5), and what is due and not
-- claimed is dispatched, each at most once every 2 minutes, for 24 hours.
CREATE OR REPLACE FUNCTION public.bw_sub_email_flush()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_n integer := 0;
BEGIN
  DELETE FROM public.sub_email_outbox WHERE greatest(created_at, send_after) < now() - interval '30 days';
  FOR r IN SELECT o.id FROM public.sub_email_outbox o
            WHERE o.reason IS NULL AND o.replaced_at IS NULL AND o.sent_at IS NULL AND o.attempts < 5
              AND o.send_after <= now() AND o.send_after > now() - interval '24 hours'
              AND (o.claimed_at IS NULL OR o.claimed_at <= now() - interval '10 minutes')
              AND (o.next_try_at IS NULL OR o.next_try_at <= now())
              AND (o.dispatched_at IS NULL OR o.dispatched_at <= now() - interval '2 minutes')
            ORDER BY o.send_after LIMIT 100
              FOR UPDATE SKIP LOCKED LOOP
    PERFORM public.bw_sub_email_dispatch(r.id);
    v_n := v_n + 1;
  END LOOP;
  -- M2: given up (5 attempts, or a day with nobody sending): tell the admins.
  -- What no longer matters is closed in silence (re-review L5).
  FOR r IN SELECT o.id, public.bw_sub_email_moot(o) AS moot FROM public.sub_email_outbox o
            WHERE o.reason IS NULL AND o.replaced_at IS NULL AND o.sent_at IS NULL AND o.told_at IS NULL
              AND o.band_id IS NOT NULL
              AND (o.claimed_at IS NULL OR o.claimed_at <= now() - interval '10 minutes')
              AND (o.attempts >= 5 OR o.send_after <= now() - interval '24 hours')
            ORDER BY o.send_after LIMIT 100
              FOR UPDATE SKIP LOCKED LOOP
    IF r.moot THEN
      UPDATE public.sub_email_outbox SET reason = 'obsolete' WHERE id = r.id;
    ELSE
      PERFORM public.bw_sub_email_unsent(r.id);
    END IF;
  END LOOP;
  -- pg_cron keeps a row per run, for ever: keep a day of this job's (as 174).
  IF to_regclass('cron.job_run_details') IS NOT NULL THEN
    EXECUTE $q$
      DELETE FROM cron.job_run_details
       WHERE jobid IN (SELECT jobid FROM cron.job WHERE jobname = 'bw-sub-email-flush')
         AND end_time < now() - interval '1 day'
    $q$;
  END IF;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_flush() FROM PUBLIC, anon, authenticated;

DO $c$
BEGIN
  IF to_regclass('cron.job') IS NULL THEN
    RAISE WARNING '292: pg_cron is missing, bw_sub_email_flush is not scheduled';
    RETURN;
  END IF;
  PERFORM cron.unschedule('bw-sub-email-flush')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bw-sub-email-flush');
  PERFORM cron.schedule('bw-sub-email-flush', '* * * * *', 'SELECT public.bw_sub_email_flush()');
END
$c$;

-- "Stop these emails" (deputy.html?stop=<token>): looking changes nothing.
CREATE OR REPLACE FUNCTION public.bw_sub_email_stop_state(p_token uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('found', count(*) > 0, 'stopped', coalesce(bool_or(s.stopped_at IS NOT NULL), false))
    FROM public.sub_email_stops s WHERE s.token = p_token
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_stop_state(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_stop_state(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.bw_sub_email_stop(p_token uuid, p_stop boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.sub_email_stops
     SET stopped_at = CASE WHEN coalesce(p_stop, true) THEN coalesce(stopped_at, now()) END
   WHERE token = p_token;
  RETURN public.bw_sub_email_stop_state(p_token);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_stop(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_stop(uuid, boolean) TO anon, authenticated, service_role;

-- M3: what the admin sees: emailed or not, never why. Also after the gig or
-- the request is gone, for the admins of the band only.
CREATE OR REPLACE FUNCTION public.bw_sub_email_results(p_request_ids uuid[], p_since timestamptz DEFAULT now() - interval '1 day')
RETURNS TABLE (request_id uuid, kind text, emailed boolean, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT x.rid, o.kind,
         o.reason IS NULL AND (o.sent_at IS NOT NULL
           OR coalesce(o.claimed_at > now() - interval '10 minutes', false)
           OR (o.attempts < 5 AND o.send_after > now() - interval '24 hours')),
         o.created_at
    FROM (SELECT DISTINCT u AS rid FROM unnest(p_request_ids[1:200]) u) x
   CROSS JOIN LATERAL (
     SELECT * FROM public.sub_email_outbox a WHERE a.request_id = x.rid
     UNION
     SELECT * FROM public.sub_email_outbox b
      WHERE b.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', x.rid))
   ) o
   WHERE o.replaced_at IS NULL AND o.reason IS DISTINCT FROM 'obsolete'
     AND o.created_at >= greatest(coalesce(p_since, now() - interval '1 day'), now() - interval '30 days')
     AND public.bw_is_band_admin(o.band_id)
   ORDER BY o.created_at DESC
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_results(uuid[], timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_sub_email_results(uuid[], timestamptz) TO authenticated;

-- 6 ---------------------------------------------------------------------------
-- 292's own email, 'withdrawn' (282, 193, 194): a sub with no account who
-- answered. The gigs of one sub withdrawn together (deleted from Subs) make
-- one email naming each (review of #736, L6).
CREATE OR REPLACE FUNCTION public.bw_sub_email_withdrawn(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req record;
  v_ev record;
  v_band text;
BEGIN
  SELECT q.id, q.band_id, q.event_id, q.deputy_name, q.closed_reason INTO v_req
    FROM public.deputy_requests q WHERE q.id = p_request_id;
  IF v_req.id IS NULL OR v_req.closed_reason IS NOT NULL THEN RETURN; END IF;
  -- The band itself is being deleted: nobody to write for.
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v_req.band_id;
  IF v_band IS NULL THEN RETURN; END IF;
  SELECT e.title, public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                           public.bw_sub_email_today(v_req.band_id)) AS day,
         concat_ws(', ', nullif(btrim(coalesce(e.venue_name, '')), ''), nullif(btrim(coalesce(e.venue_city, '')), '')) AS venue
    INTO v_ev FROM public.events e WHERE e.id = v_req.event_id;
  -- No dedupe key (L1): the 10-minute rule covers a burst; called off, restored
  -- and deleted later is news again.
  PERFORM public.bw_sub_email_reserve_gig(v_req.id, 'withdrawn',
    jsonb_build_object('title', public.bw_sub_email_text(v_ev.title), 'date', v_ev.day, 'venue', public.bw_sub_email_text(v_ev.venue)),
    jsonb_build_object('deputy_name', public.bw_sub_email_text(v_req.deputy_name), 'band_name', public.bw_sub_email_text(v_band)));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_email_withdrawn(uuid) FROM PUBLIC, anon, authenticated;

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
    -- Told once (GATE section 10): the gig is called off and the sub's latest
    -- call-off email was queued and not given up. If it never went, this does.
    IF EXISTS (SELECT 1 FROM public.events e WHERE e.id = NEW.event_id AND lower(coalesce(e.status::text, '')) IN ('cancelled', 'canceled'))
       AND (SELECT o.reason IS NULL AND (o.sent_at IS NOT NULL
                     OR coalesce(o.claimed_at > now() - interval '10 minutes', false)
                     OR (o.attempts < 5 AND o.send_after > now() - interval '24 hours'))
              FROM public.sub_email_outbox o
             WHERE (o.request_id = NEW.id OR o.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', NEW.id)))
               AND o.kind IN ('cancelled', 'withdrawn') AND o.replaced_at IS NULL
               -- Sent to an address corrected since: they didn't hear it (re-review L3).
               AND o.email = coalesce((SELECT lower(btrim(coalesce(d.email, ''))) FROM public.band_deputies d WHERE d.id = NEW.deputy_id), o.email)
             ORDER BY o.created_at DESC LIMIT 1) THEN
      RETURN NULL;
    END IF;
    -- While the sub is still there: a delete from Subs (270) withdraws their
    -- requests in its BEFORE DELETE trigger.
    PERFORM public.bw_sub_email_withdrawn(NEW.id);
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

-- A sub deleted from Subs (270's trigger, one line changed): booked on a gig
-- that repeats, they are withdrawn and told too.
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
     -- 292 (re-review M2): a gig that repeats counts by its next date.
     AND (coalesce(e.event_date, e.date) IS NULL
          OR public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today) >= v_today);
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

-- Re-review of #736, M3: 264's read policy with two more of the admins' private
-- notices, read only while the reader is an admin of that band. "We couldn't
-- email Sam" holds the sub's email and phone; 293's "Ana declined" who was invited.
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  AS PERMISSIVE FOR SELECT TO public
  USING (user_id = auth.uid()
         AND (coalesce(data ->> 'kind', '') NOT IN ('payout_flagged', 'payout_received', 'join_request', 'sub_not_emailed', 'invite_declined')
              OR (band_id IS NOT NULL AND public.bw_is_band_admin(band_id, auth.uid()))));

-- 7 ---------------------------------------------------------------------------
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
DECLARE
  -- '1': the sub's reply. 'move': 196's move carrying a "will confirm later".
  v_flag text := coalesce(current_setting('bw.deputy_reply', true), '');
BEGIN
  -- The sub is deleted: their address goes with them.
  IF NEW.deputy_id IS NULL THEN NEW.answered_email := NULL; END IF;
  IF v_flag NOT IN ('1', 'move') AND (NEW.responded_at IS DISTINCT FROM OLD.responded_at
       OR (NEW.answered_email IS NOT NULL AND NEW.answered_email IS DISTINCT FROM OLD.answered_email)) THEN
    RAISE EXCEPTION 'An answer is written by the sub only' USING ERRCODE = '42501';
  END IF;
  IF v_flag = '1' AND NEW.responded_at IS DISTINCT FROM OLD.responded_at THEN
    NEW.answered_email := (SELECT nullif(left(lower(btrim(coalesce(d.email, ''))), 200), '')
                             FROM public.band_deputies d WHERE d.id = NEW.deputy_id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_answer_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_deputy_answer_guard ON public.deputy_requests;
CREATE TRIGGER bw_deputy_answer_guard
  BEFORE UPDATE OF responded_at, answered_email, deputy_id ON public.deputy_requests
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
  -- The gig's requests and the band's open ones first, then the queue lock: one
  -- statement deleting several gigs would otherwise hold the queue for gig A
  -- and then want gig B's rows, against someone cancelling one of them
  -- (security review of #736, L2; by reading).
  PERFORM 1 FROM public.deputy_requests
    WHERE event_id = OLD.id
       OR (band_id = OLD.band_id AND status IN ('pending', 'maybe', 'available') AND closed_reason IS NULL)
    ORDER BY id
    FOR UPDATE;
  -- One block per request (L4): one failure never drops the others, and an
  -- email never blocks the calendar.
  FOR r IN SELECT q.id FROM public.deputy_requests q
            WHERE q.event_id = OLD.id AND q.status IN ('pending', 'maybe', 'available') AND q.closed_reason IS NULL
            ORDER BY q.created_at, q.id LOOP
    BEGIN
      PERFORM public.bw_sub_email_withdrawn(r.id);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'bw_trg_event_off_sub_email: %', SQLERRM;
    END;
  END LOOP;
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

NOTIFY pgrst, 'reload schema';

COMMIT;
