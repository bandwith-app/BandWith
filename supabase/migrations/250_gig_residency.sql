-- ============================================================================
-- 250 · Gig residencies: the same venue, for a long period, the same lineup
-- ----------------------------------------------------------------------------
-- Owner, 2026-12-15: resident bands ("every Friday and Saturday at the Blue
-- Note from Dec 19 to Mar 28, same lineup") need gigs that repeat. Decided:
-- unlike a repeating rehearsal (one row expanded on the device), EVERY night
-- of a residency is a REAL gig row (events), linked to a series. Each night
-- can then differ: a sub, a different fee, paid or not, its own setlist.
--
--   gig_series            the pattern: venue, weekdays, times, from/until,
--                         the venue's fee per night (admins only), notes
--   gig_series_members    the default lineup with each musician's fee
--                         (a fee: that musician and the admins only)
--   events.series_id      the night's series (NULL for any other event)
--
-- Every write goes through a SECURITY DEFINER RPC (the tables have no write
-- grants), each one transaction, so it is all or nothing:
--
--   bw_create_gig_series(band, series, lineup)   the nights, capped at 104
--   bw_gig_series_dates(weekdays, from, until, count)   the dates it makes
--   bw_gig_series_fees(series ids)               fees: admins all, a member
--                                                own; night fee admins only
--   bw_update_gig_series(series, changes, apply, today)   "all upcoming
--                         nights": time, lineup, fees. A night edited on its
--                         own (its value differs from the series') keeps it;
--                         apply = false only counts (for the confirmation)
--   bw_answer_gig_series(series, can't-make event ids, today)   a member
--                         answers once: in for every night, or out on some
--                         (those become 'declined': "Find a deputy" as today)
--   bw_end_gig_series(series, last night)        later nights cancelled,
--                                                earlier ones kept
--   bw_extend_gig_series(series, until, count)   more nights, same pattern
--
-- Notifications: one per person per action, in their language, never one
-- per night. Creating or extending tells each musician once (an
-- 'event_invite' with data.residency = true; pushed). The live per-row
-- triggers (bw_trg_event_changed, bw_trg_member_fee_changed) would write one
-- notice per night when many nights change at once: inside these RPCs only
-- (a transaction-local setting names the series), a new BEFORE INSERT
-- trigger on notifications drops those per-night rows for that series'
-- nights (event_update, event_cancelled, fee_changed); the RPC writes one
-- summary instead. Outside the RPCs nothing changes: cancelling one night by
-- hand tells the band as today. Deputy notices are never dropped.
--
-- Privacy: members read the series and the lineup (who, which role), never
-- the night fee nor another musician's fee (columns not granted; through
-- bw_gig_series_fees only). The nights are gigs: events' own rules apply.
--
-- Additive: two tables, one column, new functions, one new trigger. Replaces
-- nothing. Safe to run more than once.
-- ============================================================================
BEGIN;

-- ── Tables ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.gig_series (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  band_id       uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  title         text NOT NULL,
  venue_name    text,
  venue_address text,
  venue_city    text,
  -- 0 = Sunday … 6 = Saturday (JavaScript's getDay, Postgres' dow).
  weekdays      smallint[] NOT NULL,
  start_time    time,
  end_time      time,
  start_date    date NOT NULL,
  -- The last night of the pattern (extend moves it, end early sets it).
  end_date      date,
  night_fee     numeric(10,2),
  currency      text,
  notes         text,
  status        text NOT NULL DEFAULT 'active',
  ended_at      timestamptz,
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gig_series_status_check CHECK (status IN ('active', 'ended')),
  CONSTRAINT gig_series_weekdays_check CHECK (
    cardinality(weekdays) BETWEEN 1 AND 7 AND weekdays <@ ARRAY[0,1,2,3,4,5,6]::smallint[])
);
CREATE INDEX IF NOT EXISTS gig_series_band_idx ON public.gig_series (band_id);

CREATE TABLE IF NOT EXISTS public.gig_series_members (
  series_id  uuid NOT NULL REFERENCES public.gig_series(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL,
  role       text,
  fee        numeric(10,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (series_id, user_id)
);

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS series_id uuid
  REFERENCES public.gig_series(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS events_series_idx ON public.events (series_id, event_date)
  WHERE series_id IS NOT NULL;

ALTER TABLE public.gig_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gig_series_members ENABLE ROW LEVEL SECURITY;

-- No write grants: every write is an RPC below. anon gets nothing.
REVOKE ALL ON public.gig_series, public.gig_series_members FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, band_id, title, venue_name, venue_address, venue_city, weekdays, start_time, end_time,
              start_date, end_date, currency, notes, status, ended_at, created_by, created_at, updated_at)
  ON public.gig_series TO authenticated;
GRANT SELECT (series_id, user_id, role, created_at) ON public.gig_series_members TO authenticated;
-- The night's series, readable like the rest of the gig (set by the RPCs only).
GRANT SELECT (series_id) ON public.events TO authenticated;

DROP POLICY IF EXISTS gig_series_select ON public.gig_series;
CREATE POLICY gig_series_select ON public.gig_series FOR SELECT TO authenticated
  USING (public.bw_is_band_member(band_id, auth.uid()));
DROP POLICY IF EXISTS gig_series_members_select ON public.gig_series_members;
CREATE POLICY gig_series_members_select ON public.gig_series_members FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.gig_series s
                 WHERE s.id = series_id AND public.bw_is_band_member(s.band_id, auth.uid())));

-- ── Texts (en + the app's five other languages) ────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_series_lang(p_user uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE WHEN l IN ('it', 'es', 'fr', 'de', 'pt') THEN l ELSE 'en' END
  FROM (SELECT lower(left(btrim(coalesce((SELECT preferred_language FROM profiles WHERE id = p_user), 'en')), 2)) AS l) x;
$f$;

CREATE OR REPLACE FUNCTION public.bw_series_date(p_date date, p_lang text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- US English "Sat, Dec 19"; the other languages as the server writes them.
  SELECT CASE WHEN p_date IS NULL THEN '' WHEN coalesce(p_lang, 'en') = 'en' THEN to_char(p_date, 'Dy, Mon FMDD')
              ELSE public.bw_i18n_short_date(p_date, p_lang) END;
$f$;

CREATE OR REPLACE FUNCTION public.bw_series_text(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "invite.title": "New residency: {title}",
    "invite.body": "{creator} booked {n} nights at {venue}, {from} – {to}.{fee} Tell the band once: in for every night, or mark the ones you can't make.",
    "invite.fee": " Your fee: {fee} a night.",
    "extend.title": "{title}: {n} more nights",
    "extend.body": "Same days and time, {from} – {to}.{fee} Tell the band if you can't make some of them.",
    "time.title": "{title}: new time",
    "time.body": "{n} upcoming nights now start at {time}.",
    "fee.title": "Your fee changed",
    "fee.body": "{title}: your fee is now {fee} a night on {n} upcoming nights.",
    "off.title": "{title}",
    "off.body": "You're off the lineup for the {n} upcoming nights.",
    "end.title": "{title} ends",
    "end.body": "The last night is {when}. The {n} nights after it are cancelled.",
    "answer.title": "{name}: in for {in} of {n} nights",
    "answer.all": "{name} is in for every night of {title}.",
    "answer.some": "{name} can't make {dates}. Those nights need a sub."
  },
  "it": {
    "invite.title": "Nuove serate fisse: {title}",
    "invite.body": "{creator} ha fissato {n} serate a {venue}, {from} – {to}.{fee} Rispondi una volta: ci sei a tutte, o segna quelle in cui non puoi.",
    "invite.fee": " Il tuo compenso: {fee} a serata.",
    "extend.title": "{title}: altre {n} serate",
    "extend.body": "Stessi giorni e orari, {from} – {to}.{fee} Avvisa la band se a qualcuna non puoi.",
    "time.title": "{title}: nuovo orario",
    "time.body": "{n} prossime serate ora iniziano alle {time}.",
    "fee.title": "Il tuo compenso è cambiato",
    "fee.body": "{title}: il tuo compenso ora è {fee} a serata per {n} prossime serate.",
    "off.title": "{title}",
    "off.body": "Non sei più nella formazione delle {n} prossime serate.",
    "end.title": "{title} finisce",
    "end.body": "L'ultima serata è {when}. Le {n} serate successive sono annullate.",
    "answer.title": "{name}: c'è a {in} serate su {n}",
    "answer.all": "{name} c'è a tutte le serate di {title}.",
    "answer.some": "{name} non può {dates}. Per quelle serate serve un sostituto."
  },
  "es": {
    "invite.title": "Nueva residencia: {title}",
    "invite.body": "{creator} cerró {n} noches en {venue}, {from} – {to}.{fee} Responde una vez: estás en todas o marca las que no puedes.",
    "invite.fee": " Tu caché: {fee} por noche.",
    "extend.title": "{title}: {n} noches más",
    "extend.body": "Mismos días y horario, {from} – {to}.{fee} Avisa a la banda si no puedes en alguna.",
    "time.title": "{title}: nuevo horario",
    "time.body": "{n} próximas noches empiezan ahora a las {time}.",
    "fee.title": "Tu caché cambió",
    "fee.body": "{title}: tu caché ahora es {fee} por noche en {n} próximas noches.",
    "off.title": "{title}",
    "off.body": "Ya no estás en la formación de las {n} próximas noches.",
    "end.title": "{title} termina",
    "end.body": "La última noche es {when}. Las {n} noches siguientes quedan canceladas.",
    "answer.title": "{name}: está en {in} de {n} noches",
    "answer.all": "{name} está en todas las noches de {title}.",
    "answer.some": "{name} no puede {dates}. Esas noches necesitan un sustituto."
  },
  "fr": {
    "invite.title": "Nouvelle résidence : {title}",
    "invite.body": "{creator} a calé {n} soirées à {venue}, {from} – {to}.{fee} Réponds une fois : partant pour toutes, ou indique celles où tu ne peux pas.",
    "invite.fee": " Ton cachet : {fee} par soirée.",
    "extend.title": "{title} : {n} soirées de plus",
    "extend.body": "Mêmes jours et horaires, {from} – {to}.{fee} Préviens le groupe si tu ne peux pas à certaines.",
    "time.title": "{title} : nouvel horaire",
    "time.body": "{n} prochaines soirées commencent maintenant à {time}.",
    "fee.title": "Ton cachet a changé",
    "fee.body": "{title} : ton cachet est maintenant de {fee} par soirée sur {n} prochaines soirées.",
    "off.title": "{title}",
    "off.body": "Tu ne fais plus partie de la formation des {n} prochaines soirées.",
    "end.title": "{title} se termine",
    "end.body": "La dernière soirée est {when}. Les {n} soirées suivantes sont annulées.",
    "answer.title": "{name} : présent à {in} soirées sur {n}",
    "answer.all": "{name} est présent à toutes les soirées de {title}.",
    "answer.some": "{name} ne peut pas {dates}. Ces soirées ont besoin d'un remplaçant."
  },
  "de": {
    "invite.title": "Neue Residency: {title}",
    "invite.body": "{creator} hat {n} Abende im {venue} gebucht, {from} – {to}.{fee} Antworte einmal: bei allen dabei, oder markiere die, an denen du nicht kannst.",
    "invite.fee": " Deine Gage: {fee} pro Abend.",
    "extend.title": "{title}: {n} weitere Abende",
    "extend.body": "Gleiche Tage und Zeiten, {from} – {to}.{fee} Sag der Band Bescheid, wenn du an manchen nicht kannst.",
    "time.title": "{title}: neue Uhrzeit",
    "time.body": "{n} kommende Abende beginnen jetzt um {time}.",
    "fee.title": "Deine Gage hat sich geändert",
    "fee.body": "{title}: deine Gage ist jetzt {fee} pro Abend an {n} kommenden Abenden.",
    "off.title": "{title}",
    "off.body": "Du bist an den {n} kommenden Abenden nicht mehr im Line-up.",
    "end.title": "{title} endet",
    "end.body": "Der letzte Abend ist {when}. Die {n} Abende danach sind abgesagt.",
    "answer.title": "{name}: dabei an {in} von {n} Abenden",
    "answer.all": "{name} ist an allen Abenden von {title} dabei.",
    "answer.some": "{name} kann nicht {dates}. Für diese Abende braucht es einen Ersatz."
  },
  "pt": {
    "invite.title": "Nova residência: {title}",
    "invite.body": "{creator} marcou {n} noites em {venue}, {from} – {to}.{fee} Responda uma vez: você está em todas, ou marque as que não pode.",
    "invite.fee": " Seu cachê: {fee} por noite.",
    "extend.title": "{title}: mais {n} noites",
    "extend.body": "Mesmos dias e horário, {from} – {to}.{fee} Avise a banda se não puder em alguma.",
    "time.title": "{title}: novo horário",
    "time.body": "{n} próximas noites agora começam às {time}.",
    "fee.title": "Seu cachê mudou",
    "fee.body": "{title}: seu cachê agora é {fee} por noite em {n} próximas noites.",
    "off.title": "{title}",
    "off.body": "Você saiu da formação das {n} próximas noites.",
    "end.title": "{title} termina",
    "end.body": "A última noite é {when}. As {n} noites seguintes foram canceladas.",
    "answer.title": "{name}: está em {in} de {n} noites",
    "answer.all": "{name} está em todas as noites de {title}.",
    "answer.some": "{name} não pode {dates}. Essas noites precisam de um substituto."
  }
}$j$::jsonb;
  v text;
  k text;
BEGIN
  v := coalesce(d -> coalesce(p_lang, 'en') ->> p_key, d -> 'en' ->> p_key, p_key);
  FOR k IN SELECT jsonb_object_keys(coalesce(p_args, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_args ->> k, ''));
  END LOOP;
  RETURN v;
END;
$f$;

-- ── Dates ───────────────────────────────────────────────────────────────────
-- The nights a pattern makes: every chosen weekday from p_start, until p_end
-- (inclusive) or for p_count nights. More than 104: refused (2 years of one
-- night a week, a year of two). The same rule runs on the device for the
-- live summary (src/lib/residency.ts).
CREATE OR REPLACE FUNCTION public.bw_gig_series_dates(p_weekdays smallint[], p_start date, p_end date, p_count int)
RETURNS date[] LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  v_dates date[];
BEGIN
  IF p_weekdays IS NULL OR cardinality(p_weekdays) = 0 OR NOT (p_weekdays <@ ARRAY[0,1,2,3,4,5,6]::smallint[]) THEN
    RAISE EXCEPTION 'residency_weekdays' USING ERRCODE = '22023';
  END IF;
  IF p_start IS NULL OR (p_end IS NULL) = (p_count IS NULL) THEN
    RAISE EXCEPTION 'residency_until' USING ERRCODE = '22023';
  END IF;
  IF p_end IS NOT NULL AND (p_end < p_start OR p_end > p_start + 730) THEN
    RAISE EXCEPTION 'residency_until' USING ERRCODE = '22023';
  END IF;
  IF p_count IS NOT NULL AND (p_count < 1 OR p_count > 104) THEN
    RAISE EXCEPTION 'residency_too_many' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(d ORDER BY d) INTO v_dates FROM (
    SELECT g::date AS d FROM generate_series(p_start, coalesce(p_end, p_start + 730), interval '1 day') g
    WHERE extract(dow FROM g)::smallint = ANY (p_weekdays)
    ORDER BY g LIMIT coalesce(p_count, 105)
  ) x;
  IF v_dates IS NULL THEN
    RAISE EXCEPTION 'residency_no_nights' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_dates) > 104 THEN
    RAISE EXCEPTION 'residency_too_many' USING ERRCODE = '22023';
  END IF;
  RETURN v_dates;
END;
$f$;

-- ── Dropping per-night notices inside a bulk change ─────────────────────────
-- While one of the RPCs below changes a series, it writes (series, this
-- transaction's id) into gig_series_bulk_marks; per-night change notices for
-- that series' nights are not written then, and the RPC writes one summary.
-- The mark cannot be forged: clients have no grant on the table nor on
-- bw_series_bulk(), only these SECURITY DEFINER RPCs write it, it names the
-- current transaction (txid_current()), and it is removed before the RPC
-- returns (a failed RPC rolls it back). Outside those RPCs every notice is
-- written exactly as before.
CREATE TABLE IF NOT EXISTS public.gig_series_bulk_marks (
  txid bigint NOT NULL,
  series_id uuid NOT NULL REFERENCES public.gig_series(id) ON DELETE CASCADE,
  PRIMARY KEY (txid, series_id)
);
ALTER TABLE public.gig_series_bulk_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.gig_series_bulk_marks FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_series_bulk(p_series uuid, p_on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF p_on THEN
    INSERT INTO gig_series_bulk_marks (txid, series_id) VALUES (txid_current(), p_series) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM gig_series_bulk_marks WHERE txid = txid_current() AND series_id = p_series;
  END IF;
END;
$f$;

CREATE OR REPLACE FUNCTION public.bw_trg_gig_series_bulk_quiet()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.type NOT IN ('event_update', 'event_cancelled', 'fee_changed') THEN
    RETURN NEW;
  END IF;
  IF coalesce(NEW.data ->> 'series_summary', '') = 'true' THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM gig_series_bulk_marks m
               JOIN events e ON e.series_id = m.series_id
             WHERE m.txid = txid_current()
               AND e.id = coalesce(nullif(NEW.data ->> 'event_id', ''), NEW.reference_id::text)::uuid) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS bw_notifications_0_gig_series_bulk ON public.notifications;
CREATE TRIGGER bw_notifications_0_gig_series_bulk BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_gig_series_bulk_quiet();

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- One notice to one person, in their language, for a residency.
CREATE OR REPLACE FUNCTION public.bw_series_notify(p_user uuid, p_band uuid, p_type text, p_title_key text,
  p_body_key text, p_args jsonb, p_data jsonb, p_event uuid, p_rsvp boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_lang text := public.bw_series_lang(p_user);
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
BEGIN
  -- Fee and dates in the reader's language.
  IF v_args ? 'fee_amount' THEN
    v_args := v_args || jsonb_build_object('fee', public.bw_i18n_amount((v_args ->> 'fee_amount')::numeric, v_args ->> 'currency', v_lang));
  END IF;
  IF v_args ? 'fee_line_amount' THEN
    v_args := v_args || jsonb_build_object('fee', CASE WHEN coalesce((v_args ->> 'fee_line_amount')::numeric, 0) > 0
      THEN public.bw_series_text('invite.fee', v_lang, jsonb_build_object('fee',
             public.bw_i18n_amount((v_args ->> 'fee_line_amount')::numeric, v_args ->> 'currency', v_lang)))
      ELSE '' END);
  END IF;
  IF v_args ? 'from_date' THEN v_args := v_args || jsonb_build_object('from', public.bw_series_date((v_args ->> 'from_date')::date, v_lang)); END IF;
  IF v_args ? 'to_date' THEN v_args := v_args || jsonb_build_object('to', public.bw_series_date((v_args ->> 'to_date')::date, v_lang)); END IF;
  IF v_args ? 'when_date' THEN v_args := v_args || jsonb_build_object('when', public.bw_series_date((v_args ->> 'when_date')::date, v_lang)); END IF;
  IF v_args ? 'date_list' THEN
    v_args := v_args || jsonb_build_object('dates', (SELECT string_agg(public.bw_series_date(x::date, v_lang), ', ' ORDER BY x::date)
                                                     FROM jsonb_array_elements_text(v_args -> 'date_list') x));
  END IF;
  INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, primary_action, secondary_action,
                             reference_id, reference_type, read)
  VALUES (p_user, p_band, p_type,
          left(public.bw_series_text(p_title_key, v_lang, v_args), 250),
          public.bw_series_text(p_body_key, v_lang, v_args),
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', 'true', 'series_summary', 'true'),
          CASE WHEN p_rsvp THEN 'high' ELSE 'normal' END,
          CASE WHEN p_rsvp THEN 'accept' END, CASE WHEN p_rsvp THEN 'decline' END,
          p_event, 'event', false);
END;
$f$;

-- The lineup array of an RPC, checked: band members only (231), no repeats.
CREATE OR REPLACE FUNCTION public.bw_series_lineup(p_band uuid, p_lineup jsonb)
RETURNS TABLE (user_id uuid, role text, fee numeric) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF p_lineup IS NOT NULL AND jsonb_typeof(p_lineup) <> 'array' THEN
    RAISE EXCEPTION 'residency_lineup' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_lineup, '[]'::jsonb)) x
             WHERE NOT public.bw_is_band_member(p_band, nullif(x ->> 'user_id', '')::uuid)) THEN
    RAISE EXCEPTION 'residency_lineup_not_member' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) <> count(DISTINCT x ->> 'user_id') FROM jsonb_array_elements(coalesce(p_lineup, '[]'::jsonb)) x) THEN
    RAISE EXCEPTION 'residency_lineup' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT (x ->> 'user_id')::uuid, nullif(btrim(x ->> 'role'), ''),
           CASE WHEN nullif(x ->> 'fee', '') IS NULL THEN NULL ELSE greatest(0, (x ->> 'fee')::numeric) END
    FROM jsonb_array_elements(coalesce(p_lineup, '[]'::jsonb)) x;
END;
$f$;

-- Adds the nights of p_dates to a series with its default lineup; returns the new event ids by date.
CREATE OR REPLACE FUNCTION public.bw_series_add_nights(p_series uuid, p_dates date[])
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_ids uuid[];
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series;
  WITH ins AS (
    INSERT INTO events (band_id, title, event_type, status, event_date, start_time, end_time, venue, venue_name,
                        venue_address, venue_city, fee, price, currency, notes, series_id, created_by)
    SELECT s.band_id, s.title, 'gig', 'confirmed', d, s.start_time, s.end_time, s.venue_name, s.venue_name,
           s.venue_address, s.venue_city, coalesce(s.night_fee, 0), 0, coalesce(s.currency, 'USD'), s.notes, s.id, auth.uid()
    FROM unnest(p_dates) d
    RETURNING id, event_date
  )
  SELECT array_agg(id ORDER BY event_date) INTO v_ids FROM ins;

  INSERT INTO event_members (event_id, user_id, status, role, fee, responded_at)
  SELECT e, m.user_id, CASE WHEN m.user_id = auth.uid() THEN 'confirmed' ELSE 'pending' END, m.role, coalesce(m.fee, 0),
         CASE WHEN m.user_id = auth.uid() THEN now() END
  FROM unnest(v_ids) e CROSS JOIN gig_series_members m
  WHERE m.series_id = p_series;
  RETURN v_ids;
END;
$f$;

-- The invite (or "more nights") to every musician of the lineup but the caller.
CREATE OR REPLACE FUNCTION public.bw_series_invite(p_series uuid, p_ids uuid[], p_extend boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  m record;
  v_first date;
  v_last date;
  v_creator text;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series;
  SELECT min(event_date), max(event_date) INTO v_first, v_last FROM events WHERE id = ANY (p_ids);
  SELECT coalesce(nullif(btrim(full_name), ''), 'A bandmate') INTO v_creator FROM profiles WHERE id = auth.uid();
  FOR m IN SELECT gm.user_id, gm.fee FROM gig_series_members gm WHERE gm.series_id = p_series AND gm.user_id IS DISTINCT FROM auth.uid() LOOP
    PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_invite',
      CASE WHEN p_extend THEN 'extend.title' ELSE 'invite.title' END,
      CASE WHEN p_extend THEN 'extend.body' ELSE 'invite.body' END,
      jsonb_build_object('title', s.title, 'creator', coalesce(v_creator, 'A bandmate'), 'n', cardinality(p_ids),
                         'venue', coalesce(nullif(s.venue_name, ''), s.title), 'from_date', v_first, 'to_date', v_last,
                         'fee_line_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
      jsonb_build_object('residency', true, 'series_id', s.id, 'event_id', p_ids[1], 'event_ids', to_jsonb(p_ids),
                         'event_title', s.title, 'event_date', v_first, 'event_type', 'gig', 'nights', cardinality(p_ids),
                         'venue', s.venue_name, 'creator_id', auth.uid(), 'creator_name', v_creator,
                         'member_fee', m.fee, 'requires_rsvp', true, 'extended', p_extend),
      p_ids[1], true);
  END LOOP;
END;
$f$;

-- ── Create ──────────────────────────────────────────────────────────────────
-- p_series: title, venue_name, venue_address, venue_city, weekdays (0–6),
--   start_time, end_time, start_date, end_date | count, night_fee, currency, notes
-- p_lineup: [{user_id, role, fee}]
-- Returns {series_id, event_ids, nights, first, last}.
CREATE OR REPLACE FUNCTION public.bw_create_gig_series(p_band_id uuid, p_series jsonb, p_lineup jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_weekdays smallint[];
  v_dates date[];
  v_id uuid;
  v_ids uuid[];
  v_title text;
BEGIN
  IF auth.uid() IS NULL OR p_band_id IS NULL OR NOT public.bw_is_band_admin(p_band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  SELECT array_agg(DISTINCT x::smallint) INTO v_weekdays FROM jsonb_array_elements_text(coalesce(p_series -> 'weekdays', '[]'::jsonb)) x;
  v_dates := public.bw_gig_series_dates(v_weekdays, nullif(p_series ->> 'start_date', '')::date,
                                        nullif(p_series ->> 'end_date', '')::date, nullif(p_series ->> 'count', '')::int);
  v_title := coalesce(nullif(btrim(p_series ->> 'title'), ''), nullif(btrim(p_series ->> 'venue_name'), ''), 'Residency');

  INSERT INTO gig_series (band_id, title, venue_name, venue_address, venue_city, weekdays, start_time, end_time,
                          start_date, end_date, night_fee, currency, notes, created_by)
  VALUES (p_band_id, left(v_title, 200), nullif(btrim(p_series ->> 'venue_name'), ''), nullif(btrim(p_series ->> 'venue_address'), ''),
          nullif(btrim(p_series ->> 'venue_city'), ''), v_weekdays, nullif(p_series ->> 'start_time', '')::time,
          nullif(p_series ->> 'end_time', '')::time, v_dates[1], v_dates[cardinality(v_dates)],
          CASE WHEN nullif(p_series ->> 'night_fee', '') IS NULL THEN NULL ELSE greatest(0, (p_series ->> 'night_fee')::numeric) END,
          upper(nullif(btrim(p_series ->> 'currency'), '')), nullif(btrim(p_series ->> 'notes'), ''), auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO gig_series_members (series_id, user_id, role, fee)
  SELECT v_id, l.user_id, l.role, l.fee FROM public.bw_series_lineup(p_band_id, p_lineup) l;

  v_ids := public.bw_series_add_nights(v_id, v_dates);
  PERFORM public.bw_series_invite(v_id, v_ids, false);
  RETURN jsonb_build_object('series_id', v_id, 'event_ids', to_jsonb(v_ids), 'nights', cardinality(v_ids),
                            'first', v_dates[1], 'last', v_dates[cardinality(v_dates)]);
END;
$f$;

-- ── Fees ────────────────────────────────────────────────────────────────────
-- [{series_id, night_fee, fees: [{user_id, fee}]}]: admins see the night fee
-- and every musician's fee; a member sees only their own fee (night_fee null).
CREATE OR REPLACE FUNCTION public.bw_gig_series_fees(p_series_ids uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'series_id', s.id,
    'night_fee', CASE WHEN public.bw_is_band_admin(s.band_id, auth.uid()) THEN s.night_fee END,
    'fees', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', m.user_id, 'fee', m.fee) ORDER BY m.created_at)
                      FROM gig_series_members m
                      WHERE m.series_id = s.id
                        AND (m.user_id = auth.uid() OR public.bw_is_band_admin(s.band_id, auth.uid()))), '[]'::jsonb)
  )), '[]'::jsonb)
  FROM gig_series s
  WHERE s.id = ANY (coalesce(p_series_ids, '{}')) AND auth.uid() IS NOT NULL
    AND public.bw_is_band_member(s.band_id, auth.uid());
$f$;

-- ── Edit all upcoming nights ────────────────────────────────────────────────
-- p_changes (each key optional): start_time, end_time, night_fee, lineup
-- ([{user_id, role, fee}], the whole new lineup). A night follows the series
-- for a part when its value is still the series' one; a night edited on its
-- own keeps its value and is counted in "kept". p_apply = false: counts only.
-- Returns {nights, changed, kept, kept_event_ids}.
CREATE OR REPLACE FUNCTION public.bw_update_gig_series(p_series_id uuid, p_changes jsonb, p_apply boolean, p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_today date := coalesce(p_today, current_date);
  c jsonb := coalesce(p_changes, '{}'::jsonb);
  v_time boolean := c ? 'start_time' OR c ? 'end_time';
  v_fee boolean := c ? 'night_fee';
  v_lineup boolean := c ? 'lineup';
  v_start time;
  v_end time;
  v_night_fee numeric;
  v_old_ids uuid[];
  v_new_ids uuid[];
  v_new jsonb := '[]'::jsonb;
  n record;
  v_follows boolean;
  v_own boolean;
  v_nights int := 0;
  v_changed int := 0;
  v_kept uuid[] := '{}';
  v_time_ids uuid[] := '{}';
  v_lineup_ids uuid[] := '{}';
  m record;
  v_cnt int;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  v_start := CASE WHEN c ? 'start_time' THEN nullif(c ->> 'start_time', '')::time ELSE s.start_time END;
  v_end := CASE WHEN c ? 'end_time' THEN nullif(c ->> 'end_time', '')::time ELSE s.end_time END;
  v_night_fee := CASE WHEN v_fee THEN greatest(0, coalesce(nullif(c ->> 'night_fee', '')::numeric, 0)) END;
  SELECT coalesce(array_agg(user_id ORDER BY user_id), '{}') INTO v_old_ids FROM gig_series_members WHERE series_id = s.id;
  v_new_ids := v_old_ids;
  IF v_lineup THEN
    v_new := coalesce(c -> 'lineup', '[]'::jsonb);
    SELECT coalesce(array_agg(l.user_id ORDER BY l.user_id), '{}') INTO v_new_ids FROM public.bw_series_lineup(s.band_id, v_new) l;
  END IF;
  IF p_apply THEN
    PERFORM public.bw_series_bulk(s.id, true);
  END IF;

  FOR n IN SELECT e.id, e.start_time, e.end_time, e.fee FROM events e
           WHERE e.series_id = s.id AND e.event_date >= v_today AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled')
           ORDER BY e.event_date LOOP
    v_nights := v_nights + 1;
    v_own := false;
    v_follows := false;
    IF v_time THEN
      IF n.start_time IS NOT DISTINCT FROM s.start_time AND n.end_time IS NOT DISTINCT FROM s.end_time THEN
        IF n.start_time IS DISTINCT FROM v_start OR n.end_time IS DISTINCT FROM v_end THEN
          v_follows := true;
          v_time_ids := v_time_ids || n.id;
          IF p_apply THEN UPDATE events SET start_time = v_start, end_time = v_end WHERE id = n.id; END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_fee THEN
      IF coalesce(n.fee, 0) = coalesce(s.night_fee, 0) THEN
        IF coalesce(n.fee, 0) <> v_night_fee THEN
          v_follows := true;
          IF p_apply THEN UPDATE events SET fee = v_night_fee WHERE id = n.id; END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_lineup AND v_new_ids <> v_old_ids THEN
      -- The night's lineup is still the series' one (same people)?
      IF (SELECT coalesce(array_agg(em.user_id ORDER BY em.user_id), '{}') FROM event_members em WHERE em.event_id = n.id) = v_old_ids THEN
        IF v_new_ids <> v_old_ids THEN
          v_follows := true;
          v_lineup_ids := v_lineup_ids || n.id;
          IF p_apply THEN
            DELETE FROM event_members em WHERE em.event_id = n.id AND NOT em.user_id = ANY (v_new_ids);
            INSERT INTO event_members (event_id, user_id, status, role, fee)
            SELECT n.id, l.user_id, 'pending', l.role, coalesce(l.fee, 0) FROM public.bw_series_lineup(s.band_id, v_new) l
            WHERE NOT l.user_id = ANY (v_old_ids);
          END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_lineup THEN
      -- Fees and roles of people staying: a row still on the series' value follows.
      FOR m IN SELECT l.user_id, l.role, l.fee AS new_fee, gm.fee AS old_fee, gm.role AS old_role
               FROM public.bw_series_lineup(s.band_id, v_new) l JOIN gig_series_members gm ON gm.series_id = s.id AND gm.user_id = l.user_id
               WHERE l.fee IS DISTINCT FROM gm.fee OR l.role IS DISTINCT FROM gm.role LOOP
        SELECT count(*) INTO v_cnt FROM event_members em
         WHERE em.event_id = n.id AND em.user_id = m.user_id
           AND coalesce(em.fee, 0) = coalesce(m.old_fee, 0) AND em.role IS NOT DISTINCT FROM m.old_role;
        IF v_cnt > 0 THEN
          v_follows := true;
          IF p_apply THEN
            UPDATE event_members SET fee = coalesce(m.new_fee, 0), role = m.role WHERE event_id = n.id AND user_id = m.user_id;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = n.id AND em.user_id = m.user_id) THEN
          v_own := true;
        END IF;
      END LOOP;
    END IF;
    IF v_follows THEN v_changed := v_changed + 1; END IF;
    IF v_own THEN v_kept := v_kept || n.id; END IF;
  END LOOP;

  IF p_apply THEN
    -- One summary per person.
    IF v_time AND cardinality(v_time_ids) > 0 AND v_start IS NOT NULL THEN
      FOR m IN SELECT DISTINCT em.user_id FROM event_members em
               WHERE em.event_id = ANY (v_time_ids) AND em.user_id <> auth.uid() AND lower(coalesce(em.status, '')) <> 'declined' LOOP
        PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_update', 'time.title', 'time.body',
          jsonb_build_object('title', s.title, 'n', (SELECT count(*) FROM event_members em WHERE em.user_id = m.user_id AND em.event_id = ANY (v_time_ids)),
                             'time', to_char(v_start, 'HH24:MI')),
          jsonb_build_object('kind', 'residency_update', 'series_id', s.id, 'event_id', v_time_ids[1]), v_time_ids[1]);
      END LOOP;
    END IF;
    IF v_lineup THEN
      FOR m IN SELECT l.user_id, l.fee FROM public.bw_series_lineup(s.band_id, v_new) l JOIN gig_series_members gm ON gm.series_id = s.id AND gm.user_id = l.user_id
               WHERE l.fee IS DISTINCT FROM gm.fee AND l.user_id <> auth.uid() LOOP
        SELECT count(*) INTO v_cnt FROM event_members em JOIN events e ON e.id = em.event_id
         WHERE e.series_id = s.id AND e.event_date >= v_today AND em.user_id = m.user_id AND coalesce(em.fee, 0) = coalesce(m.fee, 0);
        IF v_cnt > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'fee_changed', 'fee.title', 'fee.body',
            jsonb_build_object('title', s.title, 'n', v_cnt, 'fee_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
            jsonb_build_object('kind', 'residency_fee', 'series_id', s.id, 'new_fee', m.fee), NULL);
        END IF;
      END LOOP;
      FOR m IN SELECT u AS user_id FROM unnest(v_old_ids) u WHERE NOT u = ANY (v_new_ids) AND u <> auth.uid() LOOP
        IF cardinality(v_lineup_ids) > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_update', 'off.title', 'off.body',
            jsonb_build_object('title', s.title, 'n', cardinality(v_lineup_ids)),
            jsonb_build_object('kind', 'residency_off', 'series_id', s.id), NULL);
        END IF;
      END LOOP;
      DELETE FROM gig_series_members WHERE series_id = s.id AND NOT user_id = ANY (v_new_ids);
      INSERT INTO gig_series_members (series_id, user_id, role, fee)
      SELECT s.id, l.user_id, l.role, l.fee FROM public.bw_series_lineup(s.band_id, v_new) l
      ON CONFLICT (series_id, user_id) DO UPDATE SET role = EXCLUDED.role, fee = EXCLUDED.fee;
      -- Newcomers: one invite for the nights they were added to.
      FOR m IN SELECT l.user_id, l.fee FROM public.bw_series_lineup(s.band_id, v_new) l WHERE NOT l.user_id = ANY (v_old_ids) AND l.user_id <> auth.uid() LOOP
        IF cardinality(v_lineup_ids) > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_invite', 'invite.title', 'invite.body',
            jsonb_build_object('title', s.title, 'creator', (SELECT coalesce(nullif(btrim(full_name), ''), 'A bandmate') FROM profiles WHERE id = auth.uid()),
                               'n', cardinality(v_lineup_ids), 'venue', coalesce(nullif(s.venue_name, ''), s.title),
                               'from_date', (SELECT min(event_date) FROM events WHERE id = ANY (v_lineup_ids)),
                               'to_date', (SELECT max(event_date) FROM events WHERE id = ANY (v_lineup_ids)),
                               'fee_line_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
            jsonb_build_object('residency', true, 'series_id', s.id, 'event_id', v_lineup_ids[1], 'event_ids', to_jsonb(v_lineup_ids),
                               'event_title', s.title, 'event_type', 'gig', 'nights', cardinality(v_lineup_ids),
                               'member_fee', m.fee, 'requires_rsvp', true),
            v_lineup_ids[1], true);
        END IF;
      END LOOP;
    END IF;
    UPDATE gig_series SET start_time = v_start, end_time = v_end,
                          night_fee = CASE WHEN v_fee THEN v_night_fee ELSE night_fee END, updated_at = now()
     WHERE id = s.id;
    PERFORM public.bw_series_bulk(s.id, false);
  END IF;
  RETURN jsonb_build_object('nights', v_nights, 'changed', v_changed, 'kept', cardinality(v_kept), 'kept_event_ids', to_jsonb(v_kept));
END;
$f$;

-- ── A member answers once ───────────────────────────────────────────────────
-- In for every upcoming night still waiting for an answer, out on the nights
-- of p_cant (those become 'declined': the admins' "Find a deputy" as today).
-- The admins get one summary. Returns {nights, in, out}.
CREATE OR REPLACE FUNCTION public.bw_answer_gig_series(p_series_id uuid, p_cant uuid[], p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_today date := coalesce(p_today, current_date);
  v_cant uuid[] := coalesce(p_cant, '{}');
  v_in int;
  v_out date[];
  v_total int;
  v_name text;
  a uuid;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_member(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_not_member' USING ERRCODE = '42501';
  END IF;
  PERFORM public.bw_series_bulk(s.id, true);
  UPDATE event_members em SET status = 'declined', responded_at = now(), decline_reason = coalesce(em.decline_reason, 'residency')
   FROM events e
   WHERE e.id = em.event_id AND e.series_id = s.id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND e.id = ANY (v_cant) AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  UPDATE event_members em SET status = 'confirmed', responded_at = now(), decline_reason = NULL
   FROM events e
   WHERE e.id = em.event_id AND e.series_id = s.id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND NOT e.id = ANY (v_cant) AND lower(coalesce(em.status, '')) IN ('pending', 'invited', 'tentative', 'maybe')
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT count(*) FILTER (WHERE lower(em.status) = 'confirmed'),
         array_agg(e.event_date ORDER BY e.event_date) FILTER (WHERE lower(em.status) = 'declined'),
         count(*)
    INTO v_in, v_out, v_total
    FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE e.series_id = s.id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT coalesce(nullif(btrim(full_name), ''), 'A member') INTO v_name FROM profiles WHERE id = auth.uid();
  FOREACH a IN ARRAY coalesce(public.bw_active_band_member_ids(s.band_id, true), '{}') LOOP
    CONTINUE WHEN a = auth.uid();
    PERFORM public.bw_series_notify(a, s.band_id, 'event_update', 'answer.title',
      CASE WHEN coalesce(cardinality(v_out), 0) = 0 THEN 'answer.all' ELSE 'answer.some' END,
      jsonb_build_object('name', coalesce(v_name, 'A member'), 'title', s.title, 'in', v_in, 'n', v_total,
                         'date_list', to_jsonb(coalesce(v_out, '{}'))),
      jsonb_build_object('kind', 'residency_answer', 'series_id', s.id, 'member_id', auth.uid()), NULL);
  END LOOP;
  PERFORM public.bw_series_bulk(s.id, false);
  RETURN jsonb_build_object('nights', v_total, 'in', v_in, 'out', coalesce(cardinality(v_out), 0));
END;
$f$;

-- ── End early ───────────────────────────────────────────────────────────────
-- Nights after p_last_night are cancelled; the ones up to it are kept.
-- Returns {cancelled}.
CREATE OR REPLACE FUNCTION public.bw_end_gig_series(p_series_id uuid, p_last_night date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_ids uuid[];
  m record;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  IF p_last_night IS NULL THEN
    RAISE EXCEPTION 'residency_until' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(id ORDER BY event_date), '{}') INTO v_ids FROM events
   WHERE series_id = s.id AND event_date > p_last_night AND lower(coalesce(status, '')) NOT IN ('cancelled', 'canceled');
  PERFORM public.bw_series_bulk(s.id, true);
  FOR m IN SELECT DISTINCT em.user_id FROM event_members em
           WHERE em.event_id = ANY (v_ids) AND em.user_id <> auth.uid() AND lower(coalesce(em.status, '')) <> 'declined' LOOP
    PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_cancelled', 'end.title', 'end.body',
      jsonb_build_object('title', s.title, 'when_date', p_last_night, 'n', cardinality(v_ids)),
      jsonb_build_object('kind', 'residency_end', 'series_id', s.id), NULL);
  END LOOP;
  UPDATE events SET status = 'cancelled' WHERE id = ANY (v_ids);
  UPDATE gig_series SET status = 'ended', ended_at = now(), end_date = least(coalesce(end_date, p_last_night), p_last_night),
                        updated_at = now()
   WHERE id = s.id;
  PERFORM public.bw_series_bulk(s.id, false);
  RETURN jsonb_build_object('cancelled', cardinality(v_ids));
END;
$f$;

-- ── Extend ──────────────────────────────────────────────────────────────────
-- More nights with the same pattern and default lineup, from the day after
-- the series' last night, until p_until or for p_count nights (104 at most).
-- Returns {event_ids, nights, last}.
CREATE OR REPLACE FUNCTION public.bw_extend_gig_series(p_series_id uuid, p_until date, p_count int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_from date;
  v_dates date[];
  v_ids uuid[];
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- After the series' last night, cancelled ones included (no second row on a date).
  v_from := greatest(greatest(s.end_date, (SELECT max(event_date) FROM events WHERE series_id = s.id), s.start_date) + 1, current_date);
  v_dates := public.bw_gig_series_dates(s.weekdays, v_from, p_until, p_count);
  v_ids := public.bw_series_add_nights(s.id, v_dates);
  UPDATE gig_series SET end_date = v_dates[cardinality(v_dates)], status = 'active', ended_at = NULL, updated_at = now() WHERE id = s.id;
  PERFORM public.bw_series_invite(s.id, v_ids, true);
  RETURN jsonb_build_object('event_ids', to_jsonb(v_ids), 'nights', cardinality(v_ids), 'last', v_dates[cardinality(v_dates)]);
END;
$f$;

-- ── Grants ──────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.bw_series_lang(uuid), public.bw_series_date(date, text),
  public.bw_series_text(text, text, jsonb), public.bw_trg_gig_series_bulk_quiet(), public.bw_series_bulk(uuid, boolean),
  public.bw_series_notify(uuid, uuid, text, text, text, jsonb, jsonb, uuid, boolean),
  public.bw_series_lineup(uuid, jsonb), public.bw_series_add_nights(uuid, date[]),
  public.bw_series_invite(uuid, uuid[], boolean)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_gig_series_dates(smallint[], date, date, int),
  public.bw_create_gig_series(uuid, jsonb, jsonb), public.bw_gig_series_fees(uuid[]),
  public.bw_update_gig_series(uuid, jsonb, boolean, date), public.bw_answer_gig_series(uuid, uuid[], date),
  public.bw_end_gig_series(uuid, date), public.bw_extend_gig_series(uuid, date, int)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_gig_series_dates(smallint[], date, date, int),
  public.bw_create_gig_series(uuid, jsonb, jsonb), public.bw_gig_series_fees(uuid[]),
  public.bw_update_gig_series(uuid, jsonb, boolean, date), public.bw_answer_gig_series(uuid, uuid[], date),
  public.bw_end_gig_series(uuid, date), public.bw_extend_gig_series(uuid, date, int)
  TO authenticated;

COMMIT;
