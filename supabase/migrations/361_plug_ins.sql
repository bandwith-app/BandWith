-- ============================================================================
-- 361: how each musician plugs in
-- ----------------------------------------------------------------------------
-- Review of 2.0, December 2026, point 12. The input list was guessed from the
-- instruments' names and then corrected by hand. Now each member says how they
-- plug in ("Pedalboard, stereo"), or an admin does for who hasn't answered,
-- and the band rider's channels follow (src/lib/plugIn.ts).
--
--  1. band_plug_ins: the answers, one per member and instrument. Members read
--     the band's; nobody writes the table, only bw_set_plug_in does.
--  2. bw_set_plug_in: a member sets their own, any time. An admin sets who
--     hasn't answered; an answer given by the member stays theirs ('theirs'
--     for another choice; the same one only puts its channels on the list).
--     With the answer goes the band rider's list as the app made it, over the
--     version it read (p_seen; 'stale': read it again). A member may change
--     their own channels only, by their ids ("m.<end of their id>.<…>"):
--     band_stage itself stays writable by admins alone (208). Twelve instruments
--     each, at most: a thirteenth is refused, one already there still changes.
--  3. bw_ask_plug_in: an admin asks a member who hasn't answered. One notice,
--     in their language, once a day at most; pushed as an event_update (301).
--     It says who asks and where to answer: a 2.0.2 phone only shows its words.
--     It waits unread under "Your turn" until bw_set_plug_in has their answer
--     (p_done: nothing of theirs is still to choose).
--  4. Who leaves the band takes their answers with them, and their notice asks
--     nothing more: they say what that person owns and plays through, and the
--     band has no use for it. The band rider's channels stay the admins' to edit.
--
-- Additive, idempotent. Needs 208, 250 (bw_series_lang), 312 (bw_display_name), 325 (bw_guard_personal_bands).
-- To take it off:
-- @undo
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.bw_ask_plug_in(uuid, uuid);
-- DROP TRIGGER IF EXISTS bw_band_member_zz_left_plug ON public.band_members;
-- DROP FUNCTION IF EXISTS public.bw_trg_left_plug_ins();
-- DROP FUNCTION IF EXISTS public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb, boolean);
-- DROP TABLE IF EXISTS public.band_plug_asks;
-- DROP TABLE IF EXISTS public.band_plug_ins;
-- COMMIT;
-- @end
-- Test: supabase/tests/plug_ins.pglite.mjs
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── 1. The answers ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.band_plug_ins (
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- A key of src/lib/instruments.ts: 'guitar', 'vocals', …
  instrument text NOT NULL CHECK (length(instrument) BETWEEN 1 AND 40),
  -- Ids of src/lib/plugIn.ts ('amp', 'stereo'): short, and a few.
  picks text[] NOT NULL CHECK (cardinality(picks) BETWEEN 1 AND 8 AND array_position(picks, NULL) IS NULL AND length(array_to_string(picks, '')) <= 160),
  set_by text NOT NULL CHECK (set_by IN ('self', 'admin')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (band_id, user_id, instrument)
);
CREATE INDEX IF NOT EXISTS band_plug_ins_user_idx ON public.band_plug_ins (user_id);

CREATE TABLE IF NOT EXISTS public.band_plug_asks (
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  asked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (band_id, user_id)
);
CREATE INDEX IF NOT EXISTS band_plug_asks_user_idx ON public.band_plug_asks (user_id);

ALTER TABLE public.band_plug_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.band_plug_asks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS band_plug_ins_select ON public.band_plug_ins;
CREATE POLICY band_plug_ins_select ON public.band_plug_ins FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
DROP POLICY IF EXISTS band_plug_asks_select ON public.band_plug_asks;
CREATE POLICY band_plug_asks_select ON public.band_plug_asks FOR SELECT TO authenticated USING (public.bw_is_band_member(band_id));
REVOKE ALL ON public.band_plug_ins, public.band_plug_asks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.band_plug_ins, public.band_plug_asks TO authenticated;

-- ── 2. An answer, and the list with it ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_set_plug_in(
  p_band_id uuid, p_user_id uuid, p_instrument text, p_picks text[],
  p_seen timestamptz DEFAULT NULL, p_inputs jsonb DEFAULT NULL, p_details jsonb DEFAULT NULL,
  p_done boolean DEFAULT true
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_admin boolean;
  v_mine text := 'm.' || lower(right(p_user_id::text, 8)) || '.%';
  v_theirs text[];
  s public.band_stage%ROWTYPE;
BEGIN
  IF v_me IS NULL OR NOT public.bw_is_band_member(p_band_id, v_me) OR NOT public.bw_is_band_member(p_band_id, p_user_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  v_admin := public.bw_is_band_admin(p_band_id, v_me);
  IF v_me <> p_user_id THEN
    IF NOT v_admin THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  END IF;

  -- Two at once go one after the other: an answer given meanwhile is seen here.
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_plug_in:' || p_band_id || ':' || p_user_id, 0));
  IF v_me <> p_user_id THEN
    SELECT x.picks INTO v_theirs FROM public.band_plug_ins x WHERE x.band_id = p_band_id AND x.user_id = p_user_id AND x.instrument = p_instrument AND x.set_by = 'self';
    -- The same choice ("Add to the list"): the list below, the answer as they left it.
    IF v_theirs IS NOT NULL AND NOT coalesce(p_picks @> v_theirs AND p_picks <@ v_theirs, false) THEN RETURN 'theirs'; END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.band_plug_ins x WHERE x.band_id = p_band_id AND x.user_id = p_user_id AND x.instrument = p_instrument)
     AND (SELECT count(*) FROM public.band_plug_ins x WHERE x.band_id = p_band_id AND x.user_id = p_user_id) >= 12 THEN
    RAISE EXCEPTION 'Twelve instruments at most' USING ERRCODE = '22023'; -- 361
  END IF;

  IF p_inputs IS NOT NULL THEN
    SELECT * INTO s FROM public.band_stage b WHERE b.band_id = p_band_id FOR UPDATE;
    IF NOT FOUND OR s.updated_at IS DISTINCT FROM p_seen THEN RETURN 'stale'; END IF;
    p_details := coalesce(p_details, '{}'::jsonb);
    IF jsonb_typeof(p_inputs) <> 'array' OR jsonb_typeof(p_details) <> 'object' THEN RAISE EXCEPTION 'Invalid list' USING ERRCODE = '22023'; END IF;
    -- Everybody else's channels, in their order, exactly as they are.
    IF NOT v_admin AND (
      (SELECT coalesce(jsonb_agg(e ORDER BY n), '[]') FROM jsonb_array_elements(p_inputs) WITH ORDINALITY x(e, n) WHERE coalesce(e->>'id', '') NOT LIKE v_mine)
        IS DISTINCT FROM
      (SELECT coalesce(jsonb_agg(e ORDER BY n), '[]') FROM jsonb_array_elements(s.inputs) WITH ORDINALITY x(e, n) WHERE coalesce(e->>'id', '') NOT LIKE v_mine)
      OR (SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM jsonb_each(p_details) x(k, v) WHERE k NOT LIKE v_mine)
        IS DISTINCT FROM
      (SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM jsonb_each(s.input_details) x(k, v) WHERE k NOT LIKE v_mine)
      OR (SELECT count(*) > 16 OR coalesce(sum(length(e::text)), 0) > 8000 FROM jsonb_array_elements(p_inputs) e WHERE coalesce(e->>'id', '') LIKE v_mine)
      -- Their own channels' notes and stands, keyed by those channels: no bigger than the channels.
      OR (SELECT count(*) > 16 OR coalesce(sum(length(k) + length(v::text)), 0) > 8000 FROM jsonb_each(p_details) x(k, v) WHERE k LIKE v_mine)
    ) THEN
      RAISE EXCEPTION 'Only your own channels' USING ERRCODE = '42501';
    END IF;
    UPDATE public.band_stage b SET inputs = p_inputs, input_details = p_details WHERE b.band_id = p_band_id;
  END IF;
  IF v_theirs IS NOT NULL THEN RETURN 'ok'; END IF; -- 361: their answer stays theirs

  INSERT INTO public.band_plug_ins (band_id, user_id, instrument, picks, set_by)
  VALUES (p_band_id, p_user_id, p_instrument, p_picks, CASE WHEN v_me = p_user_id THEN 'self' ELSE 'admin' END)
  ON CONFLICT (band_id, user_id, instrument) DO UPDATE SET picks = excluded.picks, set_by = excluded.set_by, updated_at = now();
  IF coalesce(p_done, true) THEN
    UPDATE public.notifications n SET read = true, read_at = coalesce(n.read_at, now())
     WHERE n.user_id = p_user_id AND n.band_id = p_band_id AND n.data->>'kind' = 'plug_in' AND n.read IS NOT TRUE;
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb, boolean) TO authenticated;

-- ── 3. "Ask Sam" ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_ask_plug_in(p_band_id uuid, p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_lang text;
  v_band text;
  v_title text;
  v_body text;
  v_who text;
BEGIN
  IF v_me IS NULL OR v_me = p_user_id OR NOT public.bw_is_band_admin(p_band_id, v_me) OR NOT public.bw_is_band_member(p_band_id, p_user_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- Once a day, whoever asks.
  INSERT INTO public.band_plug_asks AS a (band_id, user_id) VALUES (p_band_id, p_user_id)
  ON CONFLICT (band_id, user_id) DO UPDATE SET asked_at = now() WHERE a.asked_at < now() - interval '20 hours';
  IF NOT FOUND THEN RETURN 'recent'; END IF;

  SELECT coalesce(nullif(btrim(b.name), ''), 'BandWith') INTO v_band FROM public.bands b WHERE b.id = p_band_id;
  v_lang := public.bw_series_lang(p_user_id);
  v_who := coalesce(nullif(btrim(public.bw_display_name(v_me)), ''), 'BandWith');
  v_title := CASE v_lang
    WHEN 'it' THEN 'Come ti colleghi?'
    WHEN 'es' THEN '¿Cómo te conectas?'
    WHEN 'fr' THEN 'Comment tu te branches ?'
    WHEN 'de' THEN 'Wie schließt du dich an?'
    WHEN 'pt' THEN 'Como você se conecta?'
    ELSE 'How do you plug in?' END;
  -- Short: a notice row shows two lines.
  v_body := CASE v_lang
    WHEN 'it' THEN 'Lo chiede ' || v_who || ' (' || v_band || '). Rispondi nell''app BandWith aggiornata.'
    WHEN 'es' THEN 'Lo pregunta ' || v_who || ' (' || v_band || '). Responde en la app BandWith actualizada.'
    WHEN 'fr' THEN v_who || ' (' || v_band || ') te le demande. Réponds dans l''app BandWith à jour.'
    WHEN 'de' THEN v_who || ' (' || v_band || ') fragt. Antworte in der aktuellen BandWith-App.'
    WHEN 'pt' THEN v_who || ' (' || v_band || ') quer saber. Responda no app BandWith atualizado.'
    ELSE v_who || ' (' || v_band || ') asks. Answer in the updated BandWith app.' END;
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  VALUES (p_user_id, p_band_id, 'event_update', v_title, v_body, jsonb_build_object('kind', 'plug_in', 'band_id', p_band_id, 'band_name', v_band, 'by_name', v_who), false, p_band_id, 'band');
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.bw_ask_plug_in(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_ask_plug_in(uuid, uuid) TO authenticated;

-- ── 4. Who leaves takes their answers ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_trg_left_plug_ins()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.band_members m WHERE m.band_id = OLD.band_id AND m.user_id = OLD.user_id AND m.is_active IS NOT FALSE) THEN
    DELETE FROM public.band_plug_ins x WHERE x.band_id = OLD.band_id AND x.user_id = OLD.user_id;
    DELETE FROM public.band_plug_asks x WHERE x.band_id = OLD.band_id AND x.user_id = OLD.user_id;
    UPDATE public.notifications n SET read = true
     WHERE n.user_id = OLD.user_id AND n.band_id = OLD.band_id AND n.data->>'kind' = 'plug_in' AND n.read IS NOT TRUE;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_left_plug_ins() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_band_member_zz_left_plug ON public.band_members;
CREATE TRIGGER bw_band_member_zz_left_plug
  AFTER DELETE OR UPDATE OF is_active ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_left_plug_ins();

-- 325: a personal place (My songs) has no band to plug in for: its guard goes on every table with a band_id.
SELECT public.bw_guard_personal_bands();

NOTIFY pgrst, 'reload schema';

COMMIT;
