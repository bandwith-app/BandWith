-- Is 356 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/356_past_night_alone.sql
SELECT 'a past night can leave its series on its own day, with what was of it, and nobody is told; a cost is no news for a sub' AS what,
       (SELECT count(*) = 8 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_356_lines() l) AS ok
UNION ALL
SELECT 'no app can call its three functions',
       (SELECT count(*) = 3 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_night_lineup', 'bw_night_goes', 'bw_356_lines'))
UNION ALL
SELECT 'admins still move a date',
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_move_rehearsal_date(uuid, date, date, jsonb, uuid, text)'), 'EXECUTE'), false);
