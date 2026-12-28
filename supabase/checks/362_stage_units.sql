-- Is 362 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/362_stage_units.sql
SELECT 'the venue''s two pages ask the one rule' AS what,
       (SELECT count(*) = 2 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_362_lines() l) AS ok
UNION ALL
SELECT 'signed-in users ask for their bands, nobody signed out does',
       has_function_privilege('authenticated', 'public.bw_my_stage_units()', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.bw_my_stage_units()', 'EXECUTE')
UNION ALL
SELECT 'no app can call the rule or its lines',
       (SELECT count(*) = 2 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_stage_units_of', 'bw_362_lines'));
