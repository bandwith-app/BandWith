-- 323 (Dec 25, two phones): notices that said the wrong thing.
--
-- 1. A gig made with its setlist: the songs are saved first, so the band read "Setlist updated.
--    Prova Offline setlist changed. Check the running order" two seconds before "New Gig", about a
--    setlist nobody had seen. Now a setlist made in the last ten minutes that no event uses yet says
--    nothing: the gig's own notice brings it. In a gig, or older: told as before (046, 107).
-- 2. A gig cancelled, changed or back on said "Sun 13 Dec · 21:00" in English too, and "Possible gig – keep the date free" gave its hours as "22:00–01:00" to everyone. In English
--    they are the app's own "10 PM–1 AM"; the other languages keep the 24-hour clock.
-- 3. A gig invite read "… alle 20:00. @ Blue Note | Il tuo compenso: €250 Conferma la tua
--    disponibilità.": now each thing is a sentence, "… alle 20:00. Blue Note. Il tuo compenso: €250.
--    Conferma …", as the app writes it in English from this release.
--
-- 4. The day in English was "Sat 26 Dec" in the server's notices and "Sat, Dec 26" in the app's:
--    now "Sat, Dec 26" everywhere (bw_i18n_short_date and the six functions that wrote it themselves).
-- 5. Someone who joins from an invite is in the band before typing their name, so the band read
--    "nora@mail.com joined The Late Trains". Now the name the admin typed on the invite is used, and
--    when they type theirs, that notice gets it.
--
-- Function bodies and one trigger on profiles (5): no table or grant. 046 → 323, 178 → 323 (soft); 090 → 323 and
-- 288 → 323 and 290 → 323 (hard: it changes their texts and raises without them).
-- Undo: run again, each function alone (its latest definition before this one):
--   046 bw_notify_setlist            178 bw_date_hold_details        090 bw_app_text
--   288 bw_trg_app_notification_text 290 bw_trg_event_changed        088 bw_i18n_short_date
--   180 bw_trg_band_member_changed   116 bw_trg_member_fee_changed   292 bw_deputy_request_reply
--   086 bw_deputy_notify             195 bw_trg_events_skip_notice   164 bw_plan_ending_text
-- then DROP TRIGGER bw_joined_name ON public.profiles; DROP FUNCTION public.bw_trg_joined_name();
-- Test: supabase/tests/new_setlist_told_once.pglite.mjs

BEGIN;
-- A busy table makes this fail and be run again, never queue the app behind it.
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.bw_notify_setlist(p_setlist_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s record;
BEGIN
  SELECT id, band_id, name, created_at INTO s FROM public.setlists WHERE id = p_setlist_id;
  IF s.id IS NULL OR s.band_id IS NULL THEN RETURN; END IF;
  -- 323: just made and in no event yet: nothing changed for anyone.
  IF s.created_at > now() - interval '10 minutes'
     AND NOT EXISTS (SELECT 1 FROM public.events e WHERE e.setlist_id = s.id) THEN
    RETURN;
  END IF;
  PERFORM public.bw_notify(public.bw_active_band_member_ids(s.band_id), s.band_id, 'setlist_updated',
    'Setlist updated', s.name || ' changed. Check the running order before the next gig.',
    jsonb_build_object('setlist_id', s.id, 'setlist_name', s.name, 'tag', 'setlist-' || s.id),
    s.id, 'setlist', interval '10 minutes');
END;
$$;
REVOKE ALL ON FUNCTION public.bw_notify_setlist(uuid) FROM PUBLIC, anon, authenticated;

-- "Sat 5 Dec · 8 PM–11 PM · Blue Note, New York" / "sab 5 dic · 20:00–23:00 · …" (only the hold's fields).
CREATE OR REPLACE FUNCTION public.bw_date_hold_details(
  p_date date, p_start time, p_end time, p_venue text, p_city text, p_lang text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT concat_ws(' · ',
    public.bw_i18n_short_date(p_date, p_lang),
    CASE WHEN p_start IS NOT NULL THEN
      CASE WHEN coalesce(nullif(p_lang, ''), 'en') = 'en'
        THEN replace(to_char(p_start, 'FMHH12:MI AM'), ':00 ', ' ') || coalesce('–' || replace(to_char(p_end, 'FMHH12:MI AM'), ':00 ', ' '), '')
        ELSE to_char(p_start, 'HH24:MI') || coalesce('–' || to_char(p_end, 'HH24:MI'), '') END END,
    nullif(concat_ws(', ',
      nullif(nullif(btrim(coalesce(p_venue, '')), ''), 'TBD'),
      nullif(btrim(coalesce(p_city, '')), '')), ''));
$$;
REVOKE ALL ON FUNCTION public.bw_date_hold_details(date, time, time, text, text, text) FROM PUBLIC, anon, authenticated;

-- The invite's sentences: only these words change in 090's texts and 288's body (run twice: nothing to do).
DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.bw_app_text(text, text, jsonb)'::regprocedure);
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('" | Compenso: da definire"', '" Compenso: da definire."'), ('" | Caché: por definir"', '" Caché: por definir."'),
    ('" | Cachet : à définir"', '" Cachet : à définir."'), ('" | Gage: noch offen"', '" Gage: noch offen."'), ('" | Cachê: a combinar"', '" Cachê: a combinar."'),
    ('" | Il tuo compenso: {fee}"', '" Il tuo compenso: {fee}."'), ('" | Tu caché: {fee}"', '" Tu caché: {fee}."'),
    ('" | Ton cachet : {fee}"', '" Ton cachet : {fee}."'), ('" | Deine Gage: {fee}"', '" Deine Gage: {fee}."'), ('" | Seu cachê: {fee}"', '" Seu cachê: {fee}."')
  ) v(old, new) LOOP
    IF strpos(v_def, r.old) = 0 AND strpos(v_def, r.new) = 0 THEN RAISE EXCEPTION '323: % is not in bw_app_text', r.old; END IF;
    v_def := replace(v_def, r.old, r.new);
  END LOOP;
  EXECUTE v_def;

  v_def := pg_get_functiondef('public.bw_trg_app_notification_text()'::regprocedure);
  IF strpos(v_def, $old$coalesce(' @ ' || nullif(d ->> 'venue', ''), '')$old$) = 0
     AND strpos(v_def, $new$coalesce(' ' || nullif(rtrim(d ->> 'venue', ' .'), '') || '.', '')$new$) = 0 THEN
    RAISE EXCEPTION '323: the invite''s place is not where 288 left it';
  END IF;
  EXECUTE replace(v_def, $old$coalesce(' @ ' || nullif(d ->> 'venue', ''), '')$old$, $new$coalesce(' ' || nullif(rtrim(d ->> 'venue', ' .'), '') || '.', '')$new$);

  -- The English text of a cancelled, changed or back-on gig (089 writes the other languages from the data).
  v_def := pg_get_functiondef('public.bw_trg_event_changed()'::regprocedure);
  IF strpos(v_def, $old$' · ' || to_char(coalesce(ev.start_time, ev."time"), 'HH24:MI')$old$) = 0
     AND strpos(v_def, $new$replace(to_char(coalesce(ev.start_time, ev."time"), 'FMHH12:MI AM'), ':00 ', ' ')$new$) = 0 THEN
    RAISE EXCEPTION '323: the time in bw_trg_event_changed is not where 290 left it';
  END IF;
  EXECUTE replace(v_def, $old$' · ' || to_char(coalesce(ev.start_time, ev."time"), 'HH24:MI')$old$,
    $new$' · ' || replace(to_char(coalesce(ev.start_time, ev."time"), 'FMHH12:MI AM'), ':00 ', ' ')$new$);

  -- 4. The six that write the day themselves (English is their base text; the others come from the data).
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
             AND p.proname IN ('bw_trg_member_fee_changed', 'bw_deputy_request_reply', 'bw_deputy_notify', 'bw_trg_event_changed', 'bw_trg_events_skip_notice', 'bw_plan_ending_text')
  LOOP
    v_def := pg_get_functiondef(r.oid);
    IF v_def !~ 'Dy DD Mon|Dy, Mon FMDD|FMDD Mon YYYY|Mon FMDD, YYYY' THEN RAISE EXCEPTION '323: no day in %', r.proname; END IF;
    v_def := replace(replace(v_def, 'Dy DD Mon', 'Dy, Mon FMDD'), 'FMDD Mon YYYY', 'Mon FMDD, YYYY');
    IF r.proname = 'bw_trg_events_skip_notice' THEN
      v_def := replace(replace(v_def, $o$to_char(NEW.start_time, 'HH24:MI')$o$, $n$replace(to_char(NEW.start_time, 'FMHH12:MI AM'), ':00 ', ' ')$n$),
        $o$to_char(v_new_ev.start_time, 'HH24:MI')$o$, $n$replace(to_char(v_new_ev.start_time, 'FMHH12:MI AM'), ':00 ', ' ')$n$);
    END IF;
    EXECUTE v_def;
  END LOOP;
  v_def := pg_get_functiondef('public.bw_i18n_short_date(date, text)'::regprocedure);
  IF strpos(v_def, '323:') = 0 THEN
    IF strpos(v_def, E'    ELSE\n      (CASE p_lang') = 0 THEN RAISE EXCEPTION '323: bw_i18n_short_date is not as 088 left it'; END IF;
    EXECUTE replace(v_def, E'    ELSE\n      (CASE p_lang',
      E'    WHEN coalesce(p_lang, ''en'') NOT IN (''it'', ''es'', ''fr'', ''de'', ''pt'') THEN to_char(p_date, ''Dy, Mon FMDD'') -- 323: as the app writes it\n    ELSE\n      (CASE p_lang');
  END IF;

  -- 5. The name on the invite, for someone with none yet.
  v_def := pg_get_functiondef('public.bw_trg_band_member_changed()'::regprocedure);
  IF strpos(v_def, 'invitee_name') = 0 THEN
    IF strpos(v_def, $o$v_name := coalesce(public.bw_display_name(r.user_id), 'A member');$o$) = 0 THEN RAISE EXCEPTION '323: bw_trg_band_member_changed is not as 180 left it'; END IF;
    EXECUTE replace(v_def, $o$v_name := coalesce(public.bw_display_name(r.user_id), 'A member');$o$,
      $n$v_name := coalesce(CASE WHEN v_joined THEN (
      SELECT nullif(btrim(bi.invitee_name), '') FROM public.band_invitations bi JOIN public.profiles p ON lower(p.email) = lower(bi.email)
       WHERE p.id = r.user_id AND bi.band_id = r.band_id AND nullif(btrim(p.full_name), '') IS NULL
       ORDER BY bi.created_at DESC LIMIT 1) END, public.bw_display_name(r.user_id), 'A member');$n$);
  END IF;
END
$do$;

-- 5. Their own name, typed a moment after joining, in the notice that had none.
CREATE OR REPLACE FUNCTION public.bw_trg_joined_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- The notice has their email, or "A member" (a hidden Apple address), in the reader's language.
  UPDATE public.notifications n
     SET title = left(replace(n.title, was.name, btrim(NEW.full_name)), 255),
         body = replace(n.body, was.name, btrim(NEW.full_name)),
         data = n.data || jsonb_build_object('member_name', btrim(NEW.full_name))
    FROM (SELECT r.id, CASE WHEN r.data ->> 'member_name' = 'A member'
                   AND lower(left(btrim(p.preferred_language), 2)) IN ('it', 'es', 'fr', 'de', 'pt')
                 THEN public.bw_server_text('a_member', lower(left(btrim(p.preferred_language), 2)))
                 ELSE r.data ->> 'member_name' END AS name
            FROM public.notifications r LEFT JOIN public.profiles p ON p.id = r.user_id
           WHERE r.type = 'member_joined' AND r.created_at > now() - interval '1 day'
             AND r.user_id IN (SELECT o.user_id FROM public.band_members me JOIN public.band_members o ON o.band_id = me.band_id WHERE me.user_id = NEW.id)
             AND r.data ->> 'member_user_id' = NEW.id::text
             AND (lower(r.data ->> 'member_name') = lower(NEW.email) OR r.data ->> 'member_name' = 'A member')) was
   WHERE n.id = was.id;
  RETURN NULL;
EXCEPTION WHEN others THEN  -- a name is always saved
  RAISE WARNING 'bw_trg_joined_name: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_joined_name() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bw_joined_name ON public.profiles;
CREATE TRIGGER bw_joined_name AFTER UPDATE OF full_name ON public.profiles FOR EACH ROW
  WHEN (nullif(btrim(OLD.full_name), '') IS NULL AND nullif(btrim(NEW.full_name), '') IS NOT NULL)
  EXECUTE FUNCTION public.bw_trg_joined_name();

COMMIT;
