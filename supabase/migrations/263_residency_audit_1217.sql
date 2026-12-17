-- ============================================================================
-- 263 · Residencies: paid nights, past nights, the band's own nights, the
-- invite's own nights, former members; a currency named is kept
-- (Codex delta review 12-17: H1, H2, H3, H9, H10, M3).
--
--   · H1  bw_update_gig_series (250): "all upcoming nights" never edits a
--         settled night. A completed night is not one of them; a night the
--         venue paid keeps its fee; a lineup row with a payout (paid_at, or a
--         receipt) is never removed nor given a new fee or role: that night
--         keeps its lineup and is counted in "kept". The count (apply =
--         false) and the change run the same loop, so they always agree.
--   · H2  bw_end_gig_series (250): never cancels a night on or before the
--         band's today (bw_band_time_zone), whatever last night is sent, nor
--         a completed night, one the venue paid or one with a payout.
--   · H3  a night's series is its band's: trigger bw_event_series_band on
--         events (a series of another band is refused; only the residency
--         functions name a night's series, the API roles can't), and the
--         residency functions read only their band's nights.
--   · H10 bw_answer_gig_series_invite (new): the answer to one invite touches
--         only that invite's nights (data.event_ids). 250's
--         bw_answer_gig_series stays the whole-series answer of the gig page.
--         Both go through one private body, bw_series_answer.
--   · M3  bw_series_notify (250): a residency notice goes only to who is
--         still in the band (time change, end early, off the lineup, fee).
--   · H9  events.currency: no default any more, so a currency left out is
--         told apart from EUR named on purpose. bw_trg_event_band_currency
--         (261) fills only a missing one (the band's, else EUR as the old
--         default did) and never changes a code the app named.
--
-- Function bodies (CREATE OR REPLACE, same signatures, their grants kept),
-- four new functions, one new trigger, and the default of events.currency
-- dropped (no row changed). Needs 216, 221, 250, 259, 260, 261: the guard
-- raises without them. Safe to run more than once.
-- ============================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.gig_series') IS NULL
     OR to_regclass('public.gig_series_requests') IS NULL
     OR to_regclass('public.payout_receipts') IS NULL
     OR to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL
     OR to_regprocedure('public.bw_series_notify(uuid, uuid, text, text, text, jsonb, jsonb, uuid, boolean)') IS NULL
     OR to_regprocedure('public.bw_extend_gig_series(uuid, date, integer, uuid)') IS NULL
     OR to_regprocedure('public.bw_trg_event_band_currency()') IS NULL THEN
    RAISE EXCEPTION '263 needs 216, 221, 250, 259, 260 and 261 first';
  END IF;
END
$guard$;

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- The band's today (216's time zone; New York when the band has none).
CREATE OR REPLACE FUNCTION public.bw_series_band_today(p_band uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT (now() AT TIME ZONE public.bw_band_time_zone(p_band))::date;
$f$;

-- A lineup row with a payout: marked paid, or closed by a receipt (221).
CREATE OR REPLACE FUNCTION public.bw_series_member_settled(p_event uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = p_event AND em.user_id = p_user AND em.paid_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = p_event AND r.user_id = p_user);
$f$;

-- ── M3: notices only for who is still in the band ───────────────────────────
CREATE OR REPLACE FUNCTION public.bw_series_notify(p_user uuid, p_band uuid, p_type text, p_title_key text,
  p_body_key text, p_args jsonb, p_data jsonb, p_event uuid, p_rsvp boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_lang text := public.bw_series_lang(p_user);
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
BEGIN
  -- 263 (M3): a musician who left the band hears nothing more of its residencies.
  IF p_user IS NULL OR NOT public.bw_is_band_member(p_band, p_user) THEN
    RETURN;
  END IF;
  -- Fee and dates in the reader's language.
  IF v_args ? 'fee_amount' THEN
    v_args := v_args || jsonb_build_object('fee', public.bw_i18n_amount((v_args ->> 'fee_amount')::numeric, v_args ->> 'currency', v_lang));
  END IF;
  IF v_args ? 'fee_line_amount' THEN
    v_args := v_args || jsonb_build_object('fee', CASE WHEN coalesce((v_args ->> 'fee_line_amount')::numeric, 0) > 0
      THEN public.bw_series_text('invite.fee', v_lang, jsonb_build_object('fee',
             public.bw_i18n_amount((v_args ->> 'fee_line_amount')::numeric, v_args ->> 'currency', v_lang)))
      ELSE '' END);
  END IF;
  IF v_args ? 'from_date' THEN v_args := v_args || jsonb_build_object('from', public.bw_series_date((v_args ->> 'from_date')::date, v_lang)); END IF;
  IF v_args ? 'to_date' THEN v_args := v_args || jsonb_build_object('to', public.bw_series_date((v_args ->> 'to_date')::date, v_lang)); END IF;
  IF v_args ? 'when_date' THEN v_args := v_args || jsonb_build_object('when', public.bw_series_date((v_args ->> 'when_date')::date, v_lang)); END IF;
  IF v_args ? 'date_list' THEN
    v_args := v_args || jsonb_build_object('dates', (SELECT string_agg(public.bw_series_date(x::date, v_lang), ', ' ORDER BY x::date)
                                                     FROM jsonb_array_elements_text(v_args -> 'date_list') x));
  END IF;
  INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, primary_action, secondary_action,
                             reference_id, reference_type, read)
  VALUES (p_user, p_band, p_type,
          left(public.bw_series_text(p_title_key, v_lang, v_args), 250),
          public.bw_series_text(p_body_key, v_lang, v_args),
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', 'true', 'series_summary', 'true'),
          CASE WHEN p_rsvp THEN 'high' ELSE 'normal' END,
          CASE WHEN p_rsvp THEN 'accept' END, CASE WHEN p_rsvp THEN 'decline' END,
          p_event, 'event', false);
END;
$f$;

-- ── H1: "all upcoming nights" never edits a settled night ───────────────────
CREATE OR REPLACE FUNCTION public.bw_update_gig_series(p_series_id uuid, p_changes jsonb, p_apply boolean, p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_today date;
  c jsonb := coalesce(p_changes, '{}'::jsonb);
  v_time boolean := c ? 'start_time' OR c ? 'end_time';
  v_fee boolean := c ? 'night_fee';
  v_lineup boolean := c ? 'lineup';
  v_start time;
  v_end time;
  v_night_fee numeric;
  v_old_ids uuid[];
  v_new_ids uuid[];
  v_new jsonb := '[]'::jsonb;
  n record;
  v_follows boolean;
  v_own boolean;
  v_nights int := 0;
  v_changed int := 0;
  v_kept uuid[] := '{}';
  v_time_ids uuid[] := '{}';
  v_lineup_ids uuid[] := '{}';
  m record;
  v_cnt int;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- 263 (H1): never before the band's today (a phone a day behind can't reach a past night).
  v_today := greatest(coalesce(p_today, public.bw_series_band_today(s.band_id)), public.bw_series_band_today(s.band_id));
  v_start := CASE WHEN c ? 'start_time' THEN nullif(c ->> 'start_time', '')::time ELSE s.start_time END;
  v_end := CASE WHEN c ? 'end_time' THEN nullif(c ->> 'end_time', '')::time ELSE s.end_time END;
  v_night_fee := CASE WHEN v_fee THEN greatest(0, coalesce(nullif(c ->> 'night_fee', '')::numeric, 0)) END;
  SELECT coalesce(array_agg(user_id ORDER BY user_id), '{}') INTO v_old_ids FROM gig_series_members WHERE series_id = s.id;
  v_new_ids := v_old_ids;
  IF v_lineup THEN
    v_new := coalesce(c -> 'lineup', '[]'::jsonb);
    SELECT coalesce(array_agg(l.user_id ORDER BY l.user_id), '{}') INTO v_new_ids FROM public.bw_series_lineup(s.band_id, v_new) l;
  END IF;
  IF p_apply THEN
    PERFORM public.bw_series_bulk(s.id, true);
  END IF;

  -- 263 (H1, H3): the band's own nights, not cancelled and not completed (a
  -- night played is never one of the "upcoming" ones). The count and the
  -- change run this same loop.
  FOR n IN SELECT e.id, e.start_time, e.end_time, e.fee, e.payment_status FROM events e
           WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today
             AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled', 'completed')
           ORDER BY e.event_date LOOP
    v_nights := v_nights + 1;
    v_own := false;
    v_follows := false;
    IF v_time THEN
      IF n.start_time IS NOT DISTINCT FROM s.start_time AND n.end_time IS NOT DISTINCT FROM s.end_time THEN
        IF n.start_time IS DISTINCT FROM v_start OR n.end_time IS DISTINCT FROM v_end THEN
          v_follows := true;
          v_time_ids := v_time_ids || n.id;
          IF p_apply THEN UPDATE events SET start_time = v_start, end_time = v_end WHERE id = n.id; END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_fee THEN
      IF coalesce(n.fee, 0) = coalesce(s.night_fee, 0) THEN
        IF coalesce(n.fee, 0) <> v_night_fee THEN
          -- 263 (H1): a night the venue paid keeps the fee it was paid.
          IF lower(coalesce(n.payment_status, '')) = 'paid' THEN
            v_own := true;
          ELSE
            v_follows := true;
            IF p_apply THEN UPDATE events SET fee = v_night_fee WHERE id = n.id; END IF;
          END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_lineup AND v_new_ids <> v_old_ids THEN
      -- The night's lineup is still the series' one (same people)?
      IF (SELECT coalesce(array_agg(em.user_id ORDER BY em.user_id), '{}') FROM event_members em WHERE em.event_id = n.id) = v_old_ids THEN
        -- 263 (H1): someone leaving it already has a payout for this night:
        -- their row (and its receipt) stays, so the night keeps its lineup.
        IF EXISTS (SELECT 1 FROM unnest(v_old_ids) u WHERE NOT u = ANY (v_new_ids) AND public.bw_series_member_settled(n.id, u)) THEN
          v_own := true;
        ELSE
          v_follows := true;
          v_lineup_ids := v_lineup_ids || n.id;
          IF p_apply THEN
            DELETE FROM event_members em WHERE em.event_id = n.id AND NOT em.user_id = ANY (v_new_ids);
            INSERT INTO event_members (event_id, user_id, status, role, fee)
            SELECT n.id, l.user_id, 'pending', l.role, coalesce(l.fee, 0) FROM public.bw_series_lineup(s.band_id, v_new) l
            WHERE NOT l.user_id = ANY (v_old_ids);
          END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_lineup THEN
      -- Fees and roles of people staying: a row still on the series' value follows.
      FOR m IN SELECT l.user_id, l.role, l.fee AS new_fee, gm.fee AS old_fee, gm.role AS old_role
               FROM public.bw_series_lineup(s.band_id, v_new) l JOIN gig_series_members gm ON gm.series_id = s.id AND gm.user_id = l.user_id
               WHERE l.fee IS DISTINCT FROM gm.fee OR l.role IS DISTINCT FROM gm.role LOOP
        SELECT count(*) INTO v_cnt FROM event_members em
         WHERE em.event_id = n.id AND em.user_id = m.user_id
           AND coalesce(em.fee, 0) = coalesce(m.old_fee, 0) AND em.role IS NOT DISTINCT FROM m.old_role;
        -- 263 (H1): a row with a payout is never edited (a new fee would drop its receipt).
        IF v_cnt > 0 AND NOT public.bw_series_member_settled(n.id, m.user_id) THEN
          v_follows := true;
          IF p_apply THEN
            UPDATE event_members SET fee = coalesce(m.new_fee, 0), role = m.role WHERE event_id = n.id AND user_id = m.user_id;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = n.id AND em.user_id = m.user_id) THEN
          v_own := true;
        END IF;
      END LOOP;
    END IF;
    IF v_follows THEN v_changed := v_changed + 1; END IF;
    IF v_own THEN v_kept := v_kept || n.id; END IF;
  END LOOP;

  IF p_apply THEN
    -- One summary per person (263, M3: bw_series_notify skips who left the band).
    IF v_time AND cardinality(v_time_ids) > 0 AND v_start IS NOT NULL THEN
      FOR m IN SELECT DISTINCT em.user_id FROM event_members em
               WHERE em.event_id = ANY (v_time_ids) AND em.user_id <> auth.uid() AND lower(coalesce(em.status, '')) <> 'declined' LOOP
        PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_update', 'time.title', 'time.body',
          jsonb_build_object('title', s.title, 'n', (SELECT count(*) FROM event_members em WHERE em.user_id = m.user_id AND em.event_id = ANY (v_time_ids)),
                             'time', to_char(v_start, 'HH24:MI')),
          jsonb_build_object('kind', 'residency_update', 'series_id', s.id, 'event_id', v_time_ids[1]), v_time_ids[1]);
      END LOOP;
    END IF;
    IF v_lineup THEN
      FOR m IN SELECT l.user_id, l.fee FROM public.bw_series_lineup(s.band_id, v_new) l JOIN gig_series_members gm ON gm.series_id = s.id AND gm.user_id = l.user_id
               WHERE l.fee IS DISTINCT FROM gm.fee AND l.user_id <> auth.uid() LOOP
        SELECT count(*) INTO v_cnt FROM event_members em JOIN events e ON e.id = em.event_id
         WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = m.user_id
           AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled', 'completed')
           AND coalesce(em.fee, 0) = coalesce(m.fee, 0);
        IF v_cnt > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'fee_changed', 'fee.title', 'fee.body',
            jsonb_build_object('title', s.title, 'n', v_cnt, 'fee_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
            jsonb_build_object('kind', 'residency_fee', 'series_id', s.id, 'new_fee', m.fee), NULL);
        END IF;
      END LOOP;
      FOR m IN SELECT u AS user_id FROM unnest(v_old_ids) u WHERE NOT u = ANY (v_new_ids) AND u <> auth.uid() LOOP
        IF cardinality(v_lineup_ids) > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_update', 'off.title', 'off.body',
            jsonb_build_object('title', s.title, 'n', cardinality(v_lineup_ids)),
            jsonb_build_object('kind', 'residency_off', 'series_id', s.id), NULL);
        END IF;
      END LOOP;
      DELETE FROM gig_series_members WHERE series_id = s.id AND NOT user_id = ANY (v_new_ids);
      INSERT INTO gig_series_members (series_id, user_id, role, fee)
      SELECT s.id, l.user_id, l.role, l.fee FROM public.bw_series_lineup(s.band_id, v_new) l
      ON CONFLICT (series_id, user_id) DO UPDATE SET role = EXCLUDED.role, fee = EXCLUDED.fee;
      -- Newcomers: one invite for the nights they were added to.
      FOR m IN SELECT l.user_id, l.fee FROM public.bw_series_lineup(s.band_id, v_new) l WHERE NOT l.user_id = ANY (v_old_ids) AND l.user_id <> auth.uid() LOOP
        IF cardinality(v_lineup_ids) > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_invite', 'invite.title', 'invite.body',
            jsonb_build_object('title', s.title, 'creator', (SELECT coalesce(nullif(btrim(full_name), ''), 'A bandmate') FROM profiles WHERE id = auth.uid()),
                               'n', cardinality(v_lineup_ids), 'venue', coalesce(nullif(s.venue_name, ''), s.title),
                               'from_date', (SELECT min(event_date) FROM events WHERE id = ANY (v_lineup_ids)),
                               'to_date', (SELECT max(event_date) FROM events WHERE id = ANY (v_lineup_ids)),
                               'fee_line_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
            jsonb_build_object('residency', true, 'series_id', s.id, 'event_id', v_lineup_ids[1], 'event_ids', to_jsonb(v_lineup_ids),
                               'event_title', s.title, 'event_type', 'gig', 'nights', cardinality(v_lineup_ids),
                               'member_fee', m.fee, 'requires_rsvp', true),
            v_lineup_ids[1], true);
        END IF;
      END LOOP;
    END IF;
    UPDATE gig_series SET start_time = v_start, end_time = v_end,
                          night_fee = CASE WHEN v_fee THEN v_night_fee ELSE night_fee END, updated_at = now()
     WHERE id = s.id;
    PERFORM public.bw_series_bulk(s.id, false);
  END IF;
  RETURN jsonb_build_object('nights', v_nights, 'changed', v_changed, 'kept', cardinality(v_kept), 'kept_event_ids', to_jsonb(v_kept));
END;
$f$;

-- ── H10: one answer body; the whole series, or one invite's nights ──────────
-- p_scope NULL: every upcoming night of the series (the gig page's "once for
-- every night"). Otherwise only the nights of p_scope: those of p_cant are
-- out, the others still waiting are in; nothing outside p_scope changes.
CREATE OR REPLACE FUNCTION public.bw_series_answer(p_series_id uuid, p_scope uuid[], p_cant uuid[], p_today date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_today date;
  v_all boolean := p_scope IS NULL;
  v_scope uuid[] := coalesce(p_scope, '{}');
  v_cant uuid[] := coalesce(p_cant, '{}');
  v_in int;
  v_out date[];
  v_total int;
  v_name text;
  a uuid;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_member(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_not_member' USING ERRCODE = '42501';
  END IF;
  v_today := coalesce(p_today, public.bw_series_band_today(s.band_id));
  PERFORM public.bw_series_bulk(s.id, true);
  UPDATE event_members em SET status = 'declined', responded_at = now(), decline_reason = coalesce(em.decline_reason, 'residency')
   FROM events e
   WHERE e.id = em.event_id AND e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND e.id = ANY (v_cant) AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  UPDATE event_members em SET status = 'confirmed', responded_at = now(), decline_reason = NULL
   FROM events e
   WHERE e.id = em.event_id AND e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND NOT e.id = ANY (v_cant) AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(em.status, '')) IN ('pending', 'invited', 'tentative', 'maybe')
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT count(*) FILTER (WHERE lower(em.status) = 'confirmed'),
         array_agg(e.event_date ORDER BY e.event_date) FILTER (WHERE lower(em.status) = 'declined'),
         count(*)
    INTO v_in, v_out, v_total
    FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT coalesce(nullif(btrim(full_name), ''), 'A member') INTO v_name FROM profiles WHERE id = auth.uid();
  FOREACH a IN ARRAY coalesce(public.bw_active_band_member_ids(s.band_id, true), '{}') LOOP
    CONTINUE WHEN a = auth.uid();
    PERFORM public.bw_series_notify(a, s.band_id, 'event_update', 'answer.title',
      CASE WHEN coalesce(cardinality(v_out), 0) = 0 THEN 'answer.all' ELSE 'answer.some' END,
      jsonb_build_object('name', coalesce(v_name, 'A member'), 'title', s.title, 'in', v_in, 'n', v_total,
                         'date_list', to_jsonb(coalesce(v_out, '{}'))),
      jsonb_build_object('kind', 'residency_answer', 'series_id', s.id, 'member_id', auth.uid()), NULL);
  END LOOP;
  PERFORM public.bw_series_bulk(s.id, false);
  RETURN jsonb_build_object('nights', v_total, 'in', v_in, 'out', coalesce(cardinality(v_out), 0));
END;
$f$;

-- The gig page: once for every upcoming night (as 250).
CREATE OR REPLACE FUNCTION public.bw_answer_gig_series(p_series_id uuid, p_cant uuid[], p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  -- 263: the whole series; an invite's own nights go through bw_answer_gig_series_invite.
  RETURN public.bw_series_answer(p_series_id, NULL, p_cant, p_today);
END;
$f$;

-- The inbox: the nights of one invite (its data.event_ids), nothing else.
CREATE OR REPLACE FUNCTION public.bw_answer_gig_series_invite(p_series_id uuid, p_event_ids uuid[], p_cant uuid[], p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF p_event_ids IS NULL OR cardinality(p_event_ids) = 0 THEN
    RAISE EXCEPTION 'residency_invite' USING ERRCODE = '22023';
  END IF;
  RETURN public.bw_series_answer(p_series_id, p_event_ids, p_cant, p_today);
END;
$f$;

-- ── H2: end early keeps every night up to the band's today, and settled ones ─
CREATE OR REPLACE FUNCTION public.bw_end_gig_series(p_series_id uuid, p_last_night date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_ids uuid[];
  v_cut date;
  v_last date;
  m record;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  IF p_last_night IS NULL THEN
    RAISE EXCEPTION 'residency_until' USING ERRCODE = '22023';
  END IF;
  -- 263 (H2): never a night on or before the band's today, whatever is sent.
  v_cut := greatest(p_last_night, public.bw_series_band_today(s.band_id));
  -- The band's own nights after it, not played, not paid, no payout (H1, H3).
  SELECT coalesce(array_agg(e.id ORDER BY e.event_date), '{}') INTO v_ids FROM events e
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date > v_cut
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled', 'completed')
     AND lower(coalesce(e.payment_status, '')) <> 'paid'
     AND NOT EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = e.id AND em.paid_at IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = e.id);
  -- The last night kept, for the notice and the series.
  SELECT coalesce(max(e.event_date), p_last_night) INTO v_last FROM events e
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date <= v_cut
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  PERFORM public.bw_series_bulk(s.id, true);
  FOR m IN SELECT DISTINCT em.user_id FROM event_members em
           WHERE em.event_id = ANY (v_ids) AND em.user_id <> auth.uid() AND lower(coalesce(em.status, '')) <> 'declined' LOOP
    PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_cancelled', 'end.title', 'end.body',
      jsonb_build_object('title', s.title, 'when_date', v_last, 'n', cardinality(v_ids)),
      jsonb_build_object('kind', 'residency_end', 'series_id', s.id), NULL);
  END LOOP;
  UPDATE events SET status = 'cancelled' WHERE id = ANY (v_ids);
  UPDATE gig_series SET status = 'ended', ended_at = now(), end_date = least(coalesce(end_date, v_last), v_last),
                        updated_at = now()
   WHERE id = s.id;
  PERFORM public.bw_series_bulk(s.id, false);
  RETURN jsonb_build_object('cancelled', cardinality(v_ids));
END;
$f$;

-- ── H3: extend reads only the band's nights (260's body, one line) ─────────
CREATE OR REPLACE FUNCTION public.bw_extend_gig_series(p_series_id uuid, p_until date, p_count int, p_request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_from date;
  v_dates date[];
  v_ids uuid[];
  v_done jsonb;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- 260: a request already done (a retry after a lost answer) returns what it added, and adds nothing.
  v_done := public.bw_gig_series_request_done(p_request_id);
  IF v_done IS NOT NULL THEN
    IF (v_done ? 'first') OR (v_done ->> 'series_id') IS DISTINCT FROM s.id::text THEN
      RAISE EXCEPTION 'residency_request' USING ERRCODE = '22023';
    END IF;
    RETURN v_done;
  END IF;
  -- After the series' last night, cancelled ones included (no second row on a date).
  -- 263 (H3): the band's own nights only.
  v_from := greatest(greatest(s.end_date, (SELECT max(event_date) FROM events WHERE series_id = s.id AND band_id = s.band_id), s.start_date) + 1, current_date);
  v_dates := public.bw_gig_series_dates(s.weekdays, v_from, p_until, p_count);
  v_ids := public.bw_series_add_nights(s.id, v_dates);
  UPDATE gig_series SET end_date = v_dates[cardinality(v_dates)], status = 'active', ended_at = NULL, updated_at = now() WHERE id = s.id;
  PERFORM public.bw_series_invite(s.id, v_ids, true);
  v_done := jsonb_build_object('series_id', s.id, 'event_ids', to_jsonb(v_ids), 'nights', cardinality(v_ids), 'last', v_dates[cardinality(v_dates)]);
  IF p_request_id IS NOT NULL THEN
    INSERT INTO gig_series_requests (request_id, user_id, result) VALUES (p_request_id, auth.uid(), v_done);
  END IF;
  RETURN v_done;
END;
$f$;

-- ── H3: a night's series is its band's ──────────────────────────────────────
-- SECURITY INVOKER on purpose: current_user is the API role on a client
-- write, and the functions' owner inside the residency RPCs.
CREATE OR REPLACE FUNCTION public.bw_trg_event_series_band()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.series_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.series_id IS NOT DISTINCT FROM OLD.series_id AND NEW.band_id IS NOT DISTINCT FROM OLD.band_id THEN
    RETURN NEW;
  END IF;
  -- Only the residency functions name a night's series.
  IF current_user IN ('anon', 'authenticated') AND (TG_OP = 'INSERT' OR NEW.series_id IS DISTINCT FROM OLD.series_id) THEN
    RAISE EXCEPTION 'residency_series_band' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM gig_series g WHERE g.id = NEW.series_id AND g.band_id = NEW.band_id) THEN
    RAISE EXCEPTION 'residency_series_band' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS bw_event_series_band ON public.events;
CREATE TRIGGER bw_event_series_band BEFORE INSERT OR UPDATE OF series_id, band_id ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_series_band();

-- ── H9: a currency left out is filled, one named is kept ────────────────────
-- Without a default a currency the app leaves out arrives as NULL and can be
-- told apart from EUR named on purpose (a residency created in EUR, a quote
-- in EUR). Only a missing one is filled: the band's, else EUR (the old
-- default), so an insert still never stores NULL.
CREATE OR REPLACE FUNCTION public.bw_trg_event_band_currency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cur text;
BEGIN
  -- 263 (H9): a code the app named is never changed.
  IF nullif(btrim(coalesce(NEW.currency::text, '')), '') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.band_id IS NOT NULL THEN
    SELECT upper(btrim(b.pricing_currency)) INTO v_cur FROM public.bands b WHERE b.id = NEW.band_id;
  END IF;
  NEW.currency := CASE WHEN v_cur ~ '^[A-Z]{3}$' THEN v_cur ELSE 'EUR' END;
  RETURN NEW;
END;
$$;
ALTER TABLE public.events ALTER COLUMN currency DROP DEFAULT;

-- ── Grants ──────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.bw_series_band_today(uuid), public.bw_series_member_settled(uuid, uuid),
  public.bw_series_answer(uuid, uuid[], uuid[], date), public.bw_trg_event_series_band(),
  public.bw_trg_event_band_currency()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_answer_gig_series_invite(uuid, uuid[], uuid[], date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_answer_gig_series_invite(uuid, uuid[], uuid[], date) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
