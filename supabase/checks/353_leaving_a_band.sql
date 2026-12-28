-- Is 353 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/353_leaving_a_band.sql
SELECT 'the two triggers on band_members' AS what,
       (SELECT count(*) = 2 FROM pg_trigger WHERE tgrelid = 'public.band_members'::regclass AND tgenabled = 'O'
          AND tgname IN ('bw_band_member_zz_left_notices', 'bw_band_member_zz_left_owed')) AS ok
UNION ALL
SELECT 'the statement answers their own rows, in the band or out',
       strpos(pg_get_functiondef('public.bw_member_statement(uuid, uuid, date, date)'::regprocedure), 'OR p_user_id = auth.uid() -- 353') > 0
UNION ALL
SELECT 'own past pay: signed-in users only',
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_my_former_band_money()'), 'EXECUTE')
                AND NOT has_function_privilege('anon', to_regprocedure('public.bw_my_former_band_money()'), 'EXECUTE'), false)
UNION ALL
SELECT 'no app can call the trigger functions',
       (SELECT count(*) = 2 AND bool_and(p.prosecdef AND NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_trg_member_left_notices', 'bw_trg_member_left_owed'));
