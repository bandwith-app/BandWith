-- ============================================================================
-- 248 · Members mark the days they can't make (owner L2, 12-15)
-- ----------------------------------------------------------------------------
-- Until now the "4 of 5 free" counts only knew the band's own calendar: a
-- member busy with work or another band was counted free. A member now marks
-- a day busy in the app (Calendar, the day's panel), and that day counts as
-- busy all day in every count the band sees.
--
--   member_busy_days      one row per member and day; no reason is stored.
--                         A member writes only their own rows. Members of a
--                         band they share read them (the "who is free when"
--                         grid); no one else, and never anon.
--   bw_band_free_slots    (095 → 178 → 248) the date pickers' and polls'
--                         free counts: 178's body, plus the marked days.
--                         Same signature, same columns, same grants.
--
-- Additive except for bw_band_free_slots, which it replaces (178's body plus
-- one UNION ALL): explicit owner OK before it goes in.
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.member_busy_days (
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  day date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS member_busy_days_day_idx ON public.member_busy_days (day);

ALTER TABLE public.member_busy_days ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "member_busy_days_select" ON public.member_busy_days;
CREATE POLICY "member_busy_days_select" ON public.member_busy_days
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.bw_shares_band(user_id, auth.uid()));

DROP POLICY IF EXISTS "member_busy_days_insert" ON public.member_busy_days;
CREATE POLICY "member_busy_days_insert" ON public.member_busy_days
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "member_busy_days_delete" ON public.member_busy_days;
CREATE POLICY "member_busy_days_delete" ON public.member_busy_days
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON public.member_busy_days FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.member_busy_days TO authenticated;

-- 178's free slots (the date-hold rule), plus the days members marked busy.
CREATE OR REPLACE FUNCTION public.bw_band_free_slots(
  p_band_id uuid,
  p_from date,
  p_to date,
  p_start time DEFAULT NULL,
  p_end time DEFAULT NULL,
  p_slot_minutes integer DEFAULT NULL,
  p_exclude_event uuid DEFAULT NULL
)
RETURNS TABLE (
  day date,
  slot_start time,
  free_count integer,
  total_count integer
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH allowed AS (
    SELECT auth.uid() IS NOT NULL
       AND public.bw_is_band_member(p_band_id, auth.uid())
       AND p_from IS NOT NULL AND p_to IS NOT NULL
       AND p_to >= p_from
       AND p_to - p_from <= 62 AS ok
  ),
  members AS (
    SELECT DISTINCT bm.user_id
    FROM band_members bm, allowed a
    WHERE a.ok
      AND bm.band_id = p_band_id
      AND bm.user_id IS NOT NULL
      AND coalesce(bm.is_active, true)
      AND bm.left_at IS NULL
  ),
  days AS (
    SELECT d::date AS day
    FROM allowed a, generate_series(p_from, p_to, interval '1 day') d
    WHERE a.ok
  ),
  win AS (
    SELECT
      (extract(epoch FROM p_start) / 60)::int AS ws,
      CASE
        WHEN p_end IS NULL THEN NULL
        WHEN p_end <= p_start THEN (extract(epoch FROM p_end) / 60)::int + 1440
        ELSE (extract(epoch FROM p_end) / 60)::int
      END AS we
  ),
  slots AS (
    -- One row per day (whole window) or per slot inside the window.
    SELECT d.day,
           CASE WHEN w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15
                THEN s.m ELSE w.ws END AS s_from,
           CASE WHEN w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15
                THEN least(s.m + p_slot_minutes, w.we) ELSE w.we END AS s_to
    FROM days d
    CROSS JOIN win w
    CROSS JOIN LATERAL (
      SELECT generate_series(w.ws, w.we - 1, greatest(coalesce(p_slot_minutes, 0), 15)) AS m
      WHERE w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15
      UNION ALL
      SELECT NULL::int
      WHERE NOT (w.ws IS NOT NULL AND w.we IS NOT NULL AND coalesce(p_slot_minutes, 0) >= 15)
    ) s
  ),
  busy_pairs AS (
    -- On the lineup of a gig or rehearsal (not a quote), or their own
    -- personal event.
    SELECT m.user_id, e.id AS event_id
      FROM members m
      JOIN events e
        ON coalesce(e.event_date, e.date) BETWEEN p_from AND p_to
       AND (p_exclude_event IS NULL OR e.id <> p_exclude_event)
       AND lower(coalesce(e.status::text, '')) NOT IN ('cancelled', 'canceled', 'quote', 'quoted')
       AND NOT (coalesce(e.recurrence_rule -> 'skip_dates', '[]'::jsonb) ? coalesce(to_char(coalesce(e.event_date, e.date), 'YYYY-MM-DD'), ''))
       AND (e.band_id IS NULL OR NOT public.bw_event_is_quote(e.status::text, e.event_type::text, e.quote_id))
       AND (
         EXISTS (
           SELECT 1 FROM event_members em
           WHERE em.event_id = e.id
             AND em.user_id = m.user_id
             AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed')
         )
         OR (e.band_id IS NULL AND e.created_by = m.user_id)
       )
    UNION
    -- A date on hold in one of their bands (178): kept free for a possible gig.
    SELECT m.user_id, e.id
      FROM members m
      JOIN band_members hb
        ON hb.user_id = m.user_id AND coalesce(hb.is_active, true) AND hb.left_at IS NULL
      JOIN events e
        ON e.band_id = hb.band_id
       AND coalesce(e.event_date, e.date) BETWEEN p_from AND p_to
       AND (p_exclude_event IS NULL OR e.id <> p_exclude_event)
       AND public.bw_event_is_quote(e.status::text, e.event_type::text, e.quote_id)
       AND NOT (coalesce(e.recurrence_rule -> 'skip_dates', '[]'::jsonb) ? coalesce(to_char(coalesce(e.event_date, e.date), 'YYYY-MM-DD'), ''))
       AND public.bw_date_hold_live(e.id)
  ),
  busy_events AS (
    -- Every commitment of every member in the range, with its time span in minutes.
    SELECT x.user_id, x.event_date, x.e_from,
           CASE
             WHEN x.e_from IS NULL THEN NULL
             WHEN x.e_to IS NULL THEN x.e_from + 180
             WHEN x.e_to <= x.e_from THEN x.e_to + 1440
             ELSE x.e_to
           END AS e_to
    FROM (
      SELECT p.user_id,
             coalesce(e.event_date, e.date) AS event_date,
             (extract(epoch FROM coalesce(e.start_time, e."time")) / 60)::int AS e_from,
             coalesce(
               (extract(epoch FROM e.end_time) / 60)::int,
               CASE WHEN e.duration_hours IS NOT NULL AND coalesce(e.start_time, e."time") IS NOT NULL
                    THEN (extract(epoch FROM coalesce(e.start_time, e."time")) / 60)::int + (e.duration_hours * 60)::int
               END
             ) AS e_to
      FROM busy_pairs p
      JOIN events e ON e.id = p.event_id
    ) x
    UNION ALL
    -- A day the member marked busy themself (248): busy the whole day.
    SELECT d.user_id, d.day, NULL::int, NULL::int
      FROM members m
      JOIN public.member_busy_days d ON d.user_id = m.user_id AND d.day BETWEEN p_from AND p_to
  ),
  busy AS (
    SELECT DISTINCT s.day, s.s_from, b.user_id
    FROM slots s
    JOIN busy_events b ON b.event_date = s.day
    WHERE s.s_from IS NULL
       OR b.e_from IS NULL
       OR (b.e_from < s.s_to AND s.s_from < b.e_to)
  )
  SELECT s.day,
         CASE WHEN s.s_from IS NULL THEN NULL
              ELSE make_time(((s.s_from / 60) % 24)::int, (s.s_from % 60)::int, 0) END AS slot_start,
         ((SELECT count(*) FROM members)
           - (SELECT count(*) FROM busy b WHERE b.day = s.day AND b.s_from IS NOT DISTINCT FROM s.s_from))::int AS free_count,
         (SELECT count(*) FROM members)::int AS total_count
  FROM slots s
  ORDER BY s.day, s.s_from NULLS FIRST;
$$;

REVOKE ALL ON FUNCTION public.bw_band_free_slots(uuid, date, date, time, time, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_band_free_slots(uuid, date, date, time, time, integer, uuid) TO authenticated;

COMMIT;
