-- Is 369 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/369_notice_kind_and_playback_confirmed.sql
SELECT 'a club or pub gig is told as a gig' AS what,
       strpos(pg_get_functiondef('public.bw_trg_app_notification_text()'::regprocedure), 'IF v_type IN (''club'', ''pub'') THEN v_type := ''gig''; END IF;') > 0 AS ok
UNION ALL
SELECT 'who runs playback is told when a draft is confirmed',
       strpos(pg_get_functiondef('public.bw_trg_stage_manager_notify()'::regprocedure), '<> ''draft'') THEN RETURN NEW; END IF; -- 369') > 0
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_stage_manager_notify_confirmed' AND tgrelid = 'public.events'::regclass)
UNION ALL
SELECT 'no app can call its lines',
       NOT has_function_privilege('authenticated', 'public.bw_369_lines()', 'EXECUTE')
       AND NOT has_function_privilege('anon', 'public.bw_369_lines()', 'EXECUTE');
