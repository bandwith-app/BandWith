-- Is 357 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/357_moved_from.sql
SELECT 'a night on its own is written with the date it took the place of, the date put back empties it, and it follows the series to another weekday' AS what,
       (SELECT count(*) = 4 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_357_lines() l) AS ok
UNION ALL
SELECT 'members read it, nobody signed out does',
       coalesce(has_column_privilege('authenticated', 'public.events', 'moved_from', 'SELECT')
                AND NOT has_column_privilege('anon', 'public.events', 'moved_from', 'SELECT'), false)
UNION ALL
SELECT 'an app''s own write leaves it as it is',
       EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.events'::regclass AND t.tgname = 'bw_event_moved_from_kept' AND t.tgenabled = 'O'
                 AND pg_get_triggerdef(t.oid) LIKE '%BEFORE INSERT OR UPDATE OF moved_from%')
UNION ALL
SELECT 'no app can call its two functions',
       (SELECT count(*) = 2 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_trg_event_moved_from_kept', 'bw_357_lines'));
