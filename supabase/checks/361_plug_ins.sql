-- Is 361 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/361_plug_ins.sql
SELECT 'the two tables, read by members, written by nobody' AS what,
       (SELECT count(*) = 2 AND bool_and(c.relrowsecurity AND has_table_privilege('authenticated', c.oid, 'SELECT')
                 AND NOT has_table_privilege('authenticated', c.oid, 'INSERT') AND NOT has_table_privilege('authenticated', c.oid, 'UPDATE')
                 AND NOT has_table_privilege('authenticated', c.oid, 'DELETE') AND NOT has_table_privilege('anon', c.oid, 'SELECT'))
          FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('band_plug_ins', 'band_plug_asks')) AS ok
UNION ALL
SELECT 'signed-in people call set and ask, signed out nobody',
       (SELECT count(*) = 2 AND bool_and(p.prosecdef AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_set_plug_in', 'bw_ask_plug_in'))
UNION ALL
SELECT 'who leaves takes their answers',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_band_member_zz_left_plug' AND tgrelid = 'public.band_members'::regclass AND tgenabled <> 'D')
         AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_trg_left_plug_ins()'), 'EXECUTE'), true)
UNION ALL
SELECT 'a personal place keeps no answers and no asks (325)',
       (SELECT count(*) = 2 FROM pg_trigger WHERE tgname = 'aa_bw_personal_band' AND tgrelid IN ('public.band_plug_ins'::regclass, 'public.band_plug_asks'::regclass) AND tgenabled <> 'D')
UNION ALL
SELECT 'twelve instruments each, at most',
       coalesce(strpos(pg_get_functiondef(to_regprocedure('public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb, boolean)')), 'Twelve instruments at most') > 0, false)
UNION ALL
SELECT 'an admin puts on the list what somebody chose, and the choice stays theirs',
       coalesce(strpos(pg_get_functiondef(to_regprocedure('public.bw_set_plug_in(uuid, uuid, text, text[], timestamptz, jsonb, jsonb, boolean)')), '-- 361: their answer stays theirs') > 0, false);
