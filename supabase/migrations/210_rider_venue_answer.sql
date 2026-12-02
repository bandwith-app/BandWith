-- ============================================================================
-- 210: the venue answers the rider on its page, without an account
--      (plan docs/plans/rider-stage-finance.md, R8, decision D3)
-- ----------------------------------------------------------------------------
-- On /rider.html the venue taps "Looks good" or "Needs changes" and leaves a
-- name, a role and a note (the note is required with "Needs changes"). The
-- band's admins get a notification and a push; the rider card and the gig's
-- readiness show the answer.
--
-- 1. rider_answers: every answer the venue gave, newest = the one that
--    counts. Each row carries the rider version it was given on: an answer
--    counts only while the rider is still on that version, so "New version"
--    in the app (093) puts the rider back to "waiting for the venue" with no
--    write here. Admins read it (RLS); nobody writes it but the page RPC.
--    Nothing to anon: no table grant, EXECUTE on two functions only.
-- 2. bw_rider_answer_view(token): what the page shows next to the rider: the
--    answer on the current version, whether an older version was answered,
--    and whether answering is still open (until the day after the gig).
--    Its own function, bw_rider_view (206) is left as it is.
-- 3. bw_rider_answer(token, answer, name, role, note, version): the venue
--    answers. By the rider link's token only; a wrong token gets NULL, a gig
--    already played or a version the band has replaced records nothing
--    ("closed" / "stale" in the reply). At most 6 answers an hour and 20 a
--    day per rider. "Looks good" sets event_stage.venue_agreed, "Needs
--    changes" clears it. The same answer sent twice is recorded once.
-- 4. bw_event_rider_answer(event): the answer for the app. Every active
--    member of the band reads the outcome, its date and version (logistics,
--    like bw_event_rider); the venue contact's name, role and note are for
--    admins only.
-- 5. A new rider version also clears venue_agreed when it was the venue's
--    own "Looks good" that set it (a tick made by hand stays).
-- 6. Notifications: type event_update (already pushed by 046+ and opened on
--    the gig by every installed app), data.kind = 'rider_answer', written in
--    the admin's language here. No email. bw_trg_dispatch_push is not
--    touched; 089/090's text triggers leave this kind alone (no "server"
--    flag, kind is not schedule_conflict).
--
-- Additive, idempotent: safe to run more than once. Applied at release time.
-- ============================================================================

BEGIN;

-- --------------------------------------------------------------------
-- 1. The answers
-- --------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.rider_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  event_id uuid REFERENCES public.events(id) ON DELETE CASCADE,
  -- The rider version the venue was looking at.
  version integer NOT NULL,
  answer text NOT NULL,
  name text NOT NULL,
  role text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rider_answers_answer_check CHECK (answer IN ('ok', 'changes')),
  CONSTRAINT rider_answers_name_check CHECK (length(name) BETWEEN 2 AND 80),
  CONSTRAINT rider_answers_role_check CHECK (length(role) BETWEEN 2 AND 80),
  CONSTRAINT rider_answers_note_check CHECK (note IS NULL OR length(note) BETWEEN 1 AND 1000),
  CONSTRAINT rider_answers_changes_note_check CHECK (answer <> 'changes' OR note IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_rider_answers_contract ON public.rider_answers(contract_id, created_at DESC);

ALTER TABLE public.rider_answers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rider_answers_select ON public.rider_answers;
CREATE POLICY rider_answers_select ON public.rider_answers
  FOR SELECT TO authenticated
  USING (public.bw_is_band_admin(band_id));

-- Admins read (the policy above); no INSERT / UPDATE / DELETE for anyone:
-- rows come only from bw_rider_answer. Nothing to anon.
REVOKE ALL ON public.rider_answers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.rider_answers TO authenticated;

-- --------------------------------------------------------------------
-- 2. What the page shows
-- --------------------------------------------------------------------

-- The state of a rider's answer. Internal: callers have checked the token.
CREATE OR REPLACE FUNCTION public.bw_rider_answer_state(p_contract_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
           'version', c.version,
           -- Until the day after the gig (late shows, time zones); a rider with no date stays open.
           'open', coalesce(coalesce(e.event_date, e.date, c.event_date) >= current_date - 1, true),
           -- The newest answer counts, and only while the rider is on the version it was given on.
           'answer', CASE WHEN a.version = c.version THEN
                       jsonb_build_object('answer', a.answer, 'name', a.name, 'role', a.role, 'note', a.note,
                                          'version', a.version, 'at', a.created_at) END,
           -- An older version was answered: the page says the rider changed since.
           'answered_version', CASE WHEN a.version <> c.version THEN a.version END
         )
    FROM public.contracts c
    LEFT JOIN public.events e ON e.id = c.event_id
    LEFT JOIN LATERAL (SELECT x.* FROM public.rider_answers x
                        WHERE x.contract_id = c.id
                        ORDER BY x.created_at DESC, x.id DESC
                        LIMIT 1) a ON true
   WHERE c.id = p_contract_id;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_answer_state(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_rider_answer_view(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT c.id INTO v_id FROM public.contracts c WHERE c.view_token = p_token AND c.type = 'rider';
  IF v_id IS NULL THEN RETURN NULL; END IF;
  RETURN public.bw_rider_answer_state(v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_answer_view(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_rider_answer_view(text) TO anon, authenticated;

-- --------------------------------------------------------------------
-- 3. The venue answers
-- --------------------------------------------------------------------

-- The band's admins hear it, each in their own language (as 088–090, 099).
CREATE OR REPLACE FUNCTION public.bw_rider_answer_notify(p_contract_id uuid, p_answer text, p_name text, p_role text, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v_event text;
  v_body text;
  r record;
  v_lang text;
  v_title text;
BEGIN
  SELECT * INTO v_c FROM public.contracts c WHERE c.id = p_contract_id;
  IF v_c.id IS NULL THEN RETURN; END IF;
  SELECT e.title::text INTO v_event FROM public.events e WHERE e.id = v_c.event_id;
  v_event := coalesce(nullif(btrim(v_event), ''), nullif(btrim(v_c.event_name::text), ''), v_c.title::text);
  v_body := v_event || ' · ' || p_name || ', ' || p_role
            || CASE WHEN p_answer = 'changes' AND p_note IS NOT NULL THEN ': "' || left(p_note, 140) || '"' ELSE '' END;
  FOR r IN
    SELECT bm.user_id, lower(left(btrim(coalesce(p.preferred_language, '')), 2)) AS lang
      FROM public.band_members bm
      LEFT JOIN public.profiles p ON p.id = bm.user_id
     WHERE bm.band_id = v_c.band_id AND bm.role = 'admin' AND coalesce(bm.is_active, true) AND bm.user_id IS NOT NULL
  LOOP
    v_lang := CASE WHEN r.lang IN ('it', 'es', 'fr', 'de', 'pt') THEN r.lang ELSE 'en' END;
    v_title := (CASE p_answer
      WHEN 'ok' THEN '{"en":"The venue says the rider looks good","it":"Il locale conferma: il rider va bene","es":"El local confirma: el rider está bien","fr":"La salle valide la fiche technique","de":"Die Location bestätigt den Rider","pt":"O local confirma: o rider está bem"}'
      ELSE '{"en":"The venue asks for changes to the rider","it":"Il locale chiede modifiche al rider","es":"El local pide cambios en el rider","fr":"La salle demande des modifications de la fiche technique","de":"Die Location wünscht Änderungen am Rider","pt":"O local pede alterações ao rider"}'
    END)::jsonb ->> v_lang;
    INSERT INTO public.notifications (user_id, band_id, type, title, body, data)
    VALUES (r.user_id, v_c.band_id, 'event_update', left(v_title, 255), v_body,
            jsonb_build_object('kind', 'rider_answer', 'source', 'rider_link', 'answer', p_answer,
                               'event_id', v_c.event_id, 'contract_id', v_c.id, 'version', v_c.version,
                               'event_title', v_event, 'name', p_name, 'role', p_role));
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_answer_notify(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_rider_answer(
  p_token text,
  p_answer text,
  p_name text,
  p_role text,
  p_note text DEFAULT NULL,
  p_version int DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v_answer text := lower(btrim(coalesce(p_answer, '')));
  v_name text := nullif(left(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), 80), '');
  v_role text := nullif(left(regexp_replace(btrim(coalesce(p_role, '')), '\s+', ' ', 'g'), 80), '');
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
  v_state jsonb;
  v_last public.rider_answers;
  v_hour int;
  v_day int;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  -- The lock makes two taps at once count one after the other.
  SELECT * INTO v_c FROM public.contracts c WHERE c.view_token = p_token AND c.type = 'rider' FOR UPDATE;
  IF v_c.id IS NULL THEN RETURN NULL; END IF;

  IF v_answer NOT IN ('ok', 'changes') THEN
    RAISE EXCEPTION 'Answer must be ok or changes' USING ERRCODE = '22023';
  END IF;
  IF v_name IS NULL OR length(v_name) < 2 THEN
    RAISE EXCEPTION 'Type your name' USING ERRCODE = '22023';
  END IF;
  IF v_role IS NULL OR length(v_role) < 2 THEN
    RAISE EXCEPTION 'Type your role' USING ERRCODE = '22023';
  END IF;
  IF v_answer = 'changes' AND v_note IS NULL THEN
    RAISE EXCEPTION 'Say what needs to change' USING ERRCODE = '22023';
  END IF;

  v_state := public.bw_rider_answer_state(v_c.id);
  -- The gig is over: nothing to answer any more.
  IF NOT (v_state ->> 'open')::boolean THEN
    RETURN v_state || jsonb_build_object('closed', true);
  END IF;
  -- The band replaced the version the venue was reading: show the new one first.
  IF p_version IS NOT NULL AND p_version <> v_c.version THEN
    RETURN v_state || jsonb_build_object('stale', true);
  END IF;

  -- The same answer again (a double tap, a reload): recorded once.
  SELECT * INTO v_last FROM public.rider_answers a
   WHERE a.contract_id = v_c.id ORDER BY a.created_at DESC, a.id DESC LIMIT 1;
  IF v_last.id IS NOT NULL AND v_last.version = v_c.version AND v_last.answer = v_answer
     AND v_last.name = v_name AND v_last.role = v_role AND v_last.note IS NOT DISTINCT FROM v_note THEN
    RETURN v_state;
  END IF;

  SELECT count(*) FILTER (WHERE a.created_at > now() - interval '1 hour'), count(*)
    INTO v_hour, v_day
    FROM public.rider_answers a
   WHERE a.contract_id = v_c.id AND a.created_at > now() - interval '1 day';
  IF v_hour >= 6 OR v_day >= 20 THEN
    RAISE EXCEPTION 'Too many answers, try again later' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.rider_answers (contract_id, band_id, event_id, version, answer, name, role, note)
  VALUES (v_c.id, v_c.band_id, v_c.event_id, v_c.version, v_answer, v_name, v_role, v_note);

  -- Whoever answers has seen it.
  UPDATE public.contracts c
     SET viewed_at = coalesce(c.viewed_at, now()),
         sent_at = coalesce(c.sent_at, now()),
         status = CASE WHEN c.status IN ('draft', 'sent') THEN 'viewed' ELSE c.status END,
         updated_at = now()
   WHERE c.id = v_c.id;

  -- "Venue agreed" on the gig's stage follows the answer.
  IF v_c.event_id IS NOT NULL THEN
    UPDATE public.event_stage s
       SET venue_agreed = (v_answer = 'ok')
     WHERE s.event_id = v_c.event_id AND s.venue_agreed IS DISTINCT FROM (v_answer = 'ok');
  END IF;

  PERFORM public.bw_rider_answer_notify(v_c.id, v_answer, v_name, v_role, v_note);
  RETURN public.bw_rider_answer_state(v_c.id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rider_answer(text, text, text, text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_rider_answer(text, text, text, text, text, int) TO anon, authenticated;

-- --------------------------------------------------------------------
-- 4. The answer in the app
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_event_rider_answer(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_c public.contracts;
  v jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  -- The same rider bw_event_rider (093) returns.
  SELECT * INTO v_c FROM public.contracts c
   WHERE c.event_id = p_event_id AND c.type = 'rider'
   ORDER BY c.version DESC, c.created_at DESC
   LIMIT 1;
  IF v_c.id IS NULL OR NOT public.bw_is_band_member(v_c.band_id) THEN RETURN NULL; END IF;
  v := public.bw_rider_answer_state(v_c.id) -> 'answer';
  IF v IS NULL OR jsonb_typeof(v) <> 'object' THEN RETURN NULL; END IF;
  -- Who answered and what they wrote: admins only.
  IF NOT public.bw_is_band_admin(v_c.band_id) THEN
    v := v - 'name' - 'role' - 'note';
  END IF;
  RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_event_rider_answer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_rider_answer(uuid) TO authenticated;

-- --------------------------------------------------------------------
-- 5. A new version: the venue's "Looks good" no longer stands
-- --------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.bw_trg_rider_version_reset()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.event_id IS NOT NULL
     AND (SELECT a.answer FROM public.rider_answers a
           WHERE a.contract_id = NEW.id
           ORDER BY a.created_at DESC, a.id DESC LIMIT 1) = 'ok' THEN
    UPDATE public.event_stage s SET venue_agreed = false
     WHERE s.event_id = NEW.event_id AND s.venue_agreed;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_rider_version_reset() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_contracts_rider_version_reset ON public.contracts;
CREATE TRIGGER bw_contracts_rider_version_reset
  AFTER UPDATE OF version ON public.contracts
  FOR EACH ROW
  WHEN (NEW.type = 'rider' AND NEW.version IS DISTINCT FROM OLD.version)
  EXECUTE FUNCTION public.bw_trg_rider_version_reset();

-- New table and functions: PostgREST reads them now.
NOTIFY pgrst, 'reload schema';

COMMIT;
