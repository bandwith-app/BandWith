-- Is 339 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/339_repeat_nights.sql
SELECT 'its functions can''t be called by an app' AS what,
       (SELECT count(*) = 5 AND NOT bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_339_lines', 'bw_event_night_from', 'bw_event_nights', 'bw_live_pack_night_passed', 'bw_live_pack_downloaded')) AS ok
UNION ALL
SELECT 'who downloaded is remembered on their invitation',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = to_regclass('public.live_pack_status') AND tg.tgname = 'bw_live_pack_status_told' AND tg.tgenabled <> 'D')
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT split_part(l.fn, '(', 1), ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_339_lines() l
UNION ALL
SELECT 'every Tuesday from October 6, one taken out, up to November 3: four nights',
       public.bw_event_nights('2026-10-06', true, '{"freq": "weekly", "until": "2026-11-03", "skip_dates": ["2026-10-20"]}', '2026-01-01', '2026-12-31')
         = ARRAY['2026-10-06', '2026-10-13', '2026-10-27', '2026-11-03']::date[]
UNION ALL
SELECT 'every repeating event with a setlist and a night in the next 7 days is in the window',
       NOT EXISTS (SELECT 1 FROM public.events e
                    WHERE e.is_recurring AND e.band_id IS NOT NULL AND lower(coalesce(e.status::text, '')) = 'confirmed' AND e.event_type::text = 'rehearsal'
                      AND EXISTS (SELECT 1 FROM public.setlist_songs ss WHERE ss.setlist_id = e.setlist_id)
                      AND public.bw_event_night_from(coalesce(e.event_date, e.date), true, e.recurrence_rule, current_date + 1) <= current_date + 6
                      AND NOT EXISTS (SELECT 1 FROM public.bw_live_pack_window_events(e.id)));
