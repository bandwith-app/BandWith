-- ============================================================================
-- 341: a notice of a repeating rehearsal says its next night (2.0)
-- ----------------------------------------------------------------------------
-- What was there: a repeating rehearsal is one row, dated on its first night. The notices that read that date said
-- it months later: "Tuesday rehearsal · Tue, Sep 1 has been cancelled" in December. And nobody was told they are the
-- stage manager of a series once its first night had passed: its date was "gone by".
--
-- Now one rule, bw_event_notice_day, for every notice that names an event's day:
--   what doesn't repeat            its own date, letter by letter as before
--   it repeats                     its next night from the band's own today (tonight's still counts), without the nights
--                                  taken out
--   it repeats, no night is left   the last one it had
-- A notice about one night (195's occurrence_date, the day-before reminder, "only this date") keeps naming that night.
--
-- Where it goes:
--   bw_trg_event_changed                cancelled, deleted, back on, confirmed, new time / place: the English text and
--                                       the date in the data (what the notice's page shows)
--   bw_trg_server_notification_text     the same notices in Italian, Spanish, French, German, Portuguese
--   bw_trg_stage_manager_notify         told while there is a night to come, and that night is said
--   bw_trg_event_b8_mark, _put_back     "New time" and "Back as planned" of a series that has ended (its next night
--                                       was right already)
--   bw_trg_event_details_notice, bw_trg_deputy_gig_changed     the date in the data of "New name / notes"
--   bw_deputy_notify, _covered_notify, _booked_notify, bw_deputy_request_reply, bw_trg_deputy_notification_text
--                                       subs: withdrawn, covered, "will cover for you", and the answer the admins read
--   bw_trg_app_notification_text        the notices an app writes, in the five languages (a clash of dates)
--   bw_trg_app_notice_next_night (new)  the notices an app writes with the first night's date (1.1.0 too): an invitation
--                                       to someone added later, taken off the lineup, dropped out, a clash of dates.
--                                       Only if the date is the series' first one and is gone by; its words change in
--                                       the text, and in the data. A notice with another date is left as it is, and so
--                                       are the words of others in it: a member's note, the rehearsal's name.
--
-- Who may read it. An account can write itself a notice, and the texts above read the event by the id in it: with the id
-- of an event (someone who left the band has it) it read back the name, the day and the time. So a notice an app writes
-- names an event only if who writes it is in that band, made that event of their own, or was asked to sub for it
-- (bw_trg_notice_whose_event, before every other); for anyone else the id is taken out, and the words stay theirs. A row
-- left on the lineup isn't enough: only the band's members can be put there (231), so it is of someone who left.
-- The same with a poll's id, which gave its title and who proposed it: only who is in its band names it.
-- What a function or a trigger writes, and the server, are not looked at.
--
-- One way to write a day, the app's (dateName, src/lib/i18n), in the bell and in the push:
--   "Tue, Sep 1"                   and not "Tue, Sep 01" (the stage manager, a sub covered or booked)
--   "mar, 1 sept", "mar. 1 sept", "Di., 1. Sept", "ter., 1 de set"     bw_i18n_short_date, which wrote "mar 1 sept",
--                                  "mar 1 sept", "Di 1. Sep", "ter 1 set"; "mar 1 set" was right already
-- Looked at, nothing to change: to-dos (308) and chat name no date; polls name the day voted; 291's subs of a
-- rehearsal, 292's and 298's emails, 258, 265 and 290's "asked again", 301's reminders and 339's offline copies say
-- the next night already; member fees are only for gigs, which don't repeat. The push repeats the notice's text (309, 337).
--
-- What doesn't change: who is told and when (but the stage manager of a series), the order of the triggers, the keys in
-- the data (no occurrence_date added: a tap opens the same page, 1.1.0's too), 290's lines, 298's merge, 337's "said
-- once". Notices already in the bell stay as they were written.
--
-- 24 lines change in the live bodies (which are 323's, 298's, 291's ... whatever wrote them last); the rest stays as
-- it is, with its rights. Additive: no row changed, no grant given. Idempotent.
-- Needs 086, 088, 182, 195, 253, 259, 288, 290, 292, 298 and 323. Doesn't need 339.
-- Run one of 086, 088, 195, 253, 259, 288, 290, 292, 298 or 323 again: run 341 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $o$
-- BEGIN
--   -- 342's emails to a sub ask bw_event_notice_day: without it they would fail.
--   IF to_regprocedure('public.bw_342_lines()') IS NOT NULL THEN RAISE EXCEPTION 'undo 341: take 342 off first'; END IF;
-- END
-- $o$;
-- DROP TRIGGER IF EXISTS bw_notifications_0_next_night ON public.notifications;
-- DROP TRIGGER IF EXISTS bw_notifications_00_whose_event ON public.notifications;
-- DO $u$
-- DECLARE
--   f record;
--   r record;
--   v_was text;
--   v_def text;
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_341_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_341_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_341_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 341: % is not as 341 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_341_lines(), public.bw_trg_app_notice_next_night(), public.bw_trg_notice_whose_event(), public.bw_event_notice_day(date, boolean, jsonb, uuid);
-- COMMIT;
-- @end
-- Check: supabase/checks/341_notice_next_night.sql. Test: supabase/tests/notice_next_night.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(x, ', ') INTO v_missing FROM unnest(ARRAY[
    'public.bw_calendar_next_occurrence(jsonb, date, date)', 'public.bw_calendar_monthly_date(date, integer)',
    'public.bw_sub_email_today(uuid)', 'public.bw_i18n_short_date(date, text)',
    'public.bw_trg_event_changed()', 'public.bw_trg_server_notification_text()', 'public.bw_trg_app_notification_text()',
    'public.bw_trg_stage_manager_notify()', 'public.bw_trg_event_b8_mark()', 'public.bw_trg_event_b8_put_back()',
    'public.bw_trg_event_details_notice()', 'public.bw_trg_deputy_gig_changed()', 'public.bw_trg_deputy_notification_text()',
    'public.bw_deputy_request_reply(text, text, text)', 'public.bw_deputy_notify(uuid, text, text[])',
    'public.bw_deputy_covered_notify(uuid)', 'public.bw_deputy_booked_notify(uuid)']) x
   WHERE to_regprocedure(x) IS NULL;
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '341 needs 086, 088, 182, 195, 253, 259, 288, 290, 292, 298 and 323: % is missing', v_missing;
  END IF;
END
$guard$;

-- The day a notice says of an event.
CREATE OR REPLACE FUNCTION public.bw_event_notice_day(p_first date, p_repeats boolean, p_rule jsonb, p_band uuid)
RETURNS date
LANGUAGE plpgsql
VOLATILE
SET search_path TO 'public'
AS $f$
DECLARE
  v_freq text;
  v_every int := 1;
  v_count int := 1000;
  v_until text;
  v_skip jsonb;
  v_today date;
  v_kept text;
  v_cur date;
  v_out date;
  v_last date;
BEGIN
  IF p_first IS NULL OR NOT coalesce(p_repeats, false) OR jsonb_typeof(p_rule) IS DISTINCT FROM 'object' THEN RETURN p_first; END IF;
  v_freq := lower(coalesce(p_rule ->> 'freq', p_rule ->> 'frequency', ''));
  IF v_freq NOT IN ('weekly', 'biweekly', 'monthly') THEN RETURN p_first; END IF;
  -- The band's today, read once in a save: its time zone is slow to read, and a big lineup is a notice each.
  v_kept := coalesce(current_setting('bw.notice_today', true), '');
  IF p_band IS NOT NULL AND split_part(v_kept, ' ', 1) = p_band::text THEN
    v_today := split_part(v_kept, ' ', 2)::date;
  ELSE
    v_today := public.bw_sub_email_today(p_band);
    PERFORM set_config('bw.notice_today', coalesce(p_band::text, '') || ' ' || v_today, true);
  END IF;
  v_cur := public.bw_calendar_next_occurrence(p_rule, p_first, v_today);
  IF v_cur IS NOT NULL THEN RETURN v_cur; END IF;
  -- None left: the last night before today, the rule read as 182 and 291 (bw_sub_series) read it.
  v_skip := CASE WHEN jsonb_typeof(p_rule -> 'skip_dates') = 'array' THEN p_rule -> 'skip_dates' ELSE '[]'::jsonb END;
  IF (p_rule ->> 'interval') ~ '^\d{1,2}$' AND (p_rule ->> 'interval')::int BETWEEN 1 AND 52 THEN v_every := (p_rule ->> 'interval')::int; END IF;
  IF (p_rule ->> 'count') ~ '^\d{1,4}$' AND (p_rule ->> 'count')::int BETWEEN 1 AND 1000 THEN v_count := (p_rule ->> 'count')::int; END IF;
  v_until := substring(coalesce(p_rule ->> 'until', '') FROM '^(\d{4}-\d{2}-\d{2})');
  FOR i IN 0..v_count LOOP
    v_cur := CASE WHEN i = 0 THEN p_first
                  WHEN v_freq = 'weekly' THEN p_first + 7 * v_every * i
                  WHEN v_freq = 'biweekly' THEN p_first + 14 * i
                  ELSE public.bw_calendar_monthly_date(p_first, v_every * i) END;
    EXIT WHEN v_cur >= v_today OR (i > 0 AND v_until IS NOT NULL AND to_char(v_cur, 'YYYY-MM-DD') > v_until);
    IF v_skip ? to_char(v_cur, 'YYYY-MM-DD') THEN v_out := v_cur; ELSE v_last := v_cur; END IF;
  END LOOP;
  -- Every night taken out: the last of those.
  RETURN coalesce(v_last, v_out, p_first);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_event_notice_day(date, boolean, jsonb, uuid) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION public.bw_event_notice_day(date, boolean, jsonb, uuid) IS
  'The day a notice says of an event (341): its own; of a repeating one the next night from the band''s today, or the last it had.';

-- A notice an app writes names an event only if it is one of theirs: the texts read the event by this id.
CREATE OR REPLACE FUNCTION public.bw_trg_notice_whose_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  k text;
  v_id uuid;
BEGIN
  FOREACH k IN ARRAY ARRAY['event_id', 'deputy_request_id', 'poll_id'] LOOP
    CONTINUE WHEN coalesce(NEW.data ->> k, '') = '';
    BEGIN
      v_id := (NEW.data ->> k)::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      CONTINUE; -- Not an id: nothing can be read with it.
    END;
    IF k = 'poll_id' THEN
      -- A poll of rehearsal dates: its title and who proposed it are the band's.
      IF EXISTS (SELECT 1 FROM public.rehearsal_polls p WHERE p.id = v_id AND NOT coalesce(public.bw_is_band_member(p.band_id), false)) THEN
        NEW.data := NEW.data - k;
      END IF;
      CONTINUE;
    END IF;
    IF k = 'deputy_request_id' THEN SELECT r.event_id INTO v_id FROM public.deputy_requests r WHERE r.id = v_id; END IF;
    IF EXISTS (SELECT 1 FROM public.events e
                WHERE e.id = v_id
                  AND NOT coalesce(public.bw_is_band_member(e.band_id), false)
                  AND NOT (e.band_id IS NULL AND e.created_by IS NOT DISTINCT FROM auth.uid())
                  AND NOT EXISTS (SELECT 1 FROM public.deputy_requests r JOIN public.band_deputies s ON s.id = r.deputy_id
                                   WHERE r.event_id = e.id AND r.band_id = e.band_id AND s.band_id = e.band_id AND s.user_id = auth.uid())) THEN
      NEW.data := NEW.data - k;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_notice_whose_event() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_notifications_00_whose_event ON public.notifications;
-- current_user: an app's own insert. In a function of ours it is the owner, and the edge functions are service_role.
CREATE TRIGGER bw_notifications_00_whose_event BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (current_user IN ('authenticated', 'anon') AND jsonb_typeof(NEW.data) = 'object')
  EXECUTE FUNCTION public.bw_trg_notice_whose_event();

-- A notice an app writes says the date the app gave it: of a series, 1.1.0 (and some pages of 2.0) give the first one.
CREATE OR REPLACE FUNCTION public.bw_trg_app_notice_next_night()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_said text := left(d ->> 'event_date', 10);
  v_first date;
  v_day date;
  v_repeats boolean;
  v_rule jsonb;
  v_band uuid;
  v_name text;
  v_lang text;
  v_theirs text[];
  v_was text;
BEGIN
  -- What a trigger writes has its day already.
  IF pg_trigger_depth() > 1 OR coalesce(d ->> 'event_id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RETURN NEW; END IF;
  SELECT coalesce(e.event_date, e.date), coalesce(e.is_recurring, false), e.recurrence_rule, e.band_id, nullif(e.title::text, '')
    INTO v_first, v_repeats, v_rule, v_band, v_name
    FROM public.events e
   WHERE e.id = (d ->> 'event_id')::uuid AND (NEW.band_id IS NULL OR e.band_id = NEW.band_id);
  IF v_repeats IS NOT TRUE OR v_first IS NULL OR (coalesce(v_said, '') <> '' AND v_said <> to_char(v_first, 'YYYY-MM-DD')) THEN RETURN NEW; END IF;
  -- The first night still to come, and not taken out: right as it is.
  v_day := public.bw_event_notice_day(v_first, v_repeats, v_rule, v_band);
  IF v_day = v_first THEN RETURN NEW; END IF;

  IF d ->> 'kind' = 'lineup_removed' THEN
    -- "… “Tuesday rehearsal” (Tue, Sep 1). You no longer …", in the reader's language: the last thing in brackets.
    SELECT lower(left(btrim(p.preferred_language), 2)) INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
    IF coalesce(v_said, '') <> '' THEN
      NEW.body := regexp_replace(NEW.body, '\(([^()]*\m' || extract(day FROM v_first)::int || '\M[^()]*)\)([^()]*)$',
                                 '(' || public.bw_i18n_short_date(v_day, coalesce(v_lang, 'en')) || ')\2');
    END IF;
  ELSE
    -- The apps' English ("Tue, Sep 1"); the other languages are written after this, from the data. Not in a member's note
    -- (in quotes; data.note since 1.1.0) nor in the rehearsal's name: set aside, and put back as they were.
    v_was := to_char(v_first, 'Dy, Mon FMDD');
    v_theirs := ARRAY['“' || (d ->> 'note') || '”', '"' || (d ->> 'note') || '"', d ->> 'event_title', v_name];
    FOR i IN 1..4 LOOP
      CONTINUE WHEN coalesce(strpos(v_theirs[i], v_was), 0) = 0;
      NEW.title := replace(NEW.title, v_theirs[i], chr(i));
      NEW.body := replace(NEW.body, v_theirs[i], chr(i));
    END LOOP;
    NEW.title := regexp_replace(NEW.title, '\m' || v_was || '\M', to_char(v_day, 'Dy, Mon FMDD'), 'g');
    NEW.body := regexp_replace(NEW.body, '\m' || v_was || '\M', to_char(v_day, 'Dy, Mon FMDD'), 'g');
    FOR i IN REVERSE 4..1 LOOP
      CONTINUE WHEN coalesce(strpos(v_theirs[i], v_was), 0) = 0;
      NEW.title := replace(NEW.title, chr(i), v_theirs[i]);
      NEW.body := replace(NEW.body, chr(i), v_theirs[i]);
    END LOOP;
  END IF;
  IF coalesce(v_said, '') <> '' THEN NEW.data := d || jsonb_build_object('event_date', v_day); END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never lose a notice over its date.
  RAISE WARNING 'bw_trg_app_notice_next_night: %', SQLERRM;
  RETURN NEW;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_app_notice_next_night() FROM PUBLIC, anon, authenticated;
-- Before 288's words (bw_notifications_app_text), which read the date from the data.
DROP TRIGGER IF EXISTS bw_notifications_0_next_night ON public.notifications;
CREATE TRIGGER bw_notifications_0_next_night BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type IN ('event_invite', 'event_confirmed', 'member_dropped_out', 'event_update') AND coalesce(NEW.data ->> 'server', '') <> 'true')
  EXECUTE FUNCTION public.bw_trg_app_notice_next_night();

-- What changes in the live functions, line by line. Kept, so the undo and the check read the same list.
CREATE OR REPLACE FUNCTION public.bw_341_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- Cancelled, deleted, back on, confirmed, new time / place: the English, and the date in the data.
    ('public.bw_trg_event_changed()', $a$  v_when text;
$a$, $b$  v_when text;
  v_day date; -- 341
$b$),
    ('public.bw_trg_event_changed()', $a$  v_when := coalesce(to_char(ev.event_date, 'Dy, Mon FMDD'), 'date TBD') ||$a$,
     $b$  -- 341: a repeating one, its next night (or the last it had).
  v_day := public.bw_event_notice_day(ev.event_date, ev.is_recurring, ev.recurrence_rule, ev.band_id);
  v_when := coalesce(to_char(v_day, 'Dy, Mon FMDD'), 'date TBD') ||$b$),
    ('public.bw_trg_event_changed()', $a$    'event_date', ev.event_date,$a$, $b$    'event_date', v_day,$b$),
    -- The same notices in the other five languages. occurrence_date still wins (195).
    ('public.bw_trg_server_notification_text()', $a$e.event_type::text, coalesce(e.event_date, e.date)::date, e.start_time::time$a$,
     $b$e.event_type::text, public.bw_event_notice_day(coalesce(e.event_date, e.date)::date, e.is_recurring, e.recurrence_rule, e.band_id), e.start_time::time$b$),
    ('public.bw_trg_app_notification_text()', $a$e.event_type::text, coalesce(e.event_date, e.date)::date, e.start_time::time$a$,
     $b$e.event_type::text, public.bw_event_notice_day(coalesce(e.event_date, e.date)::date, e.is_recurring, e.recurrence_rule, e.band_id), e.start_time::time$b$),
    -- "You're the stage manager": while there is a night to come.
    ('public.bw_trg_stage_manager_notify()', $a$  v_date := coalesce(NEW.event_date, NEW.date);$a$,
     $b$  v_date := public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id); -- 341$b$),
    -- "New time" and "Back as planned": the last night, not the first, once a series has ended.
    ('public.bw_trg_event_b8_mark()', $a$      v_next := coalesce(public.bw_calendar_next_occurrence(NEW.recurrence_rule, v_next,
                           (now() AT TIME ZONE public.bw_band_time_zone(NEW.band_id))::date), v_next);$a$,
     $b$      v_next := public.bw_event_notice_day(v_next, true, NEW.recurrence_rule, NEW.band_id); -- 341$b$),
    ('public.bw_trg_event_b8_put_back()', $a$'event_date', coalesce(NEW.event_date, NEW.date), 'subtitle'$a$,
     $b$'event_date', coalesce(m ->> 'next_day', m ->> 'new_day'), 'subtitle'$b$),
    -- "New name", "New notes": to the lineup and to the subs.
    ('public.bw_trg_event_details_notice()', $a$'event_date', coalesce(NEW.event_date, NEW.date), 'details'$a$,
     $b$'event_date', public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id), 'details'$b$),
    ('public.bw_trg_deputy_gig_changed()', $a$'event_date', coalesce(NEW.event_date, NEW.date), 'details'$a$,
     $b$'event_date', public.bw_event_notice_day(coalesce(NEW.event_date, NEW.date), NEW.is_recurring, NEW.recurrence_rule, NEW.band_id), 'details'$b$),
    -- Subs: the English and the date in the data; then the other five languages.
    ('public.bw_deputy_notify(uuid, text, text[])', $a$SELECT coalesce(e.title, 'Gig'), coalesce(e.event_date, e.date),$a$,
     $b$SELECT coalesce(e.title, 'Gig'), public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id),$b$),
    ('public.bw_deputy_covered_notify(uuid)', $a$SELECT coalesce(e.title, 'Gig'), coalesce(e.event_date, e.date) INTO v_title, v_date$a$,
     $b$SELECT coalesce(e.title, 'Gig'), public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id) INTO v_title, v_date$b$),
    ('public.bw_deputy_booked_notify(uuid)', $a$SELECT coalesce(e.title, 'Gig'), coalesce(e.event_date, e.date) INTO v_title, v_date$a$,
     $b$SELECT coalesce(e.title, 'Gig'), public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id) INTO v_title, v_date$b$),
    ('public.bw_deputy_request_reply(text, text, text)', $a$SELECT e.title, coalesce(e.event_date, e.date) INTO v_title, v_date$a$,
     $b$SELECT e.title, public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id) INTO v_title, v_date$b$),
    ('public.bw_trg_deputy_notification_text()', $a$SELECT coalesce(e.event_date, e.date),$a$,
     $b$SELECT public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id),$b$),
    -- One way to write a day: "Sep 1", not "Sep 01" ...
    ('public.bw_trg_stage_manager_notify()', $a$to_char(v_date, 'Dy, Mon DD')$a$, $b$to_char(v_date, 'Dy, Mon FMDD')$b$),
    ('public.bw_deputy_covered_notify(uuid)', $a$to_char(v_date, 'Dy, Mon DD')$a$, $b$to_char(v_date, 'Dy, Mon FMDD')$b$),
    ('public.bw_deputy_booked_notify(uuid)', $a$to_char(v_date, 'Dy, Mon DD')$a$, $b$to_char(v_date, 'Dy, Mon FMDD')$b$),
    -- ... and in Spanish, French, German and Portuguese as the app does (Intl, without the dot it ends with).
    ('public.bw_i18n_short_date(date, text)', $a$ARRAY['dom','lun','mar','mié','jue','vie','sáb']$a$, $b$ARRAY['dom,','lun,','mar,','mié,','jue,','vie,','sáb,']$b$),
    ('public.bw_i18n_short_date(date, text)', $a$ARRAY['dim','lun','mar','mer','jeu','ven','sam']$a$, $b$ARRAY['dim.','lun.','mar.','mer.','jeu.','ven.','sam.']$b$),
    ('public.bw_i18n_short_date(date, text)', $a$ARRAY['So','Mo','Di','Mi','Do','Fr','Sa']$a$, $b$ARRAY['So.,','Mo.,','Di.,','Mi.,','Do.,','Fr.,','Sa.,']$b$),
    ('public.bw_i18n_short_date(date, text)', $a$ARRAY['dom','seg','ter','qua','qui','sex','sáb']$a$, $b$ARRAY['dom.,','seg.,','ter.,','qua.,','qui.,','sex.,','sáb.,']$b$),
    ('public.bw_i18n_short_date(date, text)', $a$CASE WHEN p_lang = 'de' THEN '.' ELSE '' END || ' '$a$, $b$CASE p_lang WHEN 'de' THEN '.' WHEN 'pt' THEN ' de' ELSE '' END || ' '$b$),
    ('public.bw_i18n_short_date(date, text)', $a$ARRAY['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez']$a$, $b$ARRAY['Jan','Feb','März','Apr','Mai','Juni','Juli','Aug','Sept','Okt','Nov','Dez']$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_341_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  -- A function's lines go in together: one alone names what another brings.
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_341_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_341_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
        RAISE EXCEPTION '341: % is not as expected (%)', r.fn, r.was;
      END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

COMMIT;
