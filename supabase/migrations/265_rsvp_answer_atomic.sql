-- ============================================================================
-- 265 · An answer is for what the member saw (Codex delta 12-17 H12, M4, M5;
-- Codex rev2 of #703).
--
-- (a) bw_answer_own_invite: the member's own answer to an event, checked and
--     written in one step with the event row held:
--     · 'moved' unless the event is still on the day the member saw (for a
--       repeating rehearsal: that day is still one of its dates, the first
--       included) and at the start time they saw (coalesce(start_time,
--       "time"), as 258 and the app read it; null: none set);
--     · 'replaced' when the row is not the one the member answered: another
--       row than p_member, or a row made after the invitation they answered
--       (p_invited_at: removed and invited again, maybe with another fee);
--     · 'stale' when an answer (p_check_seen: kept on a phone with no
--       signal, or sent at once) finds the row changed since the phone read it (p_seen_at: its
--       responded_at then), unless that change was this phone's own (a write
--       by one of p_own, the phone's earlier requests for this event). No
--       clocks are compared: every answer moves responded_at, even one that
--       repeats the status;
--     · 'moved' too when the series is not the one the member saw (its
--       first date and rule: another cadence, a date deleted, a first date
--       moved), even when their day is still on (p_series);
--     · 'other_user' when p_user is not the caller (another account signed
--       in on that phone while its answer waited): nothing written;
--     · a request already written (p_request, the same answer sent again
--       after its reply was lost) returns what it returned then, previous
--       status included, so the admins are told once.
--     Every reply about the row ('saved', 'unchanged', 'stale', 'moved',
--     'replaced') carries the row as it is now ('member'): the app shows the
--     server's answer for an answer of its own that was not written.
-- (c) The admins' notice of an answer is there once per admin and request:
--     the app puts the request id in the notice (data.answer_request); a
--     second copy (a reply replayed, two tabs) is refused by a unique index.
--     Same people as the direct update (233's event_members_update_own): the
--     caller's own row, not on a quote hidden from them, a current member of
--     the event's band (or a personal gig).
--       result: 'saved' | 'unchanged' | 'moved' | 'replaced' | 'stale' |
--               'other_user' | 'not_on_event'; 'member' (readable columns only), 'previous'.
-- (b) 258 asks again who had said yes or maybe; who hadn't answered yet kept
--     the invitation with the old date and time. Their open invitation
--     ('event_invite' for that event) now gets the new date, start time and
--     text, in place: no new row, so no second push (they get the usual
--     "Gig updated" notice, as before). Current band members only (as 258),
--     never a residency's invitation (it is for all its nights, 250/263). Same
--     events as 258 (not quotes, personal gigs, drafts, cancelled or completed
--     events, past days, a residency's "all upcoming nights"); for a
--     repeating rehearsal, its next date. The trigger runs before 258's
--     ("000" < "00"), so the members 258 asks again (still yes / maybe at that
--     point) and their new question are left as 258 writes them.
--
-- Additive: one table (event_answer_requests, the requests already written,
-- for the server only), two functions (and one for the text), one trigger,
-- one grant (authenticated may call bw_answer_own_invite), one partial unique
-- index on notifications (only rows with data.answer_request, which nothing
-- wrote before). No column, policy or data change; nothing past is touched.
-- Safe to run more than once.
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
                  WHERE table_schema = 'public' AND table_name = 'event_members' AND column_name = 'responded_at')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'event_members' AND column_name = 'created_at')
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'time') THEN
    RAISE EXCEPTION '265 needs event_members.responded_at, event_members.created_at and events."time"';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'data' AND data_type = 'jsonb') THEN
    RAISE EXCEPTION '265 needs notifications.data (jsonb)';
  END IF;
END
$g$;

-- ── (a) The member's answer, for what they saw ──────────────────────────────
-- The requests already written: a request sent again (its reply was lost)
-- gets the same reply. The server's only: no grant, no policy.
CREATE TABLE IF NOT EXISTS public.event_answer_requests (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL REFERENCES public.event_members(id) ON DELETE CASCADE,
  result text NOT NULL,
  previous text,
  written_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_answer_requests_member_idx ON public.event_answer_requests (member_id);
CREATE INDEX IF NOT EXISTS event_answer_requests_created_idx ON public.event_answer_requests (created_at);
ALTER TABLE public.event_answer_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_answer_requests FROM PUBLIC, anon, authenticated;

-- The member's row as they may read it (071's columns: no fee, no payout).
CREATE OR REPLACE FUNCTION public.bw_own_answer_row(p_member uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT jsonb_build_object('id', x.id, 'event_id', x.event_id, 'user_id', x.user_id, 'status', x.status,
                            'responded_at', x.responded_at, 'created_at', x.created_at, 'decline_reason', x.decline_reason,
                            'role', x.role, 'notes', x.notes)
    FROM event_members x WHERE x.id = p_member;
$f$;
REVOKE ALL ON FUNCTION public.bw_own_answer_row(uuid) FROM PUBLIC, anon, authenticated;

-- Earlier drafts of this file (never applied) had other signatures.
DROP FUNCTION IF EXISTS public.bw_answer_own_invite(uuid, text, date, text, boolean, date, timestamptz);
DROP FUNCTION IF EXISTS public.bw_answer_own_invite(uuid, text, date, text, boolean, uuid, uuid, timestamptz, boolean, timestamptz, uuid[]);

-- p_day: the day the member saw (a date of a repeating rehearsal). p_start:
-- the start time they saw (null: none), checked unless p_check_start is false
-- (an answer kept by an older build, which didn't keep it). p_request: this
-- answer's id. p_member: the row they answered (Event Detail). p_invited_at:
-- when the invitation they answered was made (the inbox). p_check_seen with
-- p_seen_at: the responded_at the phone read before the answer (the apps
-- send it with every answer, kept on the phone or sent at once).
-- p_own: the phone's requests for this event begun before this one.
-- p_user: the account the answer was given by (another one signed in on that
-- phone since answers nothing). p_series: the series as the member saw it,
-- {"repeats": false} or {"repeats": true, "anchor": first date, "rule": rule};
-- anything else now (another cadence, a date deleted, another first date)
-- is 'moved', even when the day is still on.
CREATE OR REPLACE FUNCTION public.bw_answer_own_invite(
  p_event uuid,
  p_status text,
  p_day date,
  p_start text,
  p_check_start boolean DEFAULT true,
  p_request uuid DEFAULT NULL,
  p_member uuid DEFAULT NULL,
  p_invited_at timestamptz DEFAULT NULL,
  p_check_seen boolean DEFAULT false,
  p_seen_at timestamptz DEFAULT NULL,
  p_own uuid[] DEFAULT NULL,
  p_user uuid DEFAULT NULL,
  p_series jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_uid uuid := auth.uid();
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_start text := CASE WHEN nullif(btrim(coalesce(p_start, '')), '') IS NULL THEN NULL
                       ELSE to_char(btrim(p_start)::time, 'HH24:MI') END;
  v_own uuid[] := coalesce(p_own, '{}'::uuid[]) || CASE WHEN p_request IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_request] END;
  v_now timestamptz;
  e record;
  m record;
  q record;
  v_result text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  IF p_user IS NOT NULL AND p_user IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('result', 'other_user');
  END IF;
  IF v_status NOT IN ('confirmed', 'declined', 'maybe') THEN
    RAISE EXCEPTION 'Unknown answer: %', p_status USING ERRCODE = '22023';
  END IF;

  -- The event as it is now, held until the answer is written: a date change
  -- made meanwhile waits for it, or went first and is what is checked.
  SELECT ev.id, ev.band_id, coalesce(ev.event_date, ev.date) AS day, coalesce(ev.start_time, ev."time") AS start,
         coalesce(ev.is_recurring, false) AND jsonb_typeof(ev.recurrence_rule) = 'object' AS repeats, ev.recurrence_rule
    INTO e
    FROM events ev WHERE ev.id = p_event
     FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'not_on_event'); END IF;

  -- The caller's own row, as event_members_update_own (233) lets them change it.
  SELECT em.id, em.status::text AS status, em.responded_at, em.created_at
    INTO m
    FROM event_members em WHERE em.event_id = p_event AND em.user_id = v_uid
     FOR UPDATE;
  IF NOT FOUND OR public.bw_event_quote_hidden(p_event, v_uid)
     OR (e.band_id IS NOT NULL AND NOT public.bw_is_band_member(e.band_id, v_uid)) THEN
    RETURN jsonb_build_object('result', 'not_on_event');
  END IF;

  -- This request was written already and nothing came after it: the same reply.
  IF p_request IS NOT NULL THEN
    SELECT r.result, r.previous INTO q
      FROM event_answer_requests r
     WHERE r.id = p_request AND r.member_id = m.id AND r.written_at IS NOT DISTINCT FROM m.responded_at;
    IF FOUND THEN
      RETURN jsonb_build_object('result', q.result, 'previous', q.previous, 'retry', true,
                                'member', public.bw_own_answer_row(m.id));
    END IF;
  END IF;

  -- Not the row the member answered: removed and invited again since.
  IF (p_member IS NOT NULL AND p_member IS DISTINCT FROM m.id)
     OR (p_invited_at IS NOT NULL AND m.created_at > p_invited_at) THEN
    RETURN jsonb_build_object('result', 'replaced', 'member', public.bw_own_answer_row(m.id));
  END IF;

  -- Not the day / time the member saw: nothing is written, they answer again.
  IF (CASE WHEN e.repeats THEN NOT coalesce(public.bw_calendar_is_occurrence(e.recurrence_rule, e.day, p_day), false)
           ELSE e.day IS DISTINCT FROM p_day END)
     OR (coalesce(p_check_start, true) AND to_char(e.start, 'HH24:MI') IS DISTINCT FROM v_start)
     OR (p_series IS NOT NULL AND p_series IS DISTINCT FROM
         CASE WHEN e.repeats THEN jsonb_build_object('repeats', true, 'anchor', e.day, 'rule', e.recurrence_rule)
              ELSE jsonb_build_object('repeats', false) END) THEN
    RETURN jsonb_build_object('result', 'moved', 'date', e.day, 'start_time', to_char(e.start, 'HH24:MI'),
                              'member', public.bw_own_answer_row(m.id));
  END IF;

  -- An answer kept on a phone: the row changed since the phone read it, and
  -- not by this phone. A newer answer (another device, the admins) stays.
  IF p_check_seen AND m.responded_at IS DISTINCT FROM p_seen_at
     AND NOT EXISTS (SELECT 1 FROM event_answer_requests r
                      WHERE r.id = ANY (v_own) AND r.member_id = m.id AND r.written_at IS NOT DISTINCT FROM m.responded_at) THEN
    RETURN jsonb_build_object('result', 'stale', 'previous', m.status, 'member', public.bw_own_answer_row(m.id));
  END IF;

  -- Written, the same status too: every answer moves responded_at, so an
  -- answer kept elsewhere from before it is seen as older. Always past the
  -- row's last one, so no two writes of a row share it (it is what a phone
  -- read, and what its own requests are known by).
  v_now := greatest(clock_timestamp(), coalesce(m.responded_at, '-infinity'::timestamptz) + interval '1 microsecond');
  IF lower(btrim(coalesce(m.status, ''))) = v_status THEN
    UPDATE event_members SET responded_at = v_now WHERE id = m.id;
    v_result := 'unchanged';
  ELSE
    UPDATE event_members SET status = v_status, responded_at = v_now WHERE id = m.id;
    v_result := 'saved';
  END IF;
  IF p_request IS NOT NULL THEN
    INSERT INTO event_answer_requests AS r (id, member_id, result, previous, written_at)
    VALUES (p_request, m.id, v_result, m.status, v_now)
    ON CONFLICT (id) DO UPDATE SET result = EXCLUDED.result, previous = EXCLUDED.previous,
                                   written_at = EXCLUDED.written_at, created_at = now()
     -- Only the member's own receipt: an id of someone else's (seen in a notice) is never taken
     -- over (Codex rev5 of #703 #11).
     WHERE r.member_id = EXCLUDED.member_id;
  END IF;
  -- Kept 90 days (an answer waits on a phone far less).
  DELETE FROM event_answer_requests WHERE created_at < now() - interval '90 days';
  RETURN jsonb_build_object('result', v_result, 'previous', m.status, 'member', public.bw_own_answer_row(m.id));
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_answer_own_invite(uuid, text, date, text, boolean, uuid, uuid, timestamptz, boolean, timestamptz, uuid[], uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_answer_own_invite(uuid, text, date, text, boolean, uuid, uuid, timestamptz, boolean, timestamptz, uuid[], uuid, jsonb) TO authenticated;

-- ── (c) The admins' notice of an answer, once per admin and request ───────
CREATE UNIQUE INDEX IF NOT EXISTS notifications_answer_request_once
  ON public.notifications (user_id, (data ->> 'answer_request'))
  WHERE data ? 'answer_request';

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
         -- A current member of the band, as 258 (a former one is told nothing).
         AND (NEW.band_id IS NULL OR public.bw_is_band_member(NEW.band_id, n.user_id))
         -- A residency's invitation is for all its nights (250, 263): one night's edit leaves it.
         AND NOT (coalesce(n.data ->> 'residency', '') = 'true' OR n.data ? 'event_ids')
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
