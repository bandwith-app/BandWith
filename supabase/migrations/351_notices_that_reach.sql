-- ============================================================================
-- 351: notices that reach people, and one way to write a day and a time (walk, journey I)
-- ----------------------------------------------------------------------------
-- What was there:
--   "Gig confirmed" was only a bell row: a possible gig became real and no phone said so, while "keep the date free"
--   had rung it (I1).
--   Some notices wrote the hour another way: "20:00" in English to a sub of a rehearsal and in a residency's change,
--   "9:00 PM" in "moved to", "back to" (I7); "2026-12-22" when a musician says a payout is missing (I9); "Jan 15" with
--   no weekday for the gigs of a member who left. 323 had already set right the cancelled, changed and back-on gigs.
--   Second look (journey 2-I): a sub who lost the spot to another was told twice, one time wrongly ("no longer needs
--   you"); "said yes: booked" read "is available" in the other languages; a member's note was written in English for
--   every admin, and the translated push of a no dropped the note; the emails to a sub without an account about a
--   rehearsal, a poll or a withdrawn request didn't say in which language to write them.
--
-- Now:
--   "Gig confirmed" is pushed, at the END of the save that confirms the gig (a trigger that waits for it), and not to
--   who was told another way in that same save: asked about the gig (an invite), told a client accepted its quote,
--   or "Date confirmed". The other 'event_confirmed' rows, a musician's "yes" written by the apps, stay in the bell.
--   The apps already out open it on the gig (any 'event_…' push does).
--   One way, the app's: "Sat, Jan 2 · 9 PM" in English ("… at 9 PM" inside a sentence); the other languages keep
--   their day (bw_i18n_short_date) and the 24-hour clock. Notices already written stay as they are.
--   A long notice rings too. send-push refuses more than 2,000 letters, and a phone's push has less room than that: a
--   client's message of 2,000 on the contract, in its quotes, reached the bell and no phone. The push takes the first
--   300; the notice keeps the whole message.
--   One notice for the sub who lost the spot, the true one ("found a sub"). "Booked" says booked. A member's note
--   reaches each admin with its title and status word in their language, and the push keeps the note. The sub's
--   rehearsal, poll and withdrawn emails carry the language of who asked them, as 298's gig emails do (send-email
--   writes them in it: deployed after this).
--
-- Lines change in the live bodies of fourteen functions (whatever wrote them last); the rest stays as it is, with its
-- rights. Additive: no row changed, no grant given. Idempotent.
-- Needs 089, 178, 250, 258, 264, 265, 270, 273, 291, 292, 298, 308, 323 and 341. Run one of 088, 089, 090, 258, 264,
-- 265, 270, 273, 288, 291, 292, 298, 301, 308, 323, 337, 341 or 342 again: run 351 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TRIGGER IF EXISTS bw_notifications_confirmed_push ON public.notifications;
-- DO $u$
-- DECLARE
--   f record;
--   r record;
--   v_was text;
--   v_def text;
-- BEGIN
--   -- Taken off already: nothing to do.
--   IF to_regprocedure('public.bw_351_lines()') IS NULL THEN RETURN; END IF;
--   FOR f IN SELECT DISTINCT l.fn FROM public.bw_351_lines() l LOOP
--     v_was := pg_get_functiondef(f.fn::regprocedure);
--     v_def := v_was;
--     FOR r IN SELECT * FROM public.bw_351_lines() l WHERE l.fn = f.fn LOOP
--       CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--       IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 351: % is not as 351 left it', r.fn; END IF;
--       v_def := replace(v_def, r.now, r.was);
--     END LOOP;
--     IF v_def <> v_was THEN EXECUTE v_def; END IF;
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_351_lines(), public.bw_confirmed_push_wanted(uuid, uuid, jsonb), public.bw_notice_clock(text, text),
--   public.bw_mail_lang(uuid), public.bw_member_note_words(text, jsonb, text);
-- COMMIT;
-- @end
-- Check: supabase/checks/351_notices_that_reach.sql. Test: supabase/tests/notices_that_reach.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(x, ', ') INTO v_missing FROM unnest(ARRAY[
    'public.bw_b8_time(time without time zone, text)', 'public.bw_i18n_short_date(date, text)', 'public.bw_trg_dispatch_push()',
    'public.bw_series_notify(uuid, uuid, text, text, text, jsonb, jsonb, uuid, boolean)', 'public.bw_trg_notification_merge()',
    'public.bw_trg_event_invite_refresh()', 'public.bw_reask_lineup(uuid, uuid, text, text, date, time without time zone, date, time without time zone)',
    'public.bw_trg_deputy_rehearsal_text()', 'public.bw_trg_band_member_left_spots()', 'public.bw_flag_payout(uuid, text)',
    'public.bw_trg_deputy_request_cancelled()', 'public.bw_trg_deputy_notification_text()', 'public.bw_deputy_text(text, text, jsonb)',
    'public.bw_trg_app_notification_text()', 'public.bw_series_date(date, text)', 'public.bw_series_lang(uuid)',
    'public.bw_sub_rehearsal_notify(uuid, text, text[], jsonb)', 'public.bw_sub_email_withdrawn(uuid)']) x
   WHERE to_regprocedure(x) IS NULL;
  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION '351 needs 089, 178, 250, 258, 264, 265, 270, 273, 291, 292, 298, 308, 323 and 341: % is missing', v_missing;
  END IF;
END
$guard$;

-- A time kept as text ('21:00', a residency's '21:00–23:00 · Blue Note'), as the reader reads it. Anything else as it is.
CREATE OR REPLACE FUNCTION public.bw_notice_clock(p_text text, p_lang text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $f$
  SELECT coalesce(
    (SELECT coalesce(public.bw_b8_time(m[1]::time, p_lang), '')
            || coalesce('–' || public.bw_b8_time(m[2]::time, p_lang), '') || coalesce(m[3], '')
       FROM regexp_match(p_text, '^([0-2]?[0-9]:[0-5][0-9])?(?::[0-5][0-9])?(?:–([0-2]?[0-9]:[0-5][0-9]))?( · .*)?$') AS m
      WHERE m[1] IS NOT NULL OR m[2] IS NOT NULL),
    p_text);
$f$;
REVOKE ALL ON FUNCTION public.bw_notice_clock(text, text) FROM PUBLIC, anon, authenticated;

-- "Gig confirmed", read when the save is over: still there, and not told another way in that save.
CREATE OR REPLACE FUNCTION public.bw_confirmed_push_wanted(p_id uuid, p_user uuid, p_data jsonb)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  WITH q AS (
    SELECT q.id::text AS id FROM public.quotes q
     WHERE q.converted_to_event_id::text = p_data ->> 'event_id'
        OR q.id = (SELECT e.quote_id FROM public.events e WHERE e.id::text = p_data ->> 'event_id')
  )
  SELECT EXISTS (SELECT 1 FROM public.notifications n WHERE n.id = p_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.notifications o
        -- now() is the transaction's: what this same save wrote.
        WHERE o.user_id = p_user AND o.id <> p_id AND o.created_at = now()
          AND ((o.type::text = 'event_invite' AND o.data ->> 'event_id' = p_data ->> 'event_id')
            OR (o.type::text = 'quote_accepted' AND o.data ->> 'quote_id' IN (SELECT q.id FROM q))
            OR (o.type::text = 'date_hold_changed' AND o.reference_type::text = 'quote_date' AND o.reference_id::text IN (SELECT q.id FROM q))));
$f$;
REVOKE ALL ON FUNCTION public.bw_confirmed_push_wanted(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- The language of an email to somebody without an account: who asked them (298), English without them.
CREATE OR REPLACE FUNCTION public.bw_mail_lang(p_asked_by uuid)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT CASE WHEN p_asked_by IS NULL THEN 'en' ELSE coalesce(nullif(public.bw_series_lang(p_asked_by), ''), 'en') END;
$f$;
REVOKE ALL ON FUNCTION public.bw_mail_lang(uuid) FROM PUBLIC, anon, authenticated;

-- A member's note to the admins (the app writes "Note from …" and "“…” / Going and the gig" in English), for a reader of
-- another language. NULL: keep what the app wrote.
CREATE OR REPLACE FUNCTION public.bw_member_note_words(p_body text, p_data jsonb, p_lang text)
RETURNS text[]
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $f$
  SELECT ARRAY[
    replace(w.head, '{name}', coalesce(p_data ->> 'member_name', '')) || coalesce(' · ' || nullif(x.day, ''), ''),
    '“' || coalesce(p_data ->> 'note', '') || '”' || E'\n'
      || CASE x.status WHEN 'Going' THEN w.going WHEN 'Free' THEN w.free ELSE w.off END
      || coalesce(': ' || coalesce(nullif(p_data ->> 'event_title', ''), nullif(x.day, '')), '')]
    FROM (VALUES ('it', 'Nota di {name}', 'Viene', 'Non viene', 'Libero'), ('es', 'Nota de {name}', 'Va', 'No va', 'Libre'),
                 ('fr', '{name} a laissé un mot', 'Vient', 'Ne vient pas', 'Libre'), ('de', 'Notiz von {name}', 'Dabei', 'Kann nicht', 'Frei'),
                 ('pt', 'Recado de {name}', 'Vai', 'Não vai', 'Livre')) AS w(lang, head, going, off, free)
   CROSS JOIN (SELECT public.bw_series_date(nullif(left(p_data ->> 'event_date', 10), '')::date, p_lang) AS day,
                      substring(p_body FROM '\n(Going|Free|Can''t make it)(?:: [^\n]*)?$') AS status) x
   WHERE w.lang = p_lang AND x.status IS NOT NULL;
$f$;
REVOKE ALL ON FUNCTION public.bw_member_note_words(text, jsonb, text) FROM PUBLIC, anon, authenticated;

-- What changes in the live functions, line by line. Kept, so the undo and the check read the same list.
CREATE OR REPLACE FUNCTION public.bw_351_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $f$
  VALUES
    -- I1: pushed by the trigger that waits for the end of the save, and only by it.
    ('public.bw_trg_dispatch_push()', $a$      'task_assigned'
    )$a$, $b$      'task_assigned'
    )
    -- 351: "Gig confirmed", at the end of the save, to who wasn't told another way in it.
    OR (NEW.type = 'event_confirmed' AND TG_NAME = 'bw_notifications_confirmed_push'
        AND public.bw_confirmed_push_wanted(NEW.id, NEW.user_id, NEW.data))$b$),
    -- A long message: its first lines on the phone, all of it in the notice.
    ('public.bw_trg_dispatch_push()', $a$      'title', NEW.title,
$a$, $b$      'title', left(NEW.title, 180), -- 351: send-push refuses more than 200
$b$),
    ('public.bw_trg_dispatch_push()', $a$      'body', coalesce(nullif(NEW.body, ''), NEW.title),
$a$, $b$      'body', CASE WHEN length(NEW.body) > 300 THEN rtrim(left(NEW.body, 299)) || '…' ELSE coalesce(nullif(NEW.body, ''), left(NEW.title, 180)) END, -- 351
$b$),
    -- I7: a residency's change ({time}, and the night's time in its list of dates).
    ('public.bw_series_notify(uuid, uuid, text, text, text, jsonb, jsonb, uuid, boolean)', $a$  IF v_args ? 'date_list' THEN$a$,
     $b$  IF v_args ? 'time' THEN v_args := v_args || jsonb_build_object('time', public.bw_notice_clock(v_args ->> 'time', v_lang)); END IF; -- 351
  IF v_args ? 'date_list' THEN$b$),
    ('public.bw_series_notify(uuid, uuid, text, text, text, jsonb, jsonb, uuid, boolean)', $a$|| CASE WHEN length(x) > 10 THEN ' ' || substr(x, 12) ELSE '' END$a$,
     $b$|| CASE WHEN length(x) > 10 THEN CASE WHEN substr(x, 12) ~ '^[0-9]' THEN ' · ' ELSE ' ' END || public.bw_notice_clock(substr(x, 12), v_lang) ELSE '' END$b$),
    -- I7: "moved to …", "back to …": "9 PM", not "9:00 PM".
    ('public.bw_trg_notification_merge()', $a$'time', CASE WHEN v_lang = 'en' THEN to_char(v_start, 'FMHH12:MI AM') ELSE to_char(v_start, 'HH24:MI') END$a$,
     $b$'time', public.bw_b8_time(v_start, v_lang)$b$),
    ('public.bw_trg_event_invite_refresh()', $a$'time', CASE WHEN r.lang = 'en' THEN to_char(v_start, 'FMHH12:MI AM') ELSE to_char(v_start, 'HH24:MI') END$a$,
     $b$'time', public.bw_b8_time(v_start, r.lang)$b$),
    ('public.bw_reask_lineup(uuid, uuid, text, text, date, time without time zone, date, time without time zone)', $a$'time', CASE WHEN v_lang = 'en' THEN to_char(p_start, 'FMHH12:MI AM') ELSE to_char(p_start, 'HH24:MI') END$a$,
     $b$'time', public.bw_b8_time(p_start, v_lang)$b$),
    -- I7: a sub of a rehearsal read "20:00" in English.
    ('public.bw_trg_deputy_rehearsal_text()', $a$|| coalesce(' · ' || v_start, ''),$a$,
     $b$|| coalesce(' · ' || public.bw_notice_clock(v_start, v_lang), ''),$b$),
    ('public.bw_trg_deputy_rehearsal_text()', $a$nullif(d ->> 'moved_time', '')$a$, $b$public.bw_notice_clock(nullif(d ->> 'moved_time', ''), v_lang)$b$),
    -- The gigs of a member who left: "Fri, Jan 15", with its weekday as everywhere.
    ('public.bw_trg_band_member_left_spots()', $a$ELSE to_char((g ->> 'date')::date, 'Mon FMDD') END$a$,
     $b$ELSE to_char((g ->> 'date')::date, 'Dy, Mon FMDD') END$b$),
    -- I9: "Tue, Dec 22", not "2026-12-22".
    ('public.bw_flag_payout(uuid, text)', $a$to_char(v_date, 'YYYY-MM-DD')$a$, $b$public.bw_i18n_short_date(v_date, l.lang)$b$),
    -- 2-I I1: the spot went to another: "found a sub" says it (bw_deputy_covered_notify), not "no longer needs you" too.
    ('public.bw_trg_deputy_request_cancelled()', $a$AND OLD.status IN ('pending', 'available', 'maybe') THEN$a$,
     $b$AND OLD.status IN ('pending', 'available', 'maybe') AND coalesce(NEW.closed_reason, '') <> 'covered' THEN$b$),
    -- 2-I I2: "said yes: booked" says booked.
    ('public.bw_trg_deputy_notification_text()', $a$           WHEN d ->> 'answer' = 'available' THEN 'reply.available'$a$,
     $b$           WHEN d ->> 'answer' = 'available' AND (d ->> 'booked')::boolean IS TRUE THEN 'reply.booked' -- 351
           WHEN d ->> 'answer' = 'available' THEN 'reply.available'$b$),
    ('public.bw_deputy_text(text, text, jsonb)', $a$    WHEN 'reply.maybe' THEN$a$,
     $b$    WHEN 'reply.booked' THEN '{"it":"{name} ha detto sì: prenotato","es":"{name} dijo que sí: contratado","fr":"{name} a dit oui : réservé","de":"{name} hat zugesagt: gebucht","pt":"{name} aceitou: fechado"}'
    WHEN 'reply.maybe' THEN$b$),
    -- 2-I I3: a member's note, in the reader's language.
    ('public.bw_trg_app_notification_text()', $a$coalesce(d ->> 'kind', '') <> 'schedule_conflict' THEN$a$,
     $b$coalesce(d ->> 'kind', '') NOT IN ('schedule_conflict', 'answer_note') THEN$b$),
    ('public.bw_trg_app_notification_text()', $a$  WHEN 'event_update' THEN
$a$, $b$  WHEN 'event_update' THEN
    IF d ->> 'kind' = 'answer_note' THEN -- 351
      v_head := (public.bw_member_note_words(NEW.body, d, v_lang))[1];
      NEW.body := coalesce((public.bw_member_note_words(NEW.body, d, v_lang))[2], NEW.body);
      NEW.title := left(coalesce(v_head, NEW.title), 255);
      RETURN NEW;
    END IF;
$b$),
    -- 2-I I4: the translated line keeps the member's note, so the push has it too.
    ('public.bw_trg_app_notification_text()', $a$  NEW.title := left(coalesce(v_head, NEW.title), 255);
  NEW.body := coalesce(v_body, NEW.body);
  RETURN NEW;
EXCEPTION$a$, $b$  IF NEW.type IN ('event_confirmed', 'member_dropped_out') AND nullif(btrim(d ->> 'note'), '') IS NOT NULL
     AND strpos(v_body, btrim(d ->> 'note')) = 0 THEN -- 351
    v_body := v_body || E'\n“' || btrim(d ->> 'note') || '”';
  END IF;
  NEW.title := left(coalesce(v_head, NEW.title), 255);
  NEW.body := coalesce(v_body, NEW.body);
  RETURN NEW;
EXCEPTION$b$),
    -- 2-I I5: the language of a sub's rehearsal, poll and withdrawn emails.
    ('public.bw_sub_rehearsal_notify(uuid, text, text[], jsonb)', $a$'name', public.bw_sub_email_text(v_req.deputy_name, 80),$a$,
     $b$'lang', public.bw_mail_lang(v_req.created_by), 'name', public.bw_sub_email_text(v_req.deputy_name, 80),$b$),
    ('public.bw_sub_email_withdrawn(uuid)', $a$q.deputy_name, q.closed_reason INTO v_req$a$,
     $b$q.deputy_name, q.closed_reason, q.created_by INTO v_req$b$),
    ('public.bw_sub_email_withdrawn(uuid)', $a$jsonb_build_object('deputy_name', public.bw_sub_email_text(v_req.deputy_name),$a$,
     $b$jsonb_build_object('lang', public.bw_mail_lang(v_req.created_by), 'deputy_name', public.bw_sub_email_text(v_req.deputy_name),$b$);
$f$;
REVOKE ALL ON FUNCTION public.bw_351_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  f record;
  r record;
  v_was text;
  v_def text;
BEGIN
  FOR f IN SELECT DISTINCT l.fn FROM public.bw_351_lines() l LOOP
    v_was := pg_get_functiondef(f.fn::regprocedure);
    v_def := v_was;
    FOR r IN SELECT * FROM public.bw_351_lines() l WHERE l.fn = f.fn LOOP
      CONTINUE WHEN strpos(v_def, r.now) > 0;
      IF strpos(v_def, r.was) = 0 THEN
        RAISE EXCEPTION '351: % is not as expected (%)', r.fn, r.was;
      END IF;
      v_def := replace(v_def, r.was, r.now);
    END LOOP;
    IF v_def <> v_was THEN EXECUTE v_def; END IF;
  END LOOP;
END
$do$;

-- Waits for the end of the save: by then whatever else that save tells is written.
DROP TRIGGER IF EXISTS bw_notifications_confirmed_push ON public.notifications;
CREATE CONSTRAINT TRIGGER bw_notifications_confirmed_push AFTER INSERT ON public.notifications
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (NEW.type = 'event_confirmed' AND NEW.data ->> 'gig_confirmed' = 'true')
  EXECUTE FUNCTION public.bw_trg_dispatch_push();

COMMIT;
