-- ============================================================================
-- 246 · A quote accepted: push + inbox + a reminder on Home, admins AND members
-- ----------------------------------------------------------------------------
-- Owner, 2026-12-15 (quote list, point 2): "when a quote is accepted, the
-- notifications for admins but above all for members must be push, in-app,
-- and stay persistent on the dashboard as an urgent reminder". Decided:
-- members are told WHEN THE CLIENT ACCEPTS.
--
-- Before: bw_quote_notify (099) told the band's active admins only, in
-- English, and only when the client accepted on the quote page. An admin
-- marking the quote Accepted in the app told nobody else. Members got
-- nothing until a gig was made from the quote (and then only the lineup).
--
-- After, whichever way the quote becomes accepted (the client on the link
-- page: bw_quote_link_respond; an admin in the app: acceptQuote, a plain
-- UPDATE of quotes.status):
--
--  1. Members (active, not admins: bw_date_hold_people, 178), not the person
--     who accepted it, when the date has not ended (bw_date_hold_today):
--       * a notification 'date_hold_changed' with data.kind = 'confirmed',
--         in their language: "Date confirmed" / "Sat, Dec 19 · 20:00–23:00 ·
--         Brooklyn Bowl, Brooklyn". Only the day, the time and the place:
--         no title, client, money or notes (members see only their own fee
--         and logistics). It is a hold notice (178), so it is pushed as
--         'event_date_hold' without an event id (bw_trg_dispatch_push as
--         live; no allow-list change) and the quote guard lets it through;
--       * a row in quote_date_reminders: Home's "Date confirmed" card, until
--         they tap "Got it" (bw_quote_reminder_ack, per account, so every
--         device agrees), the date ends, or the quote is no longer accepted.
--         Accepted again later (back to sent, then accepted): the card and
--         the notice come back.
--  2. Admins (active), not the one who accepted it:
--       * accepted in the app: a 'quote_accepted' notification, in their
--         language ("Riverside Events accepted the quote" / "Holiday Party
--         · Sat, Dec 19 · … Create the gig."), pushed (already allowed);
--       * accepted on the link page: bw_quote_link_respond already writes
--         its 'quote_accepted' rows (data.source = 'quote_link', put in the
--         reader's language by 099's bw_notifications_quote_text). The
--         trigger here sees the link answered in this transaction (status
--         'accepted', responded_at = now(): respond writes the link before
--         the quote) and leaves the admins to respond, so nobody gets two;
--       * Home's "Quote accepted – create the gig" card is computed, not
--         stored: an accepted quote of a band they run, its date not ended,
--         with no confirmed gig yet (bw_quote_gig_id). It goes once the gig
--         is made (or confirmed), or the quote is declined / expired /
--         archived / back to sent.
--
-- Read through two RPCs only (the table has no grants):
--   bw_my_quote_reminders()        both cards, for the caller
--   bw_quote_reminder_ack(quote)   "Got it" on a member's card
-- A member's row says day, start/end time, venue name and city of the date
-- (the gig's, or the quote's while there is no gig), as bw_my_date_holds
-- (178) already does for a possible gig; quote fields such as client, title,
-- price are NULL for them.
--
-- Additive: one table, new functions, one new trigger. Replaces nothing
-- (bw_quote_link_respond, bw_quote_notify, bw_trg_dispatch_push and the
-- quote guard are untouched). Needs 178 (bw_date_hold_people, _details,
-- _today) and 168 (bw_quote_gig_id) at run time: every body is plpgsql, and
-- the guard below refuses to run without them. Safe to run more than once.
-- ============================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_date_hold_people(uuid)') IS NULL
     OR to_regprocedure('public.bw_date_hold_details(date, time, time, text, text, text)') IS NULL
     OR to_regprocedure('public.bw_date_hold_today(timestamptz)') IS NULL
     OR to_regprocedure('public.bw_quote_gig_id(uuid)') IS NULL
     OR to_regprocedure('public.bw_i18n_short_date(date, text)') IS NULL THEN
    RAISE EXCEPTION '246 needs 168 (quote balance) and 178 (date on hold) applied first';
  END IF;
END
$guard$;

-- ── 1. The members' cards (server only: RLS on, no policies, no grants) ─────
CREATE TABLE IF NOT EXISTS public.quote_date_reminders (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  band_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  acked_at timestamptz,
  PRIMARY KEY (user_id, quote_id)
);
CREATE INDEX IF NOT EXISTS quote_date_reminders_quote_idx ON public.quote_date_reminders (quote_id);
ALTER TABLE public.quote_date_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quote_date_reminders FROM PUBLIC, anon, authenticated;

-- ── 2. Texts (en, it, es, fr, de, pt; English for anything else) ──────────
CREATE OR REPLACE FUNCTION public.bw_quote_accept_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  j jsonb;
  v text;
  k text;
BEGIN
  j := (CASE p_key
    WHEN 'member.title' THEN '{"en":"Date confirmed","it":"Data confermata","es":"Fecha confirmada","fr":"Date confirmée","de":"Termin bestätigt","pt":"Data confirmada"}'
    WHEN 'member.body' THEN '{"en":"{details}. The client said yes: keep it in your calendar.","it":"{details}. Il cliente ha detto sì: mettila in agenda.","es":"{details}. El cliente dijo que sí: apúntala en tu agenda.","fr":"{details}. Le client a dit oui : note-la dans ton agenda.","de":"{details}. Der Kunde hat zugesagt: Trag ihn dir ein.","pt":"{details}. O cliente disse sim: anote na sua agenda."}'
    WHEN 'admin.title' THEN '{"en":"{client} accepted the quote","it":"{client} ha accettato il preventivo","es":"{client} aceptó el presupuesto","fr":"{client} a accepté le devis","de":"{client} hat das Angebot angenommen","pt":"{client} aceitou o orçamento"}'
    WHEN 'admin.body' THEN '{"en":"{details}. Create the gig.","it":"{details}. Crea il gig.","es":"{details}. Crea el concierto.","fr":"{details}. Crée le concert.","de":"{details}. Erstelle den Gig.","pt":"{details}. Crie o show."}'
    WHEN 'admin.body.empty' THEN '{"en":"Create the gig.","it":"Crea il gig.","es":"Crea el concierto.","fr":"Crée le concert.","de":"Erstelle den Gig.","pt":"Crie o show."}'
    WHEN 'client' THEN '{"en":"The client","it":"Il cliente","es":"El cliente","fr":"Le client","de":"Der Kunde","pt":"O cliente"}'
  END)::jsonb;
  IF j IS NULL THEN RETURN NULL; END IF;
  v := coalesce(j ->> lower(coalesce(p_lang, 'en')), j ->> 'en');
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_accept_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- The reader's language, as 178's notices pick it.
CREATE OR REPLACE FUNCTION public.bw_quote_accept_lang(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v text;
BEGIN
  SELECT lower(left(btrim(p.preferred_language), 2)) INTO v FROM public.profiles p WHERE p.id = p_user_id;
  RETURN CASE WHEN v IN ('it', 'es', 'fr', 'de', 'pt') THEN v ELSE 'en' END;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_accept_lang(uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. Accepted: tell the members (and the admins, from the app) ────────────
CREATE OR REPLACE FUNCTION public.bw_trg_quote_accepted_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_gig uuid;
  v_date date;
  v_start time;
  v_end time;
  v_venue text;
  v_city text;
  v_people uuid[];
  v_from_link boolean;
BEGIN
  IF NEW.band_id IS NULL THEN RETURN NULL; END IF;
  -- The date as the band has it now: the gig's (it may have been moved), or the quote's.
  v_gig := public.bw_quote_gig_id(NEW.id);
  IF v_gig IS NOT NULL THEN
    SELECT coalesce(e.event_date, e.date), coalesce(e.start_time, e."time"), e.end_time,
           coalesce(nullif(btrim(e.venue_name), ''), e.venue), e.venue_city
      INTO v_date, v_start, v_end, v_venue, v_city
      FROM public.events e WHERE e.id = v_gig;
  END IF;
  v_date := coalesce(v_date, NEW.event_date);
  v_start := coalesce(v_start, NEW.event_time_start);
  v_end := coalesce(v_end, NEW.event_time_end);
  v_venue := coalesce(nullif(btrim(v_venue), ''), NEW.venue_name);
  v_city := coalesce(nullif(btrim(v_city), ''), NEW.venue_city);

  -- 1. Members: only a date still ahead is worth a notice and a card.
  IF v_date IS NOT NULL AND v_date >= public.bw_date_hold_today() THEN
    SELECT coalesce(array_agg(u), '{}'::uuid[]) INTO v_people
      FROM unnest(public.bw_date_hold_people(NEW.band_id)) u
     WHERE v_actor IS NULL OR u <> v_actor;

    INSERT INTO public.quote_date_reminders (user_id, quote_id, band_id, created_at, acked_at)
    SELECT u, NEW.id, NEW.band_id, now(), NULL FROM unnest(v_people) u
    ON CONFLICT (user_id, quote_id) DO UPDATE SET created_at = now(), acked_at = NULL, band_id = EXCLUDED.band_id;

    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
    SELECT u, NEW.band_id, 'date_hold_changed',
           left(public.bw_quote_accept_text('member.title', l.lang), 255),
           public.bw_quote_accept_text('member.body', l.lang, jsonb_build_object(
             'details', public.bw_date_hold_details(v_date, v_start, v_end, v_venue, v_city, l.lang))),
           -- No event id: the push opens Home (older builds: the calendar),
           -- where the card is. No title, client or money.
           jsonb_build_object('server', true, 'kind', 'confirmed', 'band_id', NEW.band_id,
                              'event_date', v_date, 'tag', 'quote-date-' || NEW.id),
           false, NEW.id, 'quote_date'
      FROM unnest(v_people) u
      CROSS JOIN LATERAL (SELECT public.bw_quote_accept_lang(u) AS lang) l;
  END IF;

  -- 2. Admins. On the link page respond writes the link first, then the
  -- quote, and tells the admins itself (bw_quote_notify): not again here.
  SELECT EXISTS (SELECT 1 FROM public.quote_links ql
                  WHERE ql.quote_id = NEW.id AND ql.status::text = 'accepted' AND ql.responded_at = now())
    INTO v_from_link;
  IF NOT v_from_link THEN
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read)
    SELECT bm.user_id, NEW.band_id, 'quote_accepted',
           left(public.bw_quote_accept_text('admin.title', l.lang, jsonb_build_object(
             'client', coalesce(nullif(btrim(NEW.client_name), ''), public.bw_quote_accept_text('client', l.lang)))), 255),
           CASE WHEN d.details <> ''
                THEN public.bw_quote_accept_text('admin.body', l.lang, jsonb_build_object('details', d.details))
                ELSE public.bw_quote_accept_text('admin.body.empty', l.lang) END,
           jsonb_build_object('kind', 'accepted', 'source', 'app', 'quote_id', NEW.id,
                              'eventTitle', NEW.event_name, 'channel_id', 'bandwith_finance'),
           false
      FROM (SELECT DISTINCT bm0.user_id FROM public.band_members bm0
             WHERE bm0.band_id = NEW.band_id AND bm0.role::text = 'admin'
               AND coalesce(bm0.is_active, true) AND bm0.user_id IS NOT NULL
               AND (v_actor IS NULL OR bm0.user_id <> v_actor)) bm
      CROSS JOIN LATERAL (SELECT public.bw_quote_accept_lang(bm.user_id) AS lang) l
      CROSS JOIN LATERAL (SELECT concat_ws(' · ', nullif(btrim(NEW.event_name), ''),
                                 nullif(public.bw_date_hold_details(v_date, v_start, v_end, v_venue, v_city, l.lang), '')) AS details) d;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- Never block the acceptance itself.
  RAISE WARNING 'bw_trg_quote_accepted_notify: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_accepted_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_quote_accepted_notify ON public.quotes;
CREATE TRIGGER bw_quote_accepted_notify
  AFTER UPDATE OF status ON public.quotes
  FOR EACH ROW
  WHEN (lower(coalesce(NEW.status::text, '')) = 'accepted' AND lower(coalesce(OLD.status::text, '')) <> 'accepted')
  EXECUTE FUNCTION public.bw_trg_quote_accepted_notify();

-- ── 4. RPCs ─────────────────────────────────────────────────────────────────
-- Both cards for the caller, every band:
--   kind 'create_gig'      (admins) an accepted quote with no confirmed gig yet
--   kind 'date_confirmed'  (members) their card, `acked` once they tapped Got it
--                          (still listed until the date ends, so Home can drop
--                          the "Possible gig" row of the same date)
CREATE OR REPLACE FUNCTION public.bw_my_quote_reminders()
RETURNS TABLE (
  kind text,
  quote_id uuid,
  band_id uuid,
  band_name text,
  event_id uuid,
  event_date date,
  start_time time,
  end_time time,
  venue_name text,
  venue_city text,
  client_name text,
  title text,
  accepted_at timestamptz,
  acked boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_today date;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  v_today := public.bw_date_hold_today();
  RETURN QUERY
  WITH mine AS (
    SELECT bm.band_id, bool_or(bm.role::text = 'admin') AS is_admin
      FROM public.band_members bm
     WHERE bm.user_id = v_uid AND coalesce(bm.is_active, true) AND bm.band_id IS NOT NULL
     GROUP BY bm.band_id
  ),
  cand AS (
    SELECT 'create_gig'::text AS k, q.id AS qid, NULL::timestamptz AS acked_at
      FROM public.quotes q JOIN mine m ON m.band_id = q.band_id AND m.is_admin
     WHERE lower(coalesce(q.status::text, '')) = 'accepted'
    UNION ALL
    SELECT 'date_confirmed'::text, r.quote_id, r.acked_at
      FROM public.quote_date_reminders r
      JOIN mine m ON m.band_id = r.band_id AND NOT m.is_admin
     WHERE r.user_id = v_uid
  ),
  placed AS (
    SELECT c.k, c.qid, c.acked_at, q.band_id AS bid, q.client_name AS client, q.event_name AS ename, q.accepted_at AS acc,
           q.status::text AS qstatus, g.id AS gid, g.status AS gstatus,
           coalesce(g.d, q.event_date) AS d,
           coalesce(g.s, q.event_time_start) AS s,
           coalesce(g.e, q.event_time_end) AS e,
           coalesce(nullif(btrim(g.v), ''), q.venue_name::text) AS v,
           coalesce(nullif(btrim(g.c), ''), q.venue_city::text) AS c
      FROM cand c
      JOIN public.quotes q ON q.id = c.qid
      LEFT JOIN LATERAL (
        SELECT e.id, lower(coalesce(e.status::text, '')) AS status, coalesce(e.event_date, e.date) AS d,
               coalesce(e.start_time, e."time") AS s, e.end_time AS e,
               coalesce(nullif(btrim(e.venue_name), ''), e.venue) AS v, e.venue_city::text AS c
          FROM public.events e WHERE e.id = public.bw_quote_gig_id(q.id)
      ) g ON true
  )
  SELECT p.k, p.qid, p.bid, b.name::text, p.gid, p.d, p.s, p.e,
         nullif(nullif(btrim(p.v), ''), 'TBD'), nullif(btrim(p.c), ''),
         CASE WHEN p.k = 'create_gig' THEN p.client::text END,
         CASE WHEN p.k = 'create_gig' THEN p.ename::text END,
         CASE WHEN p.k = 'create_gig' THEN p.acc END,
         p.acked_at IS NOT NULL
    FROM placed p
    LEFT JOIN public.bands b ON b.id = p.bid
   WHERE lower(coalesce(p.qstatus, '')) = 'accepted'
     AND (p.d IS NULL OR p.d >= v_today)
     -- The member's card needs a day; the admin's goes once the gig is confirmed.
     AND (p.k <> 'date_confirmed' OR p.d IS NOT NULL)
     AND (p.k <> 'create_gig' OR coalesce(p.gstatus, '') NOT IN ('confirmed', 'completed'))
   ORDER BY p.d NULLS LAST, p.s NULLS FIRST, p.qid;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_my_quote_reminders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_quote_reminders() TO authenticated;

-- "Got it": the member's card goes, on every device. True when it was there.
CREATE OR REPLACE FUNCTION public.bw_quote_reminder_ack(p_quote_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_n integer;
BEGIN
  IF v_uid IS NULL OR p_quote_id IS NULL THEN RETURN false; END IF;
  UPDATE public.quote_date_reminders r SET acked_at = now()
   WHERE r.user_id = v_uid AND r.quote_id = p_quote_id AND r.acked_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_reminder_ack(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_reminder_ack(uuid) TO authenticated;

COMMIT;
