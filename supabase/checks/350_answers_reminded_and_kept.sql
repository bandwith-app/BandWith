-- Is 350 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/350_answers_reminded_and_kept.sql
SELECT 'an admin''s app can ask who hasn''t answered, and remind them' AS what,
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_lineup_waiting(text, uuid)'), 'EXECUTE')
                AND has_function_privilege('authenticated', to_regprocedure('public.bw_remind_unanswered(text, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_lineup_waiting(text, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_remind_unanswered(text, uuid)'), 'EXECUTE'), false) AS ok
UNION ALL
SELECT 'no app can call the other five functions',
       (SELECT count(*) = 5 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_remind_text', 'bw_unanswered', 'bw_trg_event_hold_said', 'bw_trg_notice_said_free', 'bw_350_lines'))
UNION ALL
SELECT 'no app reads or writes who was reminded, nor what the holds keep',
       coalesce(NOT has_table_privilege('authenticated', to_regclass('public.answer_reminders'), 'SELECT, INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('anon', to_regclass('public.answer_reminders'), 'SELECT, INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('authenticated', to_regclass('public.event_date_holds'), 'SELECT, INSERT, UPDATE, DELETE'), false)
UNION ALL
SELECT 'what each one said is kept before the lineup is told',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.events'::regclass AND tg.tgname = 'bw_event_00_hold_said' AND tg.tgenabled <> 'D' AND tg.tgname < 'bw_event_changed_notify')
       AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.notifications'::regclass AND tg.tgname = 'bw_notifications_0_said_free' AND tg.tgenabled <> 'D')
UNION ALL
SELECT '"only this date" says what changed',
       (SELECT bool_and(strpos(pg_get_functiondef('public.bw_trg_events_skip_notice()'::regprocedure), l.now) > 0) FROM public.bw_350_lines() l);
