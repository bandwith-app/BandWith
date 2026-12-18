-- ============================================================================
-- 269 · A cancelled event takes no answer (final total audit 12-18 #9).
--
-- 265's bw_answer_own_invite checked the member, the row, the day and the
-- start time, never the event's status: an admin moved one residency night
-- (a fresh single-night invitation), then cancelled it, and the member's
-- "Going" on the earlier invitation confirmed them on the cancelled night.
-- The status is now read with the event row held (FOR SHARE, as 265), and a
-- cancelled event answers 'cancelled' with nothing written: from the screen
-- and from an answer kept on a phone alike (the apps treat any result other
-- than saved / unchanged / moved / replaced / stale / other_user as final).
-- A request written before the cancel still gets its first reply (265).
--
-- Function body only: the same signature, grants as 265. No table, column,
-- policy or data change. Safe to run more than once.
-- Needs 265 (bw_answer_own_invite, bw_own_answer_row, event_answer_requests).
-- ============================================================================
BEGIN;

DO $g$
BEGIN
  IF to_regprocedure('public.bw_answer_own_invite(uuid, text, date, text, boolean, uuid, uuid, timestamptz, boolean, timestamptz, uuid[], uuid, jsonb)') IS NULL
     OR to_regprocedure('public.bw_own_answer_row(uuid)') IS NULL
     OR to_regclass('public.event_answer_requests') IS NULL THEN
    RAISE EXCEPTION '269 needs 265 (bw_answer_own_invite, bw_own_answer_row, event_answer_requests)';
  END IF;
END
$g$;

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
         lower(btrim(coalesce(ev.status::text, ''))) IN ('cancelled', 'canceled') AS cancelled,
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

  -- 269 (final total audit 12-18 #9): a cancelled event takes no answer, from
  -- the screen or kept on a phone: nothing is written ('cancelled', final for
  -- the app, as 'not_on_event'). A request written before the cancel keeps its
  -- reply above.
  IF e.cancelled THEN
    RETURN jsonb_build_object('result', 'cancelled', 'member', public.bw_own_answer_row(m.id));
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

COMMIT;
