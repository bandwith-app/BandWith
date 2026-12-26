-- ============================================================================
-- 342 · App 2.0: the client says yes and the page can't take it.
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
-- Additive: no row changed, no grant given. Idempotent. Needs 266 and 293. Run 266 again: run 342 again.
--
-- To take it off:
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DO $u$
-- DECLARE
--   v_def text := pg_get_functiondef('public.bw_quote_link_respond(text,text,text,text,integer,text)'::regprocedure);
-- BEGIN
--   EXECUTE replace(v_def, E'      PERFORM public.bw_quote_tell_apart(v_link.quote_id); -- 342\n', '');
-- END
-- $u$;
-- DROP FUNCTION IF EXISTS public.bw_quote_tell_apart(uuid), public.bw_quote_apart_text(text, text, jsonb);
-- DROP TABLE IF EXISTS public.quote_apart_told;
-- COMMIT;
-- @end
-- Check: supabase/checks/342_client_wants_to_accept.sql. Test: supabase/tests/client_wants_to_accept.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)') IS NULL
     OR to_regprocedure('public.bw_quote_gig_id(uuid)') IS NULL OR to_regprocedure('public.bw_invite_role_lang(uuid)') IS NULL THEN
    RAISE EXCEPTION '342 needs 266 and 293';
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

COMMIT;
