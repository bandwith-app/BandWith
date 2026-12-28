-- Is 345 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/345_owner_bands_bandleader.sql
SELECT 'the rule follows who becomes an admin' AS what,
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_owner_bands' AND tgrelid = 'public.band_members'::regclass AND tgenabled = 'O') AS ok
UNION ALL
SELECT 'no app can call its four functions',
       (SELECT count(*) = 4 AND bool_and(p.prosecdef AND NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_owner_ids', 'bw_owner_band_give', 'bw_owner_bands_grant', 'bw_trg_owner_bands'));
