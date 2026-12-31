-- Is 372 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/372_practice_and_names_private.sql
-- How many notices the data step in its header would change is not a row here: that step waits for the owner's own yes.
SELECT 'who practiced a song asked for: the admins and the person; a rehearsal''s note stays as it was' AS what,
       (SELECT count(*) = 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rehearsal_note_assignees' AND permissive = 'PERMISSIVE' AND cmd IN ('SELECT', 'ALL')
           AND policyname = 'rehearsal_note_assignees_select' AND strpos(qual, 'user_id = auth.uid()') > 0 AND strpos(qual, 'event_id IS NOT NULL') > 0
           AND strpos(qual, 'bw_is_band_admin') > 0 AND strpos(qual, 'bw_is_band_member') > 0) AS ok
UNION ALL
SELECT 'the account deleted: its name leaves the join requests too',
       coalesce((SELECT strpos(p.prosrc, 'PERFORM public.bw_join_request_name_gone(p_uid); -- 372') > 0 AND strpos(p.prosrc, 'PERFORM public.bw_practice_name_gone(p_uid); -- 371') > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_account_deletion_notifications(uuid)')), false)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgenabled <> 'D' AND tgname = 'bw_join_request_name_gone' AND tgrelid = to_regclass('public.band_join_requests'))
UNION ALL
SELECT 'my past bands: mine only, signed in only; the others nobody can call',
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_past_bands()'), 'EXECUTE'), false)
       AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_my_past_bands()'), 'EXECUTE'), true)
       AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                          AND p.proname IN ('bw_join_request_name_gone', 'bw_join_request_names_out', 'bw_trg_join_request_name_gone', 'bw_join_request_left_behind', 'bw_account_deletion_notifications')
                          AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE')));
