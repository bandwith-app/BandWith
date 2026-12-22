-- ============================================================================
-- 288 · Dec 20 feedback 72 and 104 (block 4/5 piece E1 "Create").
--
-- 72. An invite for a gig with no start time says "(time TBD)" in the reader's
-- language, not only the day. 273 left the day alone ("per 13/12."); the
-- drawing wants "Time TBD" on every screen, the invite text included, as the
-- app's English text already says it. Re-creates 273's
-- bw_trg_app_notification_text with the same signature, SECURITY DEFINER,
-- search_path and grants; only the no-time line of the event_invite branch
-- changes ("per 13/12 (orario da definire)." / "para el 13/12 (hora por
-- definir)." / "le 13/12 (heure à définir)." / "für 13/12 (Uhrzeit offen)
-- geplant." / "para 13/12 (horário a definir).").
--
-- 104. "Poll availability" keeps what was set in "New rehearsal": the people,
-- songs and room cost have columns (097, 098); the tasks, the repeat and its
-- end have none, so they travel in rehearsal_polls.carry (jsonb object:
-- tasks, recurrence, seriesEnd) and come back on the rehearsal when the date
-- is locked in. Nullable, no default: nothing reads it on an older app, and
-- an older app locking a poll in ignores it. Members may read it with the
-- rest of the poll (119's column GRANT: new columns go there); writes stay
-- the poll's admin (RLS), as for the other columns.
--
-- The vote was for one date (audit of #760): the lock-in notice of a rehearsal
-- that repeats says so ("Repeats every week until Mar 16. Can you make it?",
-- from its row's data.repeat), in the reader's language.
--
-- Additive. No row is changed; no existing grant changes.
-- ============================================================================
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_trg_app_notification_text()') IS NULL
     OR to_regprocedure('public.bw_app_text(text, text, jsonb)') IS NULL
     OR to_regclass('public.rehearsal_polls') IS NULL THEN
    RAISE EXCEPTION '288 needs 090 (bw_trg_app_notification_text, bw_app_text) and 038 (rehearsal_polls)';
  END IF;
END;
$guard$;

ALTER TABLE public.rehearsal_polls ADD COLUMN IF NOT EXISTS carry jsonb;
ALTER TABLE public.rehearsal_polls DROP CONSTRAINT IF EXISTS rehearsal_polls_carry_object;
ALTER TABLE public.rehearsal_polls ADD CONSTRAINT rehearsal_polls_carry_object
  CHECK (carry IS NULL OR jsonb_typeof(carry) = 'object');
COMMENT ON COLUMN public.rehearsal_polls.carry IS
  'What New rehearsal set that the poll has no column for (tasks, recurrence, seriesEnd); put back on the rehearsal on lock-in (Dec 20 feedback 104).';
GRANT SELECT (carry) ON public.rehearsal_polls TO authenticated;

CREATE OR REPLACE FUNCTION public.bw_trg_app_notification_text()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d jsonb := coalesce(NEW.data, '{}'::jsonb);
  v_lang text;
  v_id uuid;
  -- Scalars only: a record's shape would be cached between rows (089).
  v_ev_title text;
  v_ev_type text;
  v_ev_date date;
  v_ev_start time;
  v_ev_currency text;
  v_ev_venue text;
  v_type text;
  v_title text;
  v_when text;
  v_time text;
  v_tbd text;
  v_name text;
  v_who text;
  v_fee numeric;
  v_song text;
  v_artist text;
  v_head text;
  v_body text;
  v_every text;
  v_until text;
BEGIN
  SELECT lower(left(btrim(p.preferred_language), 2)) INTO v_lang FROM public.profiles p WHERE p.id = NEW.user_id;
  IF v_lang IS NULL OR v_lang NOT IN ('it', 'es', 'fr', 'de', 'pt') THEN
    RETURN NEW;
  END IF;
  IF NEW.type = 'event_update' AND coalesce(d ->> 'kind', '') <> 'schedule_conflict' THEN
    RETURN NEW;
  END IF;

  IF d ? 'event_id' THEN
    v_id := nullif(d ->> 'event_id', '')::uuid;
    SELECT e.title::text, e.event_type::text, coalesce(e.event_date, e.date)::date, e.start_time::time, e.currency::text,
           nullif(coalesce(e.venue_name, e.venue), '')::text
      INTO v_ev_title, v_ev_type, v_ev_date, v_ev_start, v_ev_currency, v_ev_venue
      FROM public.events e WHERE e.id = v_id;
  END IF;
  v_type := lower(coalesce(nullif(d ->> 'event_type', ''), v_ev_type, 'gig'));
  IF v_type NOT IN ('gig', 'rehearsal', 'wedding', 'corporate', 'private', 'festival') THEN v_type := 'other'; END IF;
  v_title := coalesce(nullif(d ->> 'event_title', ''), nullif(v_ev_title, ''), public.bw_server_text(CASE WHEN v_type = 'rehearsal' THEN 'rehearsal' ELSE 'gig' END, v_lang));
  v_when := public.bw_i18n_short_date(coalesce(nullif(d ->> 'event_date', '')::date, v_ev_date), v_lang);
  v_name := coalesce(nullif(d ->> 'member_name', ''), public.bw_server_text('a_member', v_lang));

  CASE NEW.type
  WHEN 'event_invite' THEN
    -- urgent 12-20 #73: no time sent and none on the event is no time, not 20:00.
    v_time := left(coalesce(nullif(d ->> 'event_time', ''), to_char(v_ev_start, 'HH24:MI')), 5);
    v_head := CASE WHEN (d ->> 'tentative')::boolean IS TRUE
                   THEN public.bw_app_text('invite.check', v_lang, jsonb_build_object('title', v_title))
                   ELSE public.bw_app_text('new.' || v_type, v_lang) END;
    v_body := public.bw_app_text(CASE WHEN (d ->> 'tentative')::boolean IS TRUE THEN 'invite.quoting' ELSE 'invite.scheduled' END, v_lang,
                jsonb_build_object('creator', coalesce(nullif(d ->> 'creator_name', ''), public.bw_app_text('bandmate', v_lang)),
                                   'title', v_title, 'when', v_when, 'time', coalesce(v_time, chr(1))))
              || coalesce(' @ ' || nullif(d ->> 'venue', ''), '');
    -- No time: the day and "(time TBD)" in the reader's language ("per 13/12 (orario da
    -- definire).", "für 13/12 (Uhrzeit offen) geplant."), as the app's English says it.
    IF v_time IS NULL THEN
      v_tbd := CASE v_lang WHEN 'it' THEN 'orario da definire' WHEN 'es' THEN 'hora por definir' WHEN 'fr' THEN 'heure à définir'
                           WHEN 'de' THEN 'Uhrzeit offen' ELSE 'horário a definir' END;
      v_body := replace(regexp_replace(v_body, ' (alle|a las|à|um|às) ' || chr(1), ' (' || v_tbd || ')'), chr(1), '');
    END IF;
    v_fee := nullif(d ->> 'member_fee', '')::numeric;
    IF v_type <> 'rehearsal' AND (d ->> 'fee_tbd')::boolean IS TRUE THEN
      v_body := v_body || public.bw_app_text('invite.fee_tbd', v_lang);
    ELSIF v_type <> 'rehearsal' AND v_fee > 0 THEN
      v_body := v_body || public.bw_app_text('invite.fee', v_lang,
                  jsonb_build_object('fee', public.bw_i18n_amount(v_fee, v_ev_currency, v_lang)));
    END IF;
    v_body := v_body || public.bw_app_text(CASE WHEN (d ->> 'tentative')::boolean IS TRUE THEN 'invite.available' ELSE 'invite.confirm' END, v_lang);

  WHEN 'event_created' THEN
    v_head := public.bw_app_text('created.title', v_lang);
    v_body := public.bw_app_text(CASE WHEN coalesce((d ->> 'pending_confirmations')::int, 0) = 1 THEN 'created.one' ELSE 'created.many' END, v_lang,
                jsonb_build_object('title', v_title, 'n', coalesce(d ->> 'pending_confirmations', '0')));

  WHEN 'event_confirmed' THEN
    IF d ->> 'response' = 'tentative' THEN
      v_head := public.bw_app_text('rsvp.tentative.title', v_lang);
      v_body := public.bw_app_text('rsvp.tentative.body', v_lang, jsonb_build_object('name', v_name, 'title', v_title));
    ELSE
      v_head := public.bw_app_text('rsvp.confirmed.title', v_lang);
      v_body := public.bw_app_text('rsvp.confirmed.body', v_lang, jsonb_build_object('name', v_name, 'title', v_title));
    END IF;

  WHEN 'member_dropped_out' THEN
    v_head := public.bw_app_text('dropout.title', v_lang, jsonb_build_object('name', v_name));
    IF d ->> 'response' = 'declined' THEN
      v_body := public.bw_app_text('dropout.declined', v_lang, jsonb_build_object('name', v_name, 'event', '"' || v_title || '"'))
                || CASE WHEN nullif(d ->> 'alternative_date', '') IS NULL THEN ''
                        ELSE public.bw_app_text('dropout.alt', v_lang, jsonb_build_object('alt', d ->> 'alternative_date')) END;
    ELSE
      v_body := public.bw_app_text('dropout.body', v_lang, jsonb_build_object('name', v_name,
                  'event', '"' || v_title || '"' || CASE WHEN nullif(d ->> 'event_date', '') IS NOT NULL THEN ' (' || v_when || ')' ELSE '' END));
    END IF;

  WHEN 'song_added' THEN
    IF d ? 'song_id' THEN
      SELECT s.title::text, nullif(s.artist, '')::text, public.bw_display_name(s.added_by)
        INTO v_song, v_artist, v_who
        FROM public.songs s WHERE s.id = nullif(d ->> 'song_id', '')::uuid;
    END IF;
    IF v_song IS NULL THEN RETURN NEW; END IF;
    -- The app names who did it in the English text ("Ana suggested …").
    v_who := coalesce(nullif(substring(NEW.body FROM '^(.+?) (?:suggested|added) "'), 'A bandmate'), v_who,
                      public.bw_app_text('bandmate', v_lang));
    v_song := '"' || v_song || '"'
              || CASE WHEN v_artist IS NULL THEN '' ELSE public.bw_app_text('song.by', v_lang, jsonb_build_object('artist', v_artist)) END;
    IF (d ->> 'suggested')::boolean IS TRUE THEN
      v_head := public.bw_app_text('song.suggested.title', v_lang);
      v_body := public.bw_app_text('song.suggested.body', v_lang, jsonb_build_object('who', v_who, 'song', v_song));
    ELSE
      v_head := public.bw_app_text('song.added.title', v_lang);
      v_body := public.bw_app_text('song.added.body', v_lang, jsonb_build_object('who', v_who, 'song', v_song));
    END IF;

  WHEN 'rehearsal_proposal', 'rehearsal_poll' THEN
    SELECT p.title::text, public.bw_display_name(p.created_by)
      INTO v_title, v_who
      FROM public.rehearsal_polls p WHERE p.id = nullif(d ->> 'poll_id', '')::uuid;
    IF v_title IS NULL THEN RETURN NEW; END IF;
    IF NEW.type = 'rehearsal_proposal' THEN
      v_who := coalesce(substring(NEW.body FROM '^(.+?) proposed: '), v_who, public.bw_app_text('bandmate', v_lang));
      v_head := public.bw_app_text('proposal.title', v_lang);
      v_body := public.bw_app_text('proposal.body', v_lang, jsonb_build_object('who', v_who, 'title', v_title));
    ELSE
      v_head := public.bw_app_text('poll.title', v_lang);
      v_body := public.bw_app_text('poll.body', v_lang, jsonb_build_object('title', v_title));
    END IF;

  WHEN 'rehearsal_poll_finalized' THEN
    v_head := public.bw_app_text('finalized.title', v_lang);
    v_body := public.bw_app_text('finalized.body', v_lang, jsonb_build_object(
      'when', public.bw_i18n_short_date(coalesce(nullif(d ->> 'date', '')::date, v_ev_date), v_lang),
      'time', left(coalesce(nullif(d ->> 'time', ''), to_char(v_ev_start, 'HH24:MI'), ''), 5),
      'venue', coalesce(' (' || v_ev_venue || ')', '')));
    -- It repeats (audit of #760): the vote was for one date, so the notice says the series and asks.
    v_every := CASE d -> 'repeat' ->> 'every'
      WHEN 'weekly' THEN CASE v_lang WHEN 'it' THEN 'ogni settimana' WHEN 'es' THEN 'cada semana' WHEN 'fr' THEN 'chaque semaine'
                                     WHEN 'de' THEN 'jede Woche' ELSE 'toda semana' END
      WHEN 'biweekly' THEN CASE v_lang WHEN 'it' THEN 'ogni 2 settimane' WHEN 'es' THEN 'cada 2 semanas' WHEN 'fr' THEN 'toutes les 2 semaines'
                                       WHEN 'de' THEN 'alle 2 Wochen' ELSE 'a cada 2 semanas' END
      WHEN 'monthly' THEN CASE v_lang WHEN 'it' THEN 'ogni mese' WHEN 'es' THEN 'cada mes' WHEN 'fr' THEN 'chaque mois'
                                      WHEN 'de' THEN 'jeden Monat' ELSE 'todo mês' END
    END;
    IF v_every IS NOT NULL THEN
      -- With no end, 088's words for a missing date ("date TBD") are not said.
      v_until := CASE WHEN nullif(d -> 'repeat' ->> 'until', '') IS NOT NULL
                      THEN public.bw_i18n_short_date((d -> 'repeat' ->> 'until')::date, v_lang) END;
      v_body := v_body || CASE v_lang
        WHEN 'it' THEN ' Si ripete ' || v_every || coalesce(' fino al ' || v_until, '') || '. Ci sei?'
        WHEN 'es' THEN ' Se repite ' || v_every || coalesce(' hasta el ' || v_until, '') || '. ¿Puedes?'
        WHEN 'fr' THEN ' Se répète ' || v_every || coalesce(' jusqu’au ' || v_until, '') || '. Tu es disponible ?'
        WHEN 'de' THEN ' Wiederholt sich ' || v_every || coalesce(' bis ' || v_until, '') || '. Bist du dabei?'
        ELSE ' Repete ' || v_every || coalesce(' até ' || v_until, '') || '. Você pode?' END;
    END IF;

  WHEN 'event_update' THEN
    v_who := split_part(coalesce(public.bw_display_name(nullif(d ->> 'conflict_user_id', '')::uuid), ''), ' ', 1);
    v_head := public.bw_app_text('conflict.title', v_lang);
    v_body := public.bw_app_text('conflict.body', v_lang, jsonb_build_object(
      'who', coalesce(nullif(v_who, ''), public.bw_server_text('a_member', v_lang)),
      'title', v_title,
      'when', v_when || CASE WHEN v_ev_start IS NOT NULL THEN ', ' || to_char(v_ev_start, 'HH24:MI') ELSE '' END));

  ELSE
    RETURN NEW;
  END CASE;

  NEW.title := left(coalesce(v_head, NEW.title), 255);
  NEW.body := coalesce(v_body, NEW.body);
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- Never lose a notification over its translation: keep the English.
  RAISE WARNING 'bw_trg_app_notification_text: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_app_notification_text() FROM PUBLIC, anon, authenticated;

COMMIT;
