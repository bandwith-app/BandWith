-- ============================================================================
-- 339: a repeating rehearsal after its first night (App 2.0, Dec 26)
-- ----------------------------------------------------------------------------
-- A weekly rehearsal is one row of events, on its first date. The offline copies and the member numbers
-- read that date only: from the second night on nobody was asked to download the songs, no phone was
-- refreshed when they changed, and a year of Tuesdays counted as one rehearsal.
--
-- One rule, 292's bw_event_next_day (= the app's src/lib/recurrenceSkips.ts): weekly, every two weeks,
-- monthly, up to its end, the dates taken out left out.
--   1. bw_event_night_from: the first night on or after a day; null when none is left.
--      bw_event_nights: every night between two days.
--   2. Offline copies. The window (178) and the refresh (170) look at the next night; a changed setlist
--      makes the copies of any series still going "not ready" (235).
--      A series is offered once. Its next nights are told only to who downloaded after the last time
--      they were told: "Not now", or no answer, ends it for that series. The day-before reminder stays as
--      today, for what doesn't repeat and for a series' first night. An invitation keeps its night in data.night: no night is told twice.
--      Who downloaded is remembered on their last invitation (data.downloaded), written when the phone
--      writes its row: the phone takes the row off when the copy expires, before the next night comes.
--      A copy is ready only for the night it was made for (bw_live_pack_night_passed marks the others
--      with 235's partial, before an invitation and before an admin's Remind); the phone reports its next save.
--      "Today" is the band's day (292's bw_sub_email_today), no longer the server's: at 8 PM in New York
--      the server is on tomorrow, and tonight's rehearsal would already be next week's.
--      Reading a band's time zone is slow (it looks through every zone there is): once per band.
--   3. Member numbers (223). One rehearsal for each night that happened in the period, from the day the
--      member joined the band to the day they left. A series not answered yet waits while it has nights
--      to come. Gigs, money, declined, and rehearsals that don't repeat: as before.
--   4. What was played stays played. A series has one answer, and it changes: 258 asks everybody again
--      when its time changes, someone says no from now on, it is called off to end it, a member leaves.
--      At that moment event_member_nights keeps the nights a member's yes had already counted, and the
--      day their present yes counts from; the numbers are those nights plus the ones since. Written only
--      by three triggers, on event_members, events and band_members; no app reads or writes it, but a
--      person's own copy of their data (bw_my_kept_nights).
--      Still not counted: a night taken out of the series, and the ones after its end. A series changed
--      or called off the day it was written is being corrected: nothing is kept of it.
--      With no row (what was there before 339) the count is the answer's of now, from the day they joined.
--      Something that fails there never stops the answer, the change or the member who leaves: it warns.
--
-- Seven live functions get a line or two in the body they have now, so what other migrations put there
-- stays: same rights, same search_path. One table more (no app can touch it) and four triggers, on
-- live_pack_status, event_members, events and band_members. No column or grant changes, and older apps read
-- and write the same columns. Idempotent. Needs 170, 178, 182, 198, 216, 223, 235 and 292.
-- Run one of 170, 178, 198, 223 or 235 again: run 339 again.
--
-- To take it off (the nights kept so far go with it: the numbers are the answer's of now again):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   f record;
--   r record;
--   v_was text;
--   v_def text;
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_339_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_339_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_339_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 339: % is not as 339 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_live_pack_status_told ON public.live_pack_status;
-- DROP TRIGGER IF EXISTS bw_event_member_nights ON public.event_members;
-- DROP TRIGGER IF EXISTS bw_event_0000_nights ON public.events;
-- DROP TRIGGER IF EXISTS bw_band_member_00_nights ON public.band_members;
-- DROP FUNCTION IF EXISTS public.bw_trg_event_member_nights(), public.bw_trg_event_nights(), public.bw_trg_band_member_nights(), public.bw_my_kept_nights(), public.bw_keep_nights(public.events, uuid[], date[], date, date, date), public.bw_nights_day(text, time, timestamptz), public.bw_nights_zone(uuid), public.bw_nights_rule(jsonb);
-- DROP TABLE IF EXISTS public.event_member_nights;
-- DROP FUNCTION IF EXISTS public.bw_339_lines(), public.bw_live_pack_downloaded(), public.bw_live_pack_night_passed(uuid), public.bw_event_nights(date, boolean, jsonb, date, date), public.bw_event_night_from(date, boolean, jsonb, date);
-- COMMIT;
-- @end
-- Check: supabase/checks/339_repeat_nights.sql. Test: supabase/tests/repeat_nights.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_event_next_day(date, boolean, jsonb, date)') IS NULL OR to_regprocedure('public.bw_sub_email_today(uuid)') IS NULL
     OR to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL OR to_regprocedure('public.bw_live_pack_on()') IS NULL
     OR to_regprocedure('public.bw_live_pack_mark_stale(uuid, uuid, uuid)') IS NULL OR to_regprocedure('public.bw_member_stats(uuid, date, date, date)') IS NULL THEN
    RAISE EXCEPTION '339 needs 198 (bw_live_pack_on), 216 (bw_band_time_zone), 223 (bw_member_stats), 235 (bw_live_pack_mark_stale) and 292 (bw_event_next_day, bw_sub_email_today)';
  END IF;
END
$guard$;

-- The first night on or after p_from. A first date that was taken out is no night (292 answers with it
-- while it is still ahead). Null: none left.
CREATE OR REPLACE FUNCTION public.bw_event_night_from(p_first date, p_repeats boolean, p_rule jsonb, p_from date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN x.night >= x.day THEN x.night END
    FROM (SELECT f.day, public.bw_event_next_day(p_first, p_repeats, p_rule, f.day) AS night
            FROM (SELECT CASE WHEN p_repeats AND p_first >= p_from AND jsonb_typeof(p_rule -> 'skip_dates') = 'array'
                               AND p_rule -> 'skip_dates' ? to_char(p_first, 'YYYY-MM-DD') THEN p_first + 1 ELSE p_from END AS day) f) x;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_night_from(date, boolean, jsonb, date) FROM PUBLIC, anon, authenticated;

-- Every night from p_from to p_to, both included, in order. 400 at most (a year of any rehearsal has
-- fewer): a made-up period of a thousand years can't keep the server busy.
CREATE OR REPLACE FUNCTION public.bw_event_nights(p_first date, p_repeats boolean, p_rule jsonb, p_from date, p_to date)
RETURNS date[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $f$
DECLARE
  v_nights date[] := '{}';
  v_night date := public.bw_event_night_from(p_first, p_repeats, p_rule, p_from);
BEGIN
  WHILE v_night <= p_to AND cardinality(v_nights) < 400 LOOP
    v_nights := v_nights || v_night;
    v_night := public.bw_event_night_from(p_first, p_repeats, p_rule, v_night + 1);
  END LOOP;
  RETURN v_nights;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_nights(date, boolean, jsonb, date, date) FROM PUBLIC, anon, authenticated;

-- A copy downloaded for a night that has passed isn't ready for the next one: marked, as 235 marks a changed setlist's.
CREATE OR REPLACE FUNCTION public.bw_live_pack_night_passed(p_event_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  WITH w AS MATERIALIZED (
    SELECT x.event_id, x.band_id, x.event_date FROM public.bw_live_pack_window_events(p_event_id) x
  ), z AS MATERIALIZED (
    SELECT b.band_id, public.bw_band_time_zone(b.band_id) AS zone FROM (SELECT DISTINCT w.band_id FROM w) b
  )
  UPDATE public.live_pack_status s
     SET partial = true
    FROM w
    JOIN z ON z.band_id = w.band_id
    JOIN public.events e ON e.id = w.event_id AND e.is_recurring
   WHERE s.event_id = w.event_id
     AND NOT s.partial
     AND public.bw_event_night_from(coalesce(e.event_date, e.date), true, e.recurrence_rule, (s.downloaded_at AT TIME ZONE z.zone)::date) < w.event_date;
$f$;
REVOKE ALL ON FUNCTION public.bw_live_pack_night_passed(uuid) FROM PUBLIC, anon, authenticated;

-- A copy written down by a phone: the person's last invitation to that series keeps it, for the next night. An
-- hour of difference between the phone's clock and the server's is no reason to forget it; an old copy written
-- again with its old day is no answer to a newer invitation.
CREATE OR REPLACE FUNCTION public.bw_live_pack_downloaded()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
BEGIN
  IF EXISTS (SELECT 1 FROM public.events e WHERE e.id = NEW.event_id AND e.is_recurring) THEN
    UPDATE public.notifications o
       SET data = o.data || jsonb_build_object('downloaded', NEW.downloaded_at)
     WHERE o.id = (SELECT i.id FROM public.notifications i
                    WHERE i.user_id = NEW.user_id AND i.type = 'live_pack_ready' AND i.data ->> 'kind' = 'invite' AND i.data ->> 'event_id' = NEW.event_id::text
                    ORDER BY i.created_at DESC LIMIT 1)
       AND NOT o.data ? 'downloaded'
       AND NEW.downloaded_at > o.created_at - interval '1 hour';
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- The phone's row is what counts: it is saved whatever happens here.
  RAISE WARNING 'bw_live_pack_downloaded: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_live_pack_downloaded() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_live_pack_status_told ON public.live_pack_status;
CREATE TRIGGER bw_live_pack_status_told
  AFTER INSERT OR UPDATE OF downloaded_at ON public.live_pack_status
  FOR EACH ROW EXECUTE FUNCTION public.bw_live_pack_downloaded();

-- ── 4. what was played stays played ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.event_member_nights (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  nights   date[] NOT NULL DEFAULT '{}',
  since    date NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_event_member_nights_user_id ON public.event_member_nights (user_id);
COMMENT ON TABLE public.event_member_nights IS 'A repeating rehearsal: the nights a member had played when their answer, the series or their place in the band changed, and the day their present yes counts from (339; infinity: out of the band). Written by triggers, read by bw_member_stats; no app touches it.';
ALTER TABLE public.event_member_nights ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_member_nights FROM PUBLIC, anon, authenticated;

-- The band's clock. bw_band_time_zone looks through every zone there is, 20 ms each time: too slow for one
-- answer after the other. What the band has was checked when it was written; one that fails is New York, as there.
CREATE OR REPLACE FUNCTION public.bw_nights_zone(p_band uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_zone text := coalesce((SELECT b.time_zone FROM public.bands b WHERE b.id = p_band), 'America/New_York');
BEGIN
  PERFORM now() AT TIME ZONE v_zone;
  RETURN v_zone;
EXCEPTION WHEN others THEN
  RETURN 'America/New_York';
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_nights_zone(uuid) FROM PUBLIC, anon, authenticated;

-- The first day whose night hasn't started, by the band's clock: tonight's has once its start is past.
-- Null for a series written less than a day ago: whoever changes it is still correcting it.
CREATE OR REPLACE FUNCTION public.bw_nights_day(p_zone text, p_start time, p_created timestamptz)
RETURNS date
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN p_created > x.at - interval '1 day' THEN NULL
              ELSE (x.at AT TIME ZONE p_zone)::date + CASE WHEN (x.at AT TIME ZONE p_zone)::time >= p_start THEN 1 ELSE 0 END END
    FROM (SELECT now() AS at) x;
$f$;
REVOKE ALL ON FUNCTION public.bw_nights_day(text, time, timestamptz) FROM PUBLIC, anon, authenticated;

-- The rule without the nights taken out one by one: those change no other night.
CREATE OR REPLACE FUNCTION public.bw_nights_rule(p_rule jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN jsonb_typeof(p_rule) = 'object' THEN p_rule - 'skip_dates' ELSE p_rule END;
$f$;
REVOKE ALL ON FUNCTION public.bw_nights_rule(jsonb) FROM PUBLIC, anon, authenticated;

-- The nights a yes has counted up to now, by the series as it was (p_event): for each member, from the day
-- they joined, or their yes counts from, to the last night that started, or the day they left. The series'
-- nights are worked out once for all of them. p_day: bw_nights_day's. p_since: from when their yes counts next.
CREATE OR REPLACE FUNCTION public.bw_keep_nights(p_event public.events, p_users uuid[], p_joined date[], p_left date, p_day date, p_since date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_from date;
  v_to date := least(p_day - 1, p_left);
  v_nights date[] := '{}';
BEGIN
  IF p_day IS NULL OR coalesce(cardinality(p_users), 0) = 0 THEN RETURN; END IF;
  IF NOT (coalesce(p_event.is_recurring, false) AND lower(coalesce(p_event.event_type::text, '')) = 'rehearsal')
     OR public.bw_event_status_cancelled(p_event.status::text) THEN
    -- It wasn't counting: only who has something kept counts from now on.
    UPDATE public.event_member_nights k SET since = greatest(k.since, p_since) WHERE k.event_id = p_event.id AND k.user_id = ANY (p_users);
    RETURN;
  END IF;
  SELECT min(greatest(p_event.event_date, u.joined, k.since)) INTO v_from
    FROM unnest(p_users, p_joined) AS u(id, joined)
    LEFT JOIN public.event_member_nights k ON k.event_id = p_event.id AND k.user_id = u.id;
  -- bw_event_nights stops at 400: the last seven years and a half of a weekly one.
  v_from := greatest(v_from, p_day - 2800);
  IF v_from <= v_to THEN
    v_nights := coalesce(public.bw_event_nights(p_event.event_date, true, p_event.recurrence_rule, v_from, v_to), '{}');
  END IF;
  INSERT INTO public.event_member_nights AS k (event_id, user_id, nights, since)
  SELECT p_event.id, u.id,
         ARRAY(SELECT n.night FROM unnest(v_nights) AS n(night)
                WHERE n.night >= coalesce(u.joined, n.night)
                  AND n.night >= coalesce((SELECT o.since FROM public.event_member_nights o WHERE o.event_id = p_event.id AND o.user_id = u.id), n.night)),
         p_since
    FROM unnest(p_users, p_joined) AS u(id, joined)
  ON CONFLICT (event_id, user_id) DO UPDATE
     SET nights = ARRAY(SELECT DISTINCT n.night FROM unnest(k.nights || excluded.nights) AS n(night) ORDER BY n.night),
         since = greatest(k.since, excluded.since);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_keep_nights(public.events, uuid[], date[], date, date, date) FROM PUBLIC, anon, authenticated;

-- An answer. A yes that ends keeps its nights. A yes after a no, even with something else in between, or
-- after one that ended, counts from that day. A first yes, however late, counts the nights since they
-- joined, as before. So no answers of theirs, in any order, count more than that first yes.
CREATE OR REPLACE FUNCTION public.bw_trg_event_member_nights()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_old text := CASE WHEN TG_OP <> 'INSERT' THEN lower(btrim(coalesce(to_jsonb(OLD) ->> 'status', ''))) ELSE '' END;
  v_new text := CASE WHEN TG_OP <> 'DELETE' THEN lower(btrim(coalesce(to_jsonb(NEW) ->> 'status', ''))) ELSE '' END;
  v_event uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_id ELSE NEW.event_id END;
  v_user uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  e public.events;
  v_zone text;
  v_day date;
  v_joined timestamptz;
BEGIN
  IF v_old = v_new OR v_user IS NULL THEN RETURN NULL; END IF;
  -- Its event, or the person, being deleted: their rows go too.
  SELECT * INTO e FROM public.events x WHERE x.id = v_event;
  IF NOT FOUND OR e.band_id IS NULL OR lower(coalesce(e.event_type::text, '')) <> 'rehearsal' THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user) THEN RETURN NULL; END IF;
  IF NOT coalesce(e.is_recurring, false)
     AND NOT EXISTS (SELECT 1 FROM public.event_member_nights k WHERE k.event_id = e.id AND k.user_id = v_user) THEN
    RETURN NULL;
  END IF;
  v_zone := public.bw_nights_zone(e.band_id);
  v_day := public.bw_nights_day(v_zone, coalesce(e.start_time, e."time"), e.created_at);
  IF v_day IS NULL THEN RETURN NULL; END IF;
  IF v_old = 'confirmed' THEN
    -- Out of the band: kept when they left.
    SELECT bm.joined_at INTO v_joined
      FROM public.band_members bm
     WHERE bm.band_id = e.band_id AND bm.user_id = v_user AND coalesce(bm.is_active, true) AND bm.left_at IS NULL
     LIMIT 1;
    IF FOUND THEN PERFORM public.bw_keep_nights(e, ARRAY[v_user], ARRAY[(v_joined AT TIME ZONE v_zone)::date], NULL, v_day, v_day); END IF;
  ELSIF 'declined' IN (v_old, v_new) THEN
    INSERT INTO public.event_member_nights AS k (event_id, user_id, since) VALUES (e.id, v_user, v_day)
    ON CONFLICT (event_id, user_id) DO UPDATE SET since = CASE WHEN k.since = 'infinity' THEN excluded.since ELSE greatest(k.since, excluded.since) END;
  ELSIF v_new = 'confirmed' THEN
    UPDATE public.event_member_nights k
       SET since = CASE WHEN k.since = 'infinity' THEN v_day ELSE greatest(k.since, v_day) END
     WHERE k.event_id = e.id AND k.user_id = v_user;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_event_member_nights: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_member_nights() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_event_member_nights ON public.event_members;
CREATE TRIGGER bw_event_member_nights
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.event_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_member_nights();

-- The series: another day, time, rule or type, called off, or back on. The nights so far are the old
-- series'. Tonight's counts by the start it had; moved to one already past, it doesn't count.
CREATE OR REPLACE FUNCTION public.bw_trg_event_nights()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_zone text;
  v_day date;
  v_users uuid[];
  v_joined date[];
BEGIN
  IF ROW(NEW.event_date, NEW.date, NEW.start_time, NEW."time", coalesce(NEW.is_recurring, false), public.bw_nights_rule(NEW.recurrence_rule), NEW.event_type::text, public.bw_event_status_cancelled(NEW.status::text))
     IS NOT DISTINCT FROM
     ROW(OLD.event_date, OLD.date, OLD.start_time, OLD."time", coalesce(OLD.is_recurring, false), public.bw_nights_rule(OLD.recurrence_rule), OLD.event_type::text, public.bw_event_status_cancelled(OLD.status::text)) THEN
    RETURN NULL;
  END IF;
  v_zone := public.bw_nights_zone(OLD.band_id);
  v_day := public.bw_nights_day(v_zone, coalesce(OLD.start_time, OLD."time"), OLD.created_at);
  IF v_day IS NULL THEN RETURN NULL; END IF;
  SELECT array_agg(m.user_id), array_agg(m.joined) INTO v_users, v_joined
    FROM (SELECT DISTINCT ON (em.user_id) em.user_id, (bm.joined_at AT TIME ZONE v_zone)::date AS joined
            FROM public.event_members em
            JOIN public.band_members bm ON bm.band_id = OLD.band_id AND bm.user_id = em.user_id AND coalesce(bm.is_active, true) AND bm.left_at IS NULL
           WHERE em.event_id = OLD.id AND lower(btrim(em.status::text)) = 'confirmed') m;
  PERFORM public.bw_keep_nights(OLD, v_users, v_joined, NULL, v_day,
                                greatest(v_day, public.bw_nights_day(v_zone, coalesce(NEW.start_time, NEW."time"), OLD.created_at)));
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_event_nights: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_event_nights() FROM PUBLIC, anon, authenticated;
-- "0000": first of all, before 258's question ("00_reask") puts the answers back.
DROP TRIGGER IF EXISTS bw_event_0000_nights ON public.events;
CREATE TRIGGER bw_event_0000_nights
  AFTER UPDATE OF event_date, date, start_time, "time", is_recurring, recurrence_rule, event_type, status ON public.events
  FOR EACH ROW WHEN (OLD.band_id IS NOT NULL AND (OLD.is_recurring OR NEW.is_recurring)
                     AND 'rehearsal' IN (lower(coalesce(OLD.event_type::text, '')), lower(coalesce(NEW.event_type::text, ''))))
  EXECUTE FUNCTION public.bw_trg_event_nights();

-- The band: who leaves keeps what they played; who comes back counts from that day.
CREATE OR REPLACE FUNCTION public.bw_trg_band_member_nights()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  v_was boolean := coalesce(OLD.is_active, true) AND OLD.left_at IS NULL;
  v_is boolean := false;
  v_zone text;
  v_day date;
  v_joined date[];
  e public.events;
BEGIN
  IF TG_OP = 'UPDATE' THEN v_is := coalesce(NEW.is_active, true) AND NEW.left_at IS NULL; END IF;
  IF v_was = v_is OR OLD.user_id IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.user_id) THEN RETURN NULL; END IF;
  v_zone := public.bw_nights_zone(OLD.band_id);
  v_joined := ARRAY[(OLD.joined_at AT TIME ZONE v_zone)::date];
  FOR e IN SELECT x.* FROM public.events x
            WHERE x.band_id = OLD.band_id AND x.is_recurring AND lower(coalesce(x.event_type::text, '')) = 'rehearsal'
              AND EXISTS (SELECT 1 FROM public.event_members em WHERE em.event_id = x.id AND em.user_id = OLD.user_id AND lower(btrim(em.status::text)) = 'confirmed') LOOP
    v_day := public.bw_nights_day(v_zone, coalesce(e.start_time, e."time"), e.created_at);
    CONTINUE WHEN v_day IS NULL;
    IF v_was THEN
      -- A row deleted: the next one brings its own day. One only put aside: nothing counts until it is back.
      PERFORM public.bw_keep_nights(e, ARRAY[OLD.user_id], v_joined, NULL, v_day, CASE WHEN TG_OP = 'DELETE' THEN v_day ELSE 'infinity'::date END);
    ELSIF EXISTS (SELECT 1 FROM public.event_member_nights k WHERE k.event_id = e.id AND k.user_id = OLD.user_id) THEN
      UPDATE public.event_member_nights k SET since = v_day WHERE k.event_id = e.id AND k.user_id = OLD.user_id AND k.since = 'infinity';
    ELSIF OLD.left_at IS NOT NULL THEN
      -- Left before 339, with the day written.
      PERFORM public.bw_keep_nights(e, ARRAY[OLD.user_id], v_joined, (OLD.left_at AT TIME ZONE v_zone)::date, v_day, v_day);
    END IF;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_band_member_nights: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_band_member_nights() FROM PUBLIC, anon, authenticated;
-- "00": before 292's, which turns their answers to no.
DROP TRIGGER IF EXISTS bw_band_member_00_nights ON public.band_members;
CREATE TRIGGER bw_band_member_00_nights
  AFTER UPDATE OF is_active, left_at OR DELETE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_band_member_nights();

-- A person's own copy of their data ("Export my data"): their kept nights, nobody else's.
CREATE OR REPLACE FUNCTION public.bw_my_kept_nights()
RETURNS TABLE (event_id uuid, nights date[], counts_from date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT k.event_id, k.nights, nullif(k.since, 'infinity') FROM public.event_member_nights k WHERE k.user_id = auth.uid() ORDER BY k.event_id;
$f$;
REVOKE ALL ON FUNCTION public.bw_my_kept_nights() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_kept_nights() TO authenticated;

-- What changes in the live functions, line by line. Kept, so the undo and the check read the same list.
CREATE OR REPLACE FUNCTION public.bw_339_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- The window: the next night, by the band's day (read once per band).
    ('public.bw_live_pack_window_events(uuid)', $a$  SELECT e.id, e.band_id, coalesce(e.event_date, e.date),
$a$,
     $b$  WITH d AS MATERIALIZED (
    SELECT b.id, public.bw_sub_email_today(b.id) AS today
      FROM (SELECT DISTINCT x.band_id AS id FROM public.events x
             WHERE x.band_id IS NOT NULL AND x.setlist_id IS NOT NULL AND (p_event_id IS NULL OR x.id = p_event_id)
               AND (x.is_recurring OR coalesce(x.event_date, x.date) BETWEEN current_date - 1 AND current_date + 8)) b
  )
  SELECT e.id, e.band_id, n.night,
$b$),
    ('public.bw_live_pack_window_events(uuid)', $a$    FROM public.events e
   WHERE e.band_id IS NOT NULL
$a$,
     $b$    FROM public.events e
    -- 339: the next night of one that repeats.
    JOIN d ON d.id = e.band_id
    CROSS JOIN LATERAL (SELECT public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, d.today) AS night) n
   WHERE e.band_id IS NOT NULL
$b$),
    -- The app offers "Remind" by the server's day: up to the later of the two, so it is never refused.
    ('public.bw_live_pack_window_events(uuid)', $a$     AND coalesce(e.event_date, e.date) BETWEEN current_date AND current_date + 7
$a$,
     $b$     AND (e.is_recurring OR coalesce(e.event_date, e.date) >= current_date - 1)
     AND n.night <= greatest(d.today, current_date) + 7
$b$),
    -- The refresh after a change: the same window.
    ('public.bw_live_pack_queue(uuid, uuid)', $a$  SELECT e.id
    FROM public.events e
   WHERE e.band_id IS NOT NULL
$a$,
     $b$  WITH d AS MATERIALIZED (
    SELECT b.id, public.bw_sub_email_today(b.id) AS today
      FROM (SELECT DISTINCT x.band_id AS id FROM public.events x
             WHERE x.band_id IS NOT NULL
               AND (x.setlist_id = p_setlist_id
                    OR x.setlist_id IN (SELECT ss.setlist_id FROM public.setlist_songs ss WHERE ss.song_id = p_song_id))) b
  )
  SELECT e.id
    FROM public.events e
    -- 339: the next night of one that repeats.
    JOIN d ON d.id = e.band_id
    CROSS JOIN LATERAL (SELECT public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, d.today) AS night) n
   WHERE e.band_id IS NOT NULL
$b$),
    ('public.bw_live_pack_queue(uuid, uuid)', $a$     AND coalesce(e.event_date, e.date) BETWEEN current_date AND current_date + 7
$a$,
     $b$     AND (e.is_recurring OR coalesce(e.event_date, e.date) >= current_date - 1)
     AND n.night <= greatest(d.today, current_date) + 7
$b$),
    -- A copy of a changed setlist isn't ready while the series still has a night.
    ('public.bw_live_pack_mark_stale(uuid, uuid, uuid)', $a$          AND coalesce(e.event_date, e.date) >= current_date - 1
$a$,
     $b$          AND public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, current_date - 1) IS NOT NULL
$b$),
    -- The invitation says which night it is about.
    ('public.bw_live_pack_invite_row(uuid, uuid, uuid, date, boolean, text, int, text, int)', $a$      'event_id', p_event,
      'songs', p_songs,
$a$,
     $b$      'event_id', p_event,
      'night', to_char(p_date, 'YYYY-MM-DD'),
      'songs', p_songs,
$b$),
    -- Before an admin's Remind: a copy of a past night is no reason to refuse it.
    ('public.bw_live_pack_remind(uuid, uuid)', $a$  IF EXISTS (SELECT 1 FROM public.live_pack_status s WHERE s.event_id = p_event_id AND s.user_id = p_user_id AND NOT s.partial) THEN
$a$,
     $b$  PERFORM public.bw_live_pack_night_passed(p_event_id);
  IF EXISTS (SELECT 1 FROM public.live_pack_status s WHERE s.event_id = p_event_id AND s.user_id = p_user_id AND NOT s.partial) THEN
$b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$  n int := 0;
$a$,
     $b$  n int := 0;
  v_band uuid;
  v_today date;
$b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$  FOR r IN
    SELECT w.*, m.u, coalesce(pr.live_pack_auto, false) AS auto,
$a$,
     $b$  PERFORM public.bw_live_pack_night_passed(p_event_id);
  FOR r IN
    SELECT w.*, m.u, coalesce(pr.live_pack_auto, false) AS auto,
           -- 339: one that repeats is offered once; its next nights only to who downloaded since the last time.
           coalesce(e.is_recurring, false) AS repeats,
           w.event_date = public.bw_event_night_from(coalesce(e.event_date, e.date), true, e.recurrence_rule, coalesce(e.event_date, e.date)) AS first_night,
           -- Their last invitation says it; a copy from before 339 is still on its own row.
           EXISTS (SELECT 1 FROM (SELECT o.data, o.created_at FROM public.notifications o
                                   WHERE o.user_id = m.u AND o.type = 'live_pack_ready' AND o.data ->> 'kind' = 'invite' AND o.data ->> 'event_id' = w.event_id::text
                                   ORDER BY o.created_at DESC LIMIT 1) i
                    WHERE i.data ? 'downloaded'
                       OR EXISTS (SELECT 1 FROM public.live_pack_status s WHERE s.event_id = w.event_id AND s.user_id = m.u AND s.downloaded_at > i.created_at)) AS downloaded,
           EXISTS (SELECT 1 FROM public.notifications o
                    WHERE o.user_id = m.u AND o.type = 'live_pack_ready' AND o.data ->> 'kind' = 'invite' AND o.data ->> 'event_id' = w.event_id::text
                      -- An invitation from before 339 has no night: it was the first one's.
                      AND coalesce(o.data ->> 'night', to_char(coalesce(e.event_date, e.date), 'YYYY-MM-DD')) = to_char(w.event_date, 'YYYY-MM-DD')) AS told,
$b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$      FROM public.bw_live_pack_window_events(p_event_id) w
      CROSS JOIN LATERAL unnest($a$,
     $b$      FROM public.bw_live_pack_window_events(p_event_id) w
      JOIN public.events e ON e.id = w.event_id
      CROSS JOIN LATERAL unnest($b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$    IF r.sent = 0 THEN
$a$,
     $b$    IF r.band_id IS DISTINCT FROM v_band THEN
      v_band := r.band_id;
      v_today := public.bw_sub_email_today(r.band_id);
    END IF;
    IF r.sent = 0 OR (r.repeats AND NOT r.told AND r.downloaded) THEN
$b$),
    ('public.bw_live_pack_invite_sweep(uuid)', $a$    ELSIF r.sent = 1 AND r.event_date = current_date + 1 AND $a$,
     $b$    ELSIF r.sent = 1 AND (r.first_night OR NOT r.repeats) AND r.event_date = v_today + 1 AND $b$),
    -- Member numbers: a rehearsal that repeats brings its nights in the period.
    -- Worked out once (materialized), not again for each member.
    ('public.bw_member_stats(uuid, date, date, date)', $a$  WITH ev AS (
$a$,
     $b$  WITH ev AS MATERIALIZED (
$b$),
    ('public.bw_member_stats(uuid, date, date, date)', $a$           lower(coalesce(e.status::text, '')) AS ev_status
    FROM events e
    WHERE e.band_id = p_band_id
      AND e.event_date BETWEEN p_from AND p_to
$a$,
     $b$           lower(coalesce(e.status::text, '')) AS ev_status,
           s.nights
    FROM events e
    -- 339: its nights in the period; null for a gig and for one that doesn't repeat.
    CROSS JOIN LATERAL (
      SELECT CASE WHEN e.is_recurring AND lower(coalesce(e.event_type::text, '')) = 'rehearsal'
                  THEN public.bw_event_nights(e.event_date, true, e.recurrence_rule, p_from, p_to) END AS nights
      OFFSET 0
    ) s
    WHERE e.band_id = p_band_id
      AND CASE WHEN s.nights IS NULL THEN e.event_date BETWEEN p_from AND p_to ELSE cardinality(s.nights) > 0 END
$b$),
    -- What is still to answer: up to its last night in the period.
    ('public.bw_member_stats(uuid, date, date, date)', $a$           ev.event_date,
           ev.is_rehearsal,
$a$,
     $b$           coalesce(ev.nights[cardinality(ev.nights)], ev.event_date) AS event_date,
           ev.nights,
           (SELECT k.since FROM event_member_nights k WHERE k.event_id = em.event_id AND k.user_id = em.user_id) AS since,
           ev.is_rehearsal,
$b$),
    ('public.bw_member_stats(uuid, date, date, date)', $a$    FROM mine m
  )
$a$,
     $b$    FROM mine m
  ),
  -- 339: the nights kept from before an answer, the series or their place in the band changed. Not one
  -- taken out since, nor after the series' end.
  kept AS (
    SELECT k.user_id, count(*)::int AS nights
      FROM event_member_nights k
      JOIN events e ON e.id = k.event_id
      CROSS JOIN LATERAL unnest(k.nights) AS n(night)
     WHERE e.band_id = p_band_id
       AND n.night BETWEEN p_from AND p_to AND n.night < p_today
       AND NOT (jsonb_typeof(e.recurrence_rule -> 'skip_dates') IS NOT DISTINCT FROM 'array' AND e.recurrence_rule -> 'skip_dates' ? to_char(n.night, 'YYYY-MM-DD'))
       AND to_char(n.night, 'YYYY-MM-DD') <= coalesce(substring(e.recurrence_rule ->> 'until' FROM '^[0-9]{4}-[0-9]{2}-[0-9]{2}'), '9999')
     GROUP BY k.user_id
  )
$b$),
    ('public.bw_member_stats(uuid, date, date, date)', $a$         count(*) FILTER (WHERE r.is_rehearsal AND NOT r.cancelled AND r.answer = 'confirmed' AND r.event_date < p_today)::int AS rehearsals,
$a$,
     $b$         -- 339: the nights that happened while they were in the band, since their present yes, and the kept ones.
         (coalesce(sum(CASE WHEN r.nights IS NULL THEN (r.event_date < p_today AND r.event_date >= coalesce(r.since, r.event_date))::int
                           ELSE (SELECT count(*)::int FROM unnest(r.nights) AS n(night)
                                  WHERE n.night < p_today
                                    AND n.night >= coalesce(r.since, n.night)
                                    AND n.night >= coalesce((bm.joined_at AT TIME ZONE (SELECT public.bw_band_time_zone(p_band_id)))::date, n.night)
                                    AND n.night <= coalesce((bm.left_at AT TIME ZONE (SELECT public.bw_band_time_zone(p_band_id)))::date, n.night)) END)
                  FILTER (WHERE r.is_rehearsal AND NOT r.cancelled AND r.answer = 'confirmed'), 0)
          + coalesce((SELECT kept.nights FROM kept WHERE kept.user_id = bm.user_id), 0))::int AS rehearsals,
$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_339_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  -- A function's lines go in together: one alone names what another brings.
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_339_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_339_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
        RAISE EXCEPTION '339: % is not as expected (%)', r.fn, r.was;
      END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

COMMIT;
