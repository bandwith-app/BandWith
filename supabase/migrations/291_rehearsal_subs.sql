-- ============================================================================
-- 291 · Rehearsals with subs; a task names who does it
--       (block 4-5 of the Dec 20 feedback, piece H1: cases 189 190 191 235
--       239 284 285)
-- ----------------------------------------------------------------------------
-- Before: a rehearsal did not know the gig it prepares, the app could not
-- ask a sub to a rehearsal, and the gig's subs heard nothing when one of its
-- rehearsals moved, changed place, lost a date, got new songs or was
-- cancelled. A sub with no account heard nothing at all (no email). A
-- rehearsal poll never reached them and a booked sub's vote was refused
-- (42501). A task had one assignee column the app never wrote, and no
-- "Required".
--
-- After (additive: new columns, tables, functions and triggers; no existing
-- function is re-created):
--  1. rehearsal_tasks.assignee_ids (several people; assigned_to stays the
--     first one for older builds) and rehearsal_tasks.required. Only admins
--     change them (members still tick a task done). The people newly given a
--     task are told once, in their language ('task_assigned', in the app).
--  2. events.for_event_id: the gig a rehearsal is for (same band, never
--     itself, never another rehearsal).
--  3. bw_gig_subs_for_rehearsal(gig): the subs booked for the gig (name,
--     part, on BandWith or not), to tick in New rehearsal. Admins only; no
--     fee, no contact.
--  4. bw_rehearsal_invite_subs(rehearsal, subs): asks them to the rehearsal
--     (one deputy_requests row each, the part and member covered taken from
--     the gig, no fee). Each is told once: a push on BandWith. A sub with no
--     account is emailed only through 292's one gate
--     (bw_sub_email_reserve, kind 'rehearsal', the GIG's request, once per
--     rehearsal): only a sub who said yes to the gig from the address on file,
--     under 292's caps and stops. Otherwise the admin sends the link.
--  5. Changes: subs on BandWith who have not answered yet get a push (086
--     pushes those who answered), as do all asked for a skipped date or new
--     songs; a date moved on its own says where it went, and a date put back
--     says it is on again. Nothing for a date gone by. 291 emails none of
--     this: a skipped, moved or restored date, a move and a cancel are 298's
--     emails. Whom no email reaches, the admin's app lists
--     (bw_rehearsal_date_to_tell), by what each sub last heard
--     (rehearsal_sub_dates). For a repeating rehearsal the request covers
--     every date.
--  6. bw_deputy_request_rehearsal(token): what the sub's page and app add
--     for a rehearsal: the gig it is for and its songs (title, artist, key,
--     BPM). Nothing else of the band.
--  7. rehearsal_polls.for_event_id: a poll for the gig's rehearsal. When it
--     opens, the gig's booked subs are asked: a push on BandWith, an email
--     through 292's gate with no account, once per poll. All answer
--     with their gig link (bw_deputy_polls, bw_deputy_poll_answer; no
--     account needed); the band reads their answers (bw_poll_sub_answers).
--  8. The push texts for rehearsals in the reader's language (a BEFORE
--     INSERT trigger named after 088's and 253's, so it runs last).
--
-- The email is sent by the send-email Edge Function (type 'sub_rehearsal',
-- dispatched by 292's gate): deploy it with this migration. Needs 292.
-- Safe to run more than once.
-- ============================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.deputy_requests') IS NULL OR to_regclass('public.rehearsal_polls') IS NULL
     OR to_regprocedure('public.bw_notify(uuid[], uuid, text, text, text, jsonb, uuid, text, interval)') IS NULL
     OR to_regprocedure('public.bw_i18n_short_date(date, text)') IS NULL
     OR to_regprocedure('public.bw_sub_email_reserve(uuid, text, text, date, timestamptz, jsonb)') IS NULL
     OR to_regprocedure('public.bw_sub_email_text(text, integer)') IS NULL
     OR to_regprocedure('public.bw_can_manage_event(uuid, uuid)') IS NULL
     OR to_regprocedure('public.bw_sub_email_drop(uuid)') IS NULL
     OR to_regprocedure('public.bw_event_next_day(date, boolean, jsonb, date)') IS NULL
     OR to_regprocedure('public.bw_event_deputy_hidden(uuid)') IS NULL
     OR to_regprocedure('public.bw_poll_voting_open(uuid)') IS NULL
     OR to_regprocedure('public.bw_can_see_rehearsal_poll(uuid)') IS NULL THEN
    RAISE EXCEPTION '291 needs 084 (deputy_requests), 038 (rehearsal_polls), bw_notify, 088 (bw_i18n_short_date), bw_can_manage_event, 117 (bw_poll_voting_open), 178 (bw_event_deputy_hidden), 195 (bw_can_see_rehearsal_poll) and 292 (bw_sub_email_reserve, bw_sub_email_text, bw_sub_email_drop, bw_event_next_day)';
  END IF;
END
$guard$;

-- 1 · Tasks: who does it, Required -------------------------------------------
ALTER TABLE public.rehearsal_tasks ADD COLUMN IF NOT EXISTS assignee_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];
ALTER TABLE public.rehearsal_tasks ADD COLUMN IF NOT EXISTS required boolean NOT NULL DEFAULT false;
GRANT SELECT (assignee_ids, required), INSERT (assignee_ids, required), UPDATE (assignee_ids, required)
  ON public.rehearsal_tasks TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_guard_task_people()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.bw_can_manage_event(OLD.event_id) THEN RETURN NEW; END IF;
  IF NEW.assignee_ids IS DISTINCT FROM OLD.assignee_ids OR NEW.required IS DISTINCT FROM OLD.required THEN
    RAISE EXCEPTION 'Only band admins can change who does a task' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_guard_task_people() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_rehearsal_tasks_people_guard ON public.rehearsal_tasks;
CREATE TRIGGER bw_rehearsal_tasks_people_guard BEFORE UPDATE OF assignee_ids, required ON public.rehearsal_tasks
  FOR EACH ROW EXECUTE FUNCTION public.bw_guard_task_people();

CREATE OR REPLACE FUNCTION public.bw_trg_task_assignees_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
  v_event text;
  v_lang text;
  u uuid;
BEGIN
  SELECT e.band_id, coalesce(nullif(e.title, ''), '') INTO v_band, v_event FROM public.events e WHERE e.id = NEW.event_id;
  IF v_band IS NULL THEN RETURN NEW; END IF;
  FOR u IN
    SELECT DISTINCT x FROM unnest(coalesce(NEW.assignee_ids, '{}'::uuid[])) AS x
     WHERE x IS NOT NULL
       AND x IS DISTINCT FROM auth.uid()
       AND (TG_OP = 'INSERT' OR NOT (x = ANY (coalesce(OLD.assignee_ids, '{}'::uuid[]))))
       AND public.bw_is_band_member(v_band, x)
  LOOP
    SELECT coalesce(nullif(lower(left(btrim(p.preferred_language), 2)), ''), 'en') INTO v_lang FROM public.profiles p WHERE p.id = u;
    PERFORM public.bw_notify(
      ARRAY[u], v_band, 'task_assigned',
      CASE coalesce(v_lang, 'en')
        WHEN 'it' THEN 'Un compito per te' WHEN 'es' THEN 'Una tarea para ti' WHEN 'fr' THEN 'Une tâche pour toi'
        WHEN 'de' THEN 'Eine Aufgabe für dich' WHEN 'pt' THEN 'Uma tarefa para você' ELSE 'A task for you' END,
      NEW.title || CASE WHEN v_event <> '' THEN ' · ' || v_event ELSE '' END,
      jsonb_build_object('kind', 'task', 'task_id', NEW.id, 'event_id', NEW.event_id, 'task_title', NEW.title, 'event_title', v_event),
      NEW.id, 'task', interval '2 minutes');
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_task_assignees_notify: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_task_assignees_notify() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_rehearsal_tasks_assignees_notify ON public.rehearsal_tasks;
CREATE TRIGGER bw_rehearsal_tasks_assignees_notify AFTER INSERT OR UPDATE OF assignee_ids ON public.rehearsal_tasks
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_task_assignees_notify();

-- 2 · A rehearsal knows its gig ----------------------------------------------
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS for_event_id uuid REFERENCES public.events(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS events_for_event_idx ON public.events (for_event_id) WHERE for_event_id IS NOT NULL;
GRANT SELECT (for_event_id), INSERT (for_event_id), UPDATE (for_event_id) ON public.events TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_event_for_gig_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
  v_type text;
BEGIN
  IF NEW.for_event_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.for_event_id = NEW.id THEN
    RAISE EXCEPTION 'A rehearsal cannot be for itself' USING ERRCODE = '22023';
  END IF;
  SELECT e.band_id, e.event_type INTO v_band, v_type FROM public.events e WHERE e.id = NEW.for_event_id;
  IF v_band IS NULL OR v_band IS DISTINCT FROM NEW.band_id OR coalesce(v_type, '') = 'rehearsal' THEN
    RAISE EXCEPTION 'A rehearsal can only be for a gig of the same band' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_event_for_gig_check() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_event_for_gig_check ON public.events;
CREATE TRIGGER bw_event_for_gig_check BEFORE INSERT OR UPDATE OF for_event_id ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_for_gig_check();

-- 8 · Texts (used by 4, 5, 7) -------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_sub_rehearsal_text(p_key text, p_lang text, p_vars jsonb DEFAULT '{}'::jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v text;
  k text;
BEGIN
  v := (CASE p_key
    WHEN 'invite.title' THEN '{"en":"New rehearsal","it":"Nuova prova","es":"Nuevo ensayo","fr":"Nouvelle répétition","de":"Neue Probe","pt":"Novo ensaio"}'
    WHEN 'invite.body' THEN '{"en":"{band} · {for}{when}{venue}","it":"{band} · {for}{when}{venue}","es":"{band} · {for}{when}{venue}","fr":"{band} · {for}{when}{venue}","de":"{band} · {for}{when}{venue}","pt":"{band} · {for}{when}{venue}"}'
    WHEN 'for' THEN '{"en":"For {gig} · ","it":"Per {gig} · ","es":"Para {gig} · ","fr":"Pour {gig} · ","de":"Für {gig} · ","pt":"Para {gig} · "}'
    WHEN 'moved.title' THEN '{"en":"Rehearsal moved","it":"Prova spostata","es":"Ensayo cambiado de hora","fr":"Répétition déplacée","de":"Probe verschoben","pt":"Ensaio remarcado"}'
    WHEN 'place.title' THEN '{"en":"Place changed","it":"Cambia il posto","es":"Cambia el lugar","fr":"Le lieu change","de":"Neuer Ort","pt":"Mudou o local"}'
    WHEN 'changed.title' THEN '{"en":"Rehearsal changed","it":"Prova cambiata","es":"Ensayo cambiado","fr":"Répétition modifiée","de":"Probe geändert","pt":"Ensaio alterado"}'
    WHEN 'changed.body' THEN '{"en":"{band} · {when}{venue}","it":"{band} · {when}{venue}","es":"{band} · {when}{venue}","fr":"{band} · {when}{venue}","de":"{band} · {when}{venue}","pt":"{band} · {when}{venue}"}'
    WHEN 'cancelled.title' THEN '{"en":"Rehearsal cancelled","it":"Prova annullata","es":"Ensayo cancelado","fr":"Répétition annulée","de":"Probe abgesagt","pt":"Ensaio cancelado"}'
    WHEN 'cancelled.body' THEN '{"en":"{band} · {when}: it won''t happen.","it":"{band} · {when}: non si fa.","es":"{band} · {when}: no se hace.","fr":"{band} · {when} : elle n''aura pas lieu.","de":"{band} · {when}: findet nicht statt.","pt":"{band} · {when}: não vai acontecer."}'
    WHEN 'skipped.title' THEN '{"en":"No rehearsal on {day}","it":"Niente prova {day}","es":"No hay ensayo el {day}","fr":"Pas de répétition le {day}","de":"Keine Probe am {day}","pt":"Sem ensaio em {day}"}'
    WHEN 'restored.title' THEN '{"en":"Rehearsal back on {day}","it":"La prova {day} si fa","es":"Sí hay ensayo el {day}","fr":"Répétition maintenue le {day}","de":"Doch Probe am {day}","pt":"Ensaio confirmado em {day}"}'
    WHEN 'restored.body' THEN '{"en":"{band} · {title}: it is on again.","it":"{band} · {title}: è di nuovo in programma.","es":"{band} · {title}: vuelve a estar en pie.","fr":"{band} · {title} : elle est de nouveau prévue.","de":"{band} · {title}: Der Termin findet wieder statt.","pt":"{band} · {title}: está de pé de novo."}'
    WHEN 'date_moved.title' THEN '{"en":"Rehearsal on {day} moved","it":"La prova {day} è spostata","es":"El ensayo del {day} se mueve","fr":"La répétition du {day} est déplacée","de":"Probe am {day} verschoben","pt":"O ensaio de {day} mudou"}'
    WHEN 'date_moved.body' THEN '{"en":"{band} · {title}: now {to}.","it":"{band} · {title}: ora {to}.","es":"{band} · {title}: ahora {to}.","fr":"{band} · {title} : maintenant {to}.","de":"{band} · {title}: jetzt {to}.","pt":"{band} · {title}: agora {to}."}'
    WHEN 'skipped.body' THEN '{"en":"{band} · {title}: the other dates stay.","it":"{band} · {title}: le altre date restano.","es":"{band} · {title}: las demás fechas siguen.","fr":"{band} · {title} : les autres dates restent.","de":"{band} · {title}: Die anderen Termine bleiben.","pt":"{band} · {title}: as outras datas continuam."}'
    WHEN 'setlist.title' THEN '{"en":"New songs for the rehearsal","it":"Nuovi brani per la prova","es":"Nuevas canciones para el ensayo","fr":"Nouveaux morceaux pour la répétition","de":"Neue Songs für die Probe","pt":"Novas músicas para o ensaio"}'
    WHEN 'setlist.body' THEN '{"en":"{band} · {when}: check the songs, keys and files.","it":"{band} · {when}: guarda brani, tonalità e file.","es":"{band} · {when}: revisa canciones, tonos y archivos.","fr":"{band} · {when} : vérifie morceaux, tonalités et fichiers.","de":"{band} · {when}: Check Songs, Tonarten und Dateien.","pt":"{band} · {when}: confira músicas, tons e arquivos."}'
    WHEN 'poll.title' THEN '{"en":"When can you rehearse?","it":"Quando puoi provare?","es":"¿Cuándo puedes ensayar?","fr":"Quand peux-tu répéter ?","de":"Wann kannst du proben?","pt":"Quando você pode ensaiar?"}'
    WHEN 'back.title' THEN '{"en":"Rehearsal back on","it":"La prova si fa","es":"El ensayo sigue en pie","fr":"La répétition est maintenue","de":"Die Probe findet doch statt","pt":"O ensaio está de pé"}'
    WHEN 'back.body' THEN '{"en":"{band} · {when}{venue}: it is on again.","it":"{band} · {when}{venue}: è di nuovo in programma.","es":"{band} · {when}{venue}: vuelve a estar en pie.","fr":"{band} · {when}{venue} : elle est de nouveau prévue.","de":"{band} · {when}{venue}: Der Termin findet wieder statt.","pt":"{band} · {when}{venue}: está de pé de novo."}'
    WHEN 'poll_gone.title' THEN '{"en":"Rehearsal poll cancelled","it":"Sondaggio prove annullato","es":"Encuesta de ensayo cancelada","fr":"Sondage de répétition annulé","de":"Probenumfrage abgesagt","pt":"Enquete de ensaio cancelada"}'
    WHEN 'poll_gone.body' THEN '{"en":"{band} · {for}no need to answer.","it":"{band} · {for}non serve più rispondere.","es":"{band} · {for}ya no hace falta responder.","fr":"{band} · {for}plus besoin de répondre.","de":"{band} · {for}du musst nicht mehr antworten.","pt":"{band} · {for}não precisa mais responder."}'
    WHEN 'poll.body' THEN '{"en":"{band} · {for}pick the dates that work.","it":"{band} · {for}scegli le date che vanno bene.","es":"{band} · {for}elige las fechas que te van bien.","fr":"{band} · {for}choisis les dates qui te vont.","de":"{band} · {for}wähl die Termine, die passen.","pt":"{band} · {for}escolha as datas que funcionam."}'
  END)::jsonb ->> coalesce(nullif(p_lang, ''), 'en');
  IF v IS NULL THEN v := (CASE WHEN p_key IS NULL THEN NULL ELSE NULL END); END IF;
  IF v IS NULL THEN RETURN NULL; END IF;
  FOR k IN SELECT jsonb_object_keys(coalesce(p_vars, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  END LOOP;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_sub_rehearsal_text(text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- 4/5/7 · Tell one sub ---------------------------------------------------------
-- On BandWith: a push. No account: the invitation, a skipped date and a new
-- poll are an email, only through 292's gate, asked for the GIG's request (the
-- sub's yes to the gig is the answer that counts). 291 keeps no queue, caps or
-- dispatch of its own. The skipped date and the poll wait two minutes, and
-- send-email reads them again: undone meanwhile, nothing goes. One we can't
-- email keeps its reason in the outbox (bw_sub_email_results), so the admin's
-- app offers the message. p_kind: rehearsal (asked) | changed | skipped |
-- date_moved | restored | setlist | poll. A date's kinds are pushes only.
-- Returns push | email (reserved, or already sent for this rehearsal) | link
-- (nothing was sent: the admin sends the link) | none.
CREATE OR REPLACE FUNCTION public.bw_sub_rehearsal_notify(
  p_request_id uuid,
  p_kind text,
  p_changes text[] DEFAULT NULL,
  p_extra jsonb DEFAULT '{}'::jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
  v_gig_req uuid;
  v_uid uuid;
  v_band text;
  v_ev record;
  v_for text;
  v_res jsonb;
BEGIN
  SELECT * INTO v_req FROM public.deputy_requests WHERE id = p_request_id;
  IF v_req.id IS NULL OR v_req.deputy_id IS NULL OR v_req.status NOT IN ('pending', 'available', 'maybe') THEN RETURN 'none'; END IF;
  SELECT d.user_id INTO v_uid FROM public.band_deputies d WHERE d.id = v_req.deputy_id;
  SELECT b.name INTO v_band FROM public.bands b WHERE b.id = v_req.band_id;
  SELECT e.title, e.event_type, coalesce(e.event_date, e.date) AS day, coalesce(e.is_recurring, false) AS recurring,
         left(coalesce(e.start_time, e.time)::text, 5) AS start_at, left(e.end_time::text, 5) AS end_at,
         coalesce(e.venue_name, e.venue) AS venue, e.venue_city AS city, e.for_event_id
    INTO v_ev FROM public.events e WHERE e.id = v_req.event_id;
  -- The gig a rehearsal is for; for a poll, the request is the gig's own.
  -- A gig that is a private quote (178) is named to no sub.
  IF p_kind IN ('poll', 'poll_gone') THEN
    IF NOT public.bw_event_deputy_hidden(v_req.event_id) THEN v_for := v_ev.title; END IF;
  ELSIF v_ev.for_event_id IS NOT NULL AND NOT public.bw_event_deputy_hidden(v_ev.for_event_id) THEN
    SELECT g.title INTO v_for FROM public.events g WHERE g.id = v_ev.for_event_id;
  END IF;

  IF v_uid IS NOT NULL THEN
    -- One "New songs" per rehearsal and one line per poll within two minutes,
    -- whichever path asks: bw_notify's throttle looks at neither.
    IF p_kind IN ('setlist', 'poll') AND EXISTS (
         SELECT 1 FROM public.notifications n
          WHERE n.user_id = v_uid AND n.reference_id = v_req.id AND n.data ->> 'kind' = p_kind
            AND (p_kind <> 'poll' OR n.data ->> 'poll_id' = p_extra ->> 'poll_id')
            AND n.created_at > now() - interval '2 minutes') THEN
      RETURN 'push';
    END IF;
    -- English here; bw_trg_deputy_rehearsal_text writes the reader's language.
    PERFORM public.bw_notify(
      ARRAY[v_uid], NULL,
      CASE WHEN p_kind IN ('rehearsal', 'poll') THEN 'deputy_request' ELSE 'deputy_gig_changed' END,
      public.bw_sub_rehearsal_text(CASE p_kind WHEN 'rehearsal' THEN 'invite' ELSE p_kind END || '.title', 'en',
                                   jsonb_build_object('day', coalesce(p_extra ->> 'skipped_date', p_extra ->> 'restored_date', ''))),
      coalesce(v_band, '') || ' · ' || coalesce(v_ev.title, ''),
      jsonb_strip_nulls(jsonb_build_object(
        'deputy_request_id', v_req.id,
        'kind', p_kind,
        'event_type', CASE WHEN p_kind IN ('poll', 'poll_gone') THEN 'rehearsal' ELSE v_ev.event_type END,
        'band_name', v_band,
        'event_title', coalesce(nullif(v_ev.title, ''), 'Rehearsal'),
        'event_date', v_ev.day,
        'start_time', v_ev.start_at,
        'venue', v_ev.venue,
        'for_title', v_for,
        -- Only a change has a list: 298 merges any notice that carries one.
        'changes', to_jsonb(p_changes)
      )) || coalesce(p_extra, '{}'::jsonb),
      v_req.id, 'deputy_request',
      CASE WHEN p_kind IN ('rehearsal', 'changed') THEN interval '2 minutes' END);
    RETURN 'push';
  END IF;

  IF p_kind NOT IN ('rehearsal', 'poll') OR (p_kind = 'rehearsal' AND v_ev.for_event_id IS NULL) THEN RETURN 'link'; END IF;
  -- The sub's yes to the gig: 292 checks it was answered, from this address.
  SELECT r.id INTO v_gig_req FROM public.deputy_requests r
   WHERE r.event_id = v_ev.for_event_id AND r.deputy_id = v_req.deputy_id AND r.status = 'available'
   ORDER BY r.responded_at DESC NULLS LAST LIMIT 1;
  IF p_kind = 'poll' THEN
    -- A poll's request is the gig's own.
    v_res := public.bw_sub_email_reserve(
      coalesce(v_gig_req, v_req.id), 'rehearsal',
      'poll:' || (p_extra ->> 'poll_id'),
      NULL,
      now() + interval '2 minutes',
      jsonb_strip_nulls(jsonb_build_object(
        'what', p_kind,
        'name', public.bw_sub_email_text(v_req.deputy_name, 80),
        'band', public.bw_sub_email_text(v_band, 80),
        'for_title', public.bw_sub_email_text(v_for, 80),
        'poll_id', p_extra ->> 'poll_id',
        'rehearsal_request_id', v_req.id
      )));
    RETURN CASE WHEN v_res ->> 'id' IS NOT NULL OR v_res ->> 'reason' = 'duplicate' THEN 'email' ELSE 'link' END;
  END IF;
  IF v_gig_req IS NULL THEN RETURN 'link'; END IF;
  -- One email per request to a rehearsal: asked again after a no, it goes again.
  v_res := public.bw_sub_email_reserve(
    v_gig_req, 'rehearsal', v_req.id::text,
    CASE WHEN v_ev.recurring THEN greatest(v_ev.day, current_date) ELSE v_ev.day END,
    now(),
    jsonb_strip_nulls(jsonb_build_object(
      'name', public.bw_sub_email_text(v_req.deputy_name, 80),
      'band', public.bw_sub_email_text(v_band, 80),
      'for_title', public.bw_sub_email_text(v_for, 80),
      'venue', public.bw_sub_email_text(v_ev.venue, 80),
      'city', public.bw_sub_email_text(v_ev.city, 80),
      'day', v_ev.day,
      'start', v_ev.start_at,
      'end', v_ev.end_at,
      'rehearsal_request_id', v_req.id
    )));
  RETURN CASE WHEN v_res ->> 'id' IS NOT NULL OR v_res ->> 'reason' = 'duplicate' THEN 'email' ELSE 'link' END;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  -- Never block a rehearsal edit because of a notice.
  RAISE WARNING 'bw_sub_rehearsal_notify: %', SQLERRM;
  RETURN 'none';
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_rehearsal_notify(uuid, text, text[], jsonb) FROM PUBLIC, anon, authenticated;

-- 5b · One date of a repeating rehearsal off, moved or back on -----------------
-- What each sub last heard about a date (no row: it is on). It changes when
-- an email naming the date has really left (298 writes it, 292 sends it),
-- when a push goes, or when it is left to the admin. tell: the last change is
-- for the admin to write (no account, no email waiting). moved_to: where the
-- date went ({day, time, place}; place only if different).
CREATE TABLE IF NOT EXISTS public.rehearsal_sub_dates (
  request_id uuid NOT NULL REFERENCES public.deputy_requests(id) ON DELETE CASCADE,
  day date NOT NULL,
  heard_off boolean NOT NULL DEFAULT false,
  tell boolean NOT NULL DEFAULT false,
  moved_to jsonb,
  PRIMARY KEY (request_id, day)
);
ALTER TABLE public.rehearsal_sub_dates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rehearsal_sub_dates FROM PUBLIC, anon, authenticated;

-- One sub, one date that just came off (p_off) or back. A sub on BandWith
-- gets a push. With no account 298's waiting email says it, when there is one;
-- with none waiting, nobody is told what they already know, and the rest is
-- the admin's. A change undone before its email left is in that second case.
CREATE OR REPLACE FUNCTION public.bw_sub_rehearsal_date(p_request_id uuid, p_day date, p_off boolean, p_moved jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day text := to_char(p_day, 'YYYY-MM-DD');
  v_heard boolean;
  v_tell boolean := false;
BEGIN
  -- The request before its date row, everywhere: a delete takes them so.
  PERFORM 1 FROM public.deputy_requests WHERE id = p_request_id FOR KEY SHARE;
  SELECT heard_off INTO v_heard FROM public.rehearsal_sub_dates WHERE request_id = p_request_id AND day = p_day FOR UPDATE;
  v_heard := coalesce(v_heard, false);
  IF EXISTS (SELECT 1 FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
              WHERE q.id = p_request_id AND d.user_id IS NOT NULL) THEN
    -- Back on: only for whoever heard it was off.
    IF p_off OR v_heard THEN
      PERFORM public.bw_sub_rehearsal_notify(p_request_id,
        CASE WHEN NOT p_off THEN 'restored' WHEN p_moved IS NOT NULL THEN 'date_moved' ELSE 'skipped' END, NULL,
        CASE WHEN NOT p_off THEN jsonb_build_object('restored_date', v_day)
             ELSE jsonb_strip_nulls(jsonb_build_object('skipped_date', v_day, 'moved_day', p_moved ->> 'day',
                    'moved_time', p_moved ->> 'time', 'moved_place', p_moved ->> 'place')) END);
      v_heard := p_off;
    END IF;
  ELSIF NOT EXISTS (
      SELECT 1 FROM public.bw_sub_email_waiting(p_request_id, 'changed') w
       CROSS JOIN LATERAL jsonb_array_elements(coalesce(w.payload -> 'gigs', '[]'::jsonb)) g
       WHERE g ->> 'request_id' = p_request_id::text AND (g -> 'dates') ? v_day) THEN
    -- An email already on its way (claimed, or waiting for a retry) will be
    -- read: that is what they will have heard, not what had left before it.
    v_heard := coalesce((
      SELECT coalesce(g -> 'dates' -> v_day ->> 'k', '') <> 'back'
        FROM public.sub_email_outbox o
       CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(o.payload -> 'gigs') = 'array' THEN o.payload -> 'gigs' ELSE '[]'::jsonb END) g
       WHERE o.kind = 'changed' AND o.reason IS NULL AND o.replaced_at IS NULL AND o.sent_at IS NULL
         AND o.send_after > now() - interval '24 hours'
         AND (o.claimed_at > now() - interval '10 minutes' OR o.attempts BETWEEN 1 AND 4)
         AND o.payload -> 'gigs' @> jsonb_build_array(jsonb_build_object('request_id', p_request_id))
         AND g ->> 'request_id' = p_request_id::text AND (g -> 'dates') ? v_day
       ORDER BY o.created_at DESC LIMIT 1), v_heard);
    IF v_heard IS DISTINCT FROM p_off THEN
      v_heard := p_off;
      v_tell := true;
    END IF;
  END IF;
  INSERT INTO public.rehearsal_sub_dates (request_id, day, heard_off, tell, moved_to)
  VALUES (p_request_id, p_day, v_heard, v_tell, CASE WHEN p_off THEN p_moved END)
  ON CONFLICT (request_id, day) DO UPDATE SET heard_off = EXCLUDED.heard_off, tell = EXCLUDED.tell, moved_to = EXCLUDED.moved_to;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_sub_rehearsal_date(uuid, date, boolean, jsonb) FROM PUBLIC, anon, authenticated;

-- An email that names a date has left: that is what the sub last heard.
CREATE OR REPLACE FUNCTION public.bw_trg_sub_rehearsal_heard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- What was left to the admin stays: an email that lands after that was
  -- already counted as heard, and the admin's message follows it.
  PERFORM 1 FROM public.deputy_requests q
    WHERE q.id::text IN (SELECT g ->> 'request_id'
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.payload -> 'gigs') = 'array' THEN NEW.payload -> 'gigs' ELSE '[]'::jsonb END) g)
    ORDER BY q.id FOR KEY SHARE;
  INSERT INTO public.rehearsal_sub_dates AS l (request_id, day, heard_off)
  SELECT q.id, k.key::date, coalesce(k.value ->> 'k', '') <> 'back'
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.payload -> 'gigs') = 'array' THEN NEW.payload -> 'gigs' ELSE '[]'::jsonb END) g
   CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(g -> 'dates') = 'object' THEN g -> 'dates' ELSE '{}'::jsonb END) k
    JOIN public.deputy_requests q ON q.id::text = g ->> 'request_id'
  ON CONFLICT (request_id, day) DO UPDATE SET heard_off = EXCLUDED.heard_off WHERE NOT l.tell;
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- A deadlock is retried whole; anything else never undoes "sent".
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_sub_rehearsal_heard: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_sub_rehearsal_heard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_sub_email_rehearsal_heard ON public.sub_email_outbox;
CREATE TRIGGER bw_sub_email_rehearsal_heard AFTER UPDATE OF sent_at ON public.sub_email_outbox
  FOR EACH ROW WHEN (OLD.sent_at IS NULL AND NEW.sent_at IS NOT NULL AND NEW.kind = 'changed' AND NEW.reason IS NULL AND NEW.replaced_at IS NULL)
  EXECUTE FUNCTION public.bw_trg_sub_rehearsal_heard();

-- Right after a date came off, moved or back: whom the admin writes to.
-- Admins only: each comes with their reply link.
CREATE OR REPLACE FUNCTION public.bw_rehearsal_date_to_tell(p_event_id uuid, p_date date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
BEGIN
  SELECT e.band_id INTO v_band FROM public.events e WHERE e.id = p_event_id;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('request_id', q.id, 'deputy_id', q.deputy_id, 'name', q.deputy_name, 'token', q.token,
                                        'off', l.heard_off, 'moved_to', l.moved_to)
                     ORDER BY q.deputy_name)
      FROM public.rehearsal_sub_dates l
      JOIN public.deputy_requests q ON q.id = l.request_id
      JOIN public.band_deputies d ON d.id = q.deputy_id
     WHERE q.event_id = p_event_id AND l.day = p_date AND l.tell
       AND d.user_id IS NULL AND q.status IN ('pending', 'available', 'maybe')
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rehearsal_date_to_tell(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_rehearsal_date_to_tell(uuid, date) TO authenticated;

-- 3 · The gig's booked subs ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_gig_subs_for_rehearsal(p_gig_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_band uuid;
BEGIN
  SELECT e.band_id INTO v_band FROM public.events e WHERE e.id = p_gig_id;
  IF v_band IS NULL OR NOT public.bw_is_band_admin(v_band) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'deputy_id', x.deputy_id,
             'name', x.name,
             'role', x.role,
             'account', x.account,
             'reach', CASE WHEN x.account THEN 'push' WHEN x.has_email AND x.answered THEN 'email' ELSE 'link' END
           ) ORDER BY x.name)
      FROM (
        SELECT DISTINCT ON (r.deputy_id) r.deputy_id, d.name, coalesce(r.role, d.instrument) AS role,
               d.user_id IS NOT NULL AS account, coalesce(btrim(d.email), '') <> '' AS has_email,
               r.responded_at IS NOT NULL AS answered
          FROM public.deputy_requests r
          JOIN public.band_deputies d ON d.id = r.deputy_id AND d.band_id = v_band
         WHERE r.event_id = p_gig_id AND r.status = 'available'
         ORDER BY r.deputy_id, r.updated_at DESC
      ) x
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_gig_subs_for_rehearsal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_gig_subs_for_rehearsal(uuid) TO authenticated;

-- 4 · Ask subs to a rehearsal -------------------------------------------------
CREATE OR REPLACE FUNCTION public.bw_rehearsal_invite_subs(p_event_id uuid, p_deputy_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ev public.events;
  v_out jsonb := '[]'::jsonb;
  v_dep record;
  v_gig_req public.deputy_requests;
  v_row public.deputy_requests;
  v_channel text;
  v_asked jsonb := '[]'::jsonb;
  v_one jsonb;
  v_new boolean;
BEGIN
  SELECT * INTO v_ev FROM public.events WHERE id = p_event_id;
  IF v_ev.id IS NULL OR v_ev.band_id IS NULL OR NOT public.bw_is_band_admin(v_ev.band_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF coalesce(v_ev.event_type, '') <> 'rehearsal' THEN
    RAISE EXCEPTION 'Subs are asked to a rehearsal here' USING ERRCODE = '22023';
  END IF;

  -- Two admins asking at the same instant: the second waits, and finds the request.
  -- Not the event's row: deleting the gig writes it while it holds 292's queue.
  PERFORM pg_advisory_xact_lock(hashtextextended('bw_rehearsal_invite:' || p_event_id::text, 0));
  -- Every row first, then the notices: 292's queue lock is taken last.
  FOR v_dep IN
    SELECT d.id, d.name, d.instrument
      FROM public.band_deputies d
     WHERE d.band_id = v_ev.band_id AND d.id = ANY (coalesce(p_deputy_ids, '{}'::uuid[]))
     ORDER BY d.name, d.id
  LOOP
    SELECT r.* INTO v_row FROM public.deputy_requests r
     WHERE r.event_id = p_event_id AND r.deputy_id = v_dep.id AND r.status <> 'cancelled'
     ORDER BY r.created_at DESC LIMIT 1;
    v_new := v_row.id IS NULL;
    IF v_new THEN
      v_gig_req := NULL;
      IF v_ev.for_event_id IS NOT NULL THEN
        SELECT r.* INTO v_gig_req FROM public.deputy_requests r
         WHERE r.event_id = v_ev.for_event_id AND r.deputy_id = v_dep.id AND r.status <> 'cancelled'
         ORDER BY (r.status = 'available') DESC, r.updated_at DESC LIMIT 1;
      END IF;
      INSERT INTO public.deputy_requests (band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered, currency, created_by)
      VALUES (v_ev.band_id, p_event_id, v_dep.id, v_dep.name, v_gig_req.replaces_user_id,
              left(coalesce(v_gig_req.role, v_dep.instrument), 120), NULL, left(v_ev.currency, 8), auth.uid())
      RETURNING * INTO v_row;
    END IF;
    v_asked := v_asked || jsonb_build_object(
      'request_id', v_row.id, 'deputy_id', v_dep.id, 'name', v_dep.name, 'token', v_row.token,
      'status', v_row.status, 'new', v_new);
    v_row := NULL;
  END LOOP;

  FOR v_one IN SELECT x.value FROM jsonb_array_elements(v_asked) WITH ORDINALITY AS x ORDER BY x.ordinality LOOP
    IF (v_one ->> 'new')::boolean THEN
      v_channel := public.bw_sub_rehearsal_notify((v_one ->> 'request_id')::uuid, 'rehearsal');
    ELSE
      -- Already asked: nothing is sent again.
      SELECT CASE WHEN d.user_id IS NOT NULL THEN 'push'
                  WHEN EXISTS (SELECT 1 FROM public.sub_email_outbox o
                                WHERE o.kind = 'rehearsal' AND o.reason IS NULL AND o.replaced_at IS NULL
                                  AND o.payload ->> 'rehearsal_request_id' = v_one ->> 'request_id') THEN 'email'
                  ELSE 'link' END INTO v_channel
        FROM public.band_deputies d WHERE d.id = (v_one ->> 'deputy_id')::uuid;
    END IF;
    v_out := v_out || ((v_one - 'new') || jsonb_build_object('channel', v_channel));
  END LOOP;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_rehearsal_invite_subs(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_rehearsal_invite_subs(uuid, uuid[]) TO authenticated;

-- A date comes off or back: the open requests are held before 298's trigger
-- takes 292's queue, the order a delete takes them in.
CREATE OR REPLACE FUNCTION public.bw_trg_rehearsal_subs_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM public.deputy_requests q
    WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id FOR KEY SHARE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_rehearsal_subs_lock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_event_rehearsal_subs_lock ON public.events;
CREATE TRIGGER bw_event_rehearsal_subs_lock BEFORE UPDATE OF recurrence_rule ON public.events
  FOR EACH ROW WHEN (NEW.event_type = 'rehearsal' AND NEW.recurrence_rule IS DISTINCT FROM OLD.recurrence_rule)
  EXECUTE FUNCTION public.bw_trg_rehearsal_subs_lock();

-- 5 · Changes reach the subs on BandWith -------------------------------------
-- Emails about a move or a cancel are 298's, through 292's gate. 086 pushes subs who answered yes or maybe (moved, place,
-- cancelled); here the ones not answered yet, the skipped date and the
-- setlist. With 298 applied, its trigger tells every sub asked of a move or
-- place change, so this one stays quiet about those.
CREATE OR REPLACE FUNCTION public.bw_trg_rehearsal_subs_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_changes text[] := '{}';
  v_old_skips text[];
  v_new_skips text[];
  v_restoring boolean := coalesce(current_setting('bw.restore_skip', true), '') = 'on';
  v_moved text := coalesce(current_setting('bw.skip_moved_to', true), '');
  v_to jsonb;
  v_day text;
  r record;
BEGIN
  IF coalesce(NEW.status, '') IN ('draft', 'cancelled') THEN RETURN NEW; END IF;

  IF coalesce(NEW.event_date, NEW.date) IS DISTINCT FROM coalesce(OLD.event_date, OLD.date) THEN
    v_changes := array_append(v_changes, 'date'::text);
  END IF;
  IF coalesce(NEW.start_time, NEW.time) IS DISTINCT FROM coalesce(OLD.start_time, OLD.time)
     OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
    v_changes := array_append(v_changes, 'time'::text);
  END IF;
  IF coalesce(NEW.venue_name, NEW.venue) IS DISTINCT FROM coalesce(OLD.venue_name, OLD.venue)
     OR NEW.venue_city IS DISTINCT FROM OLD.venue_city THEN
    v_changes := array_append(v_changes, 'venue'::text);
  END IF;
  IF cardinality(v_changes) > 0 AND NOT EXISTS (
       SELECT 1 FROM pg_proc p WHERE p.proname = 'bw_trg_deputy_gig_changed' AND strpos(p.prosrc, 'b8 12-20 #278') > 0) THEN
    FOR r IN SELECT q.id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
              WHERE q.event_id = NEW.id AND d.user_id IS NOT NULL AND q.status = 'pending' LOOP
      PERFORM public.bw_sub_rehearsal_notify(r.id, 'changed', v_changes);
    END LOOP;
  END IF;

  -- 195's "only this date": the one-off takes over the series' open requests
  -- (the same answer, fee, part and spot), so its later changes reach them.
  -- Only rows are written: no invite, email or push comes from the copy.
  IF NOT v_restoring AND v_moved ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND NEW.recurrence_rule IS DISTINCT FROM OLD.recurrence_rule THEN
    INSERT INTO public.deputy_requests (band_id, event_id, deputy_id, deputy_name, replaces_user_id, role, fee_offered, currency,
                                        status, reply_note, answer_snapshot, responded_at, answered_email, created_by)
    SELECT q.band_id, e.id, q.deputy_id, q.deputy_name, q.replaces_user_id, q.role, q.fee_offered, q.currency,
           q.status, q.reply_note, q.answer_snapshot, q.responded_at, q.answered_email, q.created_by
      FROM public.deputy_requests q
      JOIN public.events e ON e.id = v_moved::uuid AND e.band_id = NEW.band_id AND e.event_type = 'rehearsal'
     WHERE q.event_id = NEW.id AND q.deputy_id IS NOT NULL AND q.status IN ('pending', 'available', 'maybe')
       AND NOT EXISTS (SELECT 1 FROM public.deputy_requests x WHERE x.event_id = e.id AND x.deputy_id = q.deputy_id)
     ORDER BY q.id;
  END IF;

  -- Dates of a repeating rehearsal taken out, or put back (195's own step),
  -- under 298's rules: not one gone by (the band's zone), not a done
  -- rehearsal, not when the series itself moves.
  IF coalesce(NEW.event_date, NEW.date) IS NOT DISTINCT FROM coalesce(OLD.event_date, OLD.date)
     AND coalesce(NEW.status, '') <> 'completed' THEN
    v_old_skips := ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(OLD.recurrence_rule -> 'skip_dates') = 'array' THEN OLD.recurrence_rule -> 'skip_dates' ELSE '[]'::jsonb END));
    v_new_skips := ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(NEW.recurrence_rule -> 'skip_dates') = 'array' THEN NEW.recurrence_rule -> 'skip_dates' ELSE '[]'::jsonb END));
    -- 195's "only this date": where it went, the place only if different.
    IF NOT v_restoring AND v_moved ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT jsonb_strip_nulls(jsonb_build_object(
               'day', coalesce(e.event_date, e.date),
               'time', left(coalesce(e.start_time, e.time)::text, 5),
               'place', nullif(concat_ws(', ', nullif(btrim(coalesce(e.venue_name, e.venue)), ''), nullif(btrim(e.venue_city), '')),
                               concat_ws(', ', nullif(btrim(coalesce(NEW.venue_name, NEW.venue)), ''), nullif(btrim(NEW.venue_city), '')))))
        INTO v_to FROM public.events e WHERE e.id = v_moved::uuid AND e.band_id = NEW.band_id;
      IF v_to ->> 'place' = '' THEN v_to := v_to - 'place'; END IF;
    END IF;
    FOR v_day IN SELECT x FROM unnest(CASE WHEN v_restoring THEN v_old_skips ELSE v_new_skips END) x
                  WHERE x ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                    AND NOT (x = ANY (CASE WHEN v_restoring THEN v_new_skips ELSE v_old_skips END))
                    AND x >= to_char(public.bw_sub_email_today(NEW.band_id), 'YYYY-MM-DD')
                  ORDER BY x LOOP
      FOR r IN SELECT q.id FROM public.deputy_requests q WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') ORDER BY q.id LOOP
        PERFORM public.bw_sub_rehearsal_date(r.id, v_day::date, NOT v_restoring, v_to);
      END LOOP;
    END LOOP;
  END IF;

  -- Another setlist.
  IF NEW.setlist_id IS NOT NULL AND NEW.setlist_id IS DISTINCT FROM OLD.setlist_id THEN
    FOR r IN SELECT q.id FROM public.deputy_requests q WHERE q.event_id = NEW.id AND q.status IN ('pending', 'available', 'maybe') LOOP
      PERFORM public.bw_sub_rehearsal_notify(r.id, 'setlist');
    END LOOP;
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_rehearsal_subs_changed: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_rehearsal_subs_changed() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_event_rehearsal_subs_notify ON public.events;
CREATE TRIGGER bw_event_rehearsal_subs_notify AFTER UPDATE ON public.events
  FOR EACH ROW WHEN (NEW.event_type = 'rehearsal')
  EXECUTE FUNCTION public.bw_trg_rehearsal_subs_changed();

-- New songs in the rehearsal's setlist, told from the save itself (188 inserts
-- only the songs that are new): a reorder or a removal is not "New songs", and
-- it does not depend on 107 finding a lineup to write to.
CREATE OR REPLACE FUNCTION public.bw_trg_rehearsal_songs_added()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT q.id FROM public.events e
             JOIN public.deputy_requests q ON q.event_id = e.id AND q.status IN ('pending', 'available', 'maybe')
            WHERE e.setlist_id IN (SELECT DISTINCT a.setlist_id FROM added a)
              AND e.event_type = 'rehearsal' AND coalesce(e.status, '') NOT IN ('draft', 'cancelled', 'completed')
              AND (coalesce(e.event_date, e.date) IS NULL
                   OR coalesce(public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                                        public.bw_sub_email_today(e.band_id)) >= public.bw_sub_email_today(e.band_id), false))
            ORDER BY q.id LOOP
    PERFORM public.bw_sub_rehearsal_notify(r.id, 'setlist');
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_rehearsal_songs_added: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_rehearsal_songs_added() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_setlist_songs_rehearsal_subs ON public.setlist_songs;
CREATE TRIGGER bw_setlist_songs_rehearsal_subs AFTER INSERT ON public.setlist_songs
  REFERENCING NEW TABLE AS added FOR EACH STATEMENT EXECUTE FUNCTION public.bw_trg_rehearsal_songs_added();

-- The rehearsal follows who covers the gig --------------------------------
-- A gig request withdrawn closes that sub's requests for the gig's coming
-- rehearsals too. The gig's one message says it: these go quietly (086/270's
-- and 292's own flags). Not on 292's move to another part (it opens again).
CREATE OR REPLACE FUNCTION public.bw_close_gig_rehearsals(p_gig_id uuid, p_deputy_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleting text := current_setting('bw.deputy_deleting', true);
  v_moving text := current_setting('bw.deputy_moving', true);
BEGIN
  PERFORM set_config('bw.deputy_deleting', '1', true);
  PERFORM set_config('bw.deputy_moving', '1', true);
  UPDATE public.deputy_requests q SET status = 'cancelled', updated_at = now()
    FROM public.events e
   WHERE e.id = q.event_id AND e.for_event_id = p_gig_id AND e.event_type = 'rehearsal'
     AND q.deputy_id = p_deputy_id AND q.status IN ('pending', 'available', 'maybe')
     AND (coalesce(e.event_date, e.date) IS NULL
          OR coalesce(public.bw_event_next_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule,
                                               public.bw_sub_email_today(e.band_id)) >= public.bw_sub_email_today(e.band_id), false));
  -- Noted for the gig's one message, sent later in this transaction.
  IF FOUND THEN
    PERFORM set_config('bw.rehearsals_off', coalesce(current_setting('bw.rehearsals_off', true), '')
                       || '|' || p_gig_id::text || ':' || p_deputy_id::text, true);
  END IF;
  PERFORM set_config('bw.deputy_deleting', coalesce(v_deleting, ''), true);
  PERFORM set_config('bw.deputy_moving', coalesce(v_moving, ''), true);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_close_gig_rehearsals(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_gig_request_withdrawn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('bw.deputy_moving', true), '') <> '1' AND NEW.deputy_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.deputy_requests x WHERE x.event_id = NEW.event_id AND x.deputy_id = NEW.deputy_id
                      AND x.status IN ('pending', 'available', 'maybe')) THEN
    PERFORM public.bw_close_gig_rehearsals(NEW.event_id, NEW.deputy_id);
  END IF;
  RETURN NULL;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_gig_request_withdrawn: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_gig_request_withdrawn() FROM PUBLIC, anon, authenticated;
-- A "no" to the gig closes them too (the admins already hear the "no"); a yes
-- later does not reopen them. The name sorts before 086's and 292's cancel
-- triggers: closed first, so the gig's message can say so.
DROP TRIGGER IF EXISTS bw_deputy_closes_rehearsals ON public.deputy_requests;
CREATE TRIGGER bw_deputy_closes_rehearsals AFTER UPDATE OF status ON public.deputy_requests
  FOR EACH ROW WHEN (NEW.status IN ('cancelled', 'unavailable') AND OLD.status IN ('pending', 'maybe', 'available'))
  EXECUTE FUNCTION public.bw_trg_gig_request_withdrawn();

-- A sub deleted from Subs: the gig's rehearsals close first (this name sorts
-- before 270's trigger), so its one notice counts gigs and says nothing twice.
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_delete_rehearsals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_spot text;
BEGIN
  -- One lock order (270's): every spot the sub is on, sorted, before any row.
  -- A yes for one of them waits here instead of deadlocking.
  FOR v_spot IN
    SELECT DISTINCT 'bw_deputy_spot:' || q.event_id::text || ':' || coalesce(q.replaces_user_id::text, lower(btrim(coalesce(q.role, ''))))
      FROM public.deputy_requests q
     WHERE q.deputy_id = OLD.id AND q.status IN ('pending', 'maybe', 'available', 'unavailable')
     ORDER BY 1
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_spot, 0));
  END LOOP;
  FOR r IN SELECT DISTINCT q.event_id FROM public.deputy_requests q JOIN public.events g ON g.id = q.event_id
            WHERE q.deputy_id = OLD.id AND q.status IN ('pending', 'available', 'maybe') AND coalesce(g.event_type, '') <> 'rehearsal'
              AND (coalesce(g.event_date, g.date) IS NULL
                   OR coalesce(public.bw_event_next_day(coalesce(g.event_date, g.date), g.is_recurring, g.recurrence_rule,
                                                        public.bw_sub_email_today(g.band_id)) >= public.bw_sub_email_today(g.band_id), false))
            ORDER BY q.event_id LOOP
    PERFORM public.bw_close_gig_rehearsals(r.event_id, OLD.id);
  END LOOP;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_delete_rehearsals() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_band_deputy_delete_close_rehearsals ON public.band_deputies;
CREATE TRIGGER bw_band_deputy_delete_close_rehearsals BEFORE DELETE ON public.band_deputies
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_deputy_delete_rehearsals();

-- The gig's one message says its rehearsals are off too, when there were some:
-- on the push, and on the email queued for a sub with no account.
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_rehearsals_too()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_off text := coalesce(current_setting('bw.rehearsals_off', true), '');
  v_lang text;
  v_several boolean := coalesce(d ->> 'kind', '') = 'sub_removed';
BEGIN
  IF v_off = '' THEN RETURN NEW; END IF;
  IF NOT v_several AND NOT EXISTS (
       SELECT 1 FROM public.deputy_requests q
        WHERE q.id::text = d ->> 'deputy_request_id'
          AND strpos(v_off, q.event_id::text || ':' || q.deputy_id::text) > 0) THEN
    RETURN NEW;
  END IF;
  SELECT lower(left(btrim(coalesce(p.preferred_language, '')), 2)) INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
  NEW.body := coalesce(NEW.body, '') || ' ' || CASE WHEN v_several THEN CASE v_lang
      WHEN 'it' THEN 'Anche le loro prove sono annullate per te.'
      WHEN 'es' THEN 'Sus ensayos también se cancelan para ti.'
      WHEN 'fr' THEN 'Leurs répétitions sont aussi annulées pour toi.'
      WHEN 'de' THEN 'Die Proben dazu fallen für dich auch weg.'
      WHEN 'pt' THEN 'Os ensaios dessas datas também foram cancelados para você.'
      ELSE 'Their rehearsals are off for you too.' END
    ELSE CASE v_lang
      WHEN 'it' THEN 'Anche le sue prove sono annullate per te.'
      WHEN 'es' THEN 'Sus ensayos también se cancelan para ti.'
      WHEN 'fr' THEN 'Ses répétitions sont aussi annulées pour toi.'
      WHEN 'de' THEN 'Die Proben dafür fallen für dich auch weg.'
      WHEN 'pt' THEN 'Os ensaios desta data também foram cancelados para você.'
      ELSE 'Its rehearsals are off for you too.' END
    END;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_deputy_rehearsals_too: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_rehearsals_too() FROM PUBLIC, anon, authenticated;
-- After every other deputy text trigger, by name (270's writes the whole body).
DROP TRIGGER IF EXISTS bw_notifications_deputy_text_zz_rehearsals ON public.notifications;
CREATE TRIGGER bw_notifications_deputy_text_zz_rehearsals
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type = 'deputy_gig_changed' AND NEW.data ->> 'kind' IN ('withdrawn', 'sub_removed'))
  EXECUTE FUNCTION public.bw_trg_deputy_rehearsals_too();

CREATE OR REPLACE FUNCTION public.bw_trg_sub_withdrawn_rehearsals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_off text := coalesce(current_setting('bw.rehearsals_off', true), '');
BEGIN
  IF v_off = '' OR jsonb_typeof(NEW.payload -> 'gigs') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
  NEW.payload := jsonb_set(NEW.payload, '{gigs}', coalesce((
    SELECT jsonb_agg(CASE WHEN EXISTS (SELECT 1 FROM public.deputy_requests q
                                        WHERE q.id::text = g.v ->> 'request_id'
                                          AND strpos(v_off, q.event_id::text || ':' || q.deputy_id::text) > 0)
                          THEN g.v || '{"rehearsals": true}'::jsonb ELSE g.v END ORDER BY g.n)
      FROM jsonb_array_elements(NEW.payload -> 'gigs') WITH ORDINALITY AS g(v, n)), '[]'::jsonb));
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_sub_withdrawn_rehearsals: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_sub_withdrawn_rehearsals() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_sub_email_withdrawn_rehearsals ON public.sub_email_outbox;
CREATE TRIGGER bw_sub_email_withdrawn_rehearsals BEFORE INSERT OR UPDATE OF payload ON public.sub_email_outbox
  FOR EACH ROW WHEN (NEW.kind = 'withdrawn') EXECUTE FUNCTION public.bw_trg_sub_withdrawn_rehearsals();

-- 6 · The sub's page / app: the gig it is for, its songs ----------------------
CREATE OR REPLACE FUNCTION public.bw_deputy_request_rehearsal(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
  v_ev public.events;
  v_for record;
  v_songs boolean;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO v_req FROM public.deputy_requests WHERE token = p_token;
  IF v_req.id IS NULL OR v_req.status = 'cancelled' THEN RETURN NULL; END IF;
  SELECT * INTO v_ev FROM public.events WHERE id = v_req.event_id;
  IF v_ev.id IS NULL OR coalesce(v_ev.event_type, '') <> 'rehearsal' THEN RETURN NULL; END IF;
  -- Not the name or day of a gig that is a private quote (178).
  SELECT g.title, coalesce(g.event_date, g.date) AS day INTO v_for FROM public.events g
   WHERE g.id = v_ev.for_event_id AND NOT public.bw_event_deputy_hidden(g.id);
  -- No songs for a sub who said no, nor once it is off or over.
  v_songs := v_req.status <> 'unavailable' AND coalesce(v_ev.status, '') NOT IN ('cancelled', 'completed')
    AND (coalesce(v_ev.event_date, v_ev.date) IS NULL
         OR coalesce(public.bw_event_next_day(coalesce(v_ev.event_date, v_ev.date), v_ev.is_recurring, v_ev.recurrence_rule,
                                              public.bw_sub_email_today(v_ev.band_id)) >= public.bw_sub_email_today(v_ev.band_id), false));
  RETURN jsonb_build_object(
    'for_title', v_for.title,
    'for_date', v_for.day,
    'songs', coalesce((
      SELECT jsonb_agg(jsonb_build_object('title', s.title, 'artist', s.artist, 'key', s.key, 'bpm', s.bpm, 'set', coalesce(ss.set_number, 1))
                       ORDER BY coalesce(ss.set_number, 1), ss.position)
        FROM public.setlist_songs ss JOIN public.songs s ON s.id = ss.song_id
       WHERE v_songs AND v_ev.setlist_id IS NOT NULL AND ss.setlist_id = v_ev.setlist_id
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_request_rehearsal(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_request_rehearsal(text) TO anon, authenticated;

-- 7 · A poll for the gig's rehearsal asks its subs ----------------------------
ALTER TABLE public.rehearsal_polls ADD COLUMN IF NOT EXISTS for_event_id uuid REFERENCES public.events(id) ON DELETE SET NULL;
GRANT SELECT (for_event_id), INSERT (for_event_id), UPDATE (for_event_id) ON public.rehearsal_polls TO authenticated;

CREATE TABLE IF NOT EXISTS public.rehearsal_poll_sub_answers (
  poll_id uuid NOT NULL REFERENCES public.rehearsal_polls(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.deputy_requests(id) ON DELETE CASCADE,
  option_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, request_id)
);
ALTER TABLE public.rehearsal_poll_sub_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rehearsal_poll_sub_answers FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_poll_ask_subs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF NEW.status <> 'polling' OR NEW.for_event_id IS NULL OR public.bw_event_deputy_hidden(NEW.for_event_id) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'polling' AND OLD.for_event_id IS NOT DISTINCT FROM NEW.for_event_id THEN RETURN NEW; END IF;
  FOR r IN SELECT q.id FROM public.deputy_requests q JOIN public.events g ON g.id = q.event_id
            WHERE q.event_id = NEW.for_event_id AND g.band_id = NEW.band_id AND q.status = 'available' AND q.deputy_id IS NOT NULL LOOP
    PERFORM public.bw_sub_rehearsal_notify(r.id, 'poll', NULL, jsonb_build_object('poll_id', NEW.id, 'poll_title', NEW.title));
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_poll_ask_subs: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_poll_ask_subs() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_rehearsal_poll_ask_subs ON public.rehearsal_polls;
CREATE TRIGGER bw_rehearsal_poll_ask_subs AFTER INSERT OR UPDATE OF status, for_event_id ON public.rehearsal_polls
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_poll_ask_subs();

-- A poll gone while open: the subs on BandWith it asked are told and its line
-- goes; an email still waiting is not sent (the link lists no poll).
CREATE OR REPLACE FUNCTION public.bw_trg_poll_gone_subs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF OLD.status = 'polling' AND OLD.for_event_id IS NOT NULL THEN
    PERFORM public.bw_sub_email_drop(o.id) FROM public.sub_email_outbox o
      WHERE o.kind = 'rehearsal' AND o.payload ->> 'poll_id' = OLD.id::text AND o.reason IS NULL;
    FOR r IN SELECT q.id, d.user_id FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
              WHERE q.event_id = OLD.for_event_id AND q.band_id = OLD.band_id AND q.status = 'available' AND d.user_id IS NOT NULL
              ORDER BY q.id LOOP
      DELETE FROM public.notifications n WHERE n.user_id = r.user_id AND n.data ->> 'kind' = 'poll' AND n.data ->> 'poll_id' = OLD.id::text;
      IF NOT public.bw_event_deputy_hidden(OLD.for_event_id) THEN
        PERFORM public.bw_sub_rehearsal_notify(r.id, 'poll_gone', NULL, jsonb_build_object('poll_id', OLD.id));
      END IF;
    END LOOP;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  IF SQLSTATE IN ('40P01', '40001') THEN RAISE; END IF;
  RAISE WARNING 'bw_trg_poll_gone_subs: %', SQLERRM;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_poll_gone_subs() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_rehearsal_poll_gone_subs_delete ON public.rehearsal_polls;
CREATE TRIGGER bw_rehearsal_poll_gone_subs_delete BEFORE DELETE ON public.rehearsal_polls
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_poll_gone_subs();
DROP TRIGGER IF EXISTS bw_rehearsal_poll_gone_subs_cancel ON public.rehearsal_polls;
CREATE TRIGGER bw_rehearsal_poll_gone_subs_cancel AFTER UPDATE OF status ON public.rehearsal_polls
  FOR EACH ROW WHEN (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION public.bw_trg_poll_gone_subs();

-- Before an open poll is cancelled or deleted: the booked subs with no account
-- who were emailed about it, whom our email could not reach (the admin wrote to
-- them) or who voted, for the admin's "it is off" message.
-- A poll email still waiting is dropped, so that sub is not here.
CREATE OR REPLACE FUNCTION public.bw_poll_subs_to_tell(p_poll_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v public.rehearsal_polls;
BEGIN
  SELECT * INTO v FROM public.rehearsal_polls WHERE id = p_poll_id;
  IF v.id IS NULL OR v.status <> 'polling' OR v.for_event_id IS NULL OR NOT public.bw_is_band_admin(v.band_id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('band_id', v.band_id, 'gig_id', v.for_event_id, 'subs', coalesce((
    SELECT jsonb_agg(jsonb_build_object('request_id', q.id, 'deputy_id', d.id, 'name', d.name, 'token', q.token) ORDER BY d.name, q.id)
      FROM public.deputy_requests q JOIN public.band_deputies d ON d.id = q.deputy_id
     WHERE q.event_id = v.for_event_id AND q.band_id = v.band_id AND q.status = 'available' AND d.user_id IS NULL
       AND (EXISTS (SELECT 1 FROM public.sub_email_outbox o
                     WHERE o.kind = 'rehearsal' AND o.request_id = q.id AND o.payload ->> 'poll_id' = v.id::text
                       AND o.replaced_at IS NULL AND (o.reason <> 'obsolete' OR o.told_at IS NOT NULL OR o.sent_at IS NOT NULL OR o.claimed_at IS NOT NULL))
            OR EXISTS (SELECT 1 FROM public.rehearsal_poll_sub_answers a WHERE a.poll_id = v.id AND a.request_id = q.id))
  ), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_poll_subs_to_tell(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_poll_subs_to_tell(uuid) TO authenticated;

-- A gig that is a private quote (178): its poll asks no sub, so the admin's
-- sheet lists none and does not name it.
CREATE OR REPLACE FUNCTION public.bw_gig_hidden_from_subs(p_gig_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT coalesce((SELECT public.bw_is_band_admin(e.band_id) FROM public.events e WHERE e.id = p_gig_id), false) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN public.bw_event_deputy_hidden(p_gig_id);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_gig_hidden_from_subs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_gig_hidden_from_subs(uuid) TO authenticated;

-- The booked sub's open polls, with their own link (no account needed).
CREATE OR REPLACE FUNCTION public.bw_deputy_polls(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN '[]'::jsonb; END IF;
  SELECT * INTO v_req FROM public.deputy_requests WHERE token = p_token;
  IF v_req.id IS NULL OR v_req.status <> 'available' OR public.bw_event_deputy_hidden(v_req.event_id) THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'poll_id', p.id,
             'title', p.title,
             'options', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'date', o.proposed_date, 'start', o.start_time, 'end', o.end_time)
                                                   ORDER BY o.proposed_date, o.start_time)
                                    FROM public.rehearsal_poll_options o WHERE o.poll_id = p.id), '[]'::jsonb),
             'my_option_ids', coalesce(to_jsonb(a.option_ids), '[]'::jsonb),
             'answered', a.poll_id IS NOT NULL
           ) ORDER BY p.created_at)
      FROM public.rehearsal_polls p
      LEFT JOIN public.rehearsal_poll_sub_answers a ON a.poll_id = p.id AND a.request_id = v_req.id
     WHERE p.for_event_id = v_req.event_id AND p.band_id = v_req.band_id AND p.status = 'polling' AND public.bw_poll_voting_open(p.id)
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_polls(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_polls(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_deputy_poll_answer(p_token text, p_poll_id uuid, p_option_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.deputy_requests;
  v_poll public.rehearsal_polls;
  v_ids uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_option_ids, '{}'::uuid[])) x WHERE x IS NOT NULL);
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_req FROM public.deputy_requests WHERE token = p_token;
  SELECT * INTO v_poll FROM public.rehearsal_polls WHERE id = p_poll_id;
  IF v_req.id IS NULL OR v_req.status <> 'available' OR v_poll.id IS NULL
     OR v_poll.for_event_id IS DISTINCT FROM v_req.event_id OR v_poll.band_id <> v_req.band_id
     OR public.bw_event_deputy_hidden(v_req.event_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_poll.status <> 'polling' OR NOT public.bw_poll_voting_open(v_poll.id) THEN
    RAISE EXCEPTION 'This poll is closed' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_ids) x WHERE NOT EXISTS (SELECT 1 FROM public.rehearsal_poll_options o WHERE o.id = x AND o.poll_id = p_poll_id)) THEN
    RAISE EXCEPTION 'Not a date of this poll' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.rehearsal_poll_sub_answers (poll_id, request_id, option_ids, answered_at)
  VALUES (p_poll_id, v_req.id, v_ids, now())
  ON CONFLICT (poll_id, request_id) DO UPDATE SET option_ids = EXCLUDED.option_ids, answered_at = now();
  RETURN jsonb_build_object('poll_id', p_poll_id, 'option_ids', to_jsonb(v_ids), 'answered', true);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_deputy_poll_answer(text, uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_deputy_poll_answer(text, uuid, uuid[]) TO anon, authenticated;

-- The band reads the subs' answers (name and dates; no contact, no fee).
CREATE OR REPLACE FUNCTION public.bw_poll_sub_answers(p_poll_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_poll public.rehearsal_polls;
BEGIN
  SELECT * INTO v_poll FROM public.rehearsal_polls WHERE id = p_poll_id;
  IF v_poll.id IS NULL OR NOT public.bw_can_see_rehearsal_poll(v_poll.id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF v_poll.for_event_id IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'name', q.deputy_name,
             'role', q.role,
             'option_ids', coalesce(to_jsonb(a.option_ids), '[]'::jsonb),
             'answered', a.poll_id IS NOT NULL
           ) ORDER BY q.deputy_name)
      FROM public.deputy_requests q
      LEFT JOIN public.rehearsal_poll_sub_answers a ON a.poll_id = v_poll.id AND a.request_id = q.id
     WHERE q.event_id = v_poll.for_event_id AND q.band_id = v_poll.band_id AND q.status = 'available' AND q.deputy_id IS NOT NULL
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.bw_poll_sub_answers(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_poll_sub_answers(uuid) TO authenticated;

-- 8 · Push texts for rehearsals, in the reader's language ---------------------
-- After 088's bw_notifications_deputy_text and 253's _covered (BEFORE
-- triggers fire by name). Gig notices are left as they are.
CREATE OR REPLACE FUNCTION public.bw_trg_deputy_rehearsal_text()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_kind text := coalesce(d ->> 'kind', '');
  v_lang text;
  v_req uuid;
  v_type text := d ->> 'event_type';
  v_band text;
  v_title text;
  v_for text;
  v_date date;
  v_venue text;
  v_start text;
  v_changes jsonb := coalesce(d -> 'changes', '[]'::jsonb);
  v_vars jsonb;
  v_key text;
BEGIN
  -- 'recap' / 'request' from inside the event's own trigger is 298's "back on".
  IF v_kind NOT IN ('rehearsal', 'changed', 'cancelled', 'skipped', 'date_moved', 'restored', 'setlist', 'poll', 'poll_gone')
     AND NOT (v_kind IN ('recap', 'request') AND pg_trigger_depth() >= 2) THEN RETURN NEW; END IF;
  BEGIN
    v_req := nullif(d ->> 'deputy_request_id', '')::uuid;
  EXCEPTION WHEN others THEN v_req := NULL;
  END;
  -- 086's own notices carry no event type: read it.
  IF v_type IS NULL AND v_req IS NOT NULL THEN
    SELECT e.event_type INTO v_type FROM public.deputy_requests r JOIN public.events e ON e.id = r.event_id WHERE r.id = v_req;
  END IF;
  IF coalesce(v_type, '') <> 'rehearsal' THEN RETURN NEW; END IF;

  SELECT coalesce(nullif(lower(left(btrim(p.preferred_language), 2)), ''), 'en') INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
  v_lang := CASE WHEN v_lang IN ('it', 'es', 'fr', 'de', 'pt') THEN v_lang ELSE 'en' END;
  v_band := coalesce(nullif(d ->> 'band_name', ''), 'BandWith');
  v_title := coalesce(nullif(d ->> 'event_title', ''), 'Rehearsal');
  v_for := nullif(d ->> 'for_title', '');
  BEGIN
    v_date := nullif(d ->> 'event_date', '')::date;
  EXCEPTION WHEN others THEN v_date := NULL;
  END;
  v_venue := nullif(d ->> 'venue', '');
  -- 086's and 298's notices carry no start time: read it, as the place.
  v_start := nullif(d ->> 'start_time', '');
  IF v_req IS NOT NULL THEN
    SELECT coalesce(v_venue, coalesce(e.venue_name, e.venue)),
           coalesce(v_for, CASE WHEN NOT public.bw_event_deputy_hidden(g.id) THEN g.title END),
           coalesce(v_date, coalesce(e.event_date, e.date)), coalesce(v_start, left(coalesce(e.start_time, e.time)::text, 5))
      INTO v_venue, v_for, v_date, v_start
      FROM public.deputy_requests r JOIN public.events e ON e.id = r.event_id LEFT JOIN public.events g ON g.id = e.for_event_id
     WHERE r.id = v_req;
  END IF;

  v_vars := jsonb_build_object(
    'band', v_band, 'title', v_title,
    'for', CASE WHEN v_for IS NULL THEN '' ELSE public.bw_sub_rehearsal_text('for', v_lang, jsonb_build_object('gig', v_for)) END,
    'when', public.bw_i18n_short_date(v_date, v_lang)
             || coalesce(' · ' || v_start, ''),
    'venue', coalesce(' · ' || v_venue, ''),
    'day', public.bw_i18n_short_date(nullif(coalesce(d ->> 'skipped_date', d ->> 'restored_date'), '')::date, v_lang),
    'to', concat_ws(' · ', public.bw_i18n_short_date(nullif(d ->> 'moved_day', '')::date, v_lang), nullif(d ->> 'moved_time', ''), nullif(d ->> 'moved_place', '')));

  v_key := CASE v_kind
    WHEN 'rehearsal' THEN 'invite'
    WHEN 'recap' THEN 'back'
    WHEN 'request' THEN 'back'
    WHEN 'changed' THEN CASE WHEN v_changes ? 'date' OR v_changes ? 'time' THEN 'moved'
                             WHEN v_changes ? 'venue' OR v_changes ? 'address' THEN 'place' ELSE 'changed' END
    ELSE v_kind END;
  NEW.title := left(coalesce(public.bw_sub_rehearsal_text(v_key || '.title', v_lang, v_vars), NEW.title), 255);
  NEW.body := coalesce(public.bw_sub_rehearsal_text(
    CASE WHEN v_key IN ('moved', 'place', 'changed') THEN 'changed' ELSE v_key END || '.body', v_lang, v_vars), NEW.body);
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_deputy_rehearsal_text: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_deputy_rehearsal_text() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_notifications_deputy_text_rehearsal ON public.notifications;
CREATE TRIGGER bw_notifications_deputy_text_rehearsal
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type IN ('deputy_request', 'deputy_gig_changed'))
  EXECUTE FUNCTION public.bw_trg_deputy_rehearsal_text();

NOTIFY pgrst, 'reload schema';

COMMIT;
