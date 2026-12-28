-- ============================================================================
-- 350: who hasn't answered can be reminded, and what each one said about a possible date isn't lost (2.0)
-- ----------------------------------------------------------------------------
-- A leader's walk through the app, Dec 27.
--
-- 1. Remind. "Going 1 of 5" and no way to ask the other four again: the leader went back to WhatsApp. Now
--      bw_lineup_waiting(kind, id)     admins: who hasn't answered, when each was last reminded (24 hours), and who had
--                                      said they are free before the gig was confirmed (2)
--      bw_remind_unanswered(kind, id)  asks them again: { "sent": [ids], "waiting": [ids reminded less than 24 hours ago] }
--    kind is 'event' (a gig, a rehearsal, a possible gig's date) or 'poll'. Only who hasn't answered, never who asks, and
--    at most once per person per event (or poll) every 24 hours: the row in answer_reminders is taken first, so two
--    leaders tapping together send one. Nothing for what is off, a draft, over, or closed to votes.
--    The notice is the one that already asks ('event_invite', 'date_hold', 'rehearsal_poll'), in the reader's language:
--    every app out there opens the question on a tap, and it goes out as those do (the phone's own silence, the person's
--    push setting). The server has no quiet hours for any notice, so none here.
-- 2. A possible gig confirmed. Who had said "I can't" was "invited" again and nobody looked for a sub; who had said "I'm
--    free" was one of the silent ones. Now, on that save:
--      "I can't"   is their answer on the lineup (declined), so the gig asks for a sub; no "Gig confirmed" for them, and no
--                  "the date is free again" either
--      "I'm free"  is asked to confirm ("The gig is on ... Are you in?", instead of "Gig confirmed"); until they do, the
--                  leader reads that they said they are free
--    One notice each, on every road to confirmed (the gig's page, a yes by phone, the client's yes, the deposit): 294's
--    "Date confirmed, keep it in your calendar", with its card on Home, is not for who said they can't, who is out of the
--    lineup, or who is asked. A possible gig called off, or a draft for a while, and then confirmed: the same.
--    An answer they gave on the lineup after that one stays. Back to a possible gig (Undo): the no's written here go back
--    to "not answered", the question that went out goes, and the date is asked again as before. A new day or time: what
--    they said was for the old one.
-- 3. "Only this date" of a repeating rehearsal, same day, another time or place: the notice said "new date, time". It says
--    what changed; only another name or other notes, nothing (as for a one-off).
-- 4. A gig moves to another day, or starts at another time: the lineup is asked again (258), a sub who had said yes was
--    not: "Confirmed" for a day they never saw. Now they are asked again too, by the notice or the email that already
--    tells them the change: nobody covers until they say yes to the new date, and their page says it is one (new_date), or
--    that the time changed (new_time). Put back within two minutes (Undo): their yes comes back, as the lineup's (298).
--    The same for a gig put back on another day, and for one date of a repeating rehearsal moved. Another place or end: a
--    change to look at, as before.
-- 5. A confirmed gig turned into a possible date again (or a draft), moved to another day, and confirmed again, each in its
--    own save: nobody is asked while it isn't a gig (258), and on confirming it the day didn't change, so every yes, of the
--    lineup and of the subs, went on for a day nobody had seen. Now the day and start the answers were for are kept from
--    when it stops being a gig (event_answers_for): confirmed on another, who had said yes is asked again and who had said
--    no hears the new day, one notice each and no "Gig confirmed" on top; the same day and start, every yes stays. What
--    each one said about the possible date counts (2), and so does a yes given since it moved: an admin's, or a sub's on
--    their page. A sub asked since then hears nothing of the move. Called off meanwhile: 290 asks, from that same day.
--
-- Additive: two tables no app reads, two columns on event_date_holds (server only), one on deputy_requests, fifteen
-- functions, three triggers, and lines in eleven live bodies: bw_trg_events_skip_notice (195, 323), bw_quote_tell_date_confirmed (294),
-- bw_trg_deputy_gig_changed (298), bw_trg_rehearsal_subs_changed (291), bw_deputy_request_view (291), bw_sub_email_gate (292, 342), bw_sub_email_moot (292)
-- and bw_sub_rehearsal_notify (291), so a sub asked again is still somebody our emails reach, bw_trg_event_reask (259),
-- bw_reask_lineup and bw_trg_notification_reask_quiet (258). No row changed, no grant on a table. Old apps: they read "asked", as for any request waiting.
-- Idempotent. Needs 178, 182, 195, 258, 290, 291, 292, 294, 298 and 323. Run 195, 258, 259, 291, 292, 294, 298 or 323 again: run 350 again.
--
-- To take it off (352's copy that takes the place of the first quote calls bw_answers_mark_set: undo 352 first, then 350):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_event_00_a_hold_said ON public.events;
-- DROP TRIGGER IF EXISTS bw_event_00_a_answers_for ON public.events;
-- DROP TRIGGER IF EXISTS bw_notifications_0_said_free ON public.notifications;
-- DO $u$
-- DECLARE
--   f record;
--   r record;
--   v_was text;
--   v_def text;
-- BEGIN
--   IF to_regprocedure('public.bw_352_lines()') IS NOT NULL THEN RAISE EXCEPTION 'undo 350: take 352 off first'; END IF;
--   IF to_regprocedure('public.bw_350_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_350_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_350_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 350: % is not as 350 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_350_lines(), public.bw_trg_event_hold_said(), public.bw_trg_notice_said_free(),
--   public.bw_remind_unanswered(text, uuid), public.bw_lineup_waiting(text, uuid), public.bw_unanswered(text, uuid), public.bw_remind_text(text, text, jsonb),
--   public.bw_remind_day(uuid), public.bw_hold_said_no(uuid, uuid), public.bw_hold_hears_confirmed(uuid, uuid), public.bw_deputy_reask(uuid, date, time),
--   public.bw_trg_event_answers_for(), public.bw_answers_mark(uuid), public.bw_answers_mark_set(uuid, jsonb), public.bw_answer_kept(uuid, uuid),
--   public.bw_deputy_answered_for(jsonb, date, time);
-- ALTER TABLE public.deputy_requests DROP COLUMN IF EXISTS yes_before;
-- DROP TABLE IF EXISTS public.answer_reminders, public.event_answers_for;
-- ALTER TABLE public.event_date_holds DROP COLUMN IF EXISTS said_free, DROP COLUMN IF EXISTS said_busy;
-- COMMIT;
-- @end
-- Check: supabase/checks/350_answers_reminded_and_kept.sql. Test: supabase/tests/answers_reminded_and_kept.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(x, ', ') INTO v_missing FROM unnest(ARRAY[
    'public.bw_date_hold_live(uuid)', 'public.bw_date_hold_people(uuid)', 'public.bw_event_is_quote(text, text, uuid)',
    'public.bw_date_hold_notify(text, uuid, uuid, uuid[], date, time, time, text, text)',
    'public.bw_calendar_next_occurrence(jsonb, date, date)', 'public.bw_sub_email_today(uuid)', 'public.bw_trg_events_skip_notice()',
    'public.bw_quote_tell_date_confirmed(uuid, uuid)', 'public.bw_band_time_zone(uuid)', 'public.bw_trg_deputy_gig_changed()',
    'public.bw_trg_rehearsal_subs_changed()', 'public.bw_deputy_request_view(text)', 'public.bw_reask_skips(uuid, text, text, uuid)',
    'public.bw_reask_text(text, text, jsonb)', 'public.bw_series_lang(uuid)', 'public.bw_series_date(date, text)',
    'public.bw_event_over(uuid, date, time, time)', 'public.bw_b8_time(time, text)', 'public.bw_poll_vote_deadline(uuid)',
    'public.bw_sub_email_gate(uuid, text, text, date, timestamptz, jsonb, jsonb)', 'public.bw_sub_email_moot(sub_email_outbox)',
    'public.bw_sub_rehearsal_notify(uuid, text, text[], jsonb)', 'public.bw_event_when_where(events)', 'public.bw_event_status_cancelled(text)',
    'public.bw_trg_event_reask()', 'public.bw_trg_notification_reask_quiet()']) x
   WHERE to_regprocedure(x) IS NULL;
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '350 needs 178, 182, 195, 216, 258, 290, 291, 292, 294 and 298: % is missing', v_missing;
  END IF;
END
$guard$;

-- ── 1. Remind ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.answer_reminders (
  kind text NOT NULL CHECK (kind IN ('event', 'poll')),
  ref_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, ref_id, user_id)
);
CREATE INDEX IF NOT EXISTS answer_reminders_user_id_idx ON public.answer_reminders (user_id);
ALTER TABLE public.answer_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.answer_reminders FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.answer_reminders IS 'The last time each person was reminded to answer an event or a poll (350). Server only.';

ALTER TABLE public.event_date_holds ADD COLUMN IF NOT EXISTS said_free uuid[] NOT NULL DEFAULT '{}'::uuid[];
ALTER TABLE public.event_date_holds ADD COLUMN IF NOT EXISTS said_busy uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE OR REPLACE FUNCTION public.bw_remind_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "ask.title": "Waiting for your answer: {title}",
    "ask.body": "{creator} needs to know if you’re in: {when}.",
    "vote.title": "Waiting for your vote: “{title}”",
    "vote.body": "{creator} is choosing the rehearsal date. Which days work for you?",
    "free.title": "The gig is on: {title}",
    "free.body": "You said you’re free: {when}. Are you in?"
  },
  "it": {
    "ask.title": "Manca la tua risposta: {title}",
    "ask.body": "{creator} deve sapere se ci sei: {when}.",
    "vote.title": "Manca il tuo voto: “{title}”",
    "vote.body": "{creator} sta scegliendo la data della prova. Quali giorni ti vanno bene?",
    "free.title": "Il gig è confermato: {title}",
    "free.body": "Avevi detto che la data ti andava bene: {when}. Ci sei?"
  },
  "es": {
    "ask.title": "Falta tu respuesta: {title}",
    "ask.body": "{creator} necesita saber si puedes: {when}.",
    "vote.title": "Falta tu voto: “{title}”",
    "vote.body": "{creator} está eligiendo la fecha del ensayo. ¿Qué días te van bien?",
    "free.title": "El concierto está confirmado: {title}",
    "free.body": "Dijiste que la fecha te iba bien: {when}. ¿Puedes?"
  },
  "fr": {
    "ask.title": "Ta réponse est attendue : {title}",
    "ask.body": "{creator} a besoin de savoir si tu viens : {when}.",
    "vote.title": "Ton vote est attendu : « {title} »",
    "vote.body": "{creator} choisit la date de la répétition. Quels jours te conviennent ?",
    "free.title": "Le concert est confirmé : {title}",
    "free.body": "Tu avais dit que la date te convenait : {when}. Tu viens ?"
  },
  "de": {
    "ask.title": "Deine Antwort fehlt: {title}",
    "ask.body": "{creator} muss wissen, ob du dabei bist: {when}.",
    "vote.title": "Deine Stimme fehlt: „{title}“",
    "vote.body": "{creator} sucht den Probentermin aus. An welchen Tagen kannst du?",
    "free.title": "Der Gig steht: {title}",
    "free.body": "Du hattest gesagt, dass der Termin passt: {when}. Bist du dabei?"
  },
  "pt": {
    "ask.title": "Falta sua resposta: {title}",
    "ask.body": "{creator} precisa saber se você vai: {when}.",
    "vote.title": "Falta seu voto: “{title}”",
    "vote.body": "{creator} está escolhendo a data do ensaio. Quais dias funcionam para você?",
    "free.title": "O show está confirmado: {title}",
    "free.body": "Você disse que a data dava certo: {when}. Você vai?"
  }
}$j$;
  v text := coalesce(d -> coalesce(p_lang, 'en') ->> p_key, d -> 'en' ->> p_key, p_key);
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(coalesce(p_args, '{}'::jsonb)) LOOP
    -- The title last: braces in a gig's own name stay as they are.
    CONTINUE WHEN k = 'title';
    v := replace(v, '{' || k || '}', coalesce(p_args ->> k, ''));
  END LOOP;
  RETURN replace(v, '{title}', coalesce(p_args ->> 'title', ''));
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_remind_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- The day a reminder is about: the event's own, or a repeating rehearsal's next night. Never one already over, by the
-- band's clock: tonight counts until it ends (with no end written, until midnight). Null: nothing left to ask.
CREATE OR REPLACE FUNCTION public.bw_remind_day(p_event uuid)
RETURNS date
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  e record;
  v_now timestamp;
  v_day date;
BEGIN
  SELECT ev.band_id, coalesce(ev.event_date, ev.date) AS day, coalesce(ev.start_time, ev."time") AS start, ev.end_time,
         coalesce(ev.is_recurring, false) AND jsonb_typeof(ev.recurrence_rule) = 'object' AS repeats, ev.recurrence_rule AS rule
    INTO e FROM events ev WHERE ev.id = p_event;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_now := now() AT TIME ZONE public.bw_band_time_zone(e.band_id);
  -- From yesterday: a night that ends after midnight is still on.
  v_day := CASE WHEN e.repeats THEN public.bw_calendar_next_occurrence(e.rule, e.day, v_now::date - 1) ELSE e.day END;
  FOR i IN 1..3 LOOP
    IF v_day IS NULL OR v_now < (CASE WHEN e.end_time IS NULL THEN (v_day + 1)::timestamp
                                      WHEN e.start IS NOT NULL AND e.end_time < e.start THEN (v_day + 1) + e.end_time
                                      ELSE v_day + e.end_time END) THEN RETURN v_day; END IF;
    IF NOT e.repeats THEN RETURN NULL; END IF;
    v_day := public.bw_calendar_next_occurrence(e.rule, e.day, v_day + 1);
  END LOOP;
  RETURN v_day;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_remind_day(uuid) FROM PUBLIC, anon, authenticated;

-- Who hasn't answered, among who is asked. Nobody for what is off, a draft, over or closed.
CREATE OR REPLACE FUNCTION public.bw_unanswered(p_kind text, p_id uuid)
RETURNS uuid[]
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  e record;
  v_out uuid[];
BEGIN
  IF p_kind = 'poll' THEN
    SELECT array_agg(bm.user_id) INTO v_out
      FROM rehearsal_polls p
      JOIN band_members bm ON bm.band_id = p.band_id AND coalesce(bm.is_active, true)
     WHERE p.id = p_id AND p.status = 'polling'
       AND coalesce(now() <= public.bw_poll_vote_deadline(p.id), true)
       AND EXISTS (SELECT 1 FROM rehearsal_poll_options o WHERE o.poll_id = p.id AND o.proposed_date >= public.bw_sub_email_today(p.band_id))
       AND (cardinality(p.invited_user_ids) = 0 OR bm.user_id = ANY (p.invited_user_ids))
       AND NOT EXISTS (SELECT 1 FROM rehearsal_poll_votes v WHERE v.poll_id = p.id AND v.user_id = bm.user_id)
       AND NOT EXISTS (SELECT 1 FROM rehearsal_poll_unavailable x WHERE x.poll_id = p.id AND x.user_id = bm.user_id);
    RETURN coalesce(v_out, '{}'::uuid[]);
  END IF;

  SELECT ev.band_id, ev.status::text AS status, ev.event_type::text AS event_type, ev.quote_id
    INTO e FROM events ev WHERE ev.id = p_id;
  IF NOT FOUND OR e.band_id IS NULL OR lower(btrim(coalesce(e.status, ''))) IN ('draft', 'cancelled', 'canceled', 'completed') THEN RETURN '{}'::uuid[]; END IF;
  IF public.bw_event_is_quote(e.status, e.event_type, e.quote_id) THEN
    -- A possible gig: the date is what is asked (178), of every member, once the band was told.
    IF NOT public.bw_date_hold_live(p_id) OR NOT EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = p_id AND h.released_at IS NULL) THEN RETURN '{}'::uuid[]; END IF;
    SELECT array_agg(u) INTO v_out FROM unnest(public.bw_date_hold_people(e.band_id)) u
     WHERE NOT EXISTS (SELECT 1 FROM event_hold_answers a WHERE a.event_id = p_id AND a.user_id = u);
    RETURN coalesce(v_out, '{}'::uuid[]);
  END IF;
  IF public.bw_remind_day(p_id) IS NULL THEN RETURN '{}'::uuid[]; END IF;
  SELECT array_agg(em.user_id) INTO v_out
    FROM event_members em
   WHERE em.event_id = p_id
     AND lower(btrim(coalesce(em.status::text, 'pending'))) IN ('pending', 'invited', '')
     AND public.bw_is_band_member(e.band_id, em.user_id);
  RETURN coalesce(v_out, '{}'::uuid[]);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_unanswered(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_lineup_waiting(p_kind text, p_id uuid)
RETURNS TABLE (user_id uuid, name text, reminded_at timestamptz, said_free boolean)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_band uuid := CASE WHEN p_kind = 'poll' THEN (SELECT p.band_id FROM rehearsal_polls p WHERE p.id = p_id)
                      WHEN p_kind = 'event' THEN (SELECT ev.band_id FROM events ev WHERE ev.id = p_id) END;
BEGIN
  IF auth.uid() IS NULL OR v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Only band admins see who hasn''t answered' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT u, coalesce(btrim(p.full_name), ''), r.sent_at,
           p_kind = 'event' AND EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = p_id AND u = ANY (h.said_free))
      FROM unnest(public.bw_unanswered(p_kind, p_id)) u
      LEFT JOIN profiles p ON p.id = u
      LEFT JOIN answer_reminders r ON r.kind = p_kind AND r.ref_id = p_id AND r.user_id = u AND r.sent_at > now() - interval '24 hours'
     WHERE u <> auth.uid()
     ORDER BY 2, 1;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_lineup_waiting(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_lineup_waiting(text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_remind_unanswered(p_kind text, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_uid uuid := auth.uid();
  v_band uuid;
  v_title text;
  v_all uuid[];
  v_send uuid[];
  v_name text;
  v_lang text;
  v_type text;
  v_quote boolean;
  v_day date;
  v_start time;
  e events%ROWTYPE;
  u uuid;
BEGIN
  IF p_kind = 'poll' THEN SELECT p.band_id, p.title INTO v_band, v_title FROM rehearsal_polls p WHERE p.id = p_id;
  ELSIF p_kind = 'event' THEN
    SELECT * INTO e FROM events ev WHERE ev.id = p_id;
    v_band := e.band_id;
    v_title := e.title;
  END IF;
  IF v_uid IS NULL OR v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Only band admins can remind the band' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_all FROM unnest(public.bw_unanswered(p_kind, p_id)) x WHERE x <> v_uid;
  -- Taken first: a second tap, another leader's too, finds the row and leaves that person alone for 24 hours.
  WITH took AS (
    INSERT INTO answer_reminders AS r (kind, ref_id, user_id, sent_at)
    SELECT p_kind, p_id, x, now() FROM (SELECT DISTINCT y AS x FROM unnest(v_all) y ORDER BY 1) s
    ON CONFLICT (kind, ref_id, user_id) DO UPDATE SET sent_at = now() WHERE r.sent_at <= now() - interval '24 hours'
    RETURNING r.user_id)
  SELECT coalesce(array_agg(took.user_id), '{}'::uuid[]) INTO v_send FROM took;

  IF cardinality(v_send) > 0 THEN
    SELECT nullif(btrim(p.full_name), '') INTO v_name FROM profiles p WHERE p.id = v_uid;
    IF p_kind = 'event' THEN
      v_quote := public.bw_event_is_quote(e.status::text, e.event_type::text, e.quote_id);
      v_day := coalesce(CASE WHEN NOT v_quote THEN public.bw_remind_day(p_id) END, e.event_date, e.date);
      v_start := coalesce(e.start_time, e."time");
    END IF;
    IF v_quote THEN
      -- Members never read a possible gig's name (178): the same card as the first time.
      PERFORM public.bw_date_hold_notify('hold', p_id, v_band, v_send, v_day, v_start, e.end_time,
        coalesce(nullif(btrim(e.venue_name), ''), e.venue), e.venue_city);
    ELSE
      v_type := CASE WHEN lower(coalesce(e.event_type::text, '')) = 'rehearsal' THEN 'rehearsal' ELSE 'gig' END;
      FOREACH u IN ARRAY v_send LOOP
        v_lang := public.bw_series_lang(u);
        IF p_kind = 'poll' THEN
          INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, reference_id, reference_type, read)
          VALUES (u, v_band, 'rehearsal_poll',
            left(public.bw_remind_text('vote.title', v_lang, jsonb_build_object('title', v_title)), 250),
            public.bw_remind_text('vote.body', v_lang, jsonb_build_object('creator', coalesce(v_name, public.bw_reask_text('someone', v_lang)))),
            jsonb_build_object('server', 'true', 'kind', 'remind', 'poll_id', p_id, 'poll_title', v_title, 'band_id', v_band, 'type', 'rehearsal_poll'),
            'high', p_id, 'rehearsal_poll', false);
        ELSE
          INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, primary_action, secondary_action, reference_id, reference_type, read)
          VALUES (u, v_band, 'event_invite',
            left(public.bw_remind_text('ask.title', v_lang, jsonb_build_object('title', v_title)), 250),
            public.bw_remind_text('ask.body', v_lang, jsonb_build_object(
              'creator', coalesce(v_name, public.bw_reask_text('someone', v_lang)),
              'when', concat_ws(' · ', public.bw_series_date(v_day, v_lang), public.bw_b8_time(v_start, v_lang)))),
            jsonb_build_object('server', 'true', 'kind', 'remind', 'requires_rsvp', true, 'event_id', p_id, 'event_title', v_title, 'event_type', v_type,
              'event_date', v_day, 'event_time', to_char(v_start, 'HH24:MI'), 'creator_id', v_uid, 'creator_name', v_name),
            'high', 'accept', 'decline', p_id, 'event', false);
        END IF;
      END LOOP;
    END IF;
  END IF;
  RETURN jsonb_build_object('sent', to_jsonb(v_send),
    'waiting', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM unnest(v_all) x WHERE x <> ALL (v_send)));
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_remind_unanswered(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_remind_unanswered(text, uuid) TO authenticated;

-- ── 2. A possible gig confirmed: what each one said ─────────────────────────
-- "I can't", and nothing on the lineup that says otherwise.
CREATE OR REPLACE FUNCTION public.bw_hold_said_no(p_event uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT EXISTS (SELECT 1 FROM event_hold_answers a WHERE a.event_id = p_event AND a.user_id = p_user AND a.answer = 'busy')
     AND NOT EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = p_event AND em.user_id = p_user
                      AND lower(btrim(coalesce(em.status::text, 'invited'))) NOT IN ('declined', 'dropped_out', 'removed'));
$f$;
REVOKE ALL ON FUNCTION public.bw_hold_said_no(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- "Date confirmed: keep it in your calendar" (294) is for who has nothing to answer: not who can't, not who is out of the
-- lineup, not who is asked about the gig.
CREATE OR REPLACE FUNCTION public.bw_hold_hears_confirmed(p_event uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT NOT public.bw_hold_said_no(p_event, p_user)
     AND NOT EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = p_event AND em.user_id = p_user
                      AND lower(btrim(coalesce(em.status::text, ''))) IN ('declined', 'dropped_out', 'removed'))
     AND NOT EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = p_event AND p_user = ANY (h.said_free))
     -- Asked, whether the row above was cleared since (another day), or in this same save.
     AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = p_user AND n.type = 'event_invite' AND n.data ->> 'event_id' = p_event::text
                      AND (n.data ->> 'kind' = 'said_free' OR n.created_at = now()));
$f$;
REVOKE ALL ON FUNCTION public.bw_hold_hears_confirmed(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_event_hold_said()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_was boolean := public.bw_event_is_quote(OLD.status::text, OLD.event_type::text, OLD.quote_id);
  v_is boolean := public.bw_event_is_quote(NEW.status::text, NEW.event_type::text, NEW.quote_id);
  v_on boolean := lower(coalesce(NEW.status::text, '')) IN ('confirmed', 'completed');
  v_moved boolean := coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date)
                  OR coalesce(NEW.start_time, NEW."time") IS DISTINCT FROM coalesce(OLD.start_time, OLD."time");
  v_busy uuid[];
  v_free uuid[];
BEGIN
  IF NEW.band_id IS NULL OR NOT EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = NEW.id) THEN RETURN NULL; END IF;
  -- The hold's lock (178): an answer lands before this or is refused after.
  PERFORM pg_advisory_xact_lock(178, hashtext(NEW.id::text));
  IF v_moved THEN
    -- What they said was for the old day, or time: 178 clears a possible gig's, this also one called off or confirmed.
    DELETE FROM event_hold_answers WHERE event_id = NEW.id;
    UPDATE event_date_holds SET said_free = '{}'::uuid[] WHERE event_id = NEW.id AND cardinality(said_free) > 0;
  END IF;
  -- A possible gig until now, or one called off (or a draft for a while) before it was ever confirmed.
  IF v_on AND NOT v_is AND lower(coalesce(OLD.status::text, '')) NOT IN ('confirmed', 'completed')
     AND (v_was OR EXISTS (SELECT 1 FROM event_date_holds h WHERE h.event_id = NEW.id AND h.released_at IS NOT NULL AND h.release_reason IS DISTINCT FROM 'confirmed')) THEN
    WITH no AS (
      UPDATE event_members em SET status = 'declined', responded_at = a.answered_at
        FROM event_hold_answers a
       WHERE em.event_id = NEW.id AND a.event_id = NEW.id AND a.user_id = em.user_id AND a.answer = 'busy'
         AND lower(btrim(coalesce(em.status::text, 'pending'))) NOT IN ('declined', 'dropped_out', 'removed')
         AND (lower(btrim(coalesce(em.status::text, 'pending'))) IN ('pending', 'invited', '') OR a.answered_at > coalesce(em.responded_at, '-infinity'))
         AND public.bw_is_band_member(NEW.band_id, em.user_id)
      RETURNING em.user_id)
    SELECT coalesce(array_agg(no.user_id), '{}'::uuid[]) INTO v_busy FROM no;
    -- A no on the lineup, and then "I'm free" for this date: asked, not left out.
    UPDATE event_members em SET status = 'pending', responded_at = NULL
      FROM event_hold_answers a
     WHERE em.event_id = NEW.id AND a.event_id = NEW.id AND a.user_id = em.user_id AND a.answer = 'free'
       AND lower(btrim(em.status::text)) = 'declined' AND a.answered_at > coalesce(em.responded_at, '-infinity')
       AND public.bw_is_band_member(NEW.band_id, em.user_id);
    SELECT coalesce(array_agg(em.user_id), '{}'::uuid[]) INTO v_free
      FROM event_members em JOIN event_hold_answers a ON a.event_id = em.event_id AND a.user_id = em.user_id AND a.answer = 'free'
     WHERE em.event_id = NEW.id AND lower(btrim(coalesce(em.status::text, 'pending'))) IN ('pending', 'invited', '')
       AND public.bw_is_band_member(NEW.band_id, em.user_id);
    UPDATE event_date_holds SET said_free = v_free, said_busy = v_busy WHERE event_id = NEW.id;
  ELSIF v_is AND NOT v_was AND lower(coalesce(NEW.status::text, '')) NOT IN ('cancelled', 'canceled', 'draft') THEN
    -- Back to a possible gig. Called off is not that: the no stays.
    UPDATE event_members em SET status = 'pending', responded_at = NULL
      FROM event_date_holds h, event_hold_answers a
     WHERE h.event_id = NEW.id AND em.event_id = NEW.id AND em.user_id = ANY (h.said_busy)
       AND a.event_id = NEW.id AND a.user_id = em.user_id AND em.responded_at IS NOT DISTINCT FROM a.answered_at
       AND lower(btrim(coalesce(em.status::text, ''))) = 'declined';
    UPDATE event_date_holds SET said_free = '{}'::uuid[], said_busy = '{}'::uuid[]
     WHERE event_id = NEW.id AND (cardinality(said_free) > 0 OR cardinality(said_busy) > 0);
    -- "The gig is on, are you in?" is no longer so.
    DELETE FROM notifications n WHERE n.reference_id = NEW.id AND n.type = 'event_invite' AND n.data ->> 'kind' = 'said_free';
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  -- Never in the way of the confirmation itself.
  RAISE WARNING 'bw_trg_event_hold_said: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_hold_said() FROM PUBLIC, anon, authenticated;
-- "00_a": before bw_event_00_back_on (290), which asks who hasn't answered, and bw_event_changed_notify, which tells the
-- lineup and lets the date go (AFTER triggers go by name).
DROP TRIGGER IF EXISTS bw_event_00_a_hold_said ON public.events;
CREATE TRIGGER bw_event_00_a_hold_said
  AFTER UPDATE OF status, event_type, quote_id, event_date, date, start_time, "time" ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_hold_said();

-- "Gig confirmed" to who said they are free asks them; who said they can't hears neither that nor "your date is free again".
CREATE OR REPLACE FUNCTION public.bw_trg_notice_said_free()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_free uuid[];
  v_lang text;
  e record;
BEGIN
  SELECT ev.title, lower(coalesce(ev.status::text, '')) AS status, coalesce(ev.event_date, ev.date) AS day, coalesce(ev.start_time, ev."time") AS start
    INTO e FROM events ev WHERE ev.id = NEW.reference_id;
  IF e.status IN ('confirmed', 'completed') AND public.bw_hold_said_no(NEW.reference_id, NEW.user_id) THEN RETURN NULL; END IF;
  -- Confirmed on another day than the one they had answered for (5): that notice, in this same save, says both.
  IF NEW.type = 'event_confirmed' AND EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = NEW.user_id AND n.reference_id = NEW.reference_id AND n.created_at = now()
                                               AND n.data ->> 'kind' IN ('date_changed', 'date_changed_declined')) THEN RETURN NULL; END IF;
  IF NEW.type IN ('date_hold_released', 'event_update') THEN RETURN NEW; END IF;
  SELECT h.said_free INTO v_free FROM event_date_holds h WHERE h.event_id = NEW.reference_id;
  IF NOT NEW.user_id = ANY (coalesce(v_free, '{}'::uuid[])) THEN RETURN NEW; END IF;
  v_lang := public.bw_series_lang(NEW.user_id);
  NEW.title := left(public.bw_remind_text('free.title', v_lang, jsonb_build_object('title', e.title)), 250);
  NEW.body := public.bw_remind_text('free.body', v_lang, jsonb_build_object('when', concat_ws(' · ', public.bw_series_date(e.day, v_lang), public.bw_b8_time(e.start, v_lang))));
  NEW.data := (NEW.data - 'gig_confirmed') || jsonb_build_object('kind', 'said_free', 'requires_rsvp', true, 'event_title', e.title,
    'event_type', 'gig', 'event_date', e.day, 'event_time', to_char(e.start, 'HH24:MI'));
  NEW.type := 'event_invite';
  NEW.priority := 'high';
  NEW.primary_action := 'accept';
  NEW.secondary_action := 'decline';
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never lose a notice over its words.
  RAISE WARNING 'bw_trg_notice_said_free: %', SQLERRM;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_notice_said_free() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_notifications_0_said_free ON public.notifications;
CREATE TRIGGER bw_notifications_0_said_free BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.reference_id IS NOT NULL
        AND ((NEW.data ->> 'server' = 'true' AND (NEW.type = 'date_hold_released' OR (NEW.type = 'event_confirmed' AND NEW.data ->> 'gig_confirmed' = 'true')))
             -- "You had said you can't: does the new day work?" (258) is not for who can't on this one either.
             OR (NEW.type = 'event_update' AND NEW.data ->> 'kind' = 'date_changed_declined')))
  EXECUTE FUNCTION public.bw_trg_notice_said_free();

-- ── 4. A gig that moves asks its subs again ─────────────────────────────────
-- What a sub had said, and for which day and start: given back if the move is undone at once.
ALTER TABLE public.deputy_requests ADD COLUMN IF NOT EXISTS yes_before jsonb;

-- Is this answer (its bw_deputy_event_snapshot) for this day and start?
CREATE OR REPLACE FUNCTION public.bw_deputy_answered_for(p_snapshot jsonb, p_day date, p_start time)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $f$
  SELECT p_snapshot IS NOT NULL AND (p_snapshot ->> 'date')::date IS NOT DISTINCT FROM p_day AND (p_snapshot ->> 'start')::time IS NOT DISTINCT FROM p_start;
$f$;
REVOKE ALL ON FUNCTION public.bw_deputy_answered_for(jsonb, date, time) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_deputy_reask(p_event uuid, p_day_was date, p_start_was time)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  e record;
  v_today date;
  v_flag text := coalesce(current_setting('bw.deputy_reply', true), '');
BEGIN
  SELECT ev.band_id, ev.status::text AS status, ev.event_type::text AS event_type, ev.quote_id, coalesce(ev.is_recurring, false) AS repeats, ev.recurrence_rule AS rule,
         coalesce(ev.event_date, ev.date) AS day, coalesce(ev.start_time, ev."time") AS start
    INTO e FROM events ev WHERE ev.id = p_event;
  IF NOT FOUND OR (e.day IS NOT DISTINCT FROM p_day_was AND e.start IS NOT DISTINCT FROM p_start_was)
     OR public.bw_reask_skips(e.band_id, e.status, e.event_type, e.quote_id) THEN RETURN; END IF;
  -- As 258 for the lineup: not once it is over.
  v_today := (now() AT TIME ZONE public.bw_band_time_zone(e.band_id))::date;
  IF e.repeats AND jsonb_typeof(e.rule) = 'object' THEN
    IF public.bw_calendar_next_occurrence(e.rule, e.day, v_today) IS NULL THEN RETURN; END IF;
  ELSIF e.day < v_today THEN
    RETURN;
  END IF;
  -- 292's guard: an answer is written by its sub, or carried by the server ('move').
  PERFORM set_config('bw.deputy_reply', 'move', true);
  UPDATE deputy_requests r
     SET status = r.yes_before ->> 'status', new_date = false, yes_before = NULL, reply_note = r.yes_before ->> 'note',
         answer_snapshot = nullif(r.yes_before -> 'snapshot', 'null'::jsonb), responded_at = (r.yes_before ->> 'at')::timestamptz
   WHERE r.event_id = p_event AND r.status = 'pending' AND r.new_date AND r.responded_at IS NULL
     AND r.updated_at > now() - interval '2 minutes'
     AND (r.yes_before ->> 'day')::date IS NOT DISTINCT FROM e.day AND (r.yes_before ->> 'start')::time IS NOT DISTINCT FROM e.start;
  -- A yes to this very day and start stays: given back just now, or said on their page while it was a draft (5).
  UPDATE deputy_requests r
     SET status = 'pending', new_date = true, reply_note = NULL, answer_snapshot = NULL, responded_at = NULL, updated_at = now(),
         yes_before = jsonb_build_object('status', r.status, 'note', r.reply_note, 'snapshot', r.answer_snapshot, 'at', r.responded_at,
                                         'day', p_day_was, 'start', p_start_was)
   WHERE r.event_id = p_event AND r.deputy_id IS NOT NULL AND r.status IN ('available', 'maybe') AND NOT public.bw_answer_kept(p_event, r.id)
     AND NOT public.bw_deputy_answered_for(r.answer_snapshot, e.day, e.start);
  PERFORM set_config('bw.deputy_reply', v_flag, true);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_deputy_reask(uuid, date, time) FROM PUBLIC, anon, authenticated;

-- ── 5. Confirmed again, on another day ──────────────────────────────────────
-- A gig that is a possible date again, or a draft: the day and start the answers given until then were for, and when it
-- moved last. Called off instead: 290 keeps them (event_off_dates).
CREATE TABLE IF NOT EXISTS public.event_answers_for (
  event_id uuid PRIMARY KEY REFERENCES public.events(id) ON DELETE CASCADE,
  day date,
  start time,
  moved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.event_answers_for ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_answers_for FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.event_answers_for IS 'The day and start the answers of a gig that is not one for now were given for (350). Server only.';

-- Within one save: {"<event>": {"was": {"day", "start"}, "kept": [ids], "day", "start"}}. "was": what the answers were for.
-- "kept": the members and the requests whose answer is already for the event's day and start; "subs": the requests among them
-- that still hear what else that save changes.
CREATE OR REPLACE FUNCTION public.bw_answers_mark(p_event uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $f$
  SELECT nullif(current_setting('bw.answers_for', true), '')::jsonb -> p_event::text;
$f$;
REVOKE ALL ON FUNCTION public.bw_answers_mark(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_answers_mark_set(p_event uuid, p_mark jsonb)
RETURNS void
LANGUAGE sql
SET search_path TO 'public'
AS $f$
  SELECT set_config('bw.answers_for', ((coalesce(nullif(current_setting('bw.answers_for', true), ''), '{}')::jsonb - p_event::text)
                                       || CASE WHEN p_mark IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(p_event::text, p_mark) END)::text, true);
$f$;
REVOKE ALL ON FUNCTION public.bw_answers_mark_set(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_answer_kept(p_event uuid, p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT EXISTS (SELECT 1 FROM public.bw_answers_mark(p_event) m, events e
                  WHERE m -> 'kept' ? p_id::text AND e.id = p_event
                    AND (m ->> 'day')::date IS NOT DISTINCT FROM coalesce(e.event_date, e.date)
                    AND (m ->> 'start')::time IS NOT DISTINCT FROM coalesce(e.start_time, e."time"));
$f$;
REVOKE ALL ON FUNCTION public.bw_answer_kept(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_event_answers_for()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_was boolean := public.bw_reask_skips(OLD.band_id, OLD.status::text, OLD.event_type::text, OLD.quote_id);
  v_is boolean := public.bw_reask_skips(NEW.band_id, NEW.status::text, NEW.event_type::text, NEW.quote_id);
  v_old_day date := coalesce(OLD.event_date, OLD.date);
  v_old_start time := coalesce(OLD.start_time, OLD."time");
  v_day date := coalesce(NEW.event_date, NEW.date);
  v_start time := coalesce(NEW.start_time, NEW."time");
  v_moved boolean := v_day IS DISTINCT FROM v_old_day OR v_start IS DISTINCT FROM v_old_start;
  v_today date;
  v_when date := v_day;
  v_mark jsonb := public.bw_answers_mark(NEW.id);
  v_kept jsonb := '[]'::jsonb;
  v_subs jsonb;
  r record;
BEGIN
  IF v_is THEN
    IF NOT v_was AND NOT public.bw_event_status_cancelled(NEW.status::text) THEN
      INSERT INTO event_answers_for (event_id, day, start) VALUES (NEW.id, v_old_day, v_old_start) ON CONFLICT (event_id) DO NOTHING;
    ELSIF v_moved THEN
      UPDATE event_answers_for SET moved_at = clock_timestamp() WHERE event_id = NEW.id;
    END IF;
    IF public.bw_event_status_cancelled(NEW.status::text) THEN
      -- Called off now: 290 asks if it is back on.
      DELETE FROM event_answers_for WHERE event_id = NEW.id RETURNING day, start INTO r;
      IF FOUND THEN
        INSERT INTO event_off_dates (event_id, was)
        VALUES (NEW.id, public.bw_event_when_where(OLD) || jsonb_build_object('day', r.day, 'start', to_char(r.start, 'HH24:MI'), 'rule', OLD.recurrence_rule))
        ON CONFLICT (event_id) DO NOTHING;
      END IF;
    END IF;
    RETURN NULL;
  END IF;
  IF NOT v_was THEN RETURN NULL; END IF;

  -- A gig again.
  IF v_mark ? 'was' THEN PERFORM public.bw_answers_mark_set(NEW.id, NULL); END IF; -- an earlier save of this transaction
  DELETE FROM event_answers_for WHERE event_id = NEW.id RETURNING day, start, moved_at INTO r;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- An admin sees a possible gig, and may have said yes since it moved: to this very day.
  IF NOT v_moved THEN
    SELECT coalesce(jsonb_agg(em.user_id), '[]'::jsonb) INTO v_kept FROM event_members em WHERE em.event_id = NEW.id AND em.responded_at > r.moved_at;
  END IF;
  -- Those who confirms it knows of (352, bw_quote_replace).
  SELECT v_kept || coalesce(jsonb_agg(k), '[]'::jsonb) INTO v_kept
    FROM jsonb_array_elements_text(coalesce(v_mark -> 'kept', '[]'::jsonb)) k WHERE NOT v_mark ? 'was' AND public.bw_answer_kept(NEW.id, k::uuid);
  -- A draft's sub reads it on their page: a yes to this very day and start, or anything asked or answered since it moved.
  SELECT coalesce(jsonb_agg(q.id), '[]'::jsonb) INTO v_subs FROM deputy_requests q
   WHERE q.event_id = NEW.id AND NOT v_kept ? q.id::text
     AND ((q.status IN ('available', 'maybe') AND public.bw_deputy_answered_for(q.answer_snapshot, v_day, v_start))
          OR (NOT v_moved AND q.status IN ('pending', 'available', 'maybe') AND greatest(q.created_at, q.responded_at) > r.moved_at));
  -- 258 and the subs' notice (298) go from the day the answers were for, not from the one of a moment ago.
  PERFORM public.bw_answers_mark_set(NEW.id, jsonb_build_object('was', jsonb_build_object('day', r.day, 'start', r.start), 'kept', v_kept || v_subs, 'subs', v_subs,
                                                                'day', v_day, 'start', v_start));
  -- The same day and start: every yes stays.
  IF r.day IS NOT DISTINCT FROM v_day AND r.start IS NOT DISTINCT FROM v_start THEN RETURN NULL; END IF;
  -- As 258: not once it is over, nor for a whole residency.
  v_today := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;
  IF coalesce(NEW.is_recurring, false) AND jsonb_typeof(NEW.recurrence_rule) = 'object' THEN
    v_when := public.bw_calendar_next_occurrence(NEW.recurrence_rule, v_day, v_today);
    IF v_when IS NULL THEN RETURN NULL; END IF;
  ELSIF v_day < v_today THEN
    RETURN NULL;
  END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (SELECT 1 FROM gig_series_bulk_marks m WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN RETURN NULL; END IF;
  -- Who spoke about this possible date: bw_trg_event_hold_said, next, asks the free and takes the busy out.
  IF NOT v_moved THEN
    UPDATE event_members em SET status = 'pending', responded_at = NULL
      FROM event_hold_answers a
     WHERE em.event_id = NEW.id AND a.event_id = NEW.id AND a.user_id = em.user_id AND em.user_id IS DISTINCT FROM auth.uid()
       AND NOT public.bw_answer_kept(NEW.id, em.user_id) AND public.bw_is_band_member(NEW.band_id, em.user_id)
       AND (lower(btrim(coalesce(em.status::text, ''))) IN ('confirmed', 'accepted', 'available', 'maybe', 'tentative')
            OR (a.answer = 'free' AND lower(btrim(coalesce(em.status::text, ''))) = 'declined' AND a.answered_at > coalesce(em.responded_at, '-infinity')));
  END IF;
  PERFORM public.bw_reask_lineup(NEW.id, NEW.band_id, NEW.title, NEW.event_type::text, v_when, v_start, r.day, r.start);
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_answers_for() FROM PUBLIC, anon, authenticated;
-- "00_a_answers": before bw_event_00_a_hold_said (2), and before 290's and 258's.
DROP TRIGGER IF EXISTS bw_event_00_a_answers_for ON public.events;
CREATE TRIGGER bw_event_00_a_answers_for
  AFTER UPDATE OF status, event_type, quote_id, event_date, date, start_time, "time" ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_answers_for();

-- ── 3. "Only this date", the same day; "Date confirmed" (2); the subs (4); the day they said yes to (5) ───
-- What changes in the live functions. Kept, so the undo and the check read the same lines.
CREATE OR REPLACE FUNCTION public.bw_350_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    ('public.bw_trg_events_skip_notice()', $a$v_changes := ARRAY['date'];$a$, $b$v_changes := CASE WHEN v_new_ev.event_date IS DISTINCT FROM v_day THEN ARRAY['date'] ELSE '{}'::text[] END; -- 350$b$),
    ('public.bw_trg_events_skip_notice()', $a$        v_changes := v_changes || 'venue'::text;
      END IF;
$a$, $b$        v_changes := v_changes || 'venue'::text;
      END IF;
      CONTINUE WHEN cardinality(v_changes) = 0; -- 350: another name or other notes
$b$),
    ('public.bw_quote_tell_date_confirmed(uuid, uuid)', $a$   WHERE (p_actor IS NULL OR u <> p_actor)
$a$, $b$   WHERE (p_actor IS NULL OR u <> p_actor)
     AND public.bw_hold_hears_confirmed(v_gig, u) -- 350
$b$),
    ('public.bw_trg_deputy_gig_changed()', $a$  -- With an account: who said yes or maybe (as 086), and now who hasn't
$a$, $b$  -- 350: another day or start: their yes was for the old one. The notice below asks.
  PERFORM public.bw_deputy_reask(NEW.id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD.time));
  -- With an account: who said yes or maybe (as 086), and now who hasn't
$b$),
    ('public.bw_trg_deputy_gig_changed()', $a$THEN 'recap' ELSE 'request' END);
        END IF;
      END IF;
    END LOOP;
$a$, $b$THEN 'recap' ELSE 'request' END);
        END IF;
      END IF;
    END LOOP;
    -- 350: back on another day or start than the one they said yes to.
    IF (v_on ->> 'moved')::boolean THEN
      PERFORM public.bw_deputy_reask(NEW.id, CASE WHEN (v_on ->> 'same_day')::boolean THEN coalesce(NEW.event_date, NEW.date) ELSE (v_on ->> 'old_day')::date END,
                                     (v_on ->> 'old_start')::time);
    ELSIF v_on IS NULL THEN
      PERFORM public.bw_deputy_reask(NEW.id, coalesce(OLD.event_date, OLD.date), coalesce(OLD.start_time, OLD.time));
    END IF;
$b$),
    ('public.bw_trg_rehearsal_subs_changed()', $a$       AND NOT EXISTS (SELECT 1 FROM public.deputy_requests x WHERE x.event_id = e.id AND x.deputy_id = q.deputy_id)
     ORDER BY q.id;
$a$, $b$       AND NOT EXISTS (SELECT 1 FROM public.deputy_requests x WHERE x.event_id = e.id AND x.deputy_id = q.deputy_id)
     ORDER BY q.id;
    -- 350: on another day or start than its night, their yes was not for it.
    PERFORM public.bw_deputy_reask(v_moved::uuid, (
      SELECT min(x)::date FROM jsonb_array_elements_text(NEW.recurrence_rule -> 'skip_dates') x
       WHERE x ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND NOT coalesce(OLD.recurrence_rule -> 'skip_dates' ? x, false)), coalesce(NEW.start_time, NEW.time));
$b$),
    ('public.bw_deputy_request_view(text)', $a$  IF v IS NOT NULL AND v_new_date THEN v := v || jsonb_build_object('new_date', true); END IF;
$a$, $b$  IF v IS NOT NULL AND v_new_date THEN
    -- 350: the same day at another time is not a new date.
    v := v || CASE WHEN EXISTS (SELECT 1 FROM public.deputy_requests r JOIN public.events e ON e.id = r.event_id
                                 WHERE r.token = p_token AND r.responded_at IS NULL AND (r.yes_before ->> 'day')::date = coalesce(e.event_date, e.date))
                   THEN jsonb_build_object('new_time', true) ELSE jsonb_build_object('new_date', true) END;
  END IF;
$b$),
    ('public.bw_deputy_request_view(text)', $a$    v := v - 'repeats' - 'new_date';
$a$, $b$    v := v - 'repeats' - 'new_date' - 'new_time'; -- 350
$b$),
    -- A sub without an account asked again is still who answered from that address: what is about them goes on reaching it.
    ('public.bw_sub_email_gate(uuid, text, text, date, timestamptz, jsonb, jsonb)', $a$q.closed_reason, q.responded_at, q.answered_email INTO v_q$a$,
     $b$q.closed_reason, coalesce(q.responded_at, (q.yes_before ->> 'at')::timestamptz) AS responded_at, q.answered_email INTO v_q$b$),
    ('public.bw_sub_email_moot(sub_email_outbox)', $a$OR (v.kind IN ('reminder', 'rehearsal') AND NOT EXISTS ($a$,
     $b$OR (v.kind IN ('reminder', 'rehearsal') AND NOT (v.kind = 'rehearsal' AND EXISTS ( -- 350
            SELECT 1 FROM public.deputy_requests q
             WHERE q.id = v.request_id AND q.closed_reason IS NULL AND q.status = 'pending' AND q.yes_before IS NOT NULL)) AND NOT EXISTS ($b$),
    ('public.bw_sub_rehearsal_notify(uuid, text, text[], jsonb)', $a$AND r.deputy_id = v_req.deputy_id AND r.status = 'available'
$a$, $b$AND r.deputy_id = v_req.deputy_id
     AND (r.status = 'available' OR (r.status = 'pending' AND r.yes_before ->> 'status' = 'available')) -- 350
$b$),
    ('public.bw_trg_event_reask()', $a$  IF public.bw_reask_skips(NEW.band_id, NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN RETURN NULL; END IF;
$a$, $b$  IF public.bw_reask_skips(NEW.band_id, NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN RETURN NULL; END IF;
  -- 350: confirmed again and moved in one save: asked already, from the day they had said yes to (bw_trg_event_answers_for).
  IF public.bw_answers_mark(NEW.id) ? 'was' AND public.bw_reask_skips(OLD.band_id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN RETURN NULL; END IF;
$b$),
    ('public.bw_reask_lineup(uuid, uuid, text, text, date, time without time zone, date, time without time zone)', $a$       AND em.user_id IS DISTINCT FROM v_actor
       AND EXISTS ($a$, $b$       AND em.user_id IS DISTINCT FROM v_actor AND NOT public.bw_answer_kept(p_event, em.user_id) -- 350
       AND EXISTS ($b$),
    ('public.bw_reask_lineup(uuid, uuid, text, text, date, time without time zone, date, time without time zone)', $a$     AND em.user_id IS DISTINCT FROM v_actor
     AND EXISTS ($a$, $b$     AND em.user_id IS DISTINCT FROM v_actor AND NOT public.bw_answer_kept(p_event, em.user_id)
     AND EXISTS ($b$),
    ('public.bw_trg_deputy_gig_changed()', $a$  IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date) THEN
    v_changes := array_append(v_changes, 'date'::text);
$a$, $b$  -- 350: a gig again, after a while as a possible one or a draft: what changed since the day they said yes to.
  IF public.bw_answers_mark(NEW.id) ? 'was' AND public.bw_reask_skips(OLD.band_id, OLD.status::text, OLD.event_type::text, OLD.quote_id) THEN
    OLD.event_date := (public.bw_answers_mark(NEW.id) #>> '{was,day}')::date;
    OLD.date := OLD.event_date;
    OLD.start_time := (public.bw_answers_mark(NEW.id) #>> '{was,start}')::time;
    OLD.time := OLD.start_time;
  END IF;
  IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date) THEN
    v_changes := array_append(v_changes, 'date'::text);
$b$),
    -- Whose answer is for this very day and start: neither asked nor told (352 puts two gigs of one night together).
    ('public.bw_trg_deputy_gig_changed()', $a$    IF r.user_id IS NULL THEN
      -- 278, 279$a$, $b$    IF public.bw_answer_kept(NEW.id, r.id) THEN -- 350
      -- Another place, or another end, in the save that confirms it: that is news.
      CONTINUE WHEN NOT coalesce(public.bw_answers_mark(NEW.id) -> 'subs' ? r.id::text, false);
      v_details := array_remove(CASE WHEN NEW.end_time IS DISTINCT FROM OLD.end_time THEN v_changes ELSE array_remove(v_changes, 'time') END, 'date');
      IF v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_details)) THEN v_details := array_append(v_details, 'address'::text); END IF;
      CONTINUE WHEN cardinality(v_details) = 0;
      IF r.user_id IS NULL THEN PERFORM public.bw_sub_email_enqueue(r.id, 'changed', v_details);
      ELSE PERFORM public.bw_deputy_notify(r.id, 'changed', v_details); END IF;
      CONTINUE;
    END IF;
    IF r.user_id IS NULL THEN
      -- 278, 279$b$),
    ('public.bw_trg_notification_reask_quiet()', $a$  IF v_mark = '' OR v_event = '' OR NEW.user_id IS NULL THEN RETURN NEW; END IF;
$a$, $b$  IF NEW.reference_id IS NOT NULL AND v_event = NEW.reference_id::text AND public.bw_answer_kept(NEW.reference_id, NEW.user_id) THEN RETURN NULL; END IF; -- 350
  IF v_mark = '' OR v_event = '' OR NEW.user_id IS NULL THEN RETURN NEW; END IF;
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_350_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_350_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_350_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF strpos(v_def, r.was) = 0 THEN RAISE EXCEPTION '350: % is not as expected (%)', r.fn, r.was; END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
