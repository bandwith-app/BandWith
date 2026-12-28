-- Is 351 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/351_notices_that_reach.sql
SELECT 'its functions can''t be called by an app' AS what,
       (SELECT count(*) = 5 AND NOT bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_351_lines', 'bw_confirmed_push_wanted', 'bw_notice_clock', 'bw_mail_lang', 'bw_member_note_words')) AS ok
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT split_part(l.fn, '(', 1), ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_351_lines() l
UNION ALL
SELECT '"Gig confirmed" is pushed at the end of the save',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.notifications'::regclass AND tg.tgname = 'bw_notifications_confirmed_push' AND tg.tgenabled <> 'D' AND tg.tgdeferrable AND tg.tginitdeferred);
