-- Is 350 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/350_answers_reminded_and_kept.sql
SELECT 'an admin''s app can ask who hasn''t answered, and remind them' AS what,
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_lineup_waiting(text, uuid)'), 'EXECUTE')
                AND has_function_privilege('authenticated', to_regprocedure('public.bw_remind_unanswered(text, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_lineup_waiting(text, uuid)'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_remind_unanswered(text, uuid)'), 'EXECUTE'), false) AS ok
UNION ALL
SELECT 'no app can call the other fourteen functions',
       (SELECT count(*) = 14 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_remind_text', 'bw_unanswered', 'bw_trg_event_hold_said', 'bw_trg_notice_said_free', 'bw_350_lines', 'bw_remind_day', 'bw_hold_said_no', 'bw_hold_hears_confirmed', 'bw_deputy_reask',
                             'bw_deputy_answered_for', 'bw_answers_mark', 'bw_answers_mark_set', 'bw_answer_kept', 'bw_trg_event_answers_for'))
UNION ALL
SELECT 'no app reads or writes who was reminded, what the holds keep, nor the day the answers were for',
       coalesce(NOT has_table_privilege('authenticated', to_regclass('public.answer_reminders'), 'SELECT, INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('anon', to_regclass('public.answer_reminders'), 'SELECT, INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('authenticated', to_regclass('public.event_answers_for'), 'SELECT, INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('anon', to_regclass('public.event_answers_for'), 'SELECT, INSERT, UPDATE, DELETE')
                AND NOT has_table_privilege('authenticated', to_regclass('public.event_date_holds'), 'SELECT, INSERT, UPDATE, DELETE'), false)
UNION ALL
SELECT 'what each one said is kept before the lineup is asked or told',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.events'::regclass AND tg.tgname = 'bw_event_00_a_hold_said' AND tg.tgenabled <> 'D' AND tg.tgname < 'bw_event_00_back_on')
       AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.events'::regclass AND tg.tgname = 'bw_event_00_a_answers_for' AND tg.tgenabled <> 'D')
       AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'public.notifications'::regclass AND tg.tgname = 'bw_notifications_0_said_free' AND tg.tgenabled <> 'D')
UNION ALL
SELECT '"only this date" says what changed; "Date confirmed" not to who can''t or is asked; a sub is asked again for a new date, and so is who said yes to another day than the one confirmed',
       (SELECT count(*) = 17 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_350_lines() l);
