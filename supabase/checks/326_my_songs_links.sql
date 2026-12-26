-- Is 326 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/326_my_songs_links.sql
SELECT 'a link is read by its owner and written by no app' AS what,
       coalesce((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.song_links')), false)
       AND (SELECT string_agg(DISTINCT privilege_type, ',') FROM information_schema.table_privileges WHERE table_schema = 'public' AND table_name = 'song_links' AND grantee IN ('anon', 'authenticated', 'PUBLIC')) = 'SELECT'
       AND (SELECT count(*) = 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'song_links' AND qual = '(owner_id = auth.uid())') AS ok
UNION ALL
SELECT 'it can''t name a personal place as the band',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.song_links') AND tgname = 'aa_bw_personal_band' AND tgenabled <> 'D')
UNION ALL
SELECT 'the three calls are for people signed in',
       (SELECT count(*) = 3 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_bring_songs', 'bw_my_song_links', 'bw_take_band_song')
           AND p.prosecdef AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
UNION ALL
SELECT 'the inner ones are for nobody',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_copy_song_row', 'bw_write_song_parts')
           AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE')))
UNION ALL
SELECT 'a file of mine on two songs goes with the last',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'bw_personal_files_own_delete' AND qual LIKE '%song_personal_files%');
