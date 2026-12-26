-- Is 341 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/341_notice_next_night.sql
SELECT 'its functions can''t be called by an app' AS what,
       (SELECT count(*) = 3 AND NOT bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_341_lines', 'bw_event_notice_day', 'bw_trg_app_notice_next_night')) AS ok
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT split_part(l.fn, '(', 1), ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_341_lines() l
UNION ALL
SELECT 'what an app writes is looked at before it is put in another language',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.notifications'::regclass AND tg.tgname = 'bw_notifications_0_next_night' AND tg.tgenabled <> 'D')
       AND NOT EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.notifications'::regclass AND tg.tgname LIKE 'bw_notifications_app_text%' AND tg.tgname < 'bw_notifications_0_next_night')
UNION ALL
SELECT 'every Tuesday from October 6, ended on November 3, that night taken out: October 27',
       public.bw_event_notice_day('2026-10-06', true, '{"freq": "weekly", "until": "2026-11-03", "skip_dates": ["2026-11-03"]}', NULL) = '2026-10-27'
UNION ALL
SELECT 'a series with a night to come never says one gone by',
       NOT EXISTS (SELECT 1 FROM public.events e
                    WHERE e.is_recurring AND e.band_id IS NOT NULL
                      AND public.bw_calendar_next_occurrence(e.recurrence_rule, coalesce(e.event_date, e.date), public.bw_sub_email_today(e.band_id)) IS NOT NULL
                      AND public.bw_event_notice_day(coalesce(e.event_date, e.date), true, e.recurrence_rule, e.band_id) < public.bw_sub_email_today(e.band_id))
UNION ALL
SELECT 'what doesn''t repeat says its own date',
       NOT EXISTS (SELECT 1 FROM public.events e
                    WHERE NOT coalesce(e.is_recurring, false)
                      AND public.bw_event_notice_day(coalesce(e.event_date, e.date), e.is_recurring, e.recurrence_rule, e.band_id) IS DISTINCT FROM coalesce(e.event_date, e.date));
