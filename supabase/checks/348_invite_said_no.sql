-- Is 348 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/348_invite_said_no.sql
SELECT 'an invite''s link says what became of it, signed in or not' AS what,
       coalesce(has_function_privilege('anon', to_regprocedure('public.bw_invitation_state(uuid)'), 'EXECUTE')
            AND has_function_privilege('authenticated', to_regprocedure('public.bw_invitation_state(uuid)'), 'EXECUTE'), false) AS ok
UNION ALL
SELECT 'a no can be taken back with the link',
       coalesce(has_function_privilege('anon', to_regprocedure('public.bw_undecline_invitation(uuid)'), 'EXECUTE')
            AND has_function_privilege('authenticated', to_regprocedure('public.bw_undecline_invitation(uuid)'), 'EXECUTE'), false)
UNION ALL
SELECT 'the times it was, in a table still closed to the apps',
       EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.band_invitations') AND attname = 'declines_undone' AND NOT attisdropped)
         AND NOT has_table_privilege('authenticated', 'public.band_invitations', 'SELECT') AND NOT has_table_privilege('anon', 'public.band_invitations', 'SELECT');
