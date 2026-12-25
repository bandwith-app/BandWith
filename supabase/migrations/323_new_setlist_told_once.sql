-- 323 (Dec 25, two phones): two notices that said the wrong thing.
--
-- 1. A gig made with its setlist: the songs are saved first, so the band read "Setlist updated.
--    Prova Offline setlist changed. Check the running order" two seconds before "New Gig", about a
--    setlist nobody had seen. Now a setlist made in the last ten minutes that no event uses yet says
--    nothing: the gig's own notice brings it. In a gig, or older: told as before (046, 107).
-- 2. "Possible gig – keep the date free" gave its hours as "22:00–01:00" to everyone. In English
--    they are the app's own "10 PM–1 AM"; the other languages keep the 24-hour clock.
--
-- Two function bodies only: no table, data or grant. 046 → 323, 178 → 323. Undo: run
-- 046's bw_notify_setlist and 178's bw_date_hold_details again.
-- Test: supabase/tests/new_setlist_told_once.pglite.mjs

BEGIN;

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

COMMIT;
