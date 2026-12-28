-- ============================================================================
-- 349: how each musician plugs in
-- ----------------------------------------------------------------------------
-- Review of 2.0, December 2026, point 12. The input list was guessed from the
-- instruments' names and then corrected by hand. Now each member says how they
-- plug in ("Pedalboard, stereo"), or an admin does for who hasn't answered,
-- and the band rider's channels follow (src/lib/plugIn.ts).
--
--  1. band_plug_ins: the answers, one per member and instrument. Members read
--     the band's; nobody writes the table, only bw_set_plug_in does.
--  2. bw_set_plug_in: a member sets their own, any time. An admin sets who
--     hasn't answered; an answer given by the member stays theirs ('theirs').
--     With the answer goes the band rider's list as the app made it, over the
--     version it read (p_seen; 'stale': read it again). A member may change
--     their own channels only, by their ids ("m.<end of their id>.<…>"):
--     band_stage itself stays writable by admins alone (208).
--  3. bw_ask_plug_in: an admin asks a member who hasn't answered. One notice,
--     in their language, once a day at most; pushed as an event_update (301).
--
-- Additive, idempotent. Needs 208, 250 (bw_series_lang).
-- To take it off:
-- @undo
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.bw_ask_plug_in(uuid, uuid);
-- DROP FUNCTION IF EXISTS public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb);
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
  picks text[] NOT NULL CHECK (cardinality(picks) BETWEEN 1 AND 8),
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
  p_seen timestamptz DEFAULT NULL, p_inputs jsonb DEFAULT NULL, p_details jsonb DEFAULT NULL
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
  s public.band_stage%ROWTYPE;
BEGIN
  IF v_me IS NULL OR NOT public.bw_is_band_member(p_band_id, v_me) OR NOT public.bw_is_band_member(p_band_id, p_user_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  v_admin := public.bw_is_band_admin(p_band_id, v_me);
  IF v_me <> p_user_id THEN
    IF NOT v_admin THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
    IF EXISTS (SELECT 1 FROM public.band_plug_ins x WHERE x.band_id = p_band_id AND x.user_id = p_user_id AND x.instrument = p_instrument AND x.set_by = 'self') THEN
      RETURN 'theirs';
    END IF;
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
    ) THEN
      RAISE EXCEPTION 'Only your own channels' USING ERRCODE = '42501';
    END IF;
    UPDATE public.band_stage b SET inputs = p_inputs, input_details = p_details WHERE b.band_id = p_band_id;
  END IF;

  INSERT INTO public.band_plug_ins (band_id, user_id, instrument, picks, set_by)
  VALUES (p_band_id, p_user_id, p_instrument, p_picks, CASE WHEN v_me = p_user_id THEN 'self' ELSE 'admin' END)
  ON CONFLICT (band_id, user_id, instrument) DO UPDATE SET picks = excluded.picks, set_by = excluded.set_by, updated_at = now();
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb) TO authenticated;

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
  v_title := CASE v_lang
    WHEN 'it' THEN 'Come ti colleghi?'
    WHEN 'es' THEN '¿Cómo te conectas?'
    WHEN 'fr' THEN 'Comment tu te branches ?'
    WHEN 'de' THEN 'Wie schließt du dich an?'
    WHEN 'pt' THEN 'Como você se conecta?'
    ELSE 'How do you plug in?' END;
  v_body := v_band || ' · ' || CASE v_lang
    WHEN 'it' THEN 'Scegli una volta: la input list di ogni gig parte da qui.'
    WHEN 'es' THEN 'Elige una vez: la lista de canales de cada concierto parte de aquí.'
    WHEN 'fr' THEN 'Choisis une fois : le patch de chaque concert part de là.'
    WHEN 'de' THEN 'Einmal wählen: Die Kanalliste jedes Gigs beginnt damit.'
    WHEN 'pt' THEN 'Escolha uma vez: a lista de canais de cada show parte daqui.'
    ELSE 'Choose once: every gig''s input list starts from it.' END;
  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  VALUES (p_user_id, p_band_id, 'event_update', v_title, v_body, jsonb_build_object('kind', 'plug_in', 'band_id', p_band_id, 'band_name', v_band), false, p_band_id, 'band');
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.bw_ask_plug_in(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_ask_plug_in(uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
