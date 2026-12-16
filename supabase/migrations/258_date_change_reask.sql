-- ============================================================================
-- 258 · A new date asks again (owner 12-16: "Quando si cambia data di un evento
-- già confermato ovviamente va richiesta la disponibilità di nuovo").
--
-- A band event's day or start time moves: the yes the members gave was for
-- the old one. Their answers go back to "not answered" and each of them gets
-- the usual availability question again ('event_invite', pushed), saying the
-- date changed. The event shows as waiting for answers again (the lineup's
-- confirmed count drops; events.status stays as it is: there "confirmed"
-- means booked with the client, which a new date doesn't undo).
--
-- The same model as a date on hold (178: moving the day or the time clears
-- the hold's answers), on the lineup rows, server-side, so no client can skip
-- it:
--   · who:  active band members on the lineup whose answer was a yes or a
--           maybe ('confirmed', 'accepted', 'available', 'maybe', 'tentative').
--           The person making the change answers with it and keeps their row.
--           "Declined" stays declined: they can't come anyway. They are only
--           told the new day (bw_trg_event_changed skips who declined), with
--           a line: if it works for them, tell the band.
--           Deputies outside the band have their own notices (deputy flow).
--   · when: the day (event_date / date) or the start time (start_time /
--           time) changes. The end time, the venue, the notes: nothing.
--   · not:  personal gigs (no band), quotes (178's hold already asks again),
--           drafts, cancelled or completed events, a day already past, and a
--           residency's "all upcoming nights" change (250's bulk marks: its
--           own answer-once model and one summary notice). One night moved by
--           hand asks again like any gig.
--   · one notice per member: the "Gig updated — new date / time" notice
--           (bw_trg_event_changed, same transaction) is dropped for the members
--           asked again, when the date / time is all it says; a change that
--           also moves the venue or the load-in still goes out.
--
-- From now on only: no backfill, no past rows touched.
-- Additive: new functions, two new triggers. Replaces nothing. Safe to run
-- more than once. Needs 178 (bw_event_is_quote) and 250 (bw_series_lang,
-- bw_series_date, gig_series_bulk_marks, events.series_id).
-- ============================================================================
BEGIN;

-- What the trigger needs, live before it: without them every edit of an event's
-- date would fail (the reset is not swallowed, so it can't be skipped).
DO $g$
BEGIN
  IF to_regprocedure('public.bw_event_is_quote(text, text, uuid)') IS NULL THEN
    RAISE EXCEPTION '258 needs 178 (bw_event_is_quote)';
  END IF;
  IF to_regprocedure('public.bw_series_lang(uuid)') IS NULL OR to_regprocedure('public.bw_series_date(date, text)') IS NULL
     OR to_regclass('public.gig_series_bulk_marks') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'series_id') THEN
    RAISE EXCEPTION '258 needs 250 (bw_series_lang, bw_series_date, gig_series_bulk_marks, events.series_id)';
  END IF;
END
$g$;

-- ── The notice's text, in the reader's language ────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_reask_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "gig.title": "New date: {title}",
    "rehearsal.title": "Rehearsal moved: {title}",
    "body": "{creator} moved “{title}” to {when} at {time}. Your answer was for the old date: are you still in?",
    "body.day": "{creator} moved “{title}” to {when}. Your answer was for the old date: are you still in?",
    "declined.body": "{creator} moved “{title}” to {when} at {time}. You had said you can’t make it: if the new date works for you, tell the band.",
    "declined.body.day": "{creator} moved “{title}” to {when}. You had said you can’t make it: if the new date works for you, tell the band.",
    "someone": "A bandmate"
  },
  "it": {
    "gig.title": "Nuova data: {title}",
    "rehearsal.title": "Prova spostata: {title}",
    "body": "{creator} ha spostato “{title}” a {when} alle {time}. La tua risposta era per la data precedente: ci sei ancora?",
    "body.day": "{creator} ha spostato “{title}” a {when}. La tua risposta era per la data precedente: ci sei ancora?",
    "declined.body": "{creator} ha spostato “{title}” a {when} alle {time}. Avevi detto che non potevi: se la nuova data ti va bene, dillo alla band.",
    "declined.body.day": "{creator} ha spostato “{title}” a {when}. Avevi detto che non potevi: se la nuova data ti va bene, dillo alla band.",
    "someone": "Un compagno di band"
  },
  "es": {
    "gig.title": "Nueva fecha: {title}",
    "rehearsal.title": "Ensayo movido: {title}",
    "body": "{creator} movió “{title}” al {when} a las {time}. Tu respuesta era para la fecha anterior: ¿sigues disponible?",
    "body.day": "{creator} movió “{title}” al {when}. Tu respuesta era para la fecha anterior: ¿sigues disponible?",
    "declined.body": "{creator} movió “{title}” al {when} a las {time}. Habías dicho que no podías: si la nueva fecha te va bien, díselo a la banda.",
    "declined.body.day": "{creator} movió “{title}” al {when}. Habías dicho que no podías: si la nueva fecha te va bien, díselo a la banda.",
    "someone": "Un compañero de banda"
  },
  "fr": {
    "gig.title": "Nouvelle date : {title}",
    "rehearsal.title": "Répétition déplacée : {title}",
    "body": "{creator} a déplacé « {title} » au {when} à {time}. Ta réponse valait pour l’ancienne date : tu es toujours disponible ?",
    "body.day": "{creator} a déplacé « {title} » au {when}. Ta réponse valait pour l’ancienne date : tu es toujours disponible ?",
    "declined.body": "{creator} a déplacé « {title} » au {when} à {time}. Tu avais dit que tu ne pouvais pas : si la nouvelle date te convient, dis-le au groupe.",
    "declined.body.day": "{creator} a déplacé « {title} » au {when}. Tu avais dit que tu ne pouvais pas : si la nouvelle date te convient, dis-le au groupe.",
    "someone": "Un membre du groupe"
  },
  "de": {
    "gig.title": "Neuer Termin: {title}",
    "rehearsal.title": "Probe verschoben: {title}",
    "body": "{creator} hat „{title}“ auf {when} um {time} verschoben. Deine Antwort galt für den alten Termin: Bist du noch dabei?",
    "body.day": "{creator} hat „{title}“ auf {when} verschoben. Deine Antwort galt für den alten Termin: Bist du noch dabei?",
    "declined.body": "{creator} hat „{title}“ auf {when} um {time} verschoben. Du hattest abgesagt: Wenn dir der neue Termin passt, sag der Band Bescheid.",
    "declined.body.day": "{creator} hat „{title}“ auf {when} verschoben. Du hattest abgesagt: Wenn dir der neue Termin passt, sag der Band Bescheid.",
    "someone": "Ein Bandmitglied"
  },
  "pt": {
    "gig.title": "Nova data: {title}",
    "rehearsal.title": "Ensaio remarcado: {title}",
    "body": "{creator} mudou “{title}” para {when} às {time}. Sua resposta era para a data anterior: você ainda está disponível?",
    "body.day": "{creator} mudou “{title}” para {when}. Sua resposta era para a data anterior: você ainda está disponível?",
    "declined.body": "{creator} mudou “{title}” para {when} às {time}. Você tinha dito que não podia: se a nova data der certo, avise a banda.",
    "declined.body.day": "{creator} mudou “{title}” para {when}. Você tinha dito que não podia: se a nova data der certo, avise a banda.",
    "someone": "Um colega de banda"
  }
}$j$;
  v text;
  k text;
BEGIN
  v := coalesce(d -> coalesce(p_lang, 'en') ->> p_key, d -> 'en' ->> p_key, p_key);
  FOR k IN SELECT jsonb_object_keys(coalesce(p_args, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_args ->> k, ''));
  END LOOP;
  RETURN v;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_reask_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ── The day or the start moved: ask the lineup again ────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_event_reask()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_actor uuid := auth.uid();
  v_day date := coalesce(NEW.event_date, NEW.date);
  v_start time := coalesce(NEW.start_time, NEW."time");
  v_type text := lower(coalesce(NEW.event_type::text, 'gig'));
  v_ids uuid[];
  v_declined uuid[];
  v_creator text;
  v_lang text;
  u uuid;
BEGIN
  IF v_day IS NOT DISTINCT FROM coalesce(OLD.event_date, OLD.date)
     AND v_start IS NOT DISTINCT FROM coalesce(OLD.start_time, OLD."time") THEN
    RETURN NULL;
  END IF;
  IF NEW.band_id IS NULL THEN RETURN NULL; END IF;
  IF lower(btrim(coalesce(NEW.status::text, ''))) IN ('draft', 'cancelled', 'canceled', 'completed') THEN RETURN NULL; END IF;
  IF public.bw_event_is_quote(NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN RETURN NULL; END IF;
  IF v_day IS NOT NULL AND v_day < current_date THEN RETURN NULL; END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM gig_series_bulk_marks m WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN
    RETURN NULL;
  END IF;

  WITH r AS (
    UPDATE event_members em
       SET status = 'pending', responded_at = NULL
     WHERE em.event_id = NEW.id
       AND lower(btrim(coalesce(em.status::text, ''))) IN ('confirmed', 'accepted', 'available', 'maybe', 'tentative')
       AND em.user_id IS DISTINCT FROM v_actor
       AND EXISTS (SELECT 1 FROM band_members bm
                    WHERE bm.band_id = NEW.band_id AND bm.user_id = em.user_id AND coalesce(bm.is_active, true))
    RETURNING em.user_id)
  SELECT coalesce(array_agg(r.user_id), '{}'::uuid[]) INTO v_ids FROM r;
  SELECT coalesce(array_agg(em.user_id), '{}'::uuid[]) INTO v_declined
    FROM event_members em
   WHERE em.event_id = NEW.id
     AND lower(btrim(coalesce(em.status::text, ''))) = 'declined'
     AND em.user_id IS DISTINCT FROM v_actor
     AND EXISTS (SELECT 1 FROM band_members bm
                  WHERE bm.band_id = NEW.band_id AND bm.user_id = em.user_id AND coalesce(bm.is_active, true));
  IF cardinality(v_ids) = 0 AND cardinality(v_declined) = 0 THEN RETURN NULL; END IF;

  -- For the notice guard below: these members get the question, not also "Gig updated".
  IF cardinality(v_ids) > 0 THEN PERFORM set_config('bw.reask',
    coalesce(current_setting('bw.reask', true), '') || ' ' || NEW.id::text || ':' || array_to_string(v_ids, ','), true); END IF;

  -- A notice that fails never blocks the new date (the answers are already reset).
  BEGIN
    SELECT nullif(btrim(p.full_name), '') INTO v_creator FROM profiles p WHERE p.id = v_actor;
    FOREACH u IN ARRAY v_ids LOOP
      v_lang := public.bw_series_lang(u);
      INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, primary_action, secondary_action,
                                 reference_id, reference_type, read)
      VALUES (u, NEW.band_id, 'event_invite',
        left(public.bw_reask_text(CASE WHEN v_type = 'rehearsal' THEN 'rehearsal.title' ELSE 'gig.title' END, v_lang,
                                  jsonb_build_object('title', NEW.title)), 250),
        public.bw_reask_text(CASE WHEN v_start IS NULL THEN 'body.day' ELSE 'body' END, v_lang, jsonb_build_object(
          'creator', coalesce(v_creator, public.bw_reask_text('someone', v_lang)),
          'title', NEW.title,
          'when', public.bw_series_date(v_day, v_lang),
          'time', CASE WHEN v_lang = 'en' THEN to_char(v_start, 'FMHH12:MI AM') ELSE to_char(v_start, 'HH24:MI') END)),
        jsonb_build_object(
          'server', 'true', 'kind', 'date_changed', 'reask', true, 'requires_rsvp', true,
          'event_id', NEW.id, 'event_title', NEW.title, 'event_type', v_type,
          'event_date', v_day, 'event_time', to_char(v_start, 'HH24:MI'),
          'old_date', coalesce(OLD.event_date, OLD.date), 'old_time', to_char(coalesce(OLD.start_time, OLD."time"), 'HH24:MI'),
          'creator_id', v_actor, 'creator_name', v_creator),
        'high', 'accept', 'decline', NEW.id, 'event', false);
    END LOOP;
    -- Who declined: only told (no question, their answer stays). Not marked
    -- 'server' (that text trigger would rewrite an event_update): written here
    -- in their language already.
    FOREACH u IN ARRAY v_declined LOOP
      v_lang := public.bw_series_lang(u);
      INSERT INTO notifications (user_id, band_id, type, title, body, data, reference_id, reference_type, read)
      VALUES (u, NEW.band_id, 'event_update',
        left(public.bw_reask_text(CASE WHEN v_type = 'rehearsal' THEN 'rehearsal.title' ELSE 'gig.title' END, v_lang,
                                  jsonb_build_object('title', NEW.title)), 250),
        public.bw_reask_text(CASE WHEN v_start IS NULL THEN 'declined.body.day' ELSE 'declined.body' END, v_lang, jsonb_build_object(
          'creator', coalesce(v_creator, public.bw_reask_text('someone', v_lang)),
          'title', NEW.title,
          'when', public.bw_series_date(v_day, v_lang),
          'time', CASE WHEN v_lang = 'en' THEN to_char(v_start, 'FMHH12:MI AM') ELSE to_char(v_start, 'HH24:MI') END)),
        jsonb_build_object(
          'kind', 'date_changed_declined', 'event_id', NEW.id, 'event_title', NEW.title, 'event_type', v_type,
          'event_date', v_day, 'event_time', to_char(v_start, 'HH24:MI'),
          'old_date', coalesce(OLD.event_date, OLD.date), 'old_time', to_char(coalesce(OLD.start_time, OLD."time"), 'HH24:MI')),
        NEW.id, 'event', false);
    END LOOP;
  EXCEPTION WHEN others THEN
    IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
    RAISE WARNING 'bw_trg_event_reask notice: %', SQLERRM;
  END;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_reask() FROM PUBLIC, anon, authenticated;

-- "00": before bw_event_changed_notify (AFTER triggers fire in name order),
-- so its "Gig updated" notice finds the members already asked again.
DROP TRIGGER IF EXISTS bw_event_00_reask ON public.events;
CREATE TRIGGER bw_event_00_reask
  AFTER UPDATE OF event_date, date, start_time, "time" ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_reask();

-- ── One notice, not two ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_notification_reask_quiet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_mark text := btrim(coalesce(current_setting('bw.reask', true), ''));
  v_event text := coalesce(NEW.data ->> 'event_id', '');
BEGIN
  IF v_mark = '' OR v_event = '' OR NEW.user_id IS NULL THEN RETURN NEW; END IF;
  -- Only a date / time notice: one that also says venue, load-in… still goes out.
  IF jsonb_typeof(NEW.data -> 'changes') IS DISTINCT FROM 'array'
     OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(NEW.data -> 'changes') c WHERE c NOT IN ('date', 'time')) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM regexp_split_to_table(v_mark, '\s+') e
              WHERE split_part(e, ':', 1) = v_event
                AND NEW.user_id::text = ANY (string_to_array(split_part(e, ':', 2), ','))) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_notification_reask_quiet() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_notifications_0_reask_quiet ON public.notifications;
CREATE TRIGGER bw_notifications_0_reask_quiet
  BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.type = 'event_update')
  EXECUTE FUNCTION public.bw_trg_notification_reask_quiet();

COMMIT;
