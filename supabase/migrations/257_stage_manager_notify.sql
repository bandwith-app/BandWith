-- 257 · The member named stage manager is told (audit 12-15 C-5).
--
-- Naming a stage manager (219: events.stage_manager_user_id) told nobody:
-- the member found out only by opening the gig page. Now the new stage
-- manager gets an inbox item, and the push that every notification brings
-- ("You're the stage manager for Rooftop Session · Fri, Dec 18": in Live
-- they play the audio and move everyone's screen), in their language.
--
-- Nobody is told when:
--   * the value doesn't really change (NULL → NULL, the same member again);
--   * the stage manager is cleared (NULL): back to the admins only;
--   * the person who made the change named themselves;
--   * the member is no longer active in the band;
--   * the gig is over (its date before today).
--
-- Additive: one function, one trigger. Inserted straight into notifications
-- like 253's lines (bw_notify's 'server' flag would let 089's server text
-- trigger swap the words for a generic "Gig updated").

BEGIN;

CREATE OR REPLACE FUNCTION public.bw_trg_stage_manager_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_who uuid := NEW.stage_manager_user_id;
  v_lang text;
  v_date date;
  v_when text;
  v_title text;
  v_head text;
  v_body text;
BEGIN
  IF v_who IS NULL OR v_who IS NOT DISTINCT FROM OLD.stage_manager_user_id THEN RETURN NEW; END IF;
  -- The person who changed it doesn't hear about their own change.
  IF v_who IS NOT DISTINCT FROM auth.uid() THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.band_members bm WHERE bm.band_id = NEW.band_id
                   AND bm.user_id = v_who AND coalesce(bm.is_active, true)) THEN
    RETURN NEW;
  END IF;
  v_date := coalesce(NEW.event_date, NEW.date);
  IF v_date IS NOT NULL AND v_date < current_date THEN RETURN NEW; END IF;

  SELECT lower(left(btrim(coalesce(p.preferred_language, '')), 2)) INTO v_lang FROM public.profiles p WHERE p.id = v_who;
  v_title := coalesce(nullif(btrim(NEW.title), ''), 'Gig');
  v_when := CASE WHEN v_lang IN ('it', 'es', 'fr', 'de', 'pt') THEN public.bw_i18n_short_date(v_date, v_lang)
                 ELSE coalesce(to_char(v_date, 'Dy, Mon DD'), 'date TBD') END;
  v_head := CASE v_lang
    WHEN 'it' THEN 'Sei lo stage manager di ' || v_title
    WHEN 'es' THEN 'Eres el stage manager de ' || v_title
    WHEN 'fr' THEN 'Tu es le régisseur de ' || v_title
    WHEN 'de' THEN 'Du bist Stage Manager für ' || v_title
    WHEN 'pt' THEN 'Você é o stage manager de ' || v_title
    ELSE 'You''re the stage manager for ' || v_title END;
  v_body := v_when || ' · ' || CASE v_lang
    WHEN 'it' THEN 'In Live fai partire l''audio e muovi lo schermo di tutti.'
    WHEN 'es' THEN 'En Live pones el audio y mueves la pantalla de todos.'
    WHEN 'fr' THEN 'En Live, tu lances l''audio et fais avancer l''écran de tout le monde.'
    WHEN 'de' THEN 'In Live spielst du das Audio ab und steuerst alle Bildschirme.'
    WHEN 'pt' THEN 'No Live você toca o áudio e move a tela de todos.'
    ELSE 'In Live you play the audio and move everyone''s screen.' END;

  INSERT INTO public.notifications (user_id, band_id, type, title, body, data, read, reference_id, reference_type)
  VALUES (v_who, NEW.band_id, 'event_update', left(v_head, 255), v_body,
          jsonb_build_object('event_id', NEW.id, 'kind', 'stage_manager'),
          false, NEW.id, 'event');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_stage_manager_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_stage_manager_notify ON public.events;
CREATE TRIGGER bw_stage_manager_notify
  AFTER UPDATE OF stage_manager_user_id ON public.events
  FOR EACH ROW
  WHEN (NEW.stage_manager_user_id IS DISTINCT FROM OLD.stage_manager_user_id AND NEW.stage_manager_user_id IS NOT NULL)
  EXECUTE FUNCTION public.bw_trg_stage_manager_notify();

COMMIT;
