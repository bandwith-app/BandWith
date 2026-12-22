-- ============================================================================
-- 290 · Cancel a gig, remove a past one (Dec 20 feedback, block 4 E3, #74 #75).
--
-- #74: "Remove from archive" on a past event deleted it and 178's
-- bw_trg_event_changed sent the lineup "Gig cancelled … was removed from the
-- calendar" for a gig played long ago. A deleted event whose show is over in
-- the band's time (bw_event_over, below: as the app's isGigOver, the day after
-- it, or the end of a show that runs past midnight) now tells nobody, its
-- lineup nor its subs. A repeating event keeps its first date, so it is never
-- over: deleting one still tells. A cancelled gig that is deleted is not
-- announced a second time either. The hold's bookkeeping (bw_date_hold_gone)
-- runs as before.
--
-- #75: the app's new "Cancel gig" sets status 'cancelled' (the lineup is told
-- "Gig cancelled", as 178 does) and keeps the gig and everything on it; Undo
-- and "Put the gig back" set it to 'confirmed' again. 178 said nothing then:
-- the people told it was off now get "Gig back on" (event_update, data
-- back_on); one already past, put back, tells nobody. Its subs hear it from 298's bw_trg_deputy_gig_changed: a new
-- request or their recap with an account, an email without one.
--
-- Put back on another day (audit of #760): cancel, move the date, put it back
-- is how a band postpones a gig. The answers were for the old date, and 258
-- asks nobody while the gig is off, so everyone stayed "Going" on a date they
-- never saw. Now:
--   * event_off_dates keeps the gig as it was when it was called off (one
--     called off before 290: from its first change since), also while it is a
--     draft or a quote before it is back on (private: no grant, no policy);
--   * back on with another day or start, everyone on the lineup is asked for
--     the new date, with the old one next to it ("(it was Fri, Jan 8, 8 PM)");
--     who had said no is told; the others (the admins who don't play) hear it
--     is back on with both dates. A sub with an account who had said yes or
--     maybe hears both dates and "Still OK?"; one without gets 298's email;
--   * back on the same day but with another place or load-in: "Gig back on"
--     names what is new;
--   * someone put on the lineup while it was off (nobody is invited to a gig
--     that is off) is asked now; a residency's one invitation for all its
--     nights stays;
--   * while it is off, a change tells nobody.
-- A day already past, a quote, a draft or a personal event asks nobody, as in 258.
--
-- Goes AFTER 298. Re-creates 178's bw_trg_event_changed and 298's
-- bw_trg_deputy_gig_changed (their whole bodies, a few lines changed) with the
-- same signatures, SECURITY DEFINER and search_path; their triggers are left
-- as they are. 258's trigger bw_event_00_reask is made again with a WHEN (not
-- for a gig that was off: bw_event_00_back_on asks then). New helpers with no
-- grant to anyone, and one new table. No existing column, policy or row is
-- changed; no grant changes.
-- Needs 178 (bw_trg_event_changed, bw_event_quote_private), 182
-- (bw_event_status_cancelled, bw_calendar_next_occurrence), 216
-- (bw_band_time_zone), 250 (bw_series_lang, bw_series_date,
-- gig_series_bulk_marks), 258 (bw_trg_event_reask, bw_reask_skips) and 298
-- (bw_trg_deputy_gig_changed, bw_sub_email_back_on, bw_sub_email_stop_gig,
-- bw_b8_text, bw_b8_change_words, bw_b8_time, bw_b8_event_over).
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_trg_event_changed()') IS NULL
     OR to_regprocedure('public.bw_event_quote_private(uuid, text, text, uuid)') IS NULL
     OR to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL
     OR to_regprocedure('public.bw_trg_deputy_gig_changed()') IS NULL
     OR to_regprocedure('public.bw_deputy_notify(uuid, text, text[])') IS NULL
     OR to_regprocedure('public.bw_sub_email_back_on(uuid, text[])') IS NULL
     OR to_regprocedure('public.bw_sub_email_stop_gig(uuid, text)') IS NULL THEN
    RAISE EXCEPTION '290 needs 178 (bw_trg_event_changed, bw_event_quote_private), 216 (bw_band_time_zone), 086 (bw_deputy_notify) and 298 (bw_trg_deputy_gig_changed, bw_sub_email_back_on)';
  END IF;
  IF to_regprocedure('public.bw_event_status_cancelled(text)') IS NULL
     OR to_regprocedure('public.bw_calendar_next_occurrence(jsonb, date, date)') IS NULL
     OR to_regprocedure('public.bw_series_lang(uuid)') IS NULL
     OR to_regprocedure('public.bw_series_date(date, text)') IS NULL
     OR to_regclass('public.gig_series_bulk_marks') IS NULL
     OR to_regprocedure('public.bw_trg_event_reask()') IS NULL
     OR to_regprocedure('public.bw_reask_skips(uuid, text, text, uuid)') IS NULL
     OR to_regprocedure('public.bw_b8_text(text, text, jsonb)') IS NULL
     OR to_regprocedure('public.bw_b8_change_words(jsonb, text)') IS NULL
     OR to_regprocedure('public.bw_b8_time(time, text)') IS NULL
     OR to_regprocedure('public.bw_b8_event_over(public.events)') IS NULL THEN
    RAISE EXCEPTION '290 needs 182 (bw_event_status_cancelled, bw_calendar_next_occurrence), 250 (bw_series_lang, bw_series_date, gig_series_bulk_marks), 258 (bw_trg_event_reask, bw_reask_skips) and 298 (bw_b8_text, bw_b8_change_words, bw_b8_time, bw_b8_event_over)';
  END IF;
END;
$guard$;

-- The show is over in the band's time zone (New York for a personal event):
-- from the day after it, or from its end when it runs past midnight. No day:
-- never over.
CREATE OR REPLACE FUNCTION public.bw_event_over(p_band uuid, p_day date, p_start time, p_end time)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT p_day IS NOT NULL
     AND (now() AT TIME ZONE public.bw_band_time_zone(p_band))
         >= CASE WHEN p_start IS NOT NULL AND p_end IS NOT NULL AND p_end < p_start
                 THEN (p_day + 1) + p_end
                 ELSE (p_day + 1)::timestamp END;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_over(uuid, date, time, time) FROM PUBLIC, anon, authenticated;

-- ── Put back on another day (audit of #760) ─────────────────────────────────
-- The gig as it was when it was called off: what the answers were for.
-- Written when it is called off, gone when it is back on. One called off before
-- 290 is written at its first change.
CREATE TABLE IF NOT EXISTS public.event_off_dates (
  event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  was jsonb NOT NULL,
  noted_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.event_off_dates IS 'A cancelled event as it was when it was called off (290): written when it is called off (before 290: at its first change), read and deleted when it is back on. Triggers only.';
ALTER TABLE public.event_off_dates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_off_dates FROM PUBLIC, anon, authenticated;

-- What a member reads of an event's when and where.
CREATE OR REPLACE FUNCTION public.bw_event_when_where(e public.events)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object(
    'day', coalesce(e.event_date, e.date), 'start', to_char(coalesce(e.start_time, e."time"), 'HH24:MI'),
    'end', to_char(e.end_time, 'HH24:MI'), 'load_in', to_char(e.load_in_time, 'HH24:MI'),
    'soundcheck', to_char(e.soundcheck_time, 'HH24:MI'), 'venue', coalesce(e.venue_name, e.venue),
    'address', e.venue_address, 'city', e.venue_city)
$f$;
REVOKE ALL ON FUNCTION public.bw_event_when_where(public.events) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_back_on_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "date.title": "Back on, new date: {title}",
    "time.title": "Back on, new time: {title}",
    "same.title": "Back on: {title}",
    "was": " (it was {when})",
    "asked": "“{title}” is back on: {now}{was}. Your answer was for the old date: are you still in?",
    "asked.time": "“{title}” is back on: {now}{was}. Your answer was for the old time: are you still in?",
    "new": "“{title}” is back on: {now}{was}. Can you make it?",
    "declined": "“{title}” is back on: {now}{was}. You had said you can’t make it: if this works for you, tell the band.",
    "told": "“{title}” is back on: {now}{was}.",
    "sub": "“{title}” is back on: {now}{was}. Still OK?"
  },
  "it": {
    "date.title": "Di nuovo in calendario, nuova data: {title}",
    "time.title": "Di nuovo in calendario, nuovo orario: {title}",
    "same.title": "Di nuovo in calendario: {title}",
    "was": " (prima era {when})",
    "asked": "“{title}” è di nuovo in calendario: {now}{was}. La tua risposta era per la data precedente: ci sei ancora?",
    "asked.time": "“{title}” è di nuovo in calendario: {now}{was}. La tua risposta era per l’orario precedente: ci sei ancora?",
    "new": "“{title}” è di nuovo in calendario: {now}{was}. Ci sei?",
    "declined": "“{title}” è di nuovo in calendario: {now}{was}. Avevi detto che non potevi: se ora ti va bene, dillo alla band.",
    "told": "“{title}” è di nuovo in calendario: {now}{was}.",
    "sub": "“{title}” è di nuovo in calendario: {now}{was}. Ti va ancora bene?"
  },
  "es": {
    "date.title": "De nuevo en el calendario, nueva fecha: {title}",
    "time.title": "De nuevo en el calendario, nueva hora: {title}",
    "same.title": "De nuevo en el calendario: {title}",
    "was": " (antes era {when})",
    "asked": "“{title}” vuelve a estar en el calendario: {now}{was}. Tu respuesta era para la fecha anterior: ¿sigues disponible?",
    "asked.time": "“{title}” vuelve a estar en el calendario: {now}{was}. Tu respuesta era para la hora anterior: ¿sigues disponible?",
    "new": "“{title}” vuelve a estar en el calendario: {now}{was}. ¿Puedes?",
    "declined": "“{title}” vuelve a estar en el calendario: {now}{was}. Habías dicho que no podías: si ahora te va bien, díselo a la banda.",
    "told": "“{title}” vuelve a estar en el calendario: {now}{was}.",
    "sub": "“{title}” vuelve a estar en el calendario: {now}{was}. ¿Te sigue yendo bien?"
  },
  "fr": {
    "date.title": "De nouveau prévu, nouvelle date : {title}",
    "time.title": "De nouveau prévu, nouvel horaire : {title}",
    "same.title": "De nouveau prévu : {title}",
    "was": " (avant : {when})",
    "asked": "« {title} » est de nouveau au calendrier : {now}{was}. Ta réponse valait pour l’ancienne date : tu es toujours disponible ?",
    "asked.time": "« {title} » est de nouveau au calendrier : {now}{was}. Ta réponse valait pour l’ancien horaire : tu es toujours disponible ?",
    "new": "« {title} » est de nouveau au calendrier : {now}{was}. Tu es disponible ?",
    "declined": "« {title} » est de nouveau au calendrier : {now}{was}. Tu avais dit que tu ne pouvais pas : si cela te convient maintenant, dis-le au groupe.",
    "told": "« {title} » est de nouveau au calendrier : {now}{was}.",
    "sub": "« {title} » est de nouveau au calendrier : {now}{was}. Ça te va toujours ?"
  },
  "de": {
    "date.title": "Findet doch statt, neuer Termin: {title}",
    "time.title": "Findet doch statt, neue Uhrzeit: {title}",
    "same.title": "Findet doch statt: {title}",
    "was": " (vorher {when})",
    "asked": "„{title}“ ist wieder im Kalender: {now}{was}. Deine Antwort galt für den alten Termin: Bist du noch dabei?",
    "asked.time": "„{title}“ ist wieder im Kalender: {now}{was}. Deine Antwort galt für die alte Uhrzeit: Bist du noch dabei?",
    "new": "„{title}“ ist wieder im Kalender: {now}{was}. Bist du dabei?",
    "declined": "„{title}“ ist wieder im Kalender: {now}{was}. Du hattest abgesagt: Wenn es dir jetzt passt, sag der Band Bescheid.",
    "told": "„{title}“ ist wieder im Kalender: {now}{was}.",
    "sub": "„{title}“ ist wieder im Kalender: {now}{was}. Passt es dir noch?"
  },
  "pt": {
    "date.title": "De volta na agenda, nova data: {title}",
    "time.title": "De volta na agenda, novo horário: {title}",
    "same.title": "De volta na agenda: {title}",
    "was": " (antes era {when})",
    "asked": "“{title}” está de volta na agenda: {now}{was}. Sua resposta era para a data anterior: você ainda está disponível?",
    "asked.time": "“{title}” está de volta na agenda: {now}{was}. Sua resposta era para o horário anterior: você ainda está disponível?",
    "new": "“{title}” está de volta na agenda: {now}{was}. Você pode?",
    "declined": "“{title}” está de volta na agenda: {now}{was}. Você tinha dito que não podia: se agora der certo, avise a banda.",
    "told": "“{title}” está de volta na agenda: {now}{was}.",
    "sub": "“{title}” está de volta na agenda: {now}{was}. Ainda está tudo certo para você?"
  }
}$j$;
  v text;
  k text;
BEGIN
  v := coalesce(d -> coalesce(p_lang, 'en') ->> p_key, d -> 'en' ->> p_key, p_key);
  FOR k IN SELECT x FROM jsonb_object_keys(coalesce(p_args, '{}'::jsonb)) x ORDER BY x = 'title' LOOP
    v := replace(v, '{' || k || '}', coalesce(p_args ->> k, ''));
  END LOOP;
  RETURN v;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_back_on_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- One "back on" notice for one reader: p_key is who reads it (asked, new,
-- declined, told, sub). p_on: title, day and start as they are, old_day and
-- old_start (what the answers were for), moved (either differs), same_day
-- (only the start does), changes (what else is new).
CREATE OR REPLACE FUNCTION public.bw_back_on_words(p_key text, p_lang text, p_on jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $f$
DECLARE
  v_day date := nullif(p_on ->> 'day', '')::date;
  v_start time := nullif(p_on ->> 'start', '')::time;
  v_old_day date := nullif(p_on ->> 'old_day', '')::date;
  v_old_start time := nullif(p_on ->> 'old_start', '')::time;
  v_time_only boolean := (p_on ->> 'moved')::boolean AND (p_on ->> 'same_day')::boolean;
  v_now text := concat_ws(', ', nullif(public.bw_series_date(v_day, p_lang), ''), public.bw_b8_time(v_start, p_lang));
  v_was text := '';
  v_vars jsonb;
  v_key text := p_key;
BEGIN
  IF (p_on ->> 'moved')::boolean THEN
    v_was := CASE WHEN v_time_only THEN coalesce(public.bw_b8_time(v_old_start, p_lang), '')
                  ELSE concat_ws(', ', nullif(public.bw_series_date(v_old_day, p_lang), ''), public.bw_b8_time(v_old_start, p_lang)) END;
    -- A repeating one moved by whole weeks: its next date is the same, not said twice.
    IF v_was = v_now THEN v_was := ''; END IF;
    IF v_was <> '' THEN v_was := public.bw_back_on_text('was', p_lang, jsonb_build_object('when', v_was)); END IF;
    IF v_time_only AND p_key = 'asked' THEN v_key := 'asked.time'; END IF;
  END IF;
  v_vars := jsonb_build_object('title', p_on ->> 'title', 'was', v_was, 'now', v_now);
  RETURN jsonb_build_object(
    'title', left(public.bw_back_on_text(CASE WHEN NOT (p_on ->> 'moved')::boolean THEN 'same.title'
                                              WHEN v_time_only THEN 'time.title' ELSE 'date.title' END, p_lang, v_vars), 250),
    'body', public.bw_back_on_text(v_key, p_lang, v_vars)
            || CASE WHEN jsonb_array_length(p_on -> 'changes') > 0
                    THEN ' ' || public.bw_b8_text('also', p_lang, jsonb_build_object('changes', public.bw_b8_change_words(p_on -> 'changes', p_lang)))
                    ELSE '' END);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_back_on_words(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- The event just put back in this transaction, as told above; null when it is
-- back as it was (178's "Gig back on" and the subs' recap say it then).
CREATE OR REPLACE FUNCTION public.bw_back_on_mark(p_event uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $f$
BEGIN
  RETURN nullif(current_setting('bw.back_on', true), '')::jsonb -> p_event::text;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_back_on_mark(uuid) FROM PUBLIC, anon, authenticated;

-- Called off, then a draft or a quote for a while, and a gig again in this
-- transaction: its subs were told "cancelled" and hear it is back on.
CREATE OR REPLACE FUNCTION public.bw_back_on_was_off(p_event uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $f$
BEGIN
  RETURN coalesce(nullif(current_setting('bw.back_on', true), '')::jsonb ? ('off:' || p_event::text), false);
EXCEPTION WHEN others THEN
  RETURN false;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_back_on_was_off(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_event_back_on()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_was jsonb;
  v_now jsonb := public.bw_event_when_where(NEW);
  v_today date;
  v_day date;
  -- The old day as they knew it: a repeating one's next date, by its rule then.
  v_old_day date;
  v_rule jsonb;
  v_changes text[] := '{}';
  v_moved boolean;
  v_on jsonb;
  v_ids uuid[];
  v_new uuid[];
  v_asked uuid[] := '{}';
  v_declined uuid[] := '{}';
  v_actor uuid := auth.uid();
  v_creator text;
  v_b8 text;
  v_replaces jsonb;
  v_data jsonb;
  v_words jsonb;
  v_lang text;
  u uuid;
BEGIN
  -- Called off (or, called off before 290, changed since): keep it as it was, once.
  -- Kept while it is a draft or a quote too. A private quote's answers are 178's.
  IF public.bw_event_status_cancelled(NEW.status::text) THEN
    v_was := public.bw_event_when_where(OLD);
    IF (v_was IS DISTINCT FROM v_now
        OR NOT (public.bw_event_status_cancelled(OLD.status::text)
                OR public.bw_reask_skips(OLD.band_id, OLD.status::text, OLD.event_type::text, OLD.quote_id))) AND NEW.band_id IS NOT NULL
       AND NOT public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
      INSERT INTO event_off_dates (event_id, was) VALUES (NEW.id, v_was || jsonb_build_object('rule', OLD.recurrence_rule)) ON CONFLICT (event_id) DO NOTHING;
    END IF;
    RETURN NULL;
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
  -- Put back twice in one transaction: each time on its own.
  IF public.bw_back_on_mark(NEW.id) IS NOT NULL OR public.bw_back_on_was_off(NEW.id) THEN
    PERFORM set_config('bw.back_on', (current_setting('bw.back_on', true)::jsonb - NEW.id::text - ('off:' || NEW.id::text))::text, true);
  END IF;
  -- Played after all, or marked so: nothing left to ask.
  IF lower(coalesce(NEW.status::text, '')) = 'completed' THEN
    DELETE FROM event_off_dates WHERE event_id = NEW.id;
    RETURN NULL;
  END IF;
  -- A draft or a quote for now: asked when it is a gig again.
  IF public.bw_reask_skips(NEW.band_id, NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN RETURN NULL; END IF;

  DELETE FROM event_off_dates WHERE event_id = NEW.id RETURNING was INTO v_was;
  IF v_was IS NULL THEN
    -- Called off before 290 and not changed since; put back and changed in one save.
    IF NOT public.bw_event_status_cancelled(OLD.status::text)
       OR public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN RETURN NULL; END IF;
    v_was := public.bw_event_when_where(OLD) || jsonb_build_object('rule', OLD.recurrence_rule);
  ELSIF NOT public.bw_event_status_cancelled(OLD.status::text) THEN
    PERFORM set_config('bw.back_on', (coalesce(nullif(current_setting('bw.back_on', true), ''), '{}')::jsonb
                                      || jsonb_build_object('off:' || NEW.id::text, true))::text, true);
  END IF;
  v_rule := v_was -> 'rule';
  v_was := v_was - 'rule';
  -- On the lineup, not answered and never asked: put on it while it was off. A
  -- residency asks once for all its nights, a poll's lock-in notice for its rehearsal.
  SELECT coalesce(array_agg(em.user_id), '{}'::uuid[]) INTO v_new
    FROM event_members em
   WHERE em.event_id = NEW.id AND em.user_id IS DISTINCT FROM v_actor
     AND lower(btrim(coalesce(em.status::text, ''))) IN ('pending', 'invited', '')
     AND EXISTS (SELECT 1 FROM band_members bm
                  WHERE bm.band_id = NEW.band_id AND bm.user_id = em.user_id AND coalesce(bm.is_active, true))
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.user_id = em.user_id
                        AND ((n.type IN ('event_invite', 'rehearsal_poll_finalized') AND n.data ->> 'event_id' = NEW.id::text)
                             OR (n.type = 'event_invite' AND n.data -> 'event_ids' ? NEW.id::text)));
  IF v_was = v_now AND cardinality(v_new) = 0 THEN RETURN NULL; END IF;
  -- Moved again in the save that takes it out of a draft: 258 asks.
  IF NOT public.bw_event_status_cancelled(OLD.status::text)
     AND ((v_now -> 'day') IS DISTINCT FROM to_jsonb(coalesce(OLD.event_date, OLD.date))
          OR coalesce(NEW.start_time, NEW."time") IS DISTINCT FROM coalesce(OLD.start_time, OLD."time")) THEN
    -- Its subs are told the new date too (bw_trg_deputy_gig_changed).
    PERFORM set_config('bw.back_on', (current_setting('bw.back_on', true)::jsonb || jsonb_build_object('off:' || NEW.id::text, 'moved'))::text, true);
    RETURN NULL;
  END IF;

  -- The next date of a repeating one; a day already past is only the archive set right.
  v_today := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;
  v_day := coalesce(NEW.event_date, NEW.date);
  IF coalesce(NEW.is_recurring, false) AND jsonb_typeof(NEW.recurrence_rule) = 'object' THEN
    v_day := public.bw_calendar_next_occurrence(NEW.recurrence_rule, v_day, v_today);
    IF v_day IS NULL THEN RETURN NULL; END IF;
    v_old_day := public.bw_calendar_next_occurrence(CASE WHEN jsonb_typeof(v_rule) = 'object' THEN v_rule ELSE NEW.recurrence_rule END,
                                                    nullif(v_was ->> 'day', '')::date, v_today);
  ELSIF v_day IS NOT NULL AND v_day < v_today THEN
    RETURN NULL;
  ELSE
    v_old_day := nullif(v_was ->> 'day', '')::date;
  END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM gig_series_bulk_marks m WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN
    RETURN NULL;
  END IF;

  v_moved := (v_was -> 'day') IS DISTINCT FROM (v_now -> 'day') OR (v_was -> 'start') IS DISTINCT FROM (v_now -> 'start');
  IF NOT v_moved AND (v_was -> 'end') IS DISTINCT FROM (v_now -> 'end') THEN v_changes := v_changes || 'time'::text; END IF;
  IF (v_was -> 'load_in') IS DISTINCT FROM (v_now -> 'load_in') OR (v_was -> 'soundcheck') IS DISTINCT FROM (v_now -> 'soundcheck') THEN
    v_changes := v_changes || 'load-in / soundcheck'::text;
  END IF;
  IF (v_was - ARRAY['day', 'start', 'end', 'load_in', 'soundcheck']) IS DISTINCT FROM (v_now - ARRAY['day', 'start', 'end', 'load_in', 'soundcheck']) THEN
    v_changes := v_changes || 'venue'::text;
  END IF;
  v_on := jsonb_build_object('title', coalesce(NEW.title, 'Gig'), 'moved', v_moved, 'changes', to_jsonb(v_changes),
    'same_day', (v_was -> 'day') IS NOT DISTINCT FROM (v_now -> 'day'),
    'day', v_day, 'start', v_now -> 'start', 'old_day', v_old_day, 'old_start', v_was -> 'start');

  -- Another day or start: the members are asked again, as 258 (not who puts it
  -- back), with those who had not answered yet: their invite was for the old date.
  IF v_moved THEN
    WITH r AS (
      UPDATE event_members em
         SET status = 'pending', responded_at = NULL
       WHERE em.event_id = NEW.id
         AND lower(btrim(coalesce(em.status::text, ''))) IN ('confirmed', 'accepted', 'available', 'maybe', 'tentative')
         AND em.user_id IS DISTINCT FROM v_actor
         AND EXISTS (SELECT 1 FROM band_members bm
                      WHERE bm.band_id = NEW.band_id AND bm.user_id = em.user_id AND coalesce(bm.is_active, true))
      RETURNING em.user_id)
    SELECT coalesce(array_agg(r.user_id), '{}'::uuid[]) INTO v_asked FROM r;
  END IF;

  -- A notice that fails never blocks the gig (the answers are already reset).
  BEGIN
    -- Read by bw_trg_event_changed and bw_trg_deputy_gig_changed, later in this same update.
    PERFORM set_config('bw.back_on', (coalesce(nullif(current_setting('bw.back_on', true), ''), '{}')::jsonb
                                      || jsonb_build_object(NEW.id::text, v_on))::text, true);
    SELECT nullif(btrim(p.full_name), '') INTO v_creator FROM profiles p WHERE p.id = v_actor;
    -- 298's merge would write its own "moved" over these: they say it all.
    v_b8 := current_setting('bw.b8_changes', true);
    PERFORM set_config('bw.b8_changes', '', true);
    v_data := jsonb_build_object('event_id', NEW.id, 'event_title', v_on ->> 'title', 'event_type', lower(coalesce(NEW.event_type::text, 'gig')),
      'event_date', v_day, 'event_time', v_on -> 'start', 'back_on', true)
      || CASE WHEN v_moved THEN jsonb_build_object('old_date', v_on -> 'old_day', 'old_time', v_on -> 'old_start') ELSE '{}'::jsonb END;
    v_ids := v_new;
    IF v_moved THEN
      SELECT coalesce(array_agg(em.user_id) FILTER (WHERE lower(btrim(coalesce(em.status::text, ''))) IN ('pending', 'invited', '')), '{}'::uuid[]),
             coalesce(array_agg(em.user_id) FILTER (WHERE lower(btrim(coalesce(em.status::text, ''))) = 'declined'), '{}'::uuid[])
        INTO v_ids, v_declined
        FROM event_members em
       WHERE em.event_id = NEW.id AND em.user_id IS DISTINCT FROM v_actor
         AND EXISTS (SELECT 1 FROM band_members bm
                      WHERE bm.band_id = NEW.band_id AND bm.user_id = em.user_id AND coalesce(bm.is_active, true));
    END IF;
    FOREACH u IN ARRAY v_ids LOOP
      v_lang := public.bw_series_lang(u);
      v_words := public.bw_back_on_words(CASE WHEN u = ANY (v_asked) THEN 'asked' ELSE 'new' END, v_lang, v_on);
      -- One question per person: the unanswered one was for the old date. A
      -- residency's invitation is for all its nights (as 265): it stays.
      WITH gone AS (
        DELETE FROM notifications n
         WHERE n.user_id = u AND n.type = 'event_invite' AND n.data ->> 'event_id' = NEW.id::text
           AND NOT (coalesce(n.data ->> 'residency', '') = 'true' OR n.data ? 'event_ids')
        RETURNING n.id)
      SELECT jsonb_agg(id) INTO v_replaces FROM gone;
      INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, primary_action, secondary_action,
                                 reference_id, reference_type, read)
      VALUES (u, NEW.band_id, 'event_invite', v_words ->> 'title', v_words ->> 'body',
        v_data || jsonb_build_object('server', 'true', 'kind', CASE WHEN v_moved THEN 'date_changed' ELSE 'back_on' END, 'reask', true, 'requires_rsvp', true,
                                     'creator_id', v_actor, 'creator_name', v_creator)
               || CASE WHEN v_replaces IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('replaces', v_replaces) END,
        'high', 'accept', 'decline', NEW.id, 'event', false);
    END LOOP;
    FOREACH u IN ARRAY v_declined LOOP
      v_words := public.bw_back_on_words('declined', public.bw_series_lang(u), v_on);
      INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type, read)
      VALUES (u, NEW.band_id, 'event_update', v_words ->> 'title', v_words ->> 'body',
        v_data || jsonb_build_object('kind', 'date_changed_declined', 'b8_title', v_words ->> 'title', 'b8_body', v_words ->> 'body'),
        NEW.id, 'event', false);
    END LOOP;
    v_ids := ARRAY(SELECT x FROM unnest(public.bw_event_recipient_ids(NEW.id, NEW.band_id, false)) x
                    WHERE x <> ALL (v_ids || v_declined));
    -- The others who hear it: the admins who don't play; the rest of the lineup when nobody has to answer again.
    FOREACH u IN ARRAY v_ids LOOP
      CONTINUE WHEN u IS NOT DISTINCT FROM v_actor;
      v_words := public.bw_back_on_words('told', public.bw_series_lang(u), v_on);
      INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type, read)
      VALUES (u, NEW.band_id, 'event_update', v_words ->> 'title', v_words ->> 'body',
        v_data || jsonb_build_object('server', true, 'restored', true, 'subtitle', v_on ->> 'title', 'tag', 'event-' || NEW.id,
                                     'b8_title', v_words ->> 'title', 'b8_body', v_words ->> 'body'),
        NEW.id, 'event', false);
    END LOOP;
  EXCEPTION WHEN others THEN
    IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
    RAISE WARNING 'bw_trg_event_back_on notice: %', SQLERRM;
  END;
  PERFORM set_config('bw.b8_changes', coalesce(v_b8, ''), true);
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_back_on() FROM PUBLIC, anon, authenticated;

-- "00_back_on": after 298's mark ("000a"), before 258's question ("00_reask")
-- and every notice ("changed_notify", "deputy_notify").
DROP TRIGGER IF EXISTS bw_event_00_back_on ON public.events;
CREATE TRIGGER bw_event_00_back_on
  AFTER UPDATE ON public.events
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status OR public.bw_event_status_cancelled(NEW.status::text))
  EXECUTE FUNCTION public.bw_trg_event_back_on();

-- 258's trigger, but for a gig that was off: the one above asks then.
DROP TRIGGER IF EXISTS bw_event_00_reask ON public.events;
CREATE TRIGGER bw_event_00_reask
  AFTER UPDATE OF event_date, date, start_time, "time" ON public.events
  FOR EACH ROW WHEN (NOT public.bw_event_status_cancelled(OLD.status::text))
  EXECUTE FUNCTION public.bw_trg_event_reask();

-- 178's, with the past delete quiet and the gig back on announced (290).
CREATE OR REPLACE FUNCTION public.bw_trg_event_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_kind text;
  v_label text;
  v_when text;
  v_changes text[] := '{}';
  v_recipients uuid[];
  v_data jsonb;
  v_was_quote boolean;
  v_is_quote boolean;
  v_hold_changed boolean;
  -- 290: the event's day and show are over (the band's time).
  v_over boolean := false;
  ev record;
BEGIN
  IF TG_OP = 'DELETE' THEN ev := OLD; ELSE ev := NEW; END IF;
  -- 178: the hold's lock before any write to event_date_holds. The UPDATE
  -- already holds the events row, so the order is: events row, then the
  -- hold's lock, then the hold row. Everywhere: quote_links row, quotes
  -- row, events row, hold's lock, hold row. The quote triggers lock the
  -- events row before the hold's lock too (a link write: its quotes row
  -- before that); bw_answer_date_hold takes the events row (KEY SHARE, as
  -- its FK would) before the lock; the sweep takes the lock and the hold
  -- row, never the events row. Personal events (no band) have no hold: no
  -- lock.
  IF OLD.band_id IS NOT NULL OR (TG_OP = 'UPDATE' AND NEW.band_id IS NOT NULL) THEN
    PERFORM pg_advisory_xact_lock(178, hashtext(ev.id::text));
  END IF;
  v_kind := CASE WHEN lower(coalesce(ev.event_type::text, 'gig')) = 'rehearsal' THEN 'rehearsal' ELSE 'gig' END;
  v_label := CASE WHEN v_kind = 'rehearsal' THEN 'Rehearsal' ELSE 'Gig' END;
  v_when := coalesce(to_char(ev.event_date, 'Dy DD Mon'), 'date TBD') ||
            CASE WHEN coalesce(ev.start_time, ev."time") IS NOT NULL
                 THEN ' · ' || to_char(coalesce(ev.start_time, ev."time"), 'HH24:MI') ELSE '' END;
  ev.title := coalesce(ev.title, v_label);
  v_data := jsonb_build_object(
    'event_id', ev.id,
    'event_title', ev.title,
    'event_type', ev.event_type::text,
    'event_date', ev.event_date,
    'subtitle', ev.title,
    'tag', 'event-' || ev.id
  );
  -- 178: a quote, or a quote cancelled before it became a gig.
  v_was_quote := OLD.band_id IS NOT NULL AND public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id);

  -- A gig (confirmed or played, from a quote, or with a hold row) keeps a
  -- record that it was one before anything changes, so a later cancel is a
  -- gig's cancel even when it predates 178 (no history cut-off: its chat was
  -- the lineup's). Released at once: no hold, and the sweep ignores it while
  -- it is a gig.
  IF TG_OP = 'UPDATE' AND NOT v_was_quote AND OLD.band_id IS NOT NULL AND OLD.quote_id IS NULL
     AND lower(coalesce(OLD.status::text, '')) IN ('confirmed', 'completed')
     AND lower(coalesce(OLD.event_type::text, '')) <> 'rehearsal'
     AND (EXISTS (SELECT 1 FROM quotes q WHERE q.converted_to_event_id = OLD.id)
          OR EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = OLD.id AND h.confirmed_once_at IS NULL)) THEN
    INSERT INTO event_date_holds (event_id, band_id, announced_at, released_at, release_reason, confirmed_once_at)
    VALUES (OLD.id, OLD.band_id, now(), now(), 'pre178', now())
    ON CONFLICT (event_id) DO UPDATE SET confirmed_once_at = EXCLUDED.confirmed_once_at
      WHERE event_date_holds.confirmed_once_at IS NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    -- 290 (Dec 20 feedback #74): removed from the archive, a past event tells
    -- nobody ("Gig cancelled" went out for a gig played a year ago); the
    -- hold's bookkeeping below still runs.
    -- A repeating event keeps its first date: it is never over.
    v_over := NOT coalesce(OLD.is_recurring, false) AND public.bw_event_over(OLD.band_id, coalesce(OLD.event_date, OLD.date),
      coalesce(OLD.start_time, OLD."time"), OLD.end_time);
    IF v_was_quote THEN
      -- 178: the quote's name only to its admins; members: "free again".
      IF NOT v_over THEN
        PERFORM public.bw_notify(public.bw_active_band_member_ids(OLD.band_id, true), OLD.band_id, 'event_cancelled',
          v_label || ' cancelled', OLD.title || ' · ' || v_when || ' was removed from the calendar.',
          v_data || jsonb_build_object('deleted', true), OLD.id, 'event');
      END IF;
      PERFORM public.bw_date_hold_gone(OLD.id, OLD.band_id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD."time"),
        OLD.end_time, coalesce(nullif(btrim(OLD.venue_name), ''), OLD.venue), OLD.venue_city);
      RETURN OLD;
    END IF;
    -- Skip drafts nobody was told about. 290 (#74, #75): a cancelled gig was
    -- told "cancelled" already, and a past one is only taken off the archive.
    IF coalesce(OLD.status::text, '') IN ('draft', 'cancelled') OR v_over THEN RETURN OLD; END IF;
    v_recipients := public.bw_event_recipient_ids(OLD.id, OLD.band_id, v_was_quote);
    PERFORM public.bw_notify(v_recipients, OLD.band_id, 'event_cancelled',
      v_label || ' cancelled', OLD.title || ' · ' || v_when || ' was removed from the calendar.',
      v_data || jsonb_build_object('deleted', true), OLD.id, 'event');
    RETURN OLD;
  END IF;

  v_is_quote := NEW.band_id IS NOT NULL AND public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id);

  -- Back to a quote ("Revert to quote"): members leave its chat, and the
  -- confirmation is undone (a live hold starts again below; one that isn't
  -- live keeps no 'confirmed' row, so a new confirmation sets a new cut-off).
  IF v_is_quote AND NOT v_was_quote THEN
    -- A private period starts now (the gig's own chat before it stays).
    PERFORM public.bw_quote_private_period(NEW.id, NEW.band_id, true,
      lower(coalesce(OLD.status::text, '')) IN ('confirmed', 'completed'));
    UPDATE event_date_holds SET release_reason = 'reverted'
     WHERE event_id = NEW.id AND release_reason = 'confirmed';
    PERFORM public.bw_quote_chat_prune(NEW.id);
  ELSIF v_was_quote AND NOT v_is_quote THEN
    -- Out of privacy, whatever the way (confirmed, draft or pending, made a
    -- rehearsal, cancelled once a gig): the private period ends now.
    PERFORM public.bw_quote_private_period(NEW.id, NEW.band_id, false);
  END IF;

  -- UPDATE
  IF NEW.status::text IS DISTINCT FROM OLD.status::text AND NEW.status::text = 'cancelled' THEN
    IF v_was_quote THEN
      PERFORM public.bw_notify(public.bw_active_band_member_ids(NEW.band_id, true), NEW.band_id, 'event_cancelled',
        v_label || ' cancelled', NEW.title || ' · ' || v_when || ' has been cancelled.',
        v_data, NEW.id, 'event');
      PERFORM public.bw_date_hold_sync(NEW.id, false);
      -- Once a gig, members see it cancelled; what was written while it was
      -- a quote again is a private period (closed above).
      IF NOT EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = NEW.id
                   AND (h.release_reason = 'confirmed' OR h.confirmed_once_at IS NOT NULL)) THEN
        -- Never a gig: it stays a quote's, also with no hold announced yet
        -- (a standalone tentative event): a released hold row records that.
        INSERT INTO event_date_holds (event_id, band_id, announced_at, released_at, release_reason)
        VALUES (NEW.id, NEW.band_id, now(), now(), 'cancelled')
        ON CONFLICT (event_id) DO NOTHING;
      END IF;
      RETURN NEW;
    END IF;
    v_recipients := public.bw_event_recipient_ids(NEW.id, NEW.band_id, v_was_quote);
    PERFORM public.bw_notify(v_recipients, NEW.band_id, 'event_cancelled',
      v_label || ' cancelled', NEW.title || ' · ' || v_when || ' has been cancelled.',
      v_data, NEW.id, 'event');
    RETURN NEW;
  END IF;

  -- 290 (Dec 20 feedback #75): "Cancel gig" undone (Undo, Put the gig back):
  -- the people told it was off hear it is on again.
  -- `restored` makes 195's text trigger write it in the reader's language
  -- ("Gig di nuovo in calendario"), not "Gig updated" with an English body.
  IF coalesce(OLD.status::text, '') = 'cancelled' AND lower(coalesce(NEW.status::text, '')) IN ('confirmed', 'completed')
     AND NOT v_was_quote AND NOT v_is_quote THEN
    -- A past one put back is only the archive set right: nobody is told, as its subs (298).
    IF NOT coalesce(NEW.is_recurring, false) AND public.bw_event_over(NEW.band_id, coalesce(NEW.event_date, NEW.date),
         coalesce(NEW.start_time, NEW."time"), NEW.end_time) THEN
      RETURN NEW;
    END IF;
    -- Back on another day, or with another place: asked and told already (bw_trg_event_back_on).
    IF public.bw_back_on_mark(NEW.id) IS NOT NULL THEN RETURN NEW; END IF;
    v_recipients := public.bw_event_recipient_ids(NEW.id, NEW.band_id, false);
    PERFORM public.bw_notify(v_recipients, NEW.band_id, 'event_update',
      v_label || ' back on', NEW.title || ' · ' || v_when || ' is on again.',
      v_data || jsonb_build_object('back_on', true, 'restored', true), NEW.id, 'event');
    RETURN NEW;
  END IF;

  IF NEW.status::text IS DISTINCT FROM OLD.status::text AND NEW.status::text = 'confirmed'
     AND coalesce(OLD.status::text, 'draft') IN ('draft', 'pending', 'tentative') THEN
    -- 290: called off, a draft for a while, back on another day: asked already.
    IF public.bw_back_on_mark(NEW.id) IS NULL THEN
      v_recipients := public.bw_event_recipient_ids(NEW.id, NEW.band_id, v_is_quote);
      PERFORM public.bw_notify(v_recipients, NEW.band_id, 'event_confirmed',
        v_label || ' confirmed', NEW.title || ' · ' || v_when || ' is on. Check your lineup and times.',
        v_data || jsonb_build_object('gig_confirmed', true), NEW.id, 'event');
    END IF;
    IF v_was_quote THEN
      PERFORM public.bw_date_hold_sync(NEW.id, false);
      PERFORM public.bw_quote_event_confirmed(NEW.id);
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status::text = 'draft' THEN
    IF v_was_quote THEN PERFORM public.bw_date_hold_sync(NEW.id, false); END IF;
    RETURN NEW;
  END IF;

  IF NEW.event_date IS DISTINCT FROM OLD.event_date THEN v_changes := array_append(v_changes, 'date'::text); END IF;
  IF coalesce(NEW.start_time, NEW."time") IS DISTINCT FROM coalesce(OLD.start_time, OLD."time")
     OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
    v_changes := array_append(v_changes, 'time'::text);
  END IF;
  IF NEW.load_in_time IS DISTINCT FROM OLD.load_in_time OR NEW.soundcheck_time IS DISTINCT FROM OLD.soundcheck_time THEN
    v_changes := array_append(v_changes, 'load-in / soundcheck'::text);
  END IF;
  IF NEW.venue_name IS DISTINCT FROM OLD.venue_name OR NEW.venue_address IS DISTINCT FROM OLD.venue_address
     OR NEW.venue_city IS DISTINCT FROM OLD.venue_city THEN
    v_changes := array_append(v_changes, 'venue'::text);
  END IF;

  -- 290: while it is off, a change tells nobody (audit of #760: "Gig updated"
  -- for a cancelled gig); what is new is said when it is back on.
  IF array_length(v_changes, 1) > 0 AND NOT public.bw_event_status_cancelled(NEW.status::text) THEN
    IF v_was_quote OR v_is_quote THEN
      -- 178: a quote's changes, with its name, to its admins only.
      v_recipients := public.bw_active_band_member_ids(NEW.band_id, true);
    ELSE
      v_recipients := public.bw_event_recipient_ids(NEW.id, NEW.band_id, false);
    END IF;
    PERFORM public.bw_notify(v_recipients, NEW.band_id, 'event_update',
      v_label || ' updated', NEW.title || ' · ' || v_when || ' — new ' || array_to_string(v_changes, ', ') || '.',
      v_data || jsonb_build_object('changes', to_jsonb(v_changes)), NEW.id, 'event', interval '2 minutes');
  END IF;

  IF v_was_quote OR v_is_quote THEN
    -- A new day or time: "I'm free" was for the old one. The hold's lock
    -- first (the one bw_answer_date_hold takes), so an answer can't land
    -- between the clear and the change.
    IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date)
       OR coalesce(NEW.start_time, NEW."time") IS DISTINCT FROM coalesce(OLD.start_time, OLD."time")
       OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
      PERFORM pg_advisory_xact_lock(178, hashtext(NEW.id::text));
      DELETE FROM event_hold_answers WHERE event_id = NEW.id;
    END IF;
    -- What a hold shows: day, start and end time, venue name, city.
    v_hold_changed := coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date)
      OR coalesce(NEW.start_time, NEW."time") IS DISTINCT FROM coalesce(OLD.start_time, OLD."time")
      OR NEW.end_time IS DISTINCT FROM OLD.end_time
      OR NEW.venue_name IS DISTINCT FROM OLD.venue_name OR NEW.venue IS DISTINCT FROM OLD.venue
      OR NEW.venue_city IS DISTINCT FROM OLD.venue_city;
    PERFORM public.bw_date_hold_sync(NEW.id, v_hold_changed);
    -- Confirmed some other way (e.g. from 'quoted'): its lineup back in its chat.
    IF v_was_quote AND NOT v_is_quote AND lower(coalesce(NEW.status::text, '')) IN ('confirmed', 'completed') THEN
      PERFORM public.bw_quote_event_confirmed(NEW.id);
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- A deadlock or a serialization failure fails the write (a revert lands
  -- with its whole state or not at all); anything else never blocks the
  -- calendar because of a notification.
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_event_changed: %', SQLERRM;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;
$function$;

-- 298's, whole, with two changes: when a deleted gig is over (290, in the DELETE
-- branch), and a gig back on another day or place (its back-on branch).
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_gig_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
  -- b8 12-20 #278 #281: every sub asked is told, by email without an account.
DECLARE
  v_changes text[] := '{}';
  v_address boolean := false;
  v_details text[] := '{}';
  v_old jsonb;
  v_lang text;
  v_key text;
  -- 290: back on another day or place (bw_trg_event_back_on), and its words.
  v_on jsonb;
  v_words jsonb;
  r record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- A private quote's subs were never shown it (178): nothing to tell.
    -- Nor one that is over (played, or its show ended): a delete is a clean-up then.
    -- 290 (Dec 20 feedback #74): over by the show's own end, as for the lineup and in
    -- the app. At 1 AM a show that runs until 2 is still on (by push; 292 sends no email
    -- about yesterday's date). A repeating event never is.
    IF coalesce(OLD.status, '') NOT IN ('draft', 'cancelled', 'completed')
       AND (coalesce(OLD.is_recurring, false)
            OR NOT public.bw_event_over(OLD.band_id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD.time), OLD.end_time))
       AND NOT public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
      -- The band's open requests first, then 292's queue lock: the order a
      -- request cancelled at the same moment takes them in. The whole band's,
      -- so a series or a band deleted in one go holds them all from its first gig.
      PERFORM 1 FROM public.deputy_requests q
        WHERE q.event_id = OLD.id OR (q.band_id = OLD.band_id AND q.status IN ('pending', 'maybe', 'available'))
        ORDER BY q.id FOR UPDATE;
      FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
                WHERE q.event_id = OLD.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
        IF r.user_id IS NOT NULL THEN
          PERFORM public.bw_deputy_notify(r.id, 'cancelled');
        ELSE
          PERFORM public.bw_sub_email_enqueue(r.id, 'cancelled');
        END IF;
      END LOOP;
    END IF;
    RETURN OLD;
  END IF;

  IF coalesce(NEW.status, '') = 'draft' THEN RETURN NEW; END IF;
  -- 178 hides a private quote from its subs (bw_event_deputy_hidden): no
  -- name, notes, change or cancel reaches them, by push or by email.
  IF public.bw_event_quote_private(NEW.id, NEW.status::text, NEW.event_type::text, NEW.quote_id)
     OR (coalesce(NEW.status, '') = 'cancelled'
         AND public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id)) THEN
    -- An email still waiting (a change a moment ago) is not sent either.
    PERFORM public.bw_sub_email_drop_waiting(q.id) FROM public.deputy_requests q WHERE q.event_id = NEW.id;
    RETURN NEW;
  END IF;

  IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date) THEN
    v_changes := array_append(v_changes, 'date'::text);
  END IF;
  IF coalesce(NEW.start_time, NEW.time) IS DISTINCT FROM coalesce(OLD.start_time, OLD.time)
     OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
    v_changes := array_append(v_changes, 'time'::text);
  END IF;
  IF NEW.load_in_time IS DISTINCT FROM OLD.load_in_time OR NEW.soundcheck_time IS DISTINCT FROM OLD.soundcheck_time THEN
    v_changes := array_append(v_changes, 'load-in / soundcheck'::text);
  END IF;
  IF coalesce(NEW.venue_name, NEW.venue) IS DISTINCT FROM coalesce(OLD.venue_name, OLD.venue)
     OR NEW.venue_city IS DISTINCT FROM OLD.venue_city THEN
    v_changes := array_append(v_changes, 'venue'::text);
  END IF;
  v_address := NEW.venue_address IS DISTINCT FROM OLD.venue_address;

  IF coalesce(NEW.status, '') = 'cancelled' THEN
    IF coalesce(OLD.status, '') NOT IN ('cancelled', 'completed')
       AND NOT public.bw_b8_event_over(OLD) THEN
      FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
                WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') LOOP
        IF r.user_id IS NOT NULL THEN
          PERFORM public.bw_deputy_notify(r.id, 'cancelled');
        ELSE
          PERFORM public.bw_sub_email_enqueue(r.id, 'cancelled');
        END IF;
      END LOOP;
    END IF;
    -- Moved while it is off (or in the save that calls it off): told if it is back on.
    IF cardinality(v_changes) > 0 OR v_address THEN
      PERFORM public.bw_sub_email_undo_add(q.id, jsonb_build_object('changes',
                CASE WHEN v_address AND q.status = 'available' AND NOT ('venue' = ANY (v_changes))
                     THEN array_append(v_changes, 'address'::text) ELSE v_changes END))
         FROM public.deputy_requests q WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe');
    END IF;
    RETURN NEW;
  END IF;

  -- Over (where the band is) or done: no change to tell.
  IF coalesce(NEW.status, '') = 'completed'
     OR (public.bw_b8_event_over(NEW)
         AND public.bw_b8_event_over(OLD)) THEN
    -- Called off by mistake a moment ago, then marked as played: no "cancelled".
    IF coalesce(OLD.status, '') = 'cancelled' THEN
      PERFORM public.bw_sub_email_stop_gig(q.id, 'cancelled') FROM public.deputy_requests q WHERE q.event_id = NEW.id;
    END IF;
    RETURN NEW;
  END IF;

  -- 290 (Dec 20 feedback #75): the gig is back on after "Cancel gig": a sub
  -- who said yes is confirmed again, one still asked is asked again. By email
  -- without an account; the waiting "cancelled" of one who joined since stops too.
  -- Also after a while as a draft or a quote (bw_back_on_was_off).
  IF coalesce(OLD.status, '') = 'cancelled' OR (NEW.status IS DISTINCT FROM OLD.status AND public.bw_back_on_was_off(NEW.id)) THEN
    v_on := public.bw_back_on_mark(NEW.id);
    -- What changed since it was called off, not only in this save.
    IF coalesce(OLD.status, '') <> 'cancelled' AND v_on IS NOT NULL THEN
      v_changes := CASE WHEN NOT (v_on ->> 'moved')::boolean THEN '{}'::text[]
                        WHEN (v_on ->> 'same_day')::boolean THEN ARRAY['time'] ELSE ARRAY['date'] END
                   || ARRAY(SELECT jsonb_array_elements_text(v_on -> 'changes'));
    END IF;
    FOR r IN SELECT q.id, q.status, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
              WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
      PERFORM public.bw_sub_email_back_on(r.id, CASE WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes))
                                                     THEN array_append(v_changes, 'address'::text) ELSE v_changes END);
      IF r.user_id IS NOT NULL THEN
        -- Another day or place than the one they said yes (or maybe) to: not
        -- "You're confirmed", but both dates and "Still OK?" (audit of #760).
        -- Their page shows the change next to their answer.
        IF ((v_on ->> 'moved')::boolean OR jsonb_array_length(v_on -> 'changes') > 0) AND r.status IN ('available', 'maybe') THEN
          v_lang := public.bw_series_lang(r.user_id);
          v_words := public.bw_back_on_words('sub', v_lang, v_on);
          INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
          SELECT r.user_id, NULL, 'deputy_gig_changed', v_words ->> 'title', v_words ->> 'body',
                 jsonb_build_object('server', true, 'deputy_request_id', r.id, 'kind', 'changed', 'back_on', true,
                   'band_name', b.name, 'event_title', v_on ->> 'title', 'event_date', v_on -> 'day',
                   'changes', CASE WHEN (v_on ->> 'moved')::boolean
                                   THEN CASE WHEN (v_on ->> 'same_day')::boolean THEN '["time"]'::jsonb ELSE '["date"]'::jsonb END
                                   ELSE '[]'::jsonb END || (v_on -> 'changes'),
                   'b8_title', v_words ->> 'title', 'b8_body', v_words ->> 'body'),
                 false, r.id, 'deputy_request'
            FROM public.bands b WHERE b.id = NEW.band_id AND r.user_id IS DISTINCT FROM auth.uid();
        ELSIF v_on IS NULL AND r.status IN ('available', 'maybe')
              AND nullif(current_setting('bw.back_on', true), '')::jsonb ->> ('off:' || NEW.id::text) = 'moved' THEN
          -- Out of a draft and moved in the same save: 258 asks the lineup, and
          -- these subs didn't say yes to that date either.
          PERFORM public.bw_deputy_notify(r.id, 'changed', v_changes);
        ELSE
          PERFORM public.bw_deputy_notify(r.id, CASE WHEN r.status = 'available' THEN 'recap' ELSE 'request' END);
        END IF;
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  IF NEW.title IS DISTINCT FROM OLD.title THEN v_details := array_append(v_details, 'title'::text); END IF;
  IF NEW.notes IS DISTINCT FROM OLD.notes AND nullif(btrim(coalesce(NEW.notes, '')), '') IS NOT NULL THEN
    v_details := array_append(v_details, 'notes'::text);
  END IF;

  IF cardinality(v_changes) = 0 AND NOT v_address THEN
    -- 280: only the name or the notes: a quiet line in the inbox of the subs
    -- with an account who play (yes or maybe); the others read it on their link.
    IF cardinality(v_details) > 0 AND NOT EXISTS (SELECT 1 FROM public.gig_series_bulk_marks m
                                                   WHERE m.txid = txid_current() AND m.series_id = NEW.series_id)
       AND lower(coalesce(NEW.status::text, '')) NOT IN ('cancelled', 'canceled', 'completed')
       AND NOT public.bw_b8_event_over(NEW)
       -- Its old name or notes were never theirs to see (a draft, a private quote).
       AND coalesce(OLD.status::text, '') <> 'draft'
       AND NOT public.bw_event_quote_private(OLD.id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
      v_key := CASE WHEN cardinality(v_details) = 2 THEN 'details.both.title'
                    WHEN v_details[1] = 'title' THEN 'details.name.title' ELSE 'details.notes.title' END;
      FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
                WHERE q.event_id = NEW.id AND d.user_id IS NOT NULL AND q.status IN ('available', 'maybe') LOOP
        v_lang := public.bw_series_lang(r.user_id);
        WITH gone AS (
          DELETE FROM public.notifications x
           WHERE x.user_id = r.user_id AND x.reference_id = r.id AND x.type = 'deputy_gig_changed'
             AND x.data ->> 'kind' = 'details' AND NOT coalesce(x.read, false)
          RETURNING x.id)
        SELECT jsonb_agg(id) INTO v_old FROM gone;
        INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
        VALUES (r.user_id, NULL, 'deputy_gig_changed',
          left(public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, 'Gig'))), 250),
          NULL,
          CASE WHEN v_old IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('replaces', v_old) END ||
          jsonb_build_object('kind', 'details', 'deputy_request_id', r.id, 'event_title', NEW.title,
                             'event_date', coalesce(NEW.event_date, NEW.date), 'details', to_jsonb(v_details),
                             'skip_push', 'true',
                             'b8_title', left(public.bw_b8_text(v_key, v_lang, jsonb_build_object('title', coalesce(NEW.title, 'Gig'))), 250),
                             'b8_body', CASE WHEN 'notes' = ANY (v_details) THEN left(coalesce(NEW.notes, ''), 300)
                                             ELSE public.bw_b8_text('details.name.body', v_lang, jsonb_build_object('old', OLD.title)) END),
          false, r.id, 'deputy_request');
      END LOOP;
    END IF;
    RETURN NEW;
  END IF;

  -- With an account: who said yes or maybe (as 086), and now who hasn't
  -- answered yet (278: the address only counts for a yes).
  FOR r IN SELECT q.id, q.status, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
            WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') LOOP
    IF r.user_id IS NULL THEN
      -- 278, 279: by email, every change of the next two minutes in one.
      IF cardinality(v_changes) > 0 OR r.status = 'available' THEN
        -- The address counts for a booked sub, as with an account.
        PERFORM public.bw_sub_email_enqueue(r.id, 'changed',
          CASE WHEN cardinality(v_changes) = 0 THEN ARRAY['address']::text[]
               WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes)) THEN array_append(v_changes, 'address'::text)
               ELSE v_changes END);
      END IF;
    ELSIF cardinality(v_changes) > 0 THEN
      PERFORM public.bw_deputy_notify(r.id, 'changed',
        CASE WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes))
             THEN array_append(v_changes, 'address'::text) ELSE v_changes END);
    ELSIF r.status = 'available' THEN
      PERFORM public.bw_deputy_notify(r.id, 'changed', ARRAY['address']::text[]);
    END IF;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never block the calendar because of a notification.
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_deputy_gig_changed: %', SQLERRM;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_gig_changed() FROM PUBLIC, anon, authenticated;

COMMIT;
