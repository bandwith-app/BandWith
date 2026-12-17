-- ============================================================================
-- 260 · A residency is created, or extended, once per request
-- (pre-release audit 12-17, 01 #4; owner OK 12-17).
--
-- Creating a residency makes up to 104 gigs, their lineups and one invite per
-- musician in one call. When the answer is lost on the way back (a tunnel, a
-- timeout) the form still shows its button: a second tap made a second whole
-- residency, and "extend by 4" sent twice added 8 nights. Nothing on the
-- device can tell a lost answer from a failed call, so the server does:
--
--   · the app sends a request id (a uuid it makes once per form, kept across
--     retries, renewed when what is asked changes);
--   · bw_create_gig_series and bw_extend_gig_series take it as a last,
--     optional parameter. A request id already done by the caller returns
--     the stored answer and changes nothing; otherwise the call runs as
--     before and stores its answer in the same transaction. Two calls with
--     the same id at once: the second waits for the first, then gets its
--     answer (a transaction-level advisory lock on the id).
--   · without an id (older builds): exactly as before.
--
-- gig_series_requests is private: RLS on, no policy, no grant; only these
-- SECURITY DEFINER functions read and write it. A row holds the caller, the
-- answer the call returned (ids and dates: nothing a client did not already
-- get) and when. An id used by someone else, for another band or series, or
-- by the other of the two calls, is refused ('residency_request') and
-- returns nothing.
--
-- The two RPCs get a new signature: the old ones are dropped and the new
-- ones created in this transaction, so there is never an ambiguous overload,
-- and their grants are set again (as 250: authenticated only). A call with
-- the old three arguments resolves to the new function. extend's answer also
-- names its series (series_id), which the replay check reads.
--
-- Additive otherwise: one new table, one new private function. Safe to run
-- more than once. Needs 250 (the guard raises without it). Do not re-apply 250 after this: its file would
-- add the old signatures back next to these (redefined_functions.sql reads
-- every overload, so it would show).
-- ============================================================================

BEGIN;

-- 250 first: applied after this file, it would add the old signatures back next to the new ones.
DO $guard$
BEGIN
  IF to_regclass('public.gig_series') IS NULL
     OR to_regprocedure('public.bw_series_add_nights(uuid, date[])') IS NULL
     OR to_regprocedure('public.bw_series_invite(uuid, uuid[], boolean)') IS NULL THEN
    RAISE EXCEPTION '260 needs 250 (gig_series, bw_series_add_nights, bw_series_invite)';
  END IF;
END
$guard$;

-- ── The requests already done ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.gig_series_requests (
  request_id uuid PRIMARY KEY,
  user_id    uuid NOT NULL,
  result     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gig_series_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.gig_series_requests FROM PUBLIC, anon, authenticated;

-- What the caller's request p_request_id returned, or NULL when it is new
-- (or there is no id). Takes the id's lock for the rest of the transaction,
-- so a second call with the same id waits for the first one to finish.
CREATE OR REPLACE FUNCTION public.bw_gig_series_request_done(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  r gig_series_requests%ROWTYPE;
BEGIN
  IF p_request_id IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_gig_series_request:' || p_request_id::text, 0));
  SELECT * INTO r FROM gig_series_requests WHERE request_id = p_request_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Someone else's id: refused, and nothing of theirs is returned.
  IF r.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'residency_request' USING ERRCODE = '22023';
  END IF;
  RETURN r.result;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_gig_series_request_done(uuid) FROM PUBLIC, anon, authenticated;

-- ── Create ──────────────────────────────────────────────────────────────────
-- As 250, plus p_request_id. Returns {series_id, event_ids, nights, first, last}.
DROP FUNCTION IF EXISTS public.bw_create_gig_series(uuid, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.bw_create_gig_series(p_band_id uuid, p_series jsonb, p_lineup jsonb, p_request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_weekdays smallint[];
  v_dates date[];
  v_id uuid;
  v_ids uuid[];
  v_title text;
  v_done jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_band_id IS NULL OR NOT public.bw_is_band_admin(p_band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- 260: a request already done (a retry after a lost answer) returns what it made, and makes nothing.
  v_done := public.bw_gig_series_request_done(p_request_id);
  IF v_done IS NOT NULL THEN
    IF NOT (v_done ? 'first')
       OR NOT EXISTS (SELECT 1 FROM gig_series g WHERE g.id = nullif(v_done ->> 'series_id', '')::uuid AND g.band_id = p_band_id) THEN
      RAISE EXCEPTION 'residency_request' USING ERRCODE = '22023';
    END IF;
    RETURN v_done;
  END IF;
  SELECT array_agg(DISTINCT x::smallint) INTO v_weekdays FROM jsonb_array_elements_text(coalesce(p_series -> 'weekdays', '[]'::jsonb)) x;
  v_dates := public.bw_gig_series_dates(v_weekdays, nullif(p_series ->> 'start_date', '')::date,
                                        nullif(p_series ->> 'end_date', '')::date, nullif(p_series ->> 'count', '')::int);
  v_title := coalesce(nullif(btrim(p_series ->> 'title'), ''), nullif(btrim(p_series ->> 'venue_name'), ''), 'Residency');

  INSERT INTO gig_series (band_id, title, venue_name, venue_address, venue_city, weekdays, start_time, end_time,
                          start_date, end_date, night_fee, currency, notes, created_by)
  VALUES (p_band_id, left(v_title, 200), nullif(btrim(p_series ->> 'venue_name'), ''), nullif(btrim(p_series ->> 'venue_address'), ''),
          nullif(btrim(p_series ->> 'venue_city'), ''), v_weekdays, nullif(p_series ->> 'start_time', '')::time,
          nullif(p_series ->> 'end_time', '')::time, v_dates[1], v_dates[cardinality(v_dates)],
          CASE WHEN nullif(p_series ->> 'night_fee', '') IS NULL THEN NULL ELSE greatest(0, (p_series ->> 'night_fee')::numeric) END,
          upper(nullif(btrim(p_series ->> 'currency'), '')), nullif(btrim(p_series ->> 'notes'), ''), auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO gig_series_members (series_id, user_id, role, fee)
  SELECT v_id, l.user_id, l.role, l.fee FROM public.bw_series_lineup(p_band_id, p_lineup) l;

  v_ids := public.bw_series_add_nights(v_id, v_dates);
  PERFORM public.bw_series_invite(v_id, v_ids, false);
  v_done := jsonb_build_object('series_id', v_id, 'event_ids', to_jsonb(v_ids), 'nights', cardinality(v_ids),
                               'first', v_dates[1], 'last', v_dates[cardinality(v_dates)]);
  IF p_request_id IS NOT NULL THEN
    INSERT INTO gig_series_requests (request_id, user_id, result) VALUES (p_request_id, auth.uid(), v_done);
  END IF;
  RETURN v_done;
END;
$f$;

-- ── Extend ──────────────────────────────────────────────────────────────────
-- As 250, plus p_request_id. Returns {series_id, event_ids, nights, last}.
DROP FUNCTION IF EXISTS public.bw_extend_gig_series(uuid, date, int);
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
  v_from := greatest(greatest(s.end_date, (SELECT max(event_date) FROM events WHERE series_id = s.id), s.start_date) + 1, current_date);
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

-- ── Grants (as 250: signed-in users; the functions check the admin) ─────────
REVOKE ALL ON FUNCTION public.bw_create_gig_series(uuid, jsonb, jsonb, uuid), public.bw_extend_gig_series(uuid, date, int, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_create_gig_series(uuid, jsonb, jsonb, uuid), public.bw_extend_gig_series(uuid, date, int, uuid)
  TO authenticated;

COMMIT;
