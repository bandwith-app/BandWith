-- Is 355 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/355_one_night.sql
SELECT 'a member can say "I can''t" to one night, for themself' AS what,
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_answer_night(uuid, date, text, text, boolean, timestamptz, jsonb, uuid, uuid)'), 'EXECUTE'), false) AS ok
UNION ALL
SELECT 'the band reads the answers, and no app writes them',
       coalesce(has_table_privilege('authenticated', to_regclass('public.event_night_answers'), 'SELECT')
                AND NOT has_table_privilege('authenticated', to_regclass('public.event_night_answers'), 'INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('anon', to_regclass('public.event_night_answers'), 'SELECT, INSERT, UPDATE, DELETE')
                AND (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = to_regclass('public.event_night_answers'))
                AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.tablename = 'event_night_answers' AND p.policyname = 'event_night_answers_select' AND p.cmd = 'SELECT'), false)
UNION ALL
SELECT 'no app can call the other seven functions',
       (SELECT count(*) = 7 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_trg_event_member_one_night', 'bw_trg_event_one_night', 'bw_cant_on', 'bw_rule_without_cant', 'bw_night_said_at', 'bw_night_text', 'bw_355_lines'))
UNION ALL
SELECT 'a no to all of it, off the lineup, the repeat turned off: nothing is left for one night',
       (SELECT count(*) = 3 AND bool_and(tg.tgenabled <> 'D') FROM pg_trigger tg WHERE tg.tgname IN ('bw_event_member_one_night', 'bw_event_member_one_night_gone', 'bw_event_zz_one_night'))
UNION ALL
SELECT 'one night counts in: ' || l.fn, strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0
  FROM public.bw_355_lines() l;
