-- Is 354 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/354_calendar_answer_needed.sql
SELECT 'the calendar says when an answer is needed: ' || l.fn AS what,
       strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0 AS ok
  FROM public.bw_354_lines() l
UNION ALL
SELECT 'the feed is read with its link, the single event only by the server, the list of lines by nobody',
       coalesce(has_function_privilege('anon', to_regprocedure('public.bw_member_calendar_feed(text)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_member_calendar_event(uuid, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('authenticated', to_regprocedure('public.bw_member_calendar_event(uuid, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('authenticated', to_regprocedure('public.bw_354_lines()'), 'EXECUTE'), false);
