-- ============================================================================
-- 294 · The band's own record of a client's answer: two steps with their
-- results, an Undo, and a "Revert to quote" that says why not (12-20 #142,
-- #144, #161).
--
-- Before:
--   * "Accepted" in the app (acceptQuote) wrote the quote, then tried to
--     confirm its date on hold with a plain update whose result nobody read:
--     the app said "The gig is confirmed" while the gig stayed on hold (#142);
--   * 246's trigger told every member "Date confirmed … the client said yes"
--     as soon as the quote was accepted, gig confirmed or not (#142);
--   * an answer marked by mistake could not be taken back: the quote stayed
--     Accepted / Declined, and the client page (105's bw_quote_link_set_outcome)
--     kept the answer for good (#144);
--   * "Revert to quote" on the gig (264's bw_event_unconfirm_gig) left a quote
--     the band had marked Accepted itself as Accepted, because the link said
--     accepted, and when it refused it said nothing (#144, #161).
--
-- After:
--   1. bw_quote_mark_outcome(quote, 'accepted' | 'declined', reason): one
--      server step for Accepted / Declined. The quote first, then the client
--      page (as 105 does it), then, for a yes, the quote's date on hold is
--      confirmed through 168/261's shared step in its own sub-step: a gig that
--      can't be confirmed leaves the quote accepted and says so
--      (gig.confirmed false; the app shows "Gig · Not confirmed yet · Try
--      again"). Only an open quote (sent, viewed, discussing) takes it: a
--      client who answered meanwhile is not overwritten (BWQ21). It returns
--      the quote, the gig's result and the record its Undo needs.
--   2. bw_quote_outcome_undo(quote, record): the Undo of that step, only while
--      nothing changed since (the quote written again, the page's answer, the
--      gig) and only for the step's own record: the record comes from the app,
--      so it is checked against the history (this admin wrote the answer, the
--      client's own yes is never taken back). The quote, the page and the gig
--      go back as they were, the date's hold stays announced (178's release
--      is undone, not reopened; the hold row's confirmed_once_at, history
--      cut-off and private periods go back as the step found them, and a row
--      the step made goes, so a hold taken by mistake and then cancelled is
--      still a quote's and stays hidden from the members), and the notices
--      the step wrote (to the admins, the members, the lineup, the hold's
--      "free again") go with it. Only within 10 minutes of the tap, and only
--      by the admin who wrote the answer (its history row, with a client page
--      or without one). Review 4: nothing the Undo puts back comes from the
--      app. The step writes its before-state (the quote, its page, the gig, the
--      date's hold row, whether the step confirmed the gig) to a table the app
--      can't read or write (quote_outcome_undo); the app's record carries only
--      the history row's id. A hold that was already released before the step
--      stays released after the Undo, and the Undo itself sends no "on hold" or
--      "free again" for a hold that existed before. After 10 minutes it says
--      'too_late', not 'changed'.
--   3. Members hear "Date confirmed" only once the quote's gig is confirmed:
--      at the acceptance when the gig already is, otherwise when the gig is
--      confirmed (a new trigger on events; "Create gig from quote" included).
--      A member left out of the lineup who 178's release told "the date is
--      free again" (in the same write or an earlier one, after the hold's last
--      announcement) is not told "Date confirmed" on top of it.
--      Home's "Date confirmed" card follows the same rule
--      (bw_my_quote_reminders, as 268 left it, plus one line).
--   4. bw_event_revert_to_quote(event): Event Detail's "Revert to quote".
--      As 264's bw_event_unconfirm_gig without a record, plus: it says why it
--      refuses ('deposit_paid', 'played', 'not_confirmed'), refuses a gig whose
--      deposit (or the whole fee) is already paid, and a quote the band marked
--      Accepted itself goes back to an open quote with its page reopened; only
--      the client's own yes on their page stays (quote_kept).
--
-- Additive: three new RPCs (EXECUTE for signed-in users only), two internal
-- helpers (bw_quote_tell_date_confirmed, bw_quote_client_said_yes), a new
-- trigger function and its trigger on events; re-creates 246's
-- bw_trg_quote_accepted_notify (the members' part moves to the helper) and
-- 268's bw_my_quote_reminders (one line). 264's bw_event_unconfirm_gig stays
-- as it is (the toast's Undo after "Confirm as Gig"). No column,
-- policy or table grant changes on existing tables; one new table,
-- quote_outcome_undo (RLS on, no policy, no grant for anon or signed-in users);
-- no row is changed by the migration itself.
-- Needs 099, 168, 178, 246, 261 and 268.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.quote_date_reminders') IS NULL
     OR to_regclass('public.event_date_holds') IS NULL
     OR to_regprocedure('public.bw_trg_quote_accepted_notify()') IS NULL
     OR to_regprocedure('public.bw_my_quote_reminders()') IS NULL
     OR to_regprocedure('public.bw_quote_confirm_gig(uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_admin_band(uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_gig_id(uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_accept_lang(uuid)') IS NULL
     OR to_regprocedure('public.bw_date_hold_people(uuid)') IS NULL
     OR to_regprocedure('public.bw_date_hold_details(date, time, time, text, text, text)') IS NULL
     OR to_regprocedure('public.bw_quote_accept_text(text, text, jsonb)') IS NULL THEN
    RAISE EXCEPTION '294 needs 099, 168, 178, 246, 261 and 268 applied first';
  END IF;
END
$guard$;

-- ── 0. The Undo's before-state, kept on the server (review 4 M1 L2 L3) ──────
-- One row per answer step, written by bw_quote_mark_outcome, read and deleted
-- by bw_quote_outcome_undo (both SECURITY DEFINER). The app never reads or
-- writes it: what the Undo puts back (the hold row, "confirmed here", the gig's
-- fee) can't be forged.
CREATE TABLE IF NOT EXISTS public.quote_outcome_undo (
  activity_id uuid PRIMARY KEY,
  quote_id uuid NOT NULL REFERENCES public.quotes(id) ON DELETE CASCADE,
  band_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL,
  record jsonb NOT NULL
);
ALTER TABLE public.quote_outcome_undo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quote_outcome_undo FROM PUBLIC, anon, authenticated;

-- ── 1. "Date confirmed" to the members, once the quote's gig is confirmed ────
-- 246's members' part, moved here: the notice in their language and Home's
-- card. Nothing while the quote's gig is not a confirmed (or played) gig.
CREATE OR REPLACE FUNCTION public.bw_quote_tell_date_confirmed(p_quote_id uuid, p_actor uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
  v_gig uuid;
  v_status text;
  v_date date;
  v_start time;
  v_end time;
  v_venue text;
  v_city text;
  v_people uuid[];
BEGIN
  -- 294 (12-20 #142): the band hears it only when the gig is really confirmed.
  SELECT q.band_id INTO v_band FROM public.quotes q
   WHERE q.id = p_quote_id AND lower(coalesce(q.status::text, '')) = 'accepted';
  IF v_band IS NULL THEN RETURN; END IF;
  v_gig := public.bw_quote_gig_id(p_quote_id);
  IF v_gig IS NULL THEN RETURN; END IF;
  SELECT lower(coalesce(e.status::text, '')), coalesce(e.event_date, e.date), coalesce(e.start_time, e."time"), e.end_time,
         coalesce(nullif(btrim(e.venue_name), ''), e.venue), e.venue_city
    INTO v_status, v_date, v_start, v_end, v_venue, v_city
    FROM public.events e WHERE e.id = v_gig;
  IF v_status NOT IN ('confirmed', 'completed') THEN RETURN; END IF;
  SELECT coalesce(v_date, q.event_date), coalesce(v_start, q.event_time_start), coalesce(v_end, q.event_time_end),
         coalesce(nullif(btrim(v_venue), ''), q.venue_name), coalesce(nullif(btrim(v_city), ''), q.venue_city)
    INTO v_date, v_start, v_end, v_venue, v_city
    FROM public.quotes q WHERE q.id = p_quote_id;
  -- Only a date still ahead is worth a notice and a card.
  IF v_date IS NULL OR v_date < public.bw_date_hold_today() THEN RETURN; END IF;

  -- One notice per person for the date (owner, 12-20 #142). The gig's own
  -- lineup is told by the gig: "Gig confirmed" (046/178's
  -- bw_event_changed_notify, which runs before bw_event_zz_quote_gig_confirmed_notify
  -- below, triggers going by name), or was told so earlier: no "Date
  -- confirmed" on top of it, nor a Home card (the gig is in their calendar).
  -- Nobody gets it twice from one write either.
  SELECT coalesce(array_agg(u), '{}'::uuid[]) INTO v_people
    FROM unnest(public.bw_date_hold_people(v_band)) u
   WHERE (p_actor IS NULL OR u <> p_actor)
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = u AND n.reference_id = v_gig
                        AND n.reference_type = 'event' AND n.type = 'event_confirmed')
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = u AND n.reference_id = p_quote_id
                        AND n.reference_type = 'quote_date' AND n.created_at = now())
     -- A member left out of the lineup was just told "the date is free again"
     -- by 178's release (the same write): that notice is the right one for
     -- someone who isn't playing; "Date confirmed" stays for members whose
     -- hold was never announced.
     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = u AND n.reference_id = v_gig
                        AND n.reference_type = 'date_hold' AND n.type = 'date_hold_released'
                        -- 294 (review L2): in this write or an earlier one, after the hold's
                        -- last announcement: whoever was told "free again" is not told twice.
                        AND n.created_at >= (SELECT h.announced_at FROM public.event_date_holds h WHERE h.event_id = v_gig));

  INSERT INTO public.quote_date_reminders (user_id, quote_id, band_id, created_at, acked_at)
  SELECT u, p_quote_id, v_band, now(), NULL FROM unnest(v_people) u
  ON CONFLICT (user_id, quote_id) DO UPDATE SET created_at = now(), acked_at = NULL, band_id = EXCLUDED.band_id;

  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  SELECT u, v_band, 'date_hold_changed',
         left(public.bw_quote_accept_text('member.title', l.lang), 255),
         public.bw_quote_accept_text('member.body', l.lang, jsonb_build_object(
           'details', public.bw_date_hold_details(v_date, v_start, v_end, v_venue, v_city, l.lang))),
         -- No event id: the push opens Home, where the card is. No title, client or money.
         jsonb_build_object('server', true, 'kind', 'confirmed', 'band_id', v_band,
                            'event_date', v_date, 'tag', 'quote-date-' || p_quote_id),
         false, p_quote_id, 'quote_date'
    FROM unnest(v_people) u
    CROSS JOIN LATERAL (SELECT public.bw_quote_accept_lang(u) AS lang) l;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_tell_date_confirmed(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 246's trigger, re-created: the admins' part as it was; the members' part
-- only with the gig confirmed (the helper above checks it).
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

  -- 1. Members: 294 (12-20 #142) only once the gig is confirmed; a gig still
  -- on hold tells them when it is (bw_event_zz_quote_gig_confirmed_notify).
  PERFORM public.bw_quote_tell_date_confirmed(NEW.id, v_actor);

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

-- The gig of an accepted quote is confirmed (from its hold, or made confirmed
-- by "Create gig from quote"): now the members hear it.
CREATE OR REPLACE FUNCTION public.bw_trg_quote_gig_confirmed_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF NEW.band_id IS NULL THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND lower(coalesce(OLD.status::text, '')) IN ('confirmed', 'completed') THEN RETURN NULL; END IF;
  -- 294 (12-20 #142): the accepted quotes this event is the gig of.
  FOR r IN
    SELECT q.id FROM public.quotes q
     WHERE q.band_id = NEW.band_id
       AND (q.converted_to_event_id = NEW.id OR q.id = NEW.quote_id)
       AND lower(coalesce(q.status::text, '')) = 'accepted'
       AND public.bw_quote_gig_id(q.id) = NEW.id
  LOOP
    PERFORM public.bw_quote_tell_date_confirmed(r.id, auth.uid());
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- Never block the confirmation itself.
  RAISE WARNING 'bw_trg_quote_gig_confirmed_notify: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_gig_confirmed_notify() FROM PUBLIC, anon, authenticated;

-- The name sorts after 046/178's bw_event_changed_notify on purpose (triggers
-- go by name; others may sort later still): it must run after it, since the
-- lineup's "Gig confirmed" and 178's "free again" release are written by then,
-- and this one reads them.
DROP TRIGGER IF EXISTS bw_quote_gig_confirmed_notify ON public.events;
DROP TRIGGER IF EXISTS bw_event_zz_quote_gig_confirmed_notify ON public.events;
CREATE TRIGGER bw_event_zz_quote_gig_confirmed_notify
  AFTER INSERT OR UPDATE OF status ON public.events
  FOR EACH ROW
  WHEN (lower(coalesce(NEW.status::text, '')) = 'confirmed')
  EXECUTE FUNCTION public.bw_trg_quote_gig_confirmed_notify();

-- Home's cards, as 268 left them, plus one rule: a member's "Date confirmed"
-- only with the quote's gig confirmed (or played).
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
           q.status::text AS qstatus, g.id AS gid, g.status AS gstatus, q.gig_retired_at AS retired,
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
     -- 268: a gig deleted or cancelled takes its cards with it (the quote stays
     -- as a record); a quote still waiting for its first gig keeps them.
     AND coalesce(p.gstatus, '') NOT IN ('cancelled', 'canceled')
     AND (p.gid IS NOT NULL OR p.retired IS NULL)
     -- 294 (12-20 #142): "Date confirmed" only for a gig that is confirmed.
     AND (p.k <> 'date_confirmed' OR coalesce(p.gstatus, '') IN ('confirmed', 'completed'))
   ORDER BY p.d NULLS LAST, p.s NULLS FIRST, p.qid;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_my_quote_reminders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_quote_reminders() TO authenticated;

-- ── 2. Accepted / Declined, as the band records it ──────────────────────────
-- The client's own yes on their page: the link says accepted and its last
-- "accepted" was not written by a band member (105 records the admin as actor).
CREATE OR REPLACE FUNCTION public.bw_quote_client_said_yes(p_quote_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.quote_links l WHERE l.quote_id = p_quote_id AND l.status = 'accepted')
     AND coalesce((SELECT a.actor_id IS NULL FROM public.quote_activity a
                    WHERE a.quote_id = p_quote_id AND a.kind = 'accepted'
                    ORDER BY a.created_at DESC LIMIT 1), true);
$$;
REVOKE ALL ON FUNCTION public.bw_quote_client_said_yes(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_quote_mark_outcome(p_quote_id uuid, p_outcome text, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- 294 (12-20 #142 #144): the band's record of the client's answer, each step with its result.
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_outcome text := lower(btrim(coalesce(p_outcome, '')));
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 1000), '');
  v_now timestamptz := now();
  v_before public.quotes;
  v_q public.quotes;
  v_link public.quote_links;
  v_name text;
  v_link_changed boolean := false;
  v_activity uuid;
  v_hold jsonb;
  v_gig uuid;
  v_gig_status text;
  v_gig_fee numeric;
  v_gig_currency text;
  v_res jsonb;
  v_confirmed boolean := false;
  v_confirmed_here boolean := false;
  v_failed text;
  v_reason_gig text;
  v_gig_after text;
  v_gig_at timestamptz;
  v_rec jsonb;
BEGIN
  IF v_outcome NOT IN ('accepted', 'declined') THEN
    RAISE EXCEPTION 'Outcome must be accepted or declined' USING ERRCODE = '22023';
  END IF;
  -- 187's order: the quote, its page, then its date.
  SELECT * INTO v_before FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  v_gig := public.bw_quote_gig_id(p_quote_id);
  IF v_gig IS NOT NULL THEN
    SELECT lower(coalesce(e.status::text, '')), e.fee, e.currency::text INTO v_gig_status, v_gig_fee, v_gig_currency
      FROM public.events e WHERE e.id = v_gig FOR NO KEY UPDATE;
    -- 294 (review M1): the date's hold row as it is before this step (what
    -- confirming the gig sets on it, the Undo puts back).
    -- Review 4 L3: and whether it was released / when it was announced.
    SELECT jsonb_build_object('existed', true, 'confirmed_once_at', h.confirmed_once_at,
                              'history_cutoff_at', h.history_cutoff_at, 'private_periods', h.private_periods::text,
                              'released_at', h.released_at, 'release_reason', h.release_reason, 'announced_at', h.announced_at)
      INTO v_hold FROM public.event_date_holds h WHERE h.event_id = v_gig;
    IF v_hold IS NULL THEN v_hold := jsonb_build_object('existed', false); END IF;
  END IF;
  -- Only an open quote (the buttons' own states): an answer that came in
  -- meanwhile (the client on their page, another admin) is not overwritten.
  IF lower(coalesce(v_before.status::text, '')) NOT IN ('sent', 'viewed', 'negotiating') THEN
    RAISE EXCEPTION 'This quote was answered meanwhile' USING ERRCODE = 'BWQ21';
  END IF;

  IF v_outcome = 'accepted' THEN
    UPDATE public.quotes q
       SET status = 'accepted', accepted_at = v_now, responded_at = v_now, response_type = 'accepted'
     WHERE q.id = p_quote_id;
  ELSE
    UPDATE public.quotes q
       SET status = 'declined', responded_at = v_now, response_type = 'declined', rejection_reason = v_reason
     WHERE q.id = p_quote_id;
  END IF;

  -- The client's page shows the answer too (105's rule: never a draft page,
  -- never over the client's own yes). The quote is written first, so 246's
  -- trigger tells the admins (the page's own answers tell them themselves).
  v_name := nullif(left(regexp_replace(btrim(coalesce(v_before.client_name, '')), '\s+', ' ', 'g'), 120), '');
  IF v_link.id IS NOT NULL AND v_link.status NOT IN ('draft', 'accepted') AND v_link.status <> v_outcome THEN
    IF v_outcome = 'accepted' THEN
      UPDATE public.quote_links l
         SET status = 'accepted', responded_at = v_now, accepted_name = v_name,
             accepted_version = l.version, accepted_snapshot = l.snapshot,
             accepted_pdf_url = CASE WHEN l.pdf_version = l.version THEN l.pdf_url END,
             decline_reason = NULL, updated_at = v_now
       WHERE l.id = v_link.id;
    ELSE
      UPDATE public.quote_links l
         SET status = 'declined', responded_at = v_now, decline_reason = v_reason, updated_at = v_now
       WHERE l.id = v_link.id;
    END IF;
    v_link_changed := true;
  END IF;
  -- 294 (review L4): the history row is the step's own, with a page or not: it
  -- is what says which admin wrote the answer, for the Undo.
  INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version, actor_id)
  VALUES (p_quote_id, v_band, v_outcome, CASE WHEN v_outcome = 'accepted' THEN v_name ELSE v_reason END, v_link.version, auth.uid())
  RETURNING id INTO v_activity;

  -- A yes confirms the quote's date on hold, as its own step: a gig that
  -- can't be confirmed leaves the quote accepted, and the result says so.
  IF v_outcome = 'accepted' AND v_gig IS NOT NULL THEN
    IF v_gig_status IN ('confirmed', 'completed') THEN
      v_confirmed := true;
    ELSE
      BEGIN
        -- 264 writes 'quoted' / 'quote' back on an undone confirmation: a hold too.
        IF v_gig_status IN ('quoted', 'quote') THEN
          UPDATE public.events e SET status = 'tentative' WHERE e.id = v_gig;
        END IF;
        v_res := public.bw_quote_confirm_gig(p_quote_id);
        IF (v_res ->> 'event_id') IS DISTINCT FROM v_gig::text OR NOT coalesce((v_res ->> 'confirmed')::boolean, false) THEN
          RAISE EXCEPTION 'The gig was not confirmed' USING ERRCODE = 'BWQ22';
        END IF;
        v_confirmed := true;
        v_confirmed_here := true;
      EXCEPTION WHEN others THEN
        v_confirmed := false;
        v_failed := SQLSTATE;
      END;
    END IF;
  END IF;
  -- Why a yes could not confirm the gig, when it never can (the app says so
  -- instead of offering "Try again" for ever).
  IF v_outcome = 'accepted' AND v_gig IS NOT NULL AND NOT v_confirmed THEN
    v_reason_gig := CASE WHEN v_gig_status IN ('cancelled', 'canceled') THEN 'cancelled'
                         WHEN v_gig_status NOT IN ('tentative', 'quoted', 'quote') THEN 'not_on_hold' END;
  END IF;
  -- 294 (review H2): the gig as this step left it, whatever the answer: its
  -- Undo is refused once the gig is anything else.
  IF v_gig IS NOT NULL THEN
    SELECT lower(coalesce(e.status::text, '')), e.updated_at INTO v_gig_after, v_gig_at FROM public.events e WHERE e.id = v_gig;
  END IF;

  -- What bw_quote_outcome_undo puts back, and how this step left things: kept
  -- here (review 4), not handed to the app.
  v_rec := jsonb_build_object(
      'outcome', v_outcome,
      'at', v_now,
      'quote', jsonb_build_object('status', v_before.status, 'responded_at', v_before.responded_at,
                                  'response_type', v_before.response_type, 'accepted_at', v_before.accepted_at,
                                  'rejection_reason', v_before.rejection_reason),
      'link', CASE WHEN v_link_changed
                   THEN jsonb_build_object('status', v_link.status, 'responded_at', v_link.responded_at,
                                           'decline_reason', v_link.decline_reason,
                                           'accepted_client_name', v_link.accepted_client_name) END,
      'activity_id', v_activity,
      'hold', v_hold,
      'event', CASE WHEN v_gig IS NOT NULL
                    THEN jsonb_build_object('id', v_gig, 'status', v_gig_status, 'fee', v_gig_fee,
                                            'currency', v_gig_currency, 'at', v_gig_at,
                                            'status_after', v_gig_after, 'confirmed_here', v_confirmed_here) END);
  -- Only this band's old rows: a cleanup across bands would wait on, and could
  -- deadlock with, another band's answer.
  DELETE FROM public.quote_outcome_undo u WHERE u.band_id = v_band AND u.created_at < v_now - interval '1 hour';
  INSERT INTO public.quote_outcome_undo (activity_id, quote_id, band_id, actor_id, created_at, record)
  VALUES (v_activity, p_quote_id, v_band, auth.uid(), v_now, v_rec);

  SELECT * INTO v_q FROM public.quotes q WHERE q.id = p_quote_id;
  RETURN jsonb_build_object(
    'quote', to_jsonb(v_q),
    'gig', CASE WHEN v_gig IS NULL THEN NULL
                ELSE jsonb_build_object('event_id', v_gig, 'confirmed', v_confirmed, 'failed', v_failed, 'reason', v_reason_gig) END,
    -- The app's handle on its Undo: the history row's id, and what it shows.
    -- Nothing in it is read back by the server but the id.
    'undo', jsonb_build_object(
      'outcome', v_outcome,
      'at', v_now,
      'activity_id', v_activity,
      'quote', jsonb_build_object('status', v_before.status),
      'event', CASE WHEN v_gig IS NOT NULL THEN jsonb_build_object('id', v_gig) END));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_mark_outcome(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_mark_outcome(uuid, text, text) TO authenticated;

-- Its Undo: everything back as it was, only while nothing changed since. The
-- app sends the step's history row id and nothing else is read from it: the
-- before-state is the server's own (quote_outcome_undo), and it is still
-- checked against the quote, its page, its history and its gig as they are now.
CREATE OR REPLACE FUNCTION public.bw_quote_outcome_undo(p_quote_id uuid, p_undo jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- 294 (12-20 #144): an answer marked by mistake, taken back.
DECLARE
  v_band uuid := public.bw_quote_admin_band(p_quote_id);
  v_row public.quote_outcome_undo;
  v_outcome text;
  b jsonb;
  bl jsonb;
  be jsonb;
  v_at timestamptz;
  v_status text;
  v_link_status text;
  v_q public.quotes;
  v_link public.quote_links;
  v_ev uuid;
  v_ev_status text;
  v_ev_at timestamptz;
  v_changed boolean;
  ho jsonb;
  v_conf_here boolean;
BEGIN
  IF jsonb_typeof(p_undo) IS DISTINCT FROM 'object'
     OR NOT coalesce(pg_input_is_valid(p_undo ->> 'activity_id', 'uuid'), false) THEN
    RAISE EXCEPTION 'Nothing to undo' USING ERRCODE = '22023';
  END IF;
  -- 294 (review 4 M1 L2 L3): the before-state is the server's, never the app's.
  SELECT * INTO v_row FROM public.quote_outcome_undo u
   WHERE u.activity_id = (p_undo ->> 'activity_id')::uuid AND u.quote_id = p_quote_id
     AND u.band_id = v_band AND u.actor_id IS NOT DISTINCT FROM auth.uid() FOR UPDATE;
  IF v_row.activity_id IS NULL THEN
    RETURN jsonb_build_object('undone', false, 'reason', 'changed');
  END IF;
  -- 294 (review L4): an Undo is for a tap made by mistake, not for later (281's 10 minutes).
  IF now() - v_row.created_at > interval '10 minutes' THEN
    RETURN jsonb_build_object('undone', false, 'reason', 'too_late');
  END IF;
  p_undo := v_row.record;
  v_outcome := lower(coalesce(p_undo ->> 'outcome', ''));
  b := p_undo -> 'quote';
  bl := p_undo -> 'link';
  be := p_undo -> 'event';
  ho := p_undo -> 'hold';
  IF v_outcome NOT IN ('accepted', 'declined') OR jsonb_typeof(b) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to undo' USING ERRCODE = '22023';
  END IF;
  v_at := (p_undo ->> 'at')::timestamptz;
  v_status := lower(b ->> 'status');
  v_conf_here := coalesce(lower(be ->> 'confirmed_here') = 'true', false);
  SELECT * INTO v_q FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  SELECT * INTO v_link FROM public.quote_links l WHERE l.quote_id = p_quote_id FOR UPDATE;
  IF jsonb_typeof(be) = 'object' THEN
    v_ev := (be ->> 'id')::uuid;
    SELECT lower(coalesce(e.status::text, '')), e.updated_at INTO v_ev_status, v_ev_at
      FROM public.events e WHERE e.id = v_ev AND e.band_id = v_band FOR NO KEY UPDATE;
  END IF;
  -- Changed since the step: nothing is undone.
  --  * the quote was written again (an edit, the client on their page, another
  --    admin, a deposit: updated_at is the step's own time or it moved);
  --  * the client's own answer is never taken back: not when their page says
  --    yes (or the history's last answer of this kind has no band member
  --    behind it), and a page that already carries this answer without this
  --    step having written it is theirs;
  --  * the page and the history row are the step's (this admin, this time);
  --  * the gig is the one the step saw, in the state it left it (a "Try
  --    again" confirmation, "Create gig", a deposit, an edit all move it).
  v_changed :=
       lower(coalesce(v_q.status::text, '')) <> v_outcome
    OR v_q.responded_at IS DISTINCT FROM v_at
    OR v_q.updated_at IS DISTINCT FROM v_at
    OR public.bw_quote_client_said_yes(p_quote_id)
    OR EXISTS (SELECT 1 FROM (SELECT a.actor_id FROM public.quote_activity a
                               WHERE a.quote_id = p_quote_id AND a.kind = v_outcome
                               ORDER BY a.created_at DESC, a.id LIMIT 1) last_a
                WHERE last_a.actor_id IS NULL)
    -- The history row is the step's, by this admin, with a page or without one (review L4).
    OR NOT EXISTS (SELECT 1 FROM public.quote_activity a
                    WHERE a.id::text = p_undo ->> 'activity_id' AND a.quote_id = p_quote_id AND a.kind = v_outcome
                      AND a.created_at = v_at AND a.actor_id IS NOT DISTINCT FROM auth.uid() AND a.actor_id IS NOT NULL)
    OR (jsonb_typeof(bl) = 'object' AND (
          v_link.id IS NULL OR v_link.status <> v_outcome OR v_link.responded_at IS DISTINCT FROM v_at))
    OR (jsonb_typeof(bl) IS DISTINCT FROM 'object' AND v_link.id IS NOT NULL AND v_link.status = v_outcome)
    OR (v_ev IS NOT NULL AND (v_ev_status IS DISTINCT FROM lower(coalesce(be ->> 'status_after', 'confirmed'))
                              OR v_ev_at IS DISTINCT FROM (be ->> 'at')::timestamptz
                              OR public.bw_quote_gig_id(p_quote_id) IS DISTINCT FROM v_ev))
    -- 294 (review L3): "confirmed here" is the server's to say: this step wrote
    -- the gig (its updated_at is the step's) and confirmed its hold.
    OR (v_conf_here AND (v_ev_at IS DISTINCT FROM v_at
                         -- (a hold already released before the step has nothing of the step's to find)
                         OR (NOT (ho ->> 'existed' = 'true' AND ho ->> 'released_at' IS NOT NULL)
                             AND NOT EXISTS (SELECT 1 FROM public.event_date_holds h
                                              WHERE h.event_id = v_ev AND h.release_reason = 'confirmed' AND h.released_at = v_at))))
    OR (v_ev IS NULL AND public.bw_quote_gig_id(p_quote_id) IS NOT NULL);
  IF v_changed THEN
    RETURN jsonb_build_object('undone', false, 'reason', 'changed');
  END IF;

  -- 294 (review H3): the date's hold goes back to announced before any status
  -- moves, or 178's sync would open it again (a fresh "on hold" notice, the
  -- answers cleared) after the release this step wrote. The lock order is the
  -- sync's: the events row (held above), the hold's lock, the hold row.
  IF v_ev IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(178, hashtext(v_ev::text));
    -- Only a hold that was announced before the step (review M1): one the step
    -- announced itself leaves with its notices (below), and goes on from there.
    -- Review 4 L3: and only one that was open before it: a hold already released
    -- stays released (its row is put back below).
    UPDATE public.event_date_holds h SET released_at = NULL, release_reason = NULL
     WHERE h.event_id = v_ev AND h.released_at = v_at AND h.announced_at < v_at
       AND ho ->> 'existed' = 'true' AND ho ->> 'released_at' IS NULL;
  END IF;

  -- The gig first (a held date is live while the quote is still accepted; the
  -- other way round it would be released as a confirmed gig of an open
  -- quote), then the quote and its page in ONE statement: 178's AFTER
  -- triggers run once both are back, so a declined page or quote never
  -- shows the sync a moment where the date is not live (it would be released
  -- and announced again).
  IF v_ev IS NOT NULL AND v_conf_here THEN
    UPDATE public.events e
       SET status = CASE WHEN be ->> 'status' IN ('quoted', 'quote') THEN be ->> 'status' ELSE 'tentative' END,
           fee = CASE WHEN be ? 'fee' THEN (be ->> 'fee')::numeric ELSE e.fee END,
           currency = CASE WHEN NOT (be ? 'currency') THEN e.currency
                           WHEN be ->> 'currency' IS NULL THEN NULL
                           WHEN be ->> 'currency' ~ '^[A-Za-z]{3}$' THEN be ->> 'currency'
                           ELSE e.currency END
     WHERE e.id = v_ev AND e.band_id = v_band;
  END IF;

  IF jsonb_typeof(bl) = 'object' THEN
    v_link_status := lower(coalesce(bl ->> 'status', ''));
    IF v_link_status NOT IN ('sent', 'viewed', 'discussing', 'declined') THEN
      v_link_status := CASE WHEN v_link.first_viewed_at IS NOT NULL THEN 'viewed' ELSE 'sent' END;
    END IF;
    WITH back AS (
      UPDATE public.quotes q
         SET status = v_status,
             responded_at = (b ->> 'responded_at')::timestamptz,
             response_type = nullif(b ->> 'response_type', ''),
             accepted_at = (b ->> 'accepted_at')::timestamptz,
             rejection_reason = b ->> 'rejection_reason'
       WHERE q.id = p_quote_id
      RETURNING q.id)
    UPDATE public.quote_links l
       SET status = v_link_status, responded_at = (bl ->> 'responded_at')::timestamptz, decline_reason = bl ->> 'decline_reason',
           accepted_name = NULL, accepted_version = NULL, accepted_snapshot = NULL, accepted_pdf_url = NULL,
           accepted_client_name = bl ->> 'accepted_client_name', updated_at = now()
     WHERE l.id = v_link.id AND EXISTS (SELECT 1 FROM back);
  ELSE
    UPDATE public.quotes q
       SET status = v_status,
           responded_at = (b ->> 'responded_at')::timestamptz,
           response_type = nullif(b ->> 'response_type', ''),
           accepted_at = (b ->> 'accepted_at')::timestamptz,
           rejection_reason = b ->> 'rejection_reason'
     WHERE q.id = p_quote_id;
  END IF;
  DELETE FROM public.quote_activity a
   WHERE a.quote_id = p_quote_id AND a.created_at = v_at AND a.kind = v_outcome
     AND a.id::text = coalesce(p_undo ->> 'activity_id', '');

  -- 294 (review M1): the date's hold row as it was before the step. Confirming
  -- the gig set confirmed_once_at and the history cut-off and closed a private
  -- period (178's bw_quote_event_confirmed, bw_quote_private_period), and the
  -- revert above kept them: a hold taken by mistake and then cancelled would
  -- show its event to the members. A row the step created goes (kept only if
  -- 178's sync announced a new hold on it since).
  IF v_ev IS NOT NULL AND v_conf_here THEN
    UPDATE public.event_date_holds h
       SET confirmed_once_at = nullif(ho ->> 'confirmed_once_at', '')::timestamptz,
           history_cutoff_at = nullif(ho ->> 'history_cutoff_at', '')::timestamptz,
           private_periods = nullif(ho ->> 'private_periods', '')::tstzmultirange
     WHERE h.event_id = v_ev;
    IF ho ->> 'existed' = 'false' THEN
      DELETE FROM public.event_date_holds h
       WHERE h.event_id = v_ev AND h.released_at = v_at AND h.release_reason = 'reverted';
    END IF;
  END IF;

  -- Review 4 L3: the hold row's own release and announcement as they were, after
  -- the revert above (178's sync may have re-announced or released it again).
  IF v_ev IS NOT NULL AND ho ->> 'existed' = 'true' THEN
    UPDATE public.event_date_holds h
       SET released_at = nullif(ho ->> 'released_at', '')::timestamptz,
           release_reason = ho ->> 'release_reason',
           announced_at = coalesce(nullif(ho ->> 'announced_at', '')::timestamptz, h.announced_at)
     WHERE h.event_id = v_ev;
    -- ... and the Undo's own writes sent nothing about it: no "on hold", no "free again".
    DELETE FROM public.notifications n
     WHERE n.band_id = v_band AND n.created_at = now() AND n.reference_id = v_ev
       AND n.reference_type = 'date_hold' AND n.type IN ('date_hold', 'date_hold_released');
  END IF;

  -- The notices the step wrote (in its own transaction: the same time): the
  -- admins' "accepted", the members' "Date confirmed" and card, the lineup's
  -- "Gig confirmed", and 178's hold notices about the date ("free again" after
  -- a decline or a confirmation, "on hold" if the hold was opened). Pushes
  -- already sent stay sent.
  DELETE FROM public.notifications n
   WHERE n.band_id = v_band AND n.created_at = v_at
     AND ((n.type = 'quote_accepted' AND n.data ->> 'quote_id' = p_quote_id::text)
          OR (n.reference_id = p_quote_id AND n.reference_type = 'quote_date')
          OR (v_ev IS NOT NULL AND n.reference_id = v_ev AND n.reference_type IN ('event', 'date_hold')
              AND n.type IN ('event_confirmed', 'date_hold_released', 'date_hold')));
  DELETE FROM public.quote_date_reminders r WHERE r.quote_id = p_quote_id AND r.created_at = v_at;
  DELETE FROM public.quote_outcome_undo u WHERE u.activity_id = v_row.activity_id;

  SELECT * INTO v_q FROM public.quotes q WHERE q.id = p_quote_id;
  RETURN jsonb_build_object('undone', true, 'quote', to_jsonb(v_q));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_quote_outcome_undo(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_outcome_undo(uuid, jsonb) TO authenticated;

-- ── 3. "Revert to quote" on the gig, saying why when it can't ───────────────
CREATE OR REPLACE FUNCTION public.bw_event_revert_to_quote(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
-- 294 (12-20 #144 #161): back on hold with its quote, or the reason it can't.
DECLARE
  v_band uuid;
  v_quote_ref uuid;
  v_status text;
  v_deposit boolean;
  v_pay text;
  v_kept boolean := false;
  r record;
BEGIN
  IF auth.uid() IS NULL OR p_event_id IS NULL OR NOT public.bw_can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'Only band admins can change a gig' USING ERRCODE = '42501';
  END IF;
  SELECT e.band_id, e.quote_id INTO v_band, v_quote_ref FROM public.events e WHERE e.id = p_event_id;
  -- 264's order: the date's quotes (and their pages), then the date.
  PERFORM 1 FROM public.quotes q
    WHERE q.band_id = v_band
      AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref)
    ORDER BY q.id
    FOR UPDATE;
  PERFORM 1 FROM public.quote_links l
    WHERE l.quote_id IN (SELECT q.id FROM public.quotes q
                          WHERE q.band_id = v_band
                            AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref))
    ORDER BY l.quote_id
    FOR UPDATE;
  SELECT lower(coalesce(e.status::text, '')), coalesce(e.deposit_paid, false), lower(coalesce(e.payment_status::text, ''))
    INTO v_status, v_deposit, v_pay
    FROM public.events e WHERE e.id = p_event_id FOR UPDATE;
  IF v_status = 'completed' THEN
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', false, 'reason', 'played');
  END IF;
  IF v_status IS DISTINCT FROM 'confirmed' THEN
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', false, 'reason', 'not_confirmed');
  END IF;
  -- Money already in: it is the client's booking, not an offer any more.
  IF v_pay = 'paid' THEN
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', false, 'reason', 'paid');
  END IF;
  IF v_deposit OR v_pay = 'partial' THEN
    RETURN jsonb_build_object('event_id', p_event_id, 'undone', false, 'reason', 'deposit_paid');
  END IF;

  UPDATE public.events e SET status = 'tentative' WHERE e.id = p_event_id;
  -- A yes the band recorded itself goes back to an open quote, its page
  -- reopened; only the client's own yes on their page stays.
  FOR r IN
    SELECT q.id FROM public.quotes q
     WHERE q.band_id = v_band
       AND (q.converted_to_event_id = p_event_id OR q.id = p_event_id OR q.id = v_quote_ref)
       AND lower(coalesce(q.status::text, '')) = 'accepted'
       AND public.bw_quote_gig_id(q.id) IS NOT DISTINCT FROM p_event_id
     ORDER BY q.id
  LOOP
    IF public.bw_quote_client_said_yes(r.id) THEN
      v_kept := true;
      CONTINUE;
    END IF;
    UPDATE public.quotes q
       SET status = CASE WHEN q.viewed_at IS NOT NULL THEN 'viewed' WHEN q.sent_at IS NOT NULL THEN 'sent' ELSE 'draft' END,
           responded_at = NULL, response_type = NULL, accepted_at = NULL
     WHERE q.id = r.id;
    UPDATE public.quote_links l
       SET status = CASE WHEN l.first_viewed_at IS NOT NULL THEN 'viewed' ELSE 'sent' END, responded_at = NULL,
           accepted_name = NULL, accepted_version = NULL, accepted_snapshot = NULL, accepted_pdf_url = NULL, updated_at = now()
     WHERE l.quote_id = r.id AND l.status = 'accepted';
  END LOOP;
  RETURN jsonb_build_object('event_id', p_event_id, 'undone', true, 'quote_kept', v_kept);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_event_revert_to_quote(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_revert_to_quote(uuid) TO authenticated;

COMMIT;
