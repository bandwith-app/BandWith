-- ============================================================================
-- 342 · App 2.0: the client says yes and the page can't take it; a quote saved over a newer one; a first
-- night taken out; four functions closed to visitors (rights change: point 4); a no said again and again; and a deposit
-- an admin said was less.
--
-- 1. THE CLIENT WANTS TO ACCEPT
--
-- A gig moved on its own (Event Detail, the calendar) leaves its quote with another date or time. The client's
-- page then answers "The quote was just updated" (266) and writes nothing: right, but nobody in the band knew
-- that the client had tried. Now their admins get one notice, "Emma Carter wants to accept", and it opens the
-- quote at the step that puts it right ("Use the gig's date").
--
--   · Once per quote and per state: the gig and both dates and times of that moment, kept in quote_apart_told.
--     Tapping again tells nothing; another change of the gig and another try does. All a client can do is the
--     first tap of a state that only the band can change. When the two agree again what was kept is forgotten
--     (a trigger on the dates of events and quotes), so the same move made a second time is told again.
--   · It is written where 266 refuses, with the quote and its link already locked: two taps at once tell once.
--     266's checks before it (the token, the version, a name, not expired) are the ones of a real yes.
--   · Type quote_message, so the push, the inbox and the 1.1.0 app know it already (they open the quote);
--     kind gig_apart. In the reader's language. No price, no date, nothing the client typed.
--   · The rest of what the page does is as before, for the client too.
--
-- 2. A QUOTE AND ITS LINEUP, SAVED ONLY OVER THE VERSION THAT WAS OPEN (bw_quote_save_current)
-- 185's bw_quote_save_with_lineup refuses a lineup changed meanwhile, not a price. The 2.0 app read the quote's
-- updated_at just before calling it: another admin's price saved between the two was written over. Now the quote's
-- row is locked, its updated_at compared with the one the app opened (hint BW_QUOTE_MOVED when it isn't that one),
-- and 185's function called in the same transaction. 185's stays as it is: 1.1.0 calls it. Same rights as 185's:
-- signed-in users, as the caller, so RLS, the column grants and 185's own checks decide as before.
--
-- 3. A FIRST NIGHT TAKEN OUT IS NO NIGHT
-- 292's bw_event_next_day answers with a series' first date while it is still ahead, also when that night was taken
-- out. The emails to a sub (withdrawn, and the gate's "is it past") and the notice about a member who left said that
-- date. The two emails now say 341's day (bw_event_notice_day): the next night, or, with none left, the last one it
-- had; and when the sub was asked for one night only and that is out, that date: the one they were given. The notice
-- about who left lists the gigs that need someone: a series with no night left isn't one, and isn't named. One line
-- or two in each live body.
--
-- 4. FOUR FUNCTIONS A VISITOR COULD CALL: **THIS BLOCK CHANGES RIGHTS**
-- 044 and 285 revoked them FROM PUBLIC only, and Supabase's default grant to anon stayed. In production anon has
-- EXECUTE on bw_accept_invitation(uuid, uuid), bw_decline_invitation(uuid), bw_my_pending_invitations() and
-- bw_trg_song_updated_by(). None does anything without an account ("not_authenticated", no rows, a trigger function).
-- Taken away: EXECUTE from anon on the four, and from authenticated on the trigger one (a trigger runs without it).
-- Signed-in users keep the three. The app and 1.1.0 call the three only when signed in; declining from the link with
-- no account is bw_decline_invitation_by_token (106), left as it is. The undo doesn't give these rights back.
--
-- 5. THE SAME NO, SAID AGAIN
-- With the client's link alone, declining again with another reason told every admin again, each time (120 stopped
-- only the same reason). Now a no is told when that version of the quote wasn't declined yet. Another reason on a no
-- already given is saved and takes the place of the first one: in the quote, in its timeline, and in the words of
-- the notice, if it is still there. No new notice, push or email; read stays read. No reason at all changes nothing.
--   · A new version declined is told, also with the same words as before (120 said nothing there).
--   · Looked at, the other three things a link can do: "opened" is told once in the link's life; accepting, once (an
--     accepted link answers no more), and refused for the dates once per state (point 1). A question is new words
--     each time: told each time, at most 20 an hour for a link (099, 183), as before. A question on a declined quote
--     opens it again (099), so a no after it is told: it costs one of those 20.
--   · A no an admin had recorded by hand told nobody: the first one the client gives with words on it is told, once.
--   · A quote whose status was changed by hand since (talking again, accepted) keeps it: only a declined one is touched.
--
-- 6. A DEPOSIT AN ADMIN SAID WAS LESS
-- Deposit $800 received, the price put to $500, "the client paid $500" (338's kept_amount), the price back to $900: the app
-- asks $400, and 264's bw_quote_balance_publish_checked still counted the $800 and refused every send ("the quote
-- changed"). It counts what the app counts now: the smaller of the two, while the gig isn't marked paid (it asks nothing
-- of a paid one). The client's page says that deposit too (187's bw_quote_link_view), also once the gig is marked
-- paid (less what came after it, paid_later_amount), but not on one called off, where kept_amount is what the band kept. One line in each.
--
-- Additive: no row changed. Rights: the four of point 4 taken away, one new function given to signed-in users. Idempotent. Needs 044, 185, 187, 264, 266, 285, 292, 293, 338, 339 and 341.
-- Run 187, 264, 266 or 292 again: run 342 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   r record;
--   v_def text := pg_get_functiondef('public.bw_quote_link_respond(text,text,text,text,integer,text)'::regprocedure);
-- BEGIN
--   EXECUTE replace(v_def, E'      PERFORM public.bw_quote_tell_apart(v_link.quote_id); -- 342\n', '');
--   -- Taken off already: nothing to do for the other lines.
--   IF to_regprocedure('public.bw_342_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_342_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 342: % is not as 342 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP TRIGGER IF EXISTS bw_quote_apart_forget ON public.events;
-- DROP TRIGGER IF EXISTS bw_quote_apart_forget ON public.quotes;
-- DROP FUNCTION IF EXISTS public.bw_trg_quote_apart_forget(), public.bw_quote_apart_state(uuid), public.bw_quote_no_again(uuid, text),
--   public.bw_quote_tell_apart(uuid), public.bw_quote_apart_text(text, text, jsonb), public.bw_quote_save_current(uuid, timestamptz, jsonb, jsonb, jsonb), public.bw_342_lines();
-- DROP TABLE IF EXISTS public.quote_apart_told;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
-- @end
-- Check: supabase/checks/342_client_wants_to_accept.sql. Test: supabase/tests/client_wants_to_accept.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)') IS NULL
     OR to_regprocedure('public.bw_quote_gig_id(uuid)') IS NULL OR to_regprocedure('public.bw_invite_role_lang(uuid)') IS NULL
     OR to_regprocedure('public.bw_quote_save_with_lineup(uuid, jsonb, jsonb, jsonb)') IS NULL
     OR to_regprocedure('public.bw_event_night_from(date, boolean, jsonb, date)') IS NULL
     OR to_regprocedure('public.bw_event_notice_day(date, boolean, jsonb, uuid)') IS NULL
     OR to_regprocedure('public.bw_accept_invitation(uuid, uuid)') IS NULL OR to_regprocedure('public.bw_decline_invitation(uuid)') IS NULL
     OR to_regprocedure('public.bw_my_pending_invitations()') IS NULL OR to_regprocedure('public.bw_trg_song_updated_by()') IS NULL
     OR to_regprocedure('public.bw_sub_email_withdrawn(uuid)') IS NULL OR to_regprocedure('public.bw_trg_band_member_left_spots()') IS NULL
     OR to_regprocedure('public.bw_quote_link_view(text)') IS NULL OR to_regprocedure('public.bw_quote_balance_publish_checked(uuid,jsonb,jsonb,jsonb)') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.events'::regclass AND a.attname = 'kept_amount' AND NOT a.attisdropped) THEN
    RAISE EXCEPTION '342 needs 044, 185, 187, 264, 266, 285, 292, 293, 338, 339 and 341';
  END IF;
END
$guard$;

-- The last state told to the admins, one row per quote. Nobody reads it from an app.
CREATE TABLE IF NOT EXISTS public.quote_apart_told (
  quote_id uuid PRIMARY KEY REFERENCES public.quotes(id) ON DELETE CASCADE,
  state text NOT NULL,
  told_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.quote_apart_told ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quote_apart_told FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_quote_apart_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $f$
DECLARE
  j jsonb := CASE p_key
    WHEN 'title' THEN '{"en":"{name} wants to accept","it":"{name} vuole accettare","es":"{name} quiere aceptar","fr":"{name} veut accepter","de":"{name} möchte annehmen","pt":"{name} quer aceitar"}'::jsonb
    WHEN 'body' THEN '{"en":"{quote}: the gig has another date or time. The client can’t accept it until they match.","it":"{quote}: il gig ha un’altra data o ora. Il cliente non può accettarlo finché non coincidono.","es":"{quote}: el concierto tiene otra fecha u hora. El cliente no puede aceptarlo hasta que coincidan.","fr":"{quote} : le concert a une autre date ou heure. Le client ne peut pas l’accepter tant que les deux ne correspondent pas.","de":"{quote}: Der Gig hat ein anderes Datum oder eine andere Uhrzeit. Der Kunde kann es erst annehmen, wenn beides übereinstimmt.","pt":"{quote}: o show tem outra data ou horário. O cliente só pode aceitar quando os dois forem iguais."}'::jsonb
    WHEN 'client' THEN '{"en":"The client","it":"Il cliente","es":"El cliente","fr":"Le client","de":"Der Kunde","pt":"O cliente"}'::jsonb
    WHEN 'quote' THEN '{"en":"Quote","it":"Preventivo","es":"Presupuesto","fr":"Devis","de":"Angebot","pt":"Orçamento"}'::jsonb
  END;
  v text := coalesce(j ->> p_lang, j ->> 'en');
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(p_vars) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_quote_apart_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- The gig, its dates and times and the quote's, when they don't agree; null when they do (or there is no gig).
-- 266's rule: only what the quote has counts, and a gig with no date or end says nothing.
CREATE OR REPLACE FUNCTION public.bw_quote_apart_state(p_quote uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
  SELECT concat_ws('|', e.id, coalesce(e.event_date, e.date), coalesce(e.start_time, e."time"), e.end_time, 'quote', q.event_date, q.event_time_start, q.event_time_end)
    FROM public.quotes q
    JOIN public.events e ON e.id = public.bw_quote_gig_id(q.id)
   WHERE q.id = p_quote
     AND ((q.event_date IS NOT NULL AND coalesce(e.event_date, e.date) <> q.event_date)
       OR (q.event_time_start IS NOT NULL AND to_char(coalesce(e.start_time, e."time"), 'HH24:MI') <> to_char(q.event_time_start, 'HH24:MI'))
       OR (q.event_time_end IS NOT NULL AND to_char(e.end_time, 'HH24:MI') <> to_char(q.event_time_end, 'HH24:MI')))
$f$;
REVOKE ALL ON FUNCTION public.bw_quote_apart_state(uuid) FROM PUBLIC, anon, authenticated;

-- Tells the admins, once for each state. A quote and its gig that agree (the page alone was behind): nothing.
-- Whatever goes wrong in here, the client's page answers as before.
CREATE OR REPLACE FUNCTION public.bw_quote_tell_apart(p_quote uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  r record;
BEGIN
  SELECT q.band_id, nullif(btrim(q.client_name), '') AS client, nullif(btrim(q.event_name), '') AS title, public.bw_quote_apart_state(q.id) AS state
    INTO r
    FROM public.quotes q
   WHERE q.id = p_quote;
  IF r.state IS NULL THEN RETURN; END IF;
  INSERT INTO public.quote_apart_told AS t (quote_id, state) VALUES (p_quote, r.state)
  ON CONFLICT (quote_id) DO UPDATE SET state = excluded.state, told_at = now() WHERE t.state <> excluded.state;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
  SELECT m.user_id, r.band_id, 'quote_message',
         left(public.bw_quote_apart_text('title', m.lang, jsonb_build_object('name', coalesce(r.client, public.bw_quote_apart_text('client', m.lang)))), 255),
         public.bw_quote_apart_text('body', m.lang, jsonb_build_object('quote', coalesce(r.title, public.bw_quote_apart_text('quote', m.lang)))),
         jsonb_strip_nulls(jsonb_build_object('kind', 'gig_apart', 'quote_id', p_quote, 'source', 'quote_link', 'eventTitle', r.title))
    FROM (SELECT DISTINCT bm.user_id, public.bw_invite_role_lang(bm.user_id) AS lang
            FROM public.band_members bm
           WHERE bm.band_id = r.band_id AND bm.role::text = 'admin' AND coalesce(bm.is_active, true) AND bm.user_id IS NOT NULL) m;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_quote_tell_apart: %', SQLERRM;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_quote_tell_apart(uuid) FROM PUBLIC, anon, authenticated;

-- The two agree again: what was told is over. A date is saved all the same if anything goes wrong in here.
CREATE OR REPLACE FUNCTION public.bw_trg_quote_apart_forget()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
BEGIN
  IF TG_TABLE_NAME = 'quotes' THEN
    DELETE FROM public.quote_apart_told t WHERE t.quote_id = NEW.id AND public.bw_quote_apart_state(NEW.id) IS NULL;
  ELSE
    DELETE FROM public.quote_apart_told t USING public.quotes q
     WHERE q.id = t.quote_id AND (q.id = NEW.quote_id OR q.converted_to_event_id = NEW.id)
       AND public.bw_quote_apart_state(q.id) IS NULL;
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_quote_apart_forget: %', SQLERRM;
  RETURN NULL;
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_trg_quote_apart_forget() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_quote_apart_forget ON public.events;
CREATE TRIGGER bw_quote_apart_forget
  AFTER UPDATE OF event_date, date, start_time, "time", end_time ON public.events
  FOR EACH ROW
  WHEN (ROW(OLD.event_date, OLD.date, OLD.start_time, OLD."time", OLD.end_time) IS DISTINCT FROM ROW(NEW.event_date, NEW.date, NEW.start_time, NEW."time", NEW.end_time))
  EXECUTE FUNCTION public.bw_trg_quote_apart_forget();
DROP TRIGGER IF EXISTS bw_quote_apart_forget ON public.quotes;
CREATE TRIGGER bw_quote_apart_forget
  AFTER UPDATE OF event_date, event_time_start, event_time_end ON public.quotes
  FOR EACH ROW
  WHEN (ROW(OLD.event_date, OLD.event_time_start, OLD.event_time_end) IS DISTINCT FROM ROW(NEW.event_date, NEW.event_time_start, NEW.event_time_end))
  EXECUTE FUNCTION public.bw_trg_quote_apart_forget();

-- One line in the live answer, right where it refuses for the dates.
DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.bw_quote_link_respond(text,text,text,text,integer,text)'::regprocedure);
  v_was text := $a$to_char(e.end_time, 'HH24:MI') <> to_char(q.event_time_end, 'HH24:MI')))) THEN
$a$;
  v_line text := E'      PERFORM public.bw_quote_tell_apart(v_link.quote_id); -- 342\n';
BEGIN
  IF strpos(v_def, v_line) > 0 THEN RETURN; END IF;
  IF length(v_def) - length(replace(v_def, v_was, '')) <> length(v_was) THEN
    RAISE EXCEPTION '342: bw_quote_link_respond is not as 266 left it';
  END IF;
  EXECUTE replace(v_def, v_was, v_was || v_line);
END
$do$;

-- ── 2 ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_quote_save_current(
  p_quote_id uuid,
  p_read_at timestamptz,
  p_updates jsonb,
  p_musicians jsonb,
  p_base jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $f$
DECLARE
  v_at timestamptz;
BEGIN
  -- The quote first: the order of 185 (quote, then gig). Whoever can't change it gets no row, and 185's own refusal.
  SELECT q.updated_at INTO v_at FROM public.quotes q WHERE q.id = p_quote_id FOR UPDATE;
  IF FOUND AND v_at IS DISTINCT FROM p_read_at THEN
    RAISE EXCEPTION 'This quote was changed while it was open' USING ERRCODE = '40001', HINT = 'BW_QUOTE_MOVED';
  END IF;
  RETURN public.bw_quote_save_with_lineup(p_quote_id, p_updates, p_musicians, p_base);
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_quote_save_current(uuid, timestamptz, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_quote_save_current(uuid, timestamptz, jsonb, jsonb, jsonb) TO authenticated;

-- ── 5 ───────────────────────────────────────────────────────────────────────
-- Another reason on a no already given for this version. Called by the client's answer, with the quote and the link locked.
CREATE OR REPLACE FUNCTION public.bw_quote_no_again(p_link uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $f$
DECLARE
  l public.quote_links;
BEGIN
  IF p_reason IS NULL THEN RETURN; END IF;
  SELECT * INTO l FROM public.quote_links x WHERE x.id = p_link;
  UPDATE public.quote_links x SET decline_reason = p_reason, updated_at = now() WHERE x.id = l.id;
  UPDATE public.quotes q
     SET responded_at = coalesce(q.responded_at, now()), response_type = 'declined', rejection_reason = p_reason, updated_at = now()
   WHERE q.id = l.quote_id AND lower(q.status::text) = 'declined';
  -- One line in the timeline: the client's own (an admin's record of the no stays as it was written).
  UPDATE public.quote_activity a SET body = p_reason
   WHERE a.id = (SELECT b.id FROM public.quote_activity b
                  WHERE b.quote_id = l.quote_id AND b.kind = 'declined' AND b.actor_id IS NULL AND b.version = l.version
                    AND (l.responded_at IS NULL OR b.created_at >= l.responded_at)
                  ORDER BY b.created_at DESC LIMIT 1);
  IF NOT FOUND THEN
    INSERT INTO public.quote_activity (quote_id, band_id, kind, body, version) VALUES (l.quote_id, l.band_id, 'declined', p_reason, l.version);
    -- The no on record was an admin's own: the client's is news, told as 266 tells one.
    PERFORM public.bw_quote_notify(l.quote_id, 'quote_declined',
      coalesce((SELECT q.client_name FROM public.quotes q WHERE q.id = l.quote_id), 'The client') || ' declined the quote',
      coalesce(l.snapshot ->> 'title', 'Quote') || ' · "' || left(p_reason, 140) || '"',
      jsonb_build_object('kind', 'declined', 'eventTitle', l.snapshot ->> 'title', 'ref', l.snapshot ->> 'ref', 'reason', left(p_reason, 140)));
    RETURN;
  END IF;
  -- The notice of this no, in its reader's language: 099's own words, with the new reason.
  UPDATE public.notifications n
     SET body = coalesce(nullif(n.data ->> 'eventTitle', ''), public.bw_quote_text('quote', public.bw_invite_role_lang(n.user_id)), 'Quote') || ' · "' || left(p_reason, 140) || '"',
         data = n.data || jsonb_build_object('reason', left(p_reason, 140))
   WHERE n.user_id IN (SELECT m.user_id FROM public.band_members m WHERE m.band_id = l.band_id)
     AND n.type::text = 'quote_declined' AND n.created_at >= l.responded_at
     AND n.data ->> 'quote_id' = l.quote_id::text AND n.data ->> 'source' = 'quote_link';
END;
$f$;
REVOKE ALL ON FUNCTION public.bw_quote_no_again(uuid, text) FROM PUBLIC, anon, authenticated;

-- ── 3, 5 and 6: the lines in the live bodies ───────────────────────────────────
-- As they were and as they are: the migration and its undo read the same list.
CREATE OR REPLACE FUNCTION public.bw_342_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  ('public.bw_quote_link_respond(text,text,text,text,integer,text)',
   $w$     AND coalesce(v_link.decline_reason, '') = coalesce(v_reason, '') THEN$w$,
   $n$     AND coalesce(v_link.decline_reason, '') = coalesce(v_reason, '')
     AND NOT coalesce(v_link.responded_at < v_link.version_at, false) THEN -- 342: of this version$n$),
  ('public.bw_quote_link_respond(text,text,text,text,integer,text)',
   $w$  ELSE
    UPDATE public.quote_links l
       SET status = 'declined'$w$,
   $n$  ELSIF v_link.status = 'declined' AND NOT coalesce(v_link.responded_at < v_link.version_at, false) THEN
    PERFORM public.bw_quote_no_again(v_link.id, v_reason); -- 342
  ELSE
    UPDATE public.quote_links l
       SET status = 'declined'$n$),
  ('public.bw_sub_email_gate(uuid, text, text, date, timestamptz, jsonb, jsonb)',
   $w$public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                                  public.bw_sub_email_today(v_q.band_id))$w$,
   $n$public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_q.band_id)$n$),
  ('public.bw_sub_email_withdrawn(uuid)',
   $w$public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                           public.bw_sub_email_today(v_req.band_id))$w$,
   $n$public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_req.band_id)$n$),
  ('public.bw_trg_band_member_left_spots()',
   $w$public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today) AS day$w$,
   $n$public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today) AS day, coalesce(e.event_date, e.date) AS first$n$),
  ('public.bw_trg_band_member_left_spots()',
   $w$FROM freed f WHERE f.kind <> 'rehearsal'$w$,
   $n$FROM freed f WHERE f.kind <> 'rehearsal' AND (f.day IS NOT NULL OR f.first IS NULL)$n$),
  ('public.bw_quote_balance_publish_checked(uuid,jsonb,jsonb,jsonb)',
   $w$                WHEN coalesce(v_e_dep, 0) > 0 THEN round(v_e_dep, 2) ELSE v_q_dep END;$w$,
   $n$                WHEN coalesce(v_e_dep, 0) > 0 THEN round(v_e_dep, 2) ELSE v_q_dep END;
  v_dep := least(v_dep, (SELECT round(e.kept_amount, 2) FROM public.events e WHERE e.id = v_gig)); -- 342: as an admin said$n$),
  ('public.bw_quote_link_view(text)',
   $w$    'deposit_paid_amount', CASE WHEN v_show_deposit THEN v_link.deposit_received_amount END,$w$,
   $n$    'deposit_paid_amount', CASE WHEN v_show_deposit THEN least(v_link.deposit_received_amount, (SELECT least(round(e.kept_amount, 2), CASE WHEN e.kept_amount IS NOT NULL OR e.paid_later_amount IS NOT NULL THEN round(e.paid_amount - coalesce(e.paid_later_amount, 0), 2) END) FROM public.events e
      WHERE e.id = public.bw_quote_gig_id(v_link.quote_id) AND v_gig_status NOT IN ('cancelled', 'canceled'))) END, -- 342$n$)
$l$;
REVOKE ALL ON FUNCTION public.bw_342_lines() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM public.bw_342_lines() LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '342: % is not as 187, 264, 266 or 292 left it', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── 4: rights ────────────────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.bw_accept_invitation(uuid, uuid), public.bw_decline_invitation(uuid), public.bw_my_pending_invitations() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.bw_trg_song_updated_by() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
