-- ============================================================================
-- 265 · An answer is for the date the member saw (Codex delta 12-17 H12, M5).
--
-- (a) bw_answer_own_invite: the member's own answer to an event, written only
--     if the event is still on the day and at the start time the member saw
--     (for a later date of a repeating rehearsal: the series' first date, and
--     that date still on). Checked and written in one step, with the event row
--     held, so a date change can't slip in between. It answers 'moved' and
--     writes nothing otherwise. An older answer (one kept on a phone with no
--     signal, sent later) never overwrites a newer one: 'stale'.
--     Same people as the direct update today (233's event_members_update_own):
--     the caller's own row, not on a quote hidden from them, a current member
--     of the event's band (or a personal gig).
--       result: 'saved' | 'unchanged' | 'moved' | 'stale' | 'not_on_event'
--       saved / unchanged / stale carry 'member' (the row, readable columns
--       only); moved carries the event's date and start time now.
-- (b) 258 asks again who had said yes or maybe; who hadn't answered yet kept
--     the invitation with the old date and time. Their open invitation
--     ('event_invite' for that event) now gets the new date, start time and
--     text, in place: no new row, so no second push (they get the usual
--     "Gig updated" notice, as before). Same events as 258 (not quotes,
--     personal gigs, drafts, cancelled or completed events, past days, a
--     residency's "all upcoming nights"); for a repeating rehearsal, its next
--     date. The trigger runs before 258's ("000" < "00"), so the members 258
--     asks again (still yes / maybe at that point) and their new question are
--     left as 258 writes them.
--
-- Additive: two new functions (and one for the text), one new trigger, one
-- grant (authenticated may call bw_answer_own_invite). No table, column,
-- policy or data change; nothing past is touched. Safe to run more than once.
-- Needs 178 (bw_event_quote_hidden), 182 (bw_calendar_next_occurrence,
-- bw_calendar_is_occurrence), 216 (bw_band_time_zone), 250 (bw_series_lang,
-- bw_series_date, gig_series_bulk_marks, events.series_id) and 258
-- (bw_reask_skips).
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_event_quote_hidden(uuid, uuid)') IS NULL
     OR to_regprocedure('public.bw_is_band_member(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '265 needs 178 (bw_event_quote_hidden) and bw_is_band_member';
  END IF;
  IF to_regprocedure('public.bw_calendar_next_occurrence(jsonb, date, date)') IS NULL
     OR to_regprocedure('public.bw_calendar_is_occurrence(jsonb, date, date)') IS NULL THEN
    RAISE EXCEPTION '265 needs 182 (bw_calendar_next_occurrence, bw_calendar_is_occurrence)';
  END IF;
  IF to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL THEN
    RAISE EXCEPTION '265 needs 216 (bw_band_time_zone)';
  END IF;
  IF to_regprocedure('public.bw_series_lang(uuid)') IS NULL OR to_regprocedure('public.bw_series_date(date, text)') IS NULL
     OR to_regclass('public.gig_series_bulk_marks') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'series_id') THEN
    RAISE EXCEPTION '265 needs 250 (bw_series_lang, bw_series_date, gig_series_bulk_marks, events.series_id)';
  END IF;
  IF to_regprocedure('public.bw_reask_skips(uuid, text, text, uuid)') IS NULL THEN
    RAISE EXCEPTION '265 needs 258 (bw_reask_skips)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'event_members' AND column_name = 'responded_at') THEN
    RAISE EXCEPTION '265 needs event_members.responded_at';
  END IF;
END
$g$;

-- ── (a) The member's answer, for what they saw ──────────────────────────────
-- p_day: the day the answer was given for (null: not checked); p_start with
-- p_check_start: the start time (null: the event had none); p_occurrence: a
-- later date of a repeating rehearsal (p_day is then its first date);
-- p_answered_at: when the member answered (null: now). Never later than now.
CREATE OR REPLACE FUNCTION public.bw_answer_own_invite(
  p_event uuid,
  p_status text,
  p_day date DEFAULT NULL,
  p_start text DEFAULT NULL,
  p_check_start boolean DEFAULT false,
  p_occurrence date DEFAULT NULL,
  p_answered_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_at timestamptz := least(coalesce(p_answered_at, now()), now());
  v_start text := CASE WHEN nullif(btrim(coalesce(p_start, '')), '') IS NULL THEN NULL
                       ELSE to_char(btrim(p_start)::time, 'HH24:MI') END;
  e record;
  m record;
  v_member jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  IF v_status NOT IN ('confirmed', 'declined', 'maybe') THEN
    RAISE EXCEPTION 'Unknown answer: %', p_status USING ERRCODE = '22023';
  END IF;

  -- The event as it is now, held until the answer is written: a date change
  -- made meanwhile waits for it, or went first and is what is checked.
  SELECT ev.id, ev.band_id, coalesce(ev.event_date, ev.date) AS day, ev.start_time,
         coalesce(ev.is_recurring, false) AND jsonb_typeof(ev.recurrence_rule) = 'object' AS repeats, ev.recurrence_rule
    INTO e
    FROM events ev WHERE ev.id = p_event
     FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'not_on_event'); END IF;

  -- The caller's own row, as event_members_update_own (233) lets them change it.
  SELECT em.id, em.status::text AS status, em.responded_at
    INTO m
    FROM event_members em WHERE em.event_id = p_event AND em.user_id = v_uid
     FOR UPDATE;
  IF NOT FOUND OR public.bw_event_quote_hidden(p_event, v_uid)
     OR (e.band_id IS NOT NULL AND NOT public.bw_is_band_member(e.band_id, v_uid)) THEN
    RETURN jsonb_build_object('result', 'not_on_event');
  END IF;

  -- Not the day / time the member saw: nothing is written, they answer again.
  IF (p_day IS NOT NULL AND e.day IS DISTINCT FROM p_day)
     OR (p_check_start AND to_char(e.start_time, 'HH24:MI') IS DISTINCT FROM v_start)
     OR (p_occurrence IS NOT NULL AND NOT CASE
           WHEN e.repeats THEN public.bw_calendar_is_occurrence(e.recurrence_rule, e.day, p_occurrence)
           ELSE p_occurrence IS NOT DISTINCT FROM e.day END) THEN
    RETURN jsonb_build_object('result', 'moved', 'date', e.day, 'start_time', to_char(e.start_time, 'HH24:MI'));
  END IF;

  IF lower(btrim(coalesce(m.status, ''))) = v_status THEN
    v_member := (SELECT jsonb_build_object('id', x.id, 'event_id', x.event_id, 'user_id', x.user_id, 'status', x.status,
                        'responded_at', x.responded_at, 'created_at', x.created_at, 'decline_reason', x.decline_reason,
                        'role', x.role, 'notes', x.notes)
                   FROM event_members x WHERE x.id = m.id);
    RETURN jsonb_build_object('result', 'unchanged', 'previous', m.status, 'member', v_member);
  END IF;

  -- A newer answer is there already (another screen, another device): an
  -- older one kept on a phone doesn't overwrite it.
  IF p_answered_at IS NOT NULL AND m.responded_at IS NOT NULL AND m.responded_at > v_at THEN
    v_member := (SELECT jsonb_build_object('id', x.id, 'event_id', x.event_id, 'user_id', x.user_id, 'status', x.status,
                        'responded_at', x.responded_at, 'created_at', x.created_at, 'decline_reason', x.decline_reason,
                        'role', x.role, 'notes', x.notes)
                   FROM event_members x WHERE x.id = m.id);
    RETURN jsonb_build_object('result', 'stale', 'previous', m.status, 'member', v_member);
  END IF;

  UPDATE event_members SET status = v_status, responded_at = v_at WHERE id = m.id;
  v_member := (SELECT jsonb_build_object('id', x.id, 'event_id', x.event_id, 'user_id', x.user_id, 'status', x.status,
                      'responded_at', x.responded_at, 'created_at', x.created_at, 'decline_reason', x.decline_reason,
                      'role', x.role, 'notes', x.notes)
                 FROM event_members x WHERE x.id = m.id);
  RETURN jsonb_build_object('result', 'saved', 'previous', m.status, 'member', v_member);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_answer_own_invite(uuid, text, date, text, boolean, date, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_answer_own_invite(uuid, text, date, text, boolean, date, timestamptz) TO authenticated;

-- ── (b) The open invitation of who hadn't answered, with the new date ───────
CREATE OR REPLACE FUNCTION public.bw_invite_refresh_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "body": "{creator} moved “{title}” to {when} at {time}. Can you make it?",
    "body.day": "{creator} moved “{title}” to {when}. Can you make it?",
    "someone": "A bandmate"
  },
  "it": {
    "body": "{creator} ha spostato “{title}” a {when} alle {time}. Ci sei?",
    "body.day": "{creator} ha spostato “{title}” a {when}. Ci sei?",
    "someone": "Un compagno di band"
  },
  "es": {
    "body": "{creator} movió “{title}” al {when} a las {time}. ¿Puedes?",
    "body.day": "{creator} movió “{title}” al {when}. ¿Puedes?",
    "someone": "Un compañero de banda"
  },
  "fr": {
    "body": "{creator} a déplacé « {title} » au {when} à {time}. Tu es disponible ?",
    "body.day": "{creator} a déplacé « {title} » au {when}. Tu es disponible ?",
    "someone": "Un membre du groupe"
  },
  "de": {
    "body": "{creator} hat „{title}“ auf {when} um {time} verschoben. Bist du dabei?",
    "body.day": "{creator} hat „{title}“ auf {when} verschoben. Bist du dabei?",
    "someone": "Ein Bandmitglied"
  },
  "pt": {
    "body": "{creator} mudou “{title}” para {when} às {time}. Você pode?",
    "body.day": "{creator} mudou “{title}” para {when}. Você pode?",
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
REVOKE ALL ON FUNCTION public.bw_invite_refresh_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_event_invite_refresh()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_day date := coalesce(NEW.event_date, NEW.date);
  v_start time := coalesce(NEW.start_time, NEW."time");
  v_when date := v_day;
  v_today date := (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date;
  v_creator text;
  r record;
BEGIN
  IF v_day IS NOT DISTINCT FROM coalesce(OLD.event_date, OLD.date)
     AND v_start IS NOT DISTINCT FROM coalesce(OLD.start_time, OLD."time") THEN
    RETURN NULL;
  END IF;
  -- The events 258 asks again for, the next date of a repeating one.
  IF public.bw_reask_skips(NEW.band_id, NEW.status::text, NEW.event_type::text, NEW.quote_id) THEN RETURN NULL; END IF;
  IF coalesce(NEW.is_recurring, false) AND jsonb_typeof(NEW.recurrence_rule) = 'object' THEN
    v_when := public.bw_calendar_next_occurrence(NEW.recurrence_rule, v_day, v_today);
    IF v_when IS NULL THEN RETURN NULL; END IF;
  ELSIF v_day IS NOT NULL AND v_day < v_today THEN
    RETURN NULL;
  END IF;
  IF NEW.series_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM gig_series_bulk_marks m WHERE m.txid = txid_current() AND m.series_id = NEW.series_id) THEN
    RETURN NULL;
  END IF;

  -- A text that fails never blocks the new date.
  BEGIN
    SELECT nullif(btrim(p.full_name), '') INTO v_creator FROM profiles p WHERE p.id = auth.uid();
    FOR r IN
      SELECT n.id, n.user_id, public.bw_series_lang(n.user_id) AS lang
        FROM notifications n
        JOIN event_members em ON em.event_id = NEW.id AND em.user_id = n.user_id
       WHERE n.type = 'event_invite'
         AND n.data ->> 'event_id' = NEW.id::text
         AND lower(btrim(coalesce(em.status::text, 'pending'))) IN ('pending', 'invited', '')
         AND em.user_id IS DISTINCT FROM auth.uid()
    LOOP
      UPDATE notifications n
         SET data = coalesce(n.data, '{}'::jsonb) || jsonb_build_object(
               'event_date', v_when, 'event_time', to_char(v_start, 'HH24:MI'),
               'old_date', coalesce(OLD.event_date, OLD.date), 'old_time', to_char(coalesce(OLD.start_time, OLD."time"), 'HH24:MI'),
               'refreshed', true),
             body = public.bw_invite_refresh_text(CASE WHEN v_start IS NULL THEN 'body.day' ELSE 'body' END, r.lang, jsonb_build_object(
               'creator', coalesce(v_creator, public.bw_invite_refresh_text('someone', r.lang)),
               'title', NEW.title,
               'when', public.bw_series_date(v_when, r.lang),
               'time', CASE WHEN r.lang = 'en' THEN to_char(v_start, 'FMHH12:MI AM') ELSE to_char(v_start, 'HH24:MI') END))
       WHERE n.id = r.id;
    END LOOP;
  EXCEPTION WHEN others THEN
    IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
    RAISE WARNING 'bw_trg_event_invite_refresh: %', SQLERRM;
  END;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_invite_refresh() FROM PUBLIC, anon, authenticated;

-- "000": before 258's bw_event_00_reask (AFTER triggers fire in name order).
DROP TRIGGER IF EXISTS bw_event_000_invite_refresh ON public.events;
CREATE TRIGGER bw_event_000_invite_refresh
  AFTER UPDATE OF event_date, date, start_time, "time" ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_invite_refresh();

COMMIT;
