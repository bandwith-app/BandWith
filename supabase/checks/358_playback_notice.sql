-- Is 358 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/358_playback_notice.sql
SELECT 'the notice says playback, and no Live in its body, in the six languages; none for a gig called off, played or a draft' AS what,
       (SELECT count(*) = 13 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_358_lines() l) AS ok
UNION ALL
SELECT 'the old words are gone and the night it says is still there',
       strpos(pg_get_functiondef('public.bw_trg_stage_manager_notify()'::regprocedure), 'stage manager di ') = 0
       AND strpos(pg_get_functiondef('public.bw_trg_stage_manager_notify()'::regprocedure), 'Live ') = 0
       AND strpos(pg_get_functiondef('public.bw_trg_stage_manager_notify()'::regprocedure), 'public.bw_event_notice_day(') > 0
UNION ALL
SELECT 'no app can call its two functions',
       (SELECT count(*) = 2 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_trg_stage_manager_notify', 'bw_358_lines'));
