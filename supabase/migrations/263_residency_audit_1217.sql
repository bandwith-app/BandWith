-- ============================================================================
-- 263 · Residencies: paid nights, past nights, the band's own nights, the
-- invite's own nights, former members; a currency named is kept
-- (Codex delta review 12-17: H1, H2, H3, H9, H10, M3).
--
--   · H1  bw_update_gig_series (250): "all upcoming nights" never edits a
--         settled night. A completed night is not one of them; a night the
--         venue paid keeps its fee; a lineup row with a payout (paid_at, or a
--         receipt) is never removed nor given a new fee or role: that night
--         keeps its lineup and is counted in "kept". The count (apply =
--         false) and the change run the same loop, so they always agree.
--   · H2  bw_end_gig_series (250): never cancels a night on or before the
--         band's today (bw_band_time_zone), whatever last night is sent, nor
--         a completed night, one the venue paid or one with a payout.
--   · H3  a night's series is its band's: trigger bw_event_series_band on
--         events (a series of another band is refused; only the residency
--         functions name a night's series, the API roles can't), and the
--         residency functions read only their band's nights.
--   · H10 bw_answer_gig_series_invite (new): the answer to one invite touches
--         only that invite's nights (data.event_ids). 250's
--         bw_answer_gig_series stays the whole-series answer of the gig page.
--         Both go through one private body, bw_series_answer.
--   · M3  bw_series_notify (250): a residency notice goes only to who is
--         still in the band (time change, end early, off the lineup, fee).
--   · H9  events.currency: no default any more, so a currency left out is
--         told apart from EUR named on purpose. bw_trg_event_band_currency
--         (261) fills only a missing one (the band's, else EUR as the old
--         default did) and never changes a code the app named.
--
-- Codex re-review 12-17 (rev 2):
--   · a payout the member flagged as not received (254's payout_notes) is
--     settled too: its lineup row is never removed nor re-priced;
--   · the bulk change and end early lock the series, its nights and their
--     lineup rows (in that order, by id) before deciding what is settled, so
--     a payment made meanwhile is either seen or waits;
--   · a night already linked to another band's residency stops the
--     migration (the guard; prod has none);
--   · end early: the nights it keeps after the last night (paid) are counted
--     by the server, shown before (bw_end_gig_series_preview), named in the
--     notice, and the series ends on its latest night still on;
--   · an invite's answer tells the admins about that invite's nights only,
--     and an invite with no night left to answer is refused (no false
--     success, no "in for 0 of 0").
-- Round 3:
--   · payout notes are locked with the lineup rows (a flag on an existing
--     note takes no lock on its lineup row);
--   · end early takes the nights the admin confirmed (the preview's
--     cancel_ids) and cancels them only if the plan is unchanged
--     (residency_plan_changed otherwise); its two-argument version is
--     dropped; the series ends on its latest night still on;
--   · the end notice says which nights stay on, never that they're paid
--     (the venue's payment is for admins only);
--   · "off the lineup" names the nights, and the ones a musician still plays.
-- Round 4:
--   · end early's key covers each night's date and decision (a night moved
--     meanwhile is a new plan), bw_end_gig_series(uuid, date, text);
--   · edit all applies only the plan its count showed (plan_key in the
--     changes; residency_plan_changed otherwise), so "Save for nights added
--     later" never changes a night that became editable meanwhile;
--   · the fee notice counts only the rows whose fee changed.
-- Round 5:
--   · edit all's plan covers the series' defaults (no stale overwrite);
--   · an invite's answer and an extension count from the band's today;
--   · two nights on one date: the kept one is named with its time, and the
--     time is part of end early's plan;
--   · amounts are compared and saved to the cent.
-- Round 6: a lineup that isn't a list is refused (rev 5 read it as empty).
-- Round 7:
--   · the editor carries the defaults' key from load (bw_gig_series_defaults, rev 8: one snapshot);
--   · nights sharing a date are named with their time, and their venue when the
--     time is shared too, in "off the lineup", end early's sheet and notice; the
--     venue and title are part of end early's plan;
--   · every numeric form of a fee is rounded to the cent.
-- Round 12:
--   · a night with no venue (named by its title) and one at that venue: the end time tells them apart;
--   · end early locks every night of the series before reading its plan.
-- Round 11:
--   · edit all's key hashes the asked-for lineup and its parts as JSON (a role can't fake another entry);
--   · the defaults' key keeps each field in its place (no start vs no end);
--   · end early's key keeps venue and title apart (JSON, field by field).
-- Round 10:
--   · a change locks every night of the series before its plan check, and needs its count's key;
--   · "no lineup" and "an empty lineup" are different plans;
--   · a night with no start time keeps its end time in its name;
-- Round 9:
--   · edit all requires the defaults' key; the page offers it only from the admin's snapshot;
--   · edit all's key covers the changes asked for (amounts, people); the sheet confirms what it counted;
--   · an extension checks the confirmed first night on the dates it adds (bw_extend_gig_series);
--   · same date, start, venue and title: the end time names the night, and is in end early's plan;
-- Round 8:
--   · the editor's defaults and their key come from one snapshot (bw_gig_series_defaults);
--   · same date, time and venue: the title names the night too;
--   · an extension confirms the first night it showed (bw_extend_gig_series_from);
--   · edit all's key covers what changes on each night (a payout undone since the count changes it).
--
-- Function bodies (CREATE OR REPLACE, same signatures, their grants kept),
-- new functions, one new trigger, and the default of events.currency
-- dropped (no row changed). Needs 216, 221, 250, 254, 260, 261: the guard
-- raises without them. Safe to run more than once.
-- ============================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.gig_series') IS NULL
     OR to_regclass('public.gig_series_requests') IS NULL
     OR to_regclass('public.payout_receipts') IS NULL
     OR to_regclass('public.payout_notes') IS NULL
     OR to_regprocedure('public.bw_band_time_zone(uuid)') IS NULL
     OR to_regprocedure('public.bw_series_notify(uuid, uuid, text, text, text, jsonb, jsonb, uuid, boolean)') IS NULL
     OR to_regprocedure('public.bw_extend_gig_series(uuid, date, integer, uuid)') IS NULL
     OR to_regprocedure('public.bw_trg_event_band_currency()') IS NULL THEN
    RAISE EXCEPTION '263 needs 216, 221, 250, 254, 260 and 261 first';
  END IF;
  -- A night linked to another band's residency (or to none's band) would stay
  -- in it: there must be none (prod has no residency yet). Clear series_id
  -- on such nights by hand, then run 263 again.
  IF EXISTS (SELECT 1 FROM public.events e JOIN public.gig_series g ON g.id = e.series_id
              WHERE e.band_id IS DISTINCT FROM g.band_id) THEN
    RAISE EXCEPTION '263: some nights are linked to another band''s residency; clear their series_id first';
  END IF;
END
$guard$;

-- ── Helpers ─────────────────────────────────────────────────────────────────
-- The band's today (216's time zone; New York when the band has none).
CREATE OR REPLACE FUNCTION public.bw_series_band_today(p_band uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT (now() AT TIME ZONE public.bw_band_time_zone(p_band))::date;
$f$;

-- A lineup row with a payout: marked paid, closed by a receipt (221), or
-- flagged by the member as not received (254: removing the row would drop
-- the flag with it).
CREATE OR REPLACE FUNCTION public.bw_series_member_settled(p_event uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = p_event AND em.user_id = p_user AND em.paid_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM payout_receipts r WHERE r.event_id = p_event AND r.user_id = p_user)
      OR EXISTS (SELECT 1 FROM payout_notes pn WHERE pn.event_id = p_event AND pn.user_id = p_user AND pn.flagged_at IS NOT NULL);
$f$;

-- A night end early never cancels: played, paid by the venue, or with a
-- settled lineup row.
CREATE OR REPLACE FUNCTION public.bw_series_night_settled(p_event uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM events e WHERE e.id = p_event
                   AND (lower(coalesce(e.status, '')) = 'completed' OR lower(coalesce(e.payment_status, '')) = 'paid'))
      OR EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = p_event AND public.bw_series_member_settled(p_event, em.user_id));
$f$;

-- End early's plan: the band's nights after p_cut still on, and whether each
-- is cancelled (the preview and the change read the same plan).
CREATE OR REPLACE FUNCTION public.bw_series_end_plan(p_series uuid, p_band uuid, p_cut date)
RETURNS TABLE (event_id uuid, event_date date, cancel boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT e.id, e.event_date, NOT public.bw_series_night_settled(e.id)
    FROM events e
   WHERE e.series_id = p_series AND e.band_id = p_band AND e.event_date > p_cut
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled')
   ORDER BY e.event_date;
$f$;

-- 263 (rev 7, 8): nights as notices and sheets name them: 'YYYY-MM-DD', plus
-- its time when another night of p_context shares the date, plus its venue (or
-- title) when one also shares the time, plus its title when one shares the
-- venue too; rev 9: its end time ('HH:MM–HH:MM') when one shares the title too.
CREATE OR REPLACE FUNCTION public.bw_series_labels(p_ids uuid[], p_context uuid[])
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(array_agg(e.event_date::text || coalesce(' ' || nullif(concat_ws(' · ',
           CASE WHEN EXISTS (SELECT 1 FROM events o WHERE o.id = ANY (p_context) AND o.id <> e.id AND o.event_date = e.event_date)
                -- rev 10: a night with no start keeps its end time ('–HH:MM').
                THEN nullif(coalesce(left(e.start_time::text, 5), '')
                     || CASE WHEN e.end_time IS NOT NULL
                              AND EXISTS (SELECT 1 FROM events o WHERE o.id = ANY (p_context) AND o.id <> e.id AND o.event_date = e.event_date
                                            AND o.start_time IS NOT DISTINCT FROM e.start_time
                                            -- rev 12: named the same (a night with no venue goes by its title).
                                            AND coalesce(nullif(btrim(o.venue_name), ''), o.title) IS NOT DISTINCT FROM coalesce(nullif(btrim(e.venue_name), ''), e.title)
                                            AND (o.title IS NOT DISTINCT FROM e.title OR coalesce(btrim(o.venue_name), '') <> coalesce(btrim(e.venue_name), '')))
                             THEN '–' || left(e.end_time::text, 5) ELSE '' END, '') END,
           CASE WHEN EXISTS (SELECT 1 FROM events o WHERE o.id = ANY (p_context) AND o.id <> e.id AND o.event_date = e.event_date
                               AND o.start_time IS NOT DISTINCT FROM e.start_time)
                THEN coalesce(nullif(btrim(e.venue_name), ''), e.title) END,
           CASE WHEN nullif(btrim(e.venue_name), '') IS NOT NULL
                 AND EXISTS (SELECT 1 FROM events o WHERE o.id = ANY (p_context) AND o.id <> e.id AND o.event_date = e.event_date
                               AND o.start_time IS NOT DISTINCT FROM e.start_time AND btrim(o.venue_name) = btrim(e.venue_name))
                THEN e.title END), ''), '')
         ORDER BY e.event_date, e.start_time), '{}')
    FROM events e WHERE e.id = ANY (p_ids);
$f$;

-- 263 (rev 7): an amount as it is saved (to the cent), whatever numeric form
-- it came in ('+200.001', '2e2'); NULL when it isn't a number.
CREATE OR REPLACE FUNCTION public.bw_series_cents(p text)
RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
BEGIN
  RETURN round(nullif(btrim(p), '')::numeric, 2);
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$f$;

-- 263 (rev 7): a residency's defaults (times, venue fee, lineup with roles
-- and fees) as one text: the editor's key is taken at load, so a form opened
-- before another admin's save is refused.
CREATE OR REPLACE FUNCTION public.bw_series_defaults_text(p_series uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- rev 11: as JSON, each field in its place (a missing start and a missing end differ).
  SELECT jsonb_build_array(s.start_time, s.end_time, s.night_fee,
    coalesce((SELECT jsonb_agg(jsonb_build_array(gm.user_id, gm.role, gm.fee) ORDER BY gm.user_id)
                FROM gig_series_members gm WHERE gm.series_id = s.id), '[]'::jsonb))::text
    FROM gig_series s WHERE s.id = p_series;
$f$;

-- rev 8: the defaults the editor shows and their key, read in one statement
-- (one snapshot): a save made between two reads can't pair old fees with a new key.
CREATE OR REPLACE FUNCTION public.bw_gig_series_defaults(p_series_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v jsonb;
  v_band uuid;
BEGIN
  SELECT s.band_id, jsonb_build_object('key', md5(coalesce(public.bw_series_defaults_text(s.id), '')),
           'start_time', s.start_time, 'end_time', s.end_time, 'night_fee', s.night_fee,
           'members', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', gm.user_id, 'role', gm.role, 'fee', gm.fee) ORDER BY gm.user_id)
                                  FROM gig_series_members gm WHERE gm.series_id = s.id), '[]'::jsonb))
    INTO v_band, v FROM gig_series s WHERE s.id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(v_band, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$f$;

-- 263 (rev 4): the plan the admin confirms, as one key: every night after the
-- cut with its date and whether it's cancelled (a night moved, paid or
-- unpaid meanwhile gives another key).
CREATE OR REPLACE FUNCTION public.bw_series_end_plan_key(p_series uuid, p_band uuid, p_cut date)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- rev 5, 7, 9: with each night's start and end time, venue and title (as the sheet names them).
  -- rev 11: as JSON, field by field (a venue or title holding ':' can't pass for another).
  SELECT md5(jsonb_build_array(p_cut, coalesce(jsonb_agg(jsonb_build_array(p.event_id, p.event_date, e.start_time, e.end_time,
                                                                          e.venue_name, e.title, p.cancel) ORDER BY p.event_id), '[]'::jsonb))::text)
    FROM public.bw_series_end_plan(p_series, p_band, p_cut) p JOIN events e ON e.id = p.event_id;
$f$;

-- 263 (rev 5): the nights end early keeps after the cut, as the sheet and the
-- notice name them: the date, and its time when another night shares it.
CREATE OR REPLACE FUNCTION public.bw_series_end_kept(p_series uuid, p_band uuid, p_cut date)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  -- rev 7: named as bw_series_labels does (time, then venue when needed).
  SELECT public.bw_series_labels(coalesce(array_agg(p.event_id) FILTER (WHERE NOT p.cancel), '{}'), coalesce(array_agg(p.event_id), '{}'))
    FROM public.bw_series_end_plan(p_series, p_band, p_cut) p;
$f$;

-- 263's notice texts, then 250's (bw_series_text) for every other key.
CREATE OR REPLACE FUNCTION public.bw_series_text_263(p_key text, p_lang text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $f$
DECLARE
  d constant jsonb := $j${
  "en": {
    "end.body_kept": "The {n} nights after {when} are cancelled. These nights stay on: {dates}.",
    "off.body_range": "You're off the lineup for {n} upcoming nights, {from} – {to}.",
    "off.body_range_kept": "You're off the lineup for {n} upcoming nights, {from} – {to}. You still play {dates}.",
    "off.body_list_kept": "You're off the lineup for {n} upcoming nights: {removed}. You still play {dates}.",
    "answer.invite_all": "{name} is in for all {n} nights of {title} in the invite, {from} – {to}."
  },
  "it": {
    "end.body_kept": "Le {n} serate dopo {when} sono annullate. Restano confermate: {dates}.",
    "off.body_range": "Non sei più nella formazione di {n} prossime serate, {from} – {to}.",
    "off.body_range_kept": "Non sei più nella formazione di {n} prossime serate, {from} – {to}. Suoni ancora {dates}.",
    "off.body_list_kept": "Non sei più nella formazione di {n} prossime serate: {removed}. Suoni ancora {dates}.",
    "answer.invite_all": "{name} c'è a tutte le {n} serate di {title} dell'invito, {from} – {to}."
  },
  "es": {
    "end.body_kept": "Las {n} noches después de {when} quedan canceladas. Siguen en pie: {dates}.",
    "off.body_range": "Ya no estás en la formación de {n} próximas noches, {from} – {to}.",
    "off.body_range_kept": "Ya no estás en la formación de {n} próximas noches, {from} – {to}. Sigues tocando {dates}.",
    "off.body_list_kept": "Ya no estás en la formación de {n} próximas noches: {removed}. Sigues tocando {dates}.",
    "answer.invite_all": "{name} está en las {n} noches de {title} de la invitación, {from} – {to}."
  },
  "fr": {
    "end.body_kept": "Les {n} soirées après {when} sont annulées. Toujours prévues : {dates}.",
    "off.body_range": "Tu ne fais plus partie de la formation de {n} prochaines soirées, {from} – {to}.",
    "off.body_range_kept": "Tu ne fais plus partie de la formation de {n} prochaines soirées, {from} – {to}. Tu joues toujours {dates}.",
    "off.body_list_kept": "Tu ne fais plus partie de la formation de {n} prochaines soirées : {removed}. Tu joues toujours {dates}.",
    "answer.invite_all": "{name} est présent aux {n} soirées de {title} de l'invitation, {from} – {to}."
  },
  "de": {
    "end.body_kept": "Die {n} Abende nach {when} sind abgesagt. Weiter geplant: {dates}.",
    "off.body_range": "Du bist an {n} kommenden Abenden nicht mehr im Line-up, {from} – {to}.",
    "off.body_range_kept": "Du bist an {n} kommenden Abenden nicht mehr im Line-up, {from} – {to}. Du spielst weiterhin {dates}.",
    "off.body_list_kept": "Du bist an {n} kommenden Abenden nicht mehr im Line-up: {removed}. Du spielst weiterhin {dates}.",
    "answer.invite_all": "{name} ist an allen {n} Abenden von {title} aus der Einladung dabei, {from} – {to}."
  },
  "pt": {
    "end.body_kept": "As {n} noites depois de {when} foram canceladas. Continuam de pé: {dates}.",
    "off.body_range": "Você saiu da formação de {n} próximas noites, {from} – {to}.",
    "off.body_range_kept": "Você saiu da formação de {n} próximas noites, {from} – {to}. Você ainda toca {dates}.",
    "off.body_list_kept": "Você saiu da formação de {n} próximas noites: {removed}. Você ainda toca {dates}.",
    "answer.invite_all": "{name} está nas {n} noites de {title} do convite, {from} – {to}."
  }
}$j$::jsonb;
  v text;
  k text;
BEGIN
  v := coalesce(d -> coalesce(p_lang, 'en') ->> p_key, d -> 'en' ->> p_key);
  IF v IS NULL THEN
    RETURN public.bw_series_text(p_key, p_lang, p_args);
  END IF;
  FOR k IN SELECT jsonb_object_keys(coalesce(p_args, '{}'::jsonb)) LOOP
    v := replace(v, '{' || k || '}', coalesce(p_args ->> k, ''));
  END LOOP;
  RETURN v;
END;
$f$;

-- ── M3: notices only for who is still in the band ───────────────────────────
CREATE OR REPLACE FUNCTION public.bw_series_notify(p_user uuid, p_band uuid, p_type text, p_title_key text,
  p_body_key text, p_args jsonb, p_data jsonb, p_event uuid, p_rsvp boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  v_lang text := public.bw_series_lang(p_user);
  v_args jsonb := coalesce(p_args, '{}'::jsonb);
BEGIN
  -- 263 (M3): a musician who left the band hears nothing more of its residencies.
  IF p_user IS NULL OR NOT public.bw_is_band_member(p_band, p_user) THEN
    RETURN;
  END IF;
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
    -- 263 (rev 5, 7): an entry may carry its time and venue ('YYYY-MM-DD HH:MM · Venue', bw_series_labels).
    v_args := v_args || jsonb_build_object('dates', (SELECT string_agg(public.bw_series_date(left(x, 10)::date, v_lang)
                                                                       || CASE WHEN length(x) > 10 THEN ' ' || substr(x, 12) ELSE '' END, ', ' ORDER BY x)
                                                     FROM jsonb_array_elements_text(v_args -> 'date_list') x));
  END IF;
  IF v_args ? 'removed_list' THEN
    v_args := v_args || jsonb_build_object('removed', (SELECT string_agg(public.bw_series_date(left(x, 10)::date, v_lang)
                                                                         || CASE WHEN length(x) > 10 THEN ' ' || substr(x, 12) ELSE '' END, ', ' ORDER BY x)
                                                       FROM jsonb_array_elements_text(v_args -> 'removed_list') x));
  END IF;
  INSERT INTO notifications (user_id, band_id, type, title, body, data, priority, primary_action, secondary_action,
                             reference_id, reference_type, read)
  VALUES (p_user, p_band, p_type,
          left(public.bw_series_text_263(p_title_key, v_lang, v_args), 250),
          public.bw_series_text_263(p_body_key, v_lang, v_args),
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('server', 'true', 'series_summary', 'true'),
          CASE WHEN p_rsvp THEN 'high' ELSE 'normal' END,
          CASE WHEN p_rsvp THEN 'accept' END, CASE WHEN p_rsvp THEN 'decline' END,
          p_event, 'event', false);
END;
$f$;

-- ── H1: "all upcoming nights" never edits a settled night ───────────────────
CREATE OR REPLACE FUNCTION public.bw_update_gig_series(p_series_id uuid, p_changes jsonb, p_apply boolean, p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_today date;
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
  v_changed_ids uuid[] := '{}';
  v_fee_hits uuid[] := '{}';
  v_plan jsonb;
  v_defaults text;
  v_time_ids uuid[] := '{}';
  v_lineup_ids uuid[] := '{}';
  v_all_ids uuid[] := '{}';
  v_still text[];
  v_still_ids uuid[];
  -- rev 8: what changes on each night (time, venue fee, lineup, a member's row), in the plan's key.
  v_bits text[] := '{}';
  -- rev 9: the changes asked for, normalized (times, venue fee, lineup with roles and fees), in the plan's key.
  v_asked text;
  v_removed text[];
  m record;
  v_cnt int;
BEGIN
  -- 263 (rev 2): a change locks the series first (one bulk change or end
  -- early at a time, and its values read after the lock).
  IF p_apply THEN
    SELECT * INTO s FROM gig_series WHERE id = p_series_id FOR UPDATE;
  ELSE
    SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  END IF;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- 263 (H1): never before the band's today (a phone a day behind can't reach a past night).
  v_today := greatest(coalesce(p_today, public.bw_series_band_today(s.band_id)), public.bw_series_band_today(s.band_id));
  -- 263 (rev 5): the series' defaults as they are now, read before any change:
  -- part of the plan, so a save made meanwhile by another admin is never
  -- overwritten by a stale form.
  v_defaults := public.bw_series_defaults_text(s.id);
  -- 263 (rev 7, 8): the defaults the editor was opened with (its key from
  -- bw_gig_series_defaults at load): another admin's save since then
  -- refuses both the count and the change.
  -- rev 9: required (a form filled without the admin's snapshot, e.g. a member's
  -- view just promoted, would save others' fees as $0).
  IF NOT (c ? 'defaults_key') OR (c ->> 'defaults_key') IS DISTINCT FROM md5(coalesce(v_defaults, '')) THEN
    RAISE EXCEPTION 'residency_plan_changed' USING ERRCODE = '40001';
  END IF;
  IF p_apply THEN
    -- 263 (rev 2): the nights and their lineup rows are locked (by id) before
    -- anything is read as settled: a payout, receipt or flag being written
    -- now either is seen below or waits for this change.
    -- rev 10: every night of the series, whatever its date or status: a past
    -- night moved up meanwhile can't join the change after its plan check.
    PERFORM 1 FROM events e WHERE e.series_id = s.id AND e.band_id = s.band_id
     ORDER BY e.id FOR UPDATE;
    PERFORM 1 FROM event_members em JOIN events e ON e.id = em.event_id WHERE e.series_id = s.id AND e.band_id = s.band_id
     ORDER BY em.event_id, em.user_id FOR UPDATE OF em;
    -- …and their payout notes: a flag on an existing note is an update that
    -- takes no lock on its lineup row, so it is locked here too (rev 3).
    PERFORM 1 FROM payout_notes pn JOIN events e ON e.id = pn.event_id WHERE e.series_id = s.id AND e.band_id = s.band_id
     ORDER BY pn.event_id, pn.user_id FOR UPDATE OF pn;
    -- 263 (rev 4): the plan the admin confirmed (the count's plan_key), now
    -- that nothing can change under it: a payment undone or made meanwhile
    -- gives another plan, so nothing is saved and the sheet asks again.
    -- rev 10: required (a change without its count's key is refused).
    v_plan := public.bw_update_gig_series(p_series_id, c - 'plan_key', false, p_today);
    IF NOT (c ? 'plan_key') OR (v_plan ->> 'plan_key') IS DISTINCT FROM (c ->> 'plan_key') THEN
      RAISE EXCEPTION 'residency_plan_changed' USING ERRCODE = '40001';
    END IF;
  END IF;
  v_start := CASE WHEN c ? 'start_time' THEN nullif(c ->> 'start_time', '')::time ELSE s.start_time END;
  v_end := CASE WHEN c ? 'end_time' THEN nullif(c ->> 'end_time', '')::time ELSE s.end_time END;
  -- 263 (rev 5): amounts to the cent, as they are saved (200.001 is no change).
  v_night_fee := CASE WHEN v_fee THEN round(greatest(0, coalesce(nullif(c ->> 'night_fee', '')::numeric, 0)), 2) END;
  SELECT coalesce(array_agg(user_id ORDER BY user_id), '{}') INTO v_old_ids FROM gig_series_members WHERE series_id = s.id;
  v_new_ids := v_old_ids;
  IF v_lineup THEN
    v_new := coalesce(c -> 'lineup', '[]'::jsonb);
    -- 263 (rev 6): a lineup that isn't a list is refused (as 250's helper does), never read as "nobody".
    IF jsonb_typeof(v_new) <> 'array' THEN
      RAISE EXCEPTION 'residency_lineup' USING ERRCODE = '22023';
    END IF;
    -- rev 7: every numeric form 250's helper reads ('+200.001', '2e2'), to the cent.
    SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(x -> 'fee') IN ('number', 'string') AND public.bw_series_cents(x ->> 'fee') IS NOT NULL
                                   THEN jsonb_set(x, '{fee}', to_jsonb(public.bw_series_cents(x ->> 'fee'))) ELSE x END ORDER BY o), '[]'::jsonb)
      INTO v_new FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_new) = 'array' THEN v_new ELSE '[]'::jsonb END) WITH ORDINALITY AS t(x, o);
    SELECT coalesce(array_agg(l.user_id ORDER BY l.user_id), '{}') INTO v_new_ids FROM public.bw_series_lineup(s.band_id, v_new) l;
  END IF;
  IF p_apply THEN
    PERFORM public.bw_series_bulk(s.id, true);
  END IF;

  -- 263 (H1, H3): the band's own nights, not cancelled and not completed (a
  -- night played is never one of the "upcoming" ones). The count and the
  -- change run this same loop.
  FOR n IN SELECT e.id, e.start_time, e.end_time, e.fee, e.payment_status FROM events e
           WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today
             AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled', 'completed')
           ORDER BY e.event_date LOOP
    v_nights := v_nights + 1;
    v_all_ids := v_all_ids || n.id;
    v_own := false;
    v_follows := false;
    IF v_time THEN
      IF n.start_time IS NOT DISTINCT FROM s.start_time AND n.end_time IS NOT DISTINCT FROM s.end_time THEN
        IF n.start_time IS DISTINCT FROM v_start OR n.end_time IS DISTINCT FROM v_end THEN
          v_follows := true;
          v_time_ids := v_time_ids || n.id;
          v_bits := v_bits || ('T:' || n.id);
          IF p_apply THEN UPDATE events SET start_time = v_start, end_time = v_end WHERE id = n.id; END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_fee THEN
      IF coalesce(n.fee, 0) = coalesce(s.night_fee, 0) THEN
        IF coalesce(n.fee, 0) <> v_night_fee THEN
          -- 263 (H1): a night the venue paid keeps the fee it was paid.
          IF lower(coalesce(n.payment_status, '')) = 'paid' THEN
            v_own := true;
          ELSE
            v_follows := true;
            v_bits := v_bits || ('F:' || n.id);
            IF p_apply THEN UPDATE events SET fee = v_night_fee WHERE id = n.id; END IF;
          END IF;
        END IF;
      ELSE
        v_own := true;
      END IF;
    END IF;
    IF v_lineup AND v_new_ids <> v_old_ids THEN
      -- The night's lineup is still the series' one (same people)?
      IF (SELECT coalesce(array_agg(em.user_id ORDER BY em.user_id), '{}') FROM event_members em WHERE em.event_id = n.id) = v_old_ids THEN
        -- 263 (H1): someone leaving it already has a payout for this night:
        -- their row (and its receipt) stays, so the night keeps its lineup.
        IF EXISTS (SELECT 1 FROM unnest(v_old_ids) u WHERE NOT u = ANY (v_new_ids) AND public.bw_series_member_settled(n.id, u)) THEN
          v_own := true;
        ELSE
          v_follows := true;
          v_lineup_ids := v_lineup_ids || n.id;
          v_bits := v_bits || ('L:' || n.id);
          IF p_apply THEN
            DELETE FROM event_members em WHERE em.event_id = n.id AND NOT em.user_id = ANY (v_new_ids)
               AND NOT public.bw_series_member_settled(n.id, em.user_id);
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
        -- 263 (H1): a row with a payout is never edited (a new fee would drop its receipt).
        IF v_cnt > 0 AND NOT public.bw_series_member_settled(n.id, m.user_id) THEN
          v_follows := true;
          v_bits := v_bits || ('M:' || n.id || ':' || m.user_id);
          IF p_apply THEN
            UPDATE event_members SET fee = coalesce(m.new_fee, 0), role = m.role WHERE event_id = n.id AND user_id = m.user_id;
            -- 263 (rev 4): the fee notice counts the rows whose fee really changed.
            IF coalesce(m.new_fee, 0) <> coalesce(m.old_fee, 0) THEN v_fee_hits := v_fee_hits || m.user_id; END IF;
          END IF;
        ELSIF EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = n.id AND em.user_id = m.user_id) THEN
          v_own := true;
        END IF;
      END LOOP;
    END IF;
    IF v_follows THEN v_changed := v_changed + 1; v_changed_ids := v_changed_ids || n.id; END IF;
    IF v_own THEN v_kept := v_kept || n.id; END IF;
  END LOOP;

  IF p_apply THEN
    -- One summary per person (263, M3: bw_series_notify skips who left the band).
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
        v_cnt := coalesce(cardinality(array_positions(v_fee_hits, m.user_id)), 0);
        IF v_cnt > 0 THEN
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'fee_changed', 'fee.title', 'fee.body',
            jsonb_build_object('title', s.title, 'n', v_cnt, 'fee_amount', coalesce(m.fee, 0), 'currency', coalesce(s.currency, 'USD')),
            jsonb_build_object('kind', 'residency_fee', 'series_id', s.id, 'new_fee', m.fee), NULL);
        END IF;
      END LOOP;
      FOR m IN SELECT u AS user_id FROM unnest(v_old_ids) u WHERE NOT u = ANY (v_new_ids) AND u <> auth.uid() LOOP
        IF cardinality(v_lineup_ids) > 0 THEN
          -- 263 (rev 3): the nights they're off, and the upcoming ones they
          -- still play (kept with a payout), so none is missed.
          SELECT coalesce(array_agg(e.id), '{}') INTO v_still_ids
            FROM events e JOIN event_members em ON em.event_id = e.id AND em.user_id = m.user_id
           WHERE e.id = ANY (v_all_ids) AND lower(coalesce(em.status, '')) <> 'declined';
          -- rev 7: a night off and a night still played on one date: each named
          -- (time, venue), in a list instead of a range.
          v_still := public.bw_series_labels(v_still_ids, v_lineup_ids || v_still_ids);
          v_removed := public.bw_series_labels(v_lineup_ids, v_lineup_ids || v_still_ids);
          PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_update', 'off.title',
            CASE WHEN EXISTS (SELECT 1 FROM events r JOIN events k ON k.event_date = r.event_date
                               WHERE r.id = ANY (v_lineup_ids) AND k.id = ANY (v_still_ids)) THEN 'off.body_list_kept'
                 WHEN cardinality(v_still_ids) > 0 THEN 'off.body_range_kept' ELSE 'off.body_range' END,
            jsonb_build_object('title', s.title, 'n', cardinality(v_lineup_ids),
                               'from_date', (SELECT min(event_date) FROM events WHERE id = ANY (v_lineup_ids)),
                               'to_date', (SELECT max(event_date) FROM events WHERE id = ANY (v_lineup_ids)),
                               'date_list', to_jsonb(v_still), 'removed_list', to_jsonb(v_removed)),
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
  -- rev 9: what was asked for, as saved (a count for other amounts or other people gives another key).
  -- rev 10: "no lineup" (null) and "an empty lineup" ([]) are different plans.
  -- rev 11: as JSON, field by field (a role holding ':' or ',' can't pass for another entry).
  v_asked := jsonb_build_array(CASE WHEN v_time THEN jsonb_build_array(v_start, v_end) END,
                               CASE WHEN v_fee THEN to_jsonb(v_night_fee) END,
                               CASE WHEN v_lineup THEN coalesce((SELECT jsonb_agg(jsonb_build_array(l.user_id, l.role, l.fee) ORDER BY l.user_id)
                                                                   FROM public.bw_series_lineup(s.band_id, v_new) l), '[]'::jsonb) END)::text;
  RETURN jsonb_build_object('nights', v_nights, 'changed', v_changed, 'kept', cardinality(v_kept), 'kept_event_ids', to_jsonb(v_kept),
    -- 263 (rev 4): what the count showed, to confirm with (see plan_key above).
    'plan_key', md5(jsonb_build_array(v_today, to_jsonb(v_changed_ids), to_jsonb(v_kept), v_defaults, to_jsonb(v_bits), v_asked)::text));
END;
$f$;

-- ── H10: one answer body; the whole series, or one invite's nights ──────────
-- p_scope NULL: every upcoming night of the series (the gig page's "once for
-- every night"). Otherwise only the nights of p_scope: those of p_cant are
-- out, the others still waiting are in; nothing outside p_scope changes.
CREATE OR REPLACE FUNCTION public.bw_series_answer(p_series_id uuid, p_scope uuid[], p_cant uuid[], p_today date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_today date;
  v_all boolean := p_scope IS NULL;
  v_scope uuid[] := coalesce(p_scope, '{}');
  v_cant uuid[] := coalesce(p_cant, '{}');
  v_in int;
  v_out date[];
  v_total int;
  v_from date;
  v_to date;
  v_name text;
  a uuid;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_member(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_not_member' USING ERRCODE = '42501';
  END IF;
  -- 263 (rev 5): the band's today, whatever the phone's (a musician abroad is
  -- a day ahead: tonight's night is still to answer). p_today stays for the
  -- signature only.
  v_today := public.bw_series_band_today(s.band_id);
  PERFORM public.bw_series_bulk(s.id, true);
  UPDATE event_members em SET status = 'declined', responded_at = now(), decline_reason = coalesce(em.decline_reason, 'residency')
   FROM events e
   WHERE e.id = em.event_id AND e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND e.id = ANY (v_cant) AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  UPDATE event_members em SET status = 'confirmed', responded_at = now(), decline_reason = NULL
   FROM events e
   WHERE e.id = em.event_id AND e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND NOT e.id = ANY (v_cant) AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(em.status, '')) IN ('pending', 'invited', 'tentative', 'maybe')
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT count(*) FILTER (WHERE lower(em.status) = 'confirmed'),
         array_agg(e.event_date ORDER BY e.event_date) FILTER (WHERE lower(em.status) = 'declined'),
         count(*)
    INTO v_in, v_out, v_total
    FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  -- 263 (rev 2): no night left to answer (the invite's nights were cancelled
  -- or moved, or they're past): nothing was saved, so nothing is told.
  IF coalesce(v_total, 0) = 0 THEN
    RAISE EXCEPTION 'residency_invite_gone' USING ERRCODE = 'P0002';
  END IF;
  SELECT min(e.event_date), max(e.event_date) INTO v_from, v_to
    FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date >= v_today AND em.user_id = auth.uid()
     AND (v_all OR e.id = ANY (v_scope))
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT coalesce(nullif(btrim(full_name), ''), 'A member') INTO v_name FROM profiles WHERE id = auth.uid();
  FOREACH a IN ARRAY coalesce(public.bw_active_band_member_ids(s.band_id, true), '{}') LOOP
    CONTINUE WHEN a = auth.uid();
    -- 263 (rev 2): "in for every night" only for the whole series; an
    -- invite's answer names that invite's nights.
    PERFORM public.bw_series_notify(a, s.band_id, 'event_update', 'answer.title',
      CASE WHEN coalesce(cardinality(v_out), 0) > 0 THEN 'answer.some' WHEN v_all THEN 'answer.all' ELSE 'answer.invite_all' END,
      jsonb_build_object('name', coalesce(v_name, 'A member'), 'title', s.title, 'in', v_in, 'n', v_total,
                         'date_list', to_jsonb(coalesce(v_out, '{}')), 'from_date', v_from, 'to_date', v_to),
      jsonb_build_object('kind', 'residency_answer', 'series_id', s.id, 'member_id', auth.uid()), NULL);
  END LOOP;
  PERFORM public.bw_series_bulk(s.id, false);
  RETURN jsonb_build_object('nights', v_total, 'in', v_in, 'out', coalesce(cardinality(v_out), 0));
END;
$f$;

-- The gig page: once for every upcoming night (as 250).
CREATE OR REPLACE FUNCTION public.bw_answer_gig_series(p_series_id uuid, p_cant uuid[], p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  -- 263: the whole series; an invite's own nights go through bw_answer_gig_series_invite.
  RETURN public.bw_series_answer(p_series_id, NULL, p_cant, p_today);
END;
$f$;

-- The inbox: the nights of one invite (its data.event_ids), nothing else.
CREATE OR REPLACE FUNCTION public.bw_answer_gig_series_invite(p_series_id uuid, p_event_ids uuid[], p_cant uuid[], p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF p_event_ids IS NULL OR cardinality(p_event_ids) = 0 THEN
    RAISE EXCEPTION 'residency_invite' USING ERRCODE = '22023';
  END IF;
  RETURN public.bw_series_answer(p_series_id, p_event_ids, p_cant, p_today);
END;
$f$;

-- ── H2: end early keeps every night up to the band's today, and settled ones ─
-- The preview: what end early would do now, for the sheet's count. Admins only.
CREATE OR REPLACE FUNCTION public.bw_end_gig_series_preview(p_series_id uuid, p_last_night date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_cut date;
  v_cancel int;
  v_kept text[];
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  IF p_last_night IS NULL THEN
    RAISE EXCEPTION 'residency_until' USING ERRCODE = '22023';
  END IF;
  v_cut := greatest(p_last_night, public.bw_series_band_today(s.band_id));
  SELECT count(*) FILTER (WHERE p.cancel) INTO v_cancel FROM public.bw_series_end_plan(s.id, s.band_id, v_cut) p;
  v_kept := public.bw_series_end_kept(s.id, s.band_id, v_cut);
  -- The plan's key goes back with the confirmation: end early does exactly this, or nothing.
  RETURN jsonb_build_object('cancelled', v_cancel, 'kept_dates', to_jsonb(v_kept),
                            'plan_key', public.bw_series_end_plan_key(s.id, s.band_id, v_cut));
END;
$f$;

-- 263 (rev 3, 4): end early takes the plan the admin confirmed (the
-- preview's plan_key: each night after the cut, its date and whether it's
-- cancelled) and does it only if the plan is still the same; otherwise
-- nothing changes and the sheet asks again. The two-argument version is
-- dropped (no client calls it: residencies are in no store build, and the
-- web build calls this one).
DROP FUNCTION IF EXISTS public.bw_end_gig_series(uuid, date);
DROP FUNCTION IF EXISTS public.bw_end_gig_series(uuid, date, uuid[]);
CREATE OR REPLACE FUNCTION public.bw_end_gig_series(p_series_id uuid, p_last_night date, p_plan_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_ids uuid[];
  v_kept text[];
  v_cut date;
  v_when date;
  v_last date;
  m record;
BEGIN
  -- 263 (rev 2): one change at a time on a series.
  SELECT * INTO s FROM gig_series WHERE id = p_series_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  IF p_last_night IS NULL THEN
    RAISE EXCEPTION 'residency_until' USING ERRCODE = '22023';
  END IF;
  -- 263 (H2): never a night on or before the band's today, whatever is sent.
  v_cut := greatest(p_last_night, public.bw_series_band_today(s.band_id));
  -- 263 (rev 2): the nights and their lineup rows are locked (by id)
  -- before deciding which are settled: a payment written now is seen, or waits.
  -- rev 12: every night of the series, whatever its date or status (a night
  -- moved across the cut meanwhile can't slip out of the plan and back).
  PERFORM 1 FROM events e
   WHERE e.series_id = s.id
   ORDER BY e.id FOR UPDATE;
  PERFORM 1 FROM event_members em JOIN events e ON e.id = em.event_id
   WHERE e.series_id = s.id
   ORDER BY em.event_id, em.user_id FOR UPDATE OF em;
  PERFORM 1 FROM payout_notes pn JOIN events e ON e.id = pn.event_id
   WHERE e.series_id = s.id
   ORDER BY pn.event_id, pn.user_id FOR UPDATE OF pn;
  -- The band's own nights after it, not played, not paid, no payout (H1, H3):
  -- the same plan as the preview.
  SELECT coalesce(array_agg(p.event_id ORDER BY p.event_date) FILTER (WHERE p.cancel), '{}')
    INTO v_ids
    FROM public.bw_series_end_plan(s.id, s.band_id, v_cut) p;
  v_kept := public.bw_series_end_kept(s.id, s.band_id, v_cut);
  -- 263 (rev 3, 4): only what the admin confirmed (a payment undone or made,
  -- a night moved meanwhile changes the plan: nothing is cancelled, the sheet
  -- asks again).
  IF p_plan_key IS DISTINCT FROM public.bw_series_end_plan_key(s.id, s.band_id, v_cut) THEN
    RAISE EXCEPTION 'residency_plan_changed' USING ERRCODE = '40001';
  END IF;
  -- The last night kept up to the cut (the notice's), and the latest night
  -- still on after this (the series' end, a night moved later included).
  SELECT coalesce(max(e.event_date), p_last_night) INTO v_when FROM events e
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND e.event_date <= v_cut
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  SELECT coalesce(max(e.event_date), v_when) INTO v_last FROM events e
   WHERE e.series_id = s.id AND e.band_id = s.band_id AND NOT e.id = ANY (v_ids)
     AND lower(coalesce(e.status, '')) NOT IN ('cancelled', 'canceled');
  PERFORM public.bw_series_bulk(s.id, true);
  FOR m IN SELECT DISTINCT em.user_id FROM event_members em
           WHERE em.event_id = ANY (v_ids) AND em.user_id <> auth.uid() AND lower(coalesce(em.status, '')) <> 'declined' LOOP
    PERFORM public.bw_series_notify(m.user_id, s.band_id, 'event_cancelled', 'end.title',
      CASE WHEN cardinality(v_kept) > 0 THEN 'end.body_kept' ELSE 'end.body' END,
      jsonb_build_object('title', s.title, 'when_date', v_when, 'n', cardinality(v_ids), 'date_list', to_jsonb(v_kept)),
      jsonb_build_object('kind', 'residency_end', 'series_id', s.id), NULL);
  END LOOP;
  UPDATE events SET status = 'cancelled' WHERE id = ANY (v_ids);
  UPDATE gig_series SET status = 'ended', ended_at = now(), end_date = v_last, updated_at = now()
   WHERE id = s.id;
  PERFORM public.bw_series_bulk(s.id, false);
  RETURN jsonb_build_object('cancelled', cardinality(v_ids), 'kept_dates', to_jsonb(v_kept));
END;
$f$;

-- ── H3: extend reads only the band's nights (260's body, one line) ─────────
-- 263 (rev 8): where an extension starts: after the series' last night
-- (cancelled ones included, the band's own only), never before the band's today.
CREATE OR REPLACE FUNCTION public.bw_series_extend_start(p_series uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT greatest(greatest(s.end_date, (SELECT max(event_date) FROM events WHERE series_id = s.id AND band_id = s.band_id), s.start_date) + 1,
                  public.bw_series_band_today(s.band_id))
    FROM gig_series s WHERE s.id = p_series;
$f$;

CREATE OR REPLACE FUNCTION public.bw_extend_gig_series(p_series_id uuid, p_until date, p_count int, p_request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
  v_from date;
  v_dates date[];
  v_ids uuid[];
  v_done jsonb;
  v_first text;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- 260: a request already done (a retry after a lost answer) returns what it added, and adds nothing.
  v_done := public.bw_gig_series_request_done(p_request_id);
  IF v_done IS NOT NULL THEN
    IF (v_done ? 'first') OR (v_done ->> 'series_id') IS DISTINCT FROM s.id::text THEN
      RAISE EXCEPTION 'residency_request' USING ERRCODE = '22023';
    END IF;
    RETURN v_done;
  END IF;
  -- After the series' last night, cancelled ones included (no second row on a date).
  -- 263 (H3): the band's own nights only.
  -- 263 (rev 5): from the band's today (as the page's preview), not the database's date.
  -- rev 8: one rule for the extension and its check (bw_extend_gig_series_from).
  v_from := public.bw_series_extend_start(s.id);
  v_dates := public.bw_gig_series_dates(s.weekdays, v_from, p_until, p_count);
  -- rev 9: the first night the admin confirmed (bw_extend_gig_series_from sets
  -- it for this transaction), checked on these very dates, after the retry
  -- above: a night moved since the sheet's preview can't shift what is added.
  IF nullif(current_setting('bw.extend_first', true), '') IS NOT NULL THEN
    v_first := current_setting('bw.extend_first', true);
    PERFORM set_config('bw.extend_first', '', true);
    IF v_first IS DISTINCT FROM v_dates[1]::text THEN
      RAISE EXCEPTION 'residency_plan_changed' USING ERRCODE = '40001';
    END IF;
  END IF;
  v_ids := public.bw_series_add_nights(s.id, v_dates);
  UPDATE gig_series SET end_date = v_dates[cardinality(v_dates)], status = 'active', ended_at = NULL, updated_at = now() WHERE id = s.id;
  PERFORM public.bw_series_invite(s.id, v_ids, true);
  v_done := jsonb_build_object('series_id', s.id, 'event_ids', to_jsonb(v_ids), 'nights', cardinality(v_ids), 'last', v_dates[cardinality(v_dates)]);
  IF p_request_id IS NOT NULL THEN
    INSERT INTO gig_series_requests (request_id, user_id, result) VALUES (p_request_id, auth.uid(), v_done);
  END IF;
  RETURN v_done;
END;
$f$;

-- 263 (rev 8): the extension the sheet showed, or nothing: its first night
-- (p_first) must be the server's (the band's today may have moved on since the
-- preview). A request already done returns what it added, as 260's retry does.
CREATE OR REPLACE FUNCTION public.bw_extend_gig_series_from(p_series_id uuid, p_first date, p_until date, p_count int, p_request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE
  s gig_series%ROWTYPE;
BEGIN
  SELECT * INTO s FROM gig_series WHERE id = p_series_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.bw_is_band_admin(s.band_id, auth.uid()) THEN
    RAISE EXCEPTION 'residency_admins_only' USING ERRCODE = '42501';
  END IF;
  -- rev 9: checked by the extension itself on the dates it adds (after its
  -- retry check); a missing first night is never "any".
  IF p_first IS NULL THEN
    RAISE EXCEPTION 'residency_plan_changed' USING ERRCODE = '40001';
  END IF;
  PERFORM set_config('bw.extend_first', p_first::text, true);
  RETURN public.bw_extend_gig_series(p_series_id, p_until, p_count, p_request_id);
END;
$f$;

-- ── H3: a night's series is its band's ──────────────────────────────────────
-- SECURITY INVOKER on purpose: current_user is the API role on a client
-- write, and the functions' owner inside the residency RPCs.
CREATE OR REPLACE FUNCTION public.bw_trg_event_series_band()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN
  IF NEW.series_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.series_id IS NOT DISTINCT FROM OLD.series_id AND NEW.band_id IS NOT DISTINCT FROM OLD.band_id THEN
    RETURN NEW;
  END IF;
  -- Only the residency functions name a night's series.
  IF current_user IN ('anon', 'authenticated') AND (TG_OP = 'INSERT' OR NEW.series_id IS DISTINCT FROM OLD.series_id) THEN
    RAISE EXCEPTION 'residency_series_band' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM gig_series g WHERE g.id = NEW.series_id AND g.band_id = NEW.band_id) THEN
    RAISE EXCEPTION 'residency_series_band' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS bw_event_series_band ON public.events;
CREATE TRIGGER bw_event_series_band BEFORE INSERT OR UPDATE OF series_id, band_id ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_event_series_band();

-- ── H9: a currency left out is filled, one named is kept ────────────────────
-- Without a default a currency the app leaves out arrives as NULL and can be
-- told apart from EUR named on purpose (a residency created in EUR, a quote
-- in EUR). Only a missing one is filled: the band's, else EUR (the old
-- default), so an insert still never stores NULL.
CREATE OR REPLACE FUNCTION public.bw_trg_event_band_currency()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cur text;
BEGIN
  -- 263 (H9): a code the app named is never changed.
  IF nullif(btrim(coalesce(NEW.currency::text, '')), '') IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.band_id IS NOT NULL THEN
    SELECT upper(btrim(b.pricing_currency)) INTO v_cur FROM public.bands b WHERE b.id = NEW.band_id;
  END IF;
  NEW.currency := CASE WHEN v_cur ~ '^[A-Z]{3}$' THEN v_cur ELSE 'EUR' END;
  RETURN NEW;
END;
$$;
ALTER TABLE public.events ALTER COLUMN currency DROP DEFAULT;

-- ── Grants ──────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.bw_series_band_today(uuid), public.bw_series_member_settled(uuid, uuid),
  public.bw_series_night_settled(uuid), public.bw_series_end_plan(uuid, uuid, date), public.bw_series_end_plan_key(uuid, uuid, date), public.bw_series_end_kept(uuid, uuid, date),
  public.bw_series_labels(uuid[], uuid[]), public.bw_series_cents(text), public.bw_series_defaults_text(uuid),
  public.bw_series_extend_start(uuid),
  public.bw_series_text_263(text, text, jsonb),
  public.bw_series_answer(uuid, uuid[], uuid[], date), public.bw_trg_event_series_band(),
  public.bw_trg_event_band_currency()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_answer_gig_series_invite(uuid, uuid[], uuid[], date),
  public.bw_end_gig_series_preview(uuid, date), public.bw_end_gig_series(uuid, date, text),
  public.bw_gig_series_defaults(uuid), public.bw_extend_gig_series_from(uuid, date, date, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_answer_gig_series_invite(uuid, uuid[], uuid[], date),
  public.bw_end_gig_series_preview(uuid, date), public.bw_end_gig_series(uuid, date, text),
  public.bw_gig_series_defaults(uuid), public.bw_extend_gig_series_from(uuid, date, date, integer, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
