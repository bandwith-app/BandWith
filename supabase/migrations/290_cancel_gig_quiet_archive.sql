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
-- Goes AFTER 298. Re-creates 178's bw_trg_event_changed and 298's
-- bw_trg_deputy_gig_changed (its whole body, one condition changed) with the
-- same signatures, SECURITY DEFINER and search_path; their triggers are left
-- as they are. New helper bw_event_over (no grant to anyone: the triggers call
-- it). No table, column, policy or row is changed; no grant changes.
-- Needs 178 (bw_trg_event_changed, bw_event_quote_private), 216
-- (bw_band_time_zone) and 298 (bw_trg_deputy_gig_changed, bw_sub_email_back_on,
-- bw_sub_email_stop_gig).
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
    v_recipients := public.bw_event_recipient_ids(NEW.id, NEW.band_id, false);
    PERFORM public.bw_notify(v_recipients, NEW.band_id, 'event_update',
      v_label || ' back on', NEW.title || ' · ' || v_when || ' is on again.',
      v_data || jsonb_build_object('back_on', true, 'restored', true), NEW.id, 'event');
    RETURN NEW;
  END IF;

  IF NEW.status::text IS DISTINCT FROM OLD.status::text AND NEW.status::text = 'confirmed'
     AND coalesce(OLD.status::text, 'draft') IN ('draft', 'pending', 'tentative') THEN
    v_recipients := public.bw_event_recipient_ids(NEW.id, NEW.band_id, v_is_quote);
    PERFORM public.bw_notify(v_recipients, NEW.band_id, 'event_confirmed',
      v_label || ' confirmed', NEW.title || ' · ' || v_when || ' is on. Check your lineup and times.',
      v_data || jsonb_build_object('gig_confirmed', true), NEW.id, 'event');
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

  IF array_length(v_changes, 1) > 0 THEN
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

-- 298's, whole, with one change: when a deleted gig is over (290, in the DELETE branch).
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
       AND NOT public.bw_b8_event_past(NEW.band_id, coalesce(OLD.event_date, OLD.date), OLD.is_recurring) THEN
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
     OR (public.bw_b8_event_past(NEW.band_id, coalesce(NEW.event_date, NEW.date), NEW.is_recurring)
         AND public.bw_b8_event_past(NEW.band_id, coalesce(OLD.event_date, OLD.date), OLD.is_recurring)) THEN
    -- Called off by mistake a moment ago, then marked as played: no "cancelled".
    IF coalesce(OLD.status, '') = 'cancelled' THEN
      PERFORM public.bw_sub_email_stop_gig(q.id, 'cancelled') FROM public.deputy_requests q WHERE q.event_id = NEW.id;
    END IF;
    RETURN NEW;
  END IF;

  -- 290 (Dec 20 feedback #75): the gig is back on after "Cancel gig": a sub
  -- who said yes is confirmed again, one still asked is asked again. By email
  -- without an account; the waiting "cancelled" of one who joined since stops too.
  IF coalesce(OLD.status, '') = 'cancelled' AND coalesce(NEW.status, '') <> 'cancelled' THEN
    FOR r IN SELECT q.id, q.status, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
              WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
      PERFORM public.bw_sub_email_back_on(r.id, CASE WHEN v_address AND r.status = 'available' AND NOT ('venue' = ANY (v_changes))
                                                     THEN array_append(v_changes, 'address'::text) ELSE v_changes END);
      IF r.user_id IS NOT NULL THEN
        PERFORM public.bw_deputy_notify(r.id, CASE WHEN r.status = 'available' THEN 'recap' ELSE 'request' END);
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
       AND NOT public.bw_b8_event_past(NEW.band_id, coalesce(NEW.event_date, NEW.date), NEW.is_recurring)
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
