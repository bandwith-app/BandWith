-- ============================================================================
-- 342 · App 2.0: the client says yes and the page can't take it; and a quote saved over a newer one;
-- a first night taken out; and four functions closed to visitors (rights change: point 4).
--
-- 1. THE CLIENT WANTS TO ACCEPT
--
-- A gig moved on its own (Event Detail, the calendar) leaves its quote with another date or time. The client's
-- page then answers "The quote was just updated" (266) and writes nothing: right, but nobody in the band knew
-- that the client had tried. Now their admins get one notice, "Emma Carter wants to accept", and it opens the
-- quote at the step that puts it right ("Use the gig's date").
--
--   · Once per quote and per state: the gig's and the quote's dates and times of that moment, kept in
--     quote_apart_told. Tapping again tells nothing; another change of the gig and another try does. All a client
--     can do is the first tap of a state that only the band can change.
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
-- date. They ask 339's bw_event_night_from first, and 292's when no night is left. One line in each live body.
--
-- 4. FOUR FUNCTIONS A VISITOR COULD CALL: **THIS BLOCK CHANGES RIGHTS**
-- 044 and 285 revoked them FROM PUBLIC only, and Supabase's default grant to anon stayed. In production anon has
-- EXECUTE on bw_accept_invitation(uuid, uuid), bw_decline_invitation(uuid), bw_my_pending_invitations() and
-- bw_trg_song_updated_by(). None does anything without an account ("not_authenticated", no rows, a trigger function).
-- Taken away: EXECUTE from anon on the four, and from authenticated on the trigger one (a trigger runs without it).
-- Signed-in users keep the three. The app and 1.1.0 call the three only when signed in; declining from the link with
-- no account is bw_decline_invitation_by_token (106), left as it is. The undo doesn't give these rights back.
--
-- Additive: no row changed. Rights: the four of point 4 taken away, one new function given to signed-in users. Idempotent. Needs 044, 185, 266, 285, 292, 293 and 339.
-- Run 266 or 292 again: run 342 again.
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
--   -- Taken off already: nothing to do for the nights.
--   IF to_regprocedure('public.bw_342_lines()') IS NULL THEN RETURN; END IF;
--   FOR r IN SELECT * FROM public.bw_342_lines() LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     CONTINUE WHEN strpos(v_def, r.now) = 0 AND strpos(v_def, r.was) > 0;
--     IF strpos(v_def, r.now) = 0 THEN RAISE EXCEPTION 'undo 342: % is not as 342 left it', r.fn; END IF;
--     EXECUTE replace(v_def, r.now, r.was);
--   END LOOP;
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_quote_tell_apart(uuid), public.bw_quote_apart_text(text, text, jsonb), public.bw_quote_save_current(uuid, timestamptz, jsonb, jsonb, jsonb), public.bw_342_lines();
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
     OR to_regprocedure('public.bw_accept_invitation(uuid, uuid)') IS NULL OR to_regprocedure('public.bw_decline_invitation(uuid)') IS NULL
     OR to_regprocedure('public.bw_my_pending_invitations()') IS NULL OR to_regprocedure('public.bw_trg_song_updated_by()') IS NULL
     OR to_regprocedure('public.bw_sub_email_withdrawn(uuid)') IS NULL OR to_regprocedure('public.bw_trg_band_member_left_spots()') IS NULL THEN
    RAISE EXCEPTION '342 needs 044, 185, 266, 285, 292, 293 and 339';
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
  -- 266's rule: only what the quote has counts, and a gig with no date or end says nothing.
  SELECT q.band_id, nullif(btrim(q.client_name), '') AS client, nullif(btrim(q.event_name), '') AS title,
         concat_ws('|', coalesce(e.event_date, e.date), coalesce(e.start_time, e."time"), e.end_time, 'quote', q.event_date, q.event_time_start, q.event_time_end) AS state
    INTO r
    FROM public.quotes q
    JOIN public.events e ON e.id = public.bw_quote_gig_id(q.id)
   WHERE q.id = p_quote
     AND ((q.event_date IS NOT NULL AND coalesce(e.event_date, e.date) <> q.event_date)
       OR (q.event_time_start IS NOT NULL AND to_char(coalesce(e.start_time, e."time"), 'HH24:MI') <> to_char(q.event_time_start, 'HH24:MI'))
       OR (q.event_time_end IS NOT NULL AND to_char(e.end_time, 'HH24:MI') <> to_char(q.event_time_end, 'HH24:MI')));
  IF NOT FOUND THEN RETURN; END IF;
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

-- ── 3 ───────────────────────────────────────────────────────────────────────
-- The three lines, as they were and as they are: the migration and its undo read the same list.
CREATE OR REPLACE FUNCTION public.bw_342_lines()
RETURNS TABLE (fn text, was text, now text)
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $l$
VALUES
  ('public.bw_sub_email_gate(uuid, text, text, date, timestamptz, jsonb, jsonb)',
   $w$public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                                  public.bw_sub_email_today(v_q.band_id))$w$,
   $n$coalesce(public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, public.bw_sub_email_today(v_q.band_id)), public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                                  public.bw_sub_email_today(v_q.band_id)))$n$),
  ('public.bw_sub_email_withdrawn(uuid)',
   $w$public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                           public.bw_sub_email_today(v_req.band_id))$w$,
   $n$coalesce(public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, public.bw_sub_email_today(v_req.band_id)), public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                           public.bw_sub_email_today(v_req.band_id)))$n$),
  ('public.bw_trg_band_member_left_spots()',
   $w$public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today) AS day$w$,
   $n$coalesce(public.bw_event_night_from(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today), public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, v_today)) AS day$n$)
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
      RAISE EXCEPTION '342: % is not as 292 left it', r.fn;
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
