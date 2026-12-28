-- Is 346 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/346_score_anchor.sql
SELECT 'the anchor is there, read by people signed in and written by nobody' AS what,
       has_column_privilege('authenticated', 'public.song_scores', 'anchor', 'SELECT')
       AND NOT has_column_privilege('authenticated', 'public.song_scores', 'anchor', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.song_scores', 'anchor', 'INSERT')
       AND NOT has_column_privilege('anon', 'public.song_scores', 'anchor', 'SELECT') AS ok
UNION ALL
SELECT 'a new file takes its anchor',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.song_scores'::regclass AND tgname = 'bw_score_anchor' AND tgenabled <> 'D')
UNION ALL
SELECT 'every score has one',
       NOT EXISTS (SELECT 1 FROM public.song_scores WHERE anchor IS NULL)
UNION ALL
SELECT 'no app can call its functions',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_score_anchor', 'bw_trg_score_anchor')
           AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE')));
