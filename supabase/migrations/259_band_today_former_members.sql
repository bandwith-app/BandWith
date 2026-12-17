-- ============================================================================
-- 259 · Today where the band is; a residency never invites a former member
-- (pre-release audit 12-17, 02 #11 + 01 #10 + 01 #5; owner OK 12-17).
--
-- 1. "Today" in the band's time zone, not in UTC. 257 and 258 compared the
--    event's day with current_date, which on Supabase is the UTC date: from
--    7 PM in New York (December) tonight already counted as past, so moving
--    tonight's 9 PM gig to 10 PM asked nobody again, and naming its stage
--    manager told nobody, while the app (the device's day) said it would.
--    Now: (now() AT TIME ZONE bw_band_time_zone(band))::date, 216's zone
--    (America/New_York when the band has none). Re-created with their bodies
--    as in 257 / 258 and only that line changed:
--      · bw_trg_event_reask        (258)
--      · bw_trg_event_reask_moved  (258)
--      · bw_trg_stage_manager_notify (257)
-- 2. A residency's new nights and their invite only for who is still in the
--    band. 250 copied the series' default lineup as it was saved: a musician
--    removed from the band got the new nights of an extension (dates, venue,
--    their fee) and the "more nights" invite. Their gig_series_members row
--    stays (back in the band, they are on the next nights again); the two
--    SECURITY DEFINER helpers skip it:
--      · bw_series_add_nights (250)
--      · bw_series_invite     (250)
--
-- Logic only: no table, column, trigger or grant changes; the same REVOKEs.
-- Safe to run more than once. Needs 216 (bw_band_time_zone), 250, 257, 258.
-- ============================================================================

BEGIN;

-- ── 1. Today where the band is ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_event_reask()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_day date := coalesce(NEW.event_date, NEW.date);
  v_start time := coalesce(NEW.start_time, NEW."time");
  v_when date := v_day;
  -- 259: today where the band is, not in UTC (evening in New York is tomorrow in UTC).
  v_today date := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;
BEGIN
  IF v_day IS NOT DISTINCT FROM coalesce(OLD.event_date, OLD.date)
     AND v_start IS NOT DISTINCT FROM coalesce(OLD.start_time, OLD."time") THEN
    RETURN NULL;
  END IF;
  IF public.bw_reask_skips(NEW.band_id, NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN RETURN NULL; END IF;
  IF coalesce(NEW.is_recurring, false) AND jsonb_typeof(NEW.recurrence_rule) = 'object' THEN
    -- A repeating rehearsal: one answer per member for the whole series, so a
    -- new weekday or start time asks it again while dates are still ahead
    -- (its first date may be long past); the notice names the next one.
    v_when := public.bw_calendar_next_occurrence(NEW.recurrence_rule, v_day, v_today);
    IF v_when IS NULL THEN RETURN NULL; END IF;
  ELSIF v_day IS NOT NULL AND v_day < v_today THEN
    RETURN NULL;
  END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM gig_series_bulk_marks m WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN
    RETURN NULL;
  END IF;
  PERFORM public.bw_reask_lineup(NEW.id, NEW.band_id, NEW.title, NEW.event_type::text, v_when, v_start,
                                 coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD."time"));
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_reask() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_event_reask_moved()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_moved text := coalesce(current_setting('bw.skip_moved_to', true), '');
  v_old jsonb := CASE WHEN jsonb_typeof(OLD.recurrence_rule -> 'skip_dates') = 'array' THEN OLD.recurrence_rule -> 'skip_dates' ELSE '[]'::jsonb END;
  v_new jsonb := CASE WHEN jsonb_typeof(NEW.recurrence_rule -> 'skip_dates') = 'array' THEN NEW.recurrence_rule -> 'skip_dates' ELSE '[]'::jsonb END;
  v_from date;
  v_one record;
BEGIN
  IF v_moved !~ '^[0-9a-f-]{36}$' THEN RETURN NULL; END IF;
  SELECT min(x::date) INTO v_from FROM jsonb_array_elements_text(v_new) AS x
   WHERE x ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND NOT (v_old ? x);
  IF v_from IS NULL THEN RETURN NULL; END IF;
  SELECT e.id, e.band_id, e.title, e.event_type::text AS event_type, e.status::text AS status, e.quote_id,
         coalesce(e.event_date, e.date) AS day, coalesce(e.start_time, e."time") AS start
    INTO v_one
    FROM events e
   WHERE e.id = v_moved::uuid AND e.band_id = NEW.band_id AND e.parent_event_id = NEW.id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF v_one.day IS NOT DISTINCT FROM v_from AND v_one.start IS NOT DISTINCT FROM coalesce(NEW.start_time, NEW."time") THEN
    RETURN NULL;
  END IF;
  IF public.bw_reask_skips(v_one.band_id, v_one.status, v_one.event_type, v_one.quote_id) THEN RETURN NULL; END IF;
  -- 259: today where the band is.
  IF v_one.day IS NOT NULL AND v_one.day < (now() AT TIME ZONE public.bw_band_time_zone(v_one.band_id))::date THEN RETURN NULL; END IF;
  PERFORM public.bw_reask_lineup(v_one.id, v_one.band_id, v_one.title, v_one.event_type, v_one.day, v_one.start,
                                 v_from, coalesce(NEW.start_time, NEW."time"));
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_reask_moved() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_stage_manager_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_who uuid := NEW.stage_manager_user_id;
  v_lang text;
  v_date date;
  v_when text;
  v_title text;
  v_head text;
  v_body text;
BEGIN
  IF v_who IS NULL OR v_who IS NOT DISTINCT FROM OLD.stage_manager_user_id THEN RETURN NEW; END IF;
  -- The person who changed it doesn't hear about their own change.
  IF v_who IS NOT DISTINCT FROM auth.uid() THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.band_members bm WHERE bm.band_id = NEW.band_id
                   AND bm.user_id = v_who AND coalesce(bm.is_active, true)) THEN
    RETURN NEW;
  END IF;
  v_date := coalesce(NEW.event_date, NEW.date);
  -- 259: today where the band is.
  IF v_date IS NOT NULL AND v_date < (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date THEN RETURN NEW; END IF;

  SELECT lower(left(btrim(coalesce(p.preferred_language, '')), 2)) INTO v_lang FROM public.profiles p WHERE p.id = v_who;
  v_title := coalesce(nullif(btrim(NEW.title), ''), 'Gig');
  v_when := CASE WHEN v_lang IN ('it', 'es', 'fr', 'de', 'pt') THEN public.bw_i18n_short_date(v_date, v_lang)
                 ELSE coalesce(to_char(v_date, 'Dy, Mon DD'), 'date TBD') END;
  v_head := CASE v_lang
    WHEN 'it' THEN 'Sei lo stage manager di ' || v_title
    WHEN 'es' THEN 'Eres el stage manager de ' || v_title
    WHEN 'fr' THEN 'Tu es le régisseur de ' || v_title
    WHEN 'de' THEN 'Du bist Stage Manager für ' || v_title
    WHEN 'pt' THEN 'Você é o stage manager de ' || v_title
    ELSE 'You''re the stage manager for ' || v_title END;
  v_body := v_when || ' · ' || CASE v_lang
    WHEN 'it' THEN 'In Live fai partire l''audio e muovi lo schermo di tutti.'
    WHEN 'es' THEN 'En Live pones el audio y mueves la pantalla de todos.'
    WHEN 'fr' THEN 'En Live, tu lances l''audio et fais avancer l''écran de tout le monde.'
    WHEN 'de' THEN 'In Live spielst du das Audio ab und steuerst alle Bildschirme.'
    WHEN 'pt' THEN 'No Live você toca o áudio e move a tela de todos.'
    ELSE 'In Live you play the audio and move everyone''s screen.' END;

  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  VALUES (v_who, NEW.band_id, 'event_update', left(v_head, 255), v_body,
          jsonb_build_object('event_id', NEW.id, 'kind', 'stage_manager'),
          false, NEW.id, 'event');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_stage_manager_notify() FROM PUBLIC, anon, authenticated;

-- ── 2. A residency's nights: who is still in the band ───────────────────────
CREATE OR REPLACE FUNCTION public.bw_series_add_nights(p_series uuid, p_dates date[])
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_ids uuid[];
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series;
  WITH ins AS (
    INSERT INTO events (band_id, title, event_type, status, event_date, start_time, end_time, venue, venue_name,
                        venue_address, venue_city, fee, price, currency, notes, series_id, created_by)
    SELECT s.band_id, s.title, 'gig', 'confirmed', d, s.start_time, s.end_time, s.venue_name, s.venue_name,
           s.venue_address, s.venue_city, coalesce(s.night_fee, 0), 0, coalesce(s.currency, 'USD'), s.notes, s.id, auth.uid()
    FROM unnest(p_dates) d
    RETURNING id, event_date
  )
  SELECT array_agg(id ORDER BY event_date) INTO v_ids FROM ins;

  INSERT INTO event_members (event_id, user_id, status, role, fee, responded_at)
  SELECT e, m.user_id, CASE WHEN m.user_id = auth.uid() THEN 'confirmed' ELSE 'pending' END, m.role, coalesce(m.fee, 0),
         CASE WHEN m.user_id = auth.uid() THEN now() END
  FROM unnest(v_ids) e CROSS JOIN gig_series_members m
  -- 259: only who is still in the band (a member who left keeps the row, skipped).
  WHERE m.series_id = p_series AND public.bw_is_band_member(s.band_id, m.user_id);
  RETURN v_ids;
END;
$f$;

CREATE OR REPLACE FUNCTION public.bw_series_invite(p_series uuid, p_ids uuid[], p_extend boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  m record;
  v_first date;
  v_last date;
  v_creator text;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series;
  SELECT min(event_date), max(event_date) INTO v_first, v_last FROM events WHERE id = ANY (p_ids);
  SELECT coalesce(nullif(btrim(full_name), ''), 'A bandmate') INTO v_creator FROM profiles WHERE id = auth.uid();
  FOR m IN SELECT gm.user_id, gm.fee FROM gig_series_members gm WHERE gm.series_id = p_series AND gm.user_id IS DISTINCT FROM auth.uid()
             -- 259: only who is still in the band.
             AND public.bw_is_band_member(s.band_id, gm.user_id) LOOP
    PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_invite',
      CASE WHEN p_extend THEN 'extend.title' ELSE 'invite.title' END,
      CASE WHEN p_extend THEN 'extend.body' ELSE 'invite.body' END,
      jsonb_build_object('title', s.title, 'creator', coalesce(v_creator, 'A bandmate'), 'n', cardinality(p_ids),
                         'venue', coalesce(nullif(s.venue_name, ''), s.title), 'from_date', v_first, 'to_date', v_last,
                         'fee_line_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
      jsonb_build_object('residency', true, 'series_id', s.id, 'event_id', p_ids[1], 'event_ids', to_jsonb(p_ids),
                         'event_title', s.title, 'event_date', v_first, 'event_type', 'gig', 'nights', cardinality(p_ids),
                         'venue', s.venue_name, 'creator_id', auth.uid(), 'creator_name', v_creator,
                         'member_fee', m.fee, 'requires_rsvp', true, 'extended', p_extend),
      p_ids[1], true);
  END LOOP;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_series_add_nights(uuid, date[]), public.bw_series_invite(uuid, uuid[], boolean)
  FROM PUBLIC, anon, authenticated;

COMMIT;
