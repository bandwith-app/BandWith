-- Is 336 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/336_song_pages.sql
SELECT 'the pages are read by people signed in, and written by nobody directly' AS what,
       (SELECT array_agg(privilege_type::text ORDER BY privilege_type) = ARRAY['SELECT'] FROM information_schema.table_privileges
         WHERE table_schema = 'public' AND table_name = 'song_pages' AND grantee = 'authenticated')
       AND NOT EXISTS (SELECT 1 FROM information_schema.table_privileges WHERE table_schema = 'public' AND table_name = 'song_pages' AND grantee IN ('anon', 'PUBLIC'))
       AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.song_pages'::regclass) AS ok
UNION ALL
SELECT 'only people signed in can call the two functions of the app',
       has_function_privilege('authenticated', 'public.bw_save_song_pages(uuid, text, jsonb, jsonb, jsonb, timestamptz)', 'EXECUTE')
       AND has_function_privilege('authenticated', 'public.bw_song_pages_unused(uuid)', 'EXECUTE')
       AND NOT has_function_privilege('anon', 'public.bw_save_song_pages(uuid, text, jsonb, jsonb, jsonb, timestamptz)', 'EXECUTE')
       AND NOT has_function_privilege('anon', 'public.bw_song_pages_unused(uuid)', 'EXECUTE')
UNION ALL
SELECT 'the added files are private, with their three rules',
       (SELECT NOT public FROM storage.buckets WHERE id = 'song-pages')
       AND (SELECT count(*) = 3 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname IN ('bw_song_pages_select', 'bw_song_pages_insert', 'bw_song_pages_delete'))
UNION ALL
SELECT 'the pages go with their first file',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.songs'::regclass AND tgname = 'songs_pages_left' AND tgenabled <> 'D')
UNION ALL
SELECT 'a file that only moves keeps its pages, and what goes waits a week',
       strpos(pg_get_functiondef('public.bw_trg_song_pages_left()'::regprocedure), 'UPDATE song_pages SET chart_ref = NEW.chart_url') > 0
       AND strpos(pg_get_functiondef('public.bw_song_pages_unused(uuid)'::regprocedure), '7 days') > 0
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.song_pages'::regclass AND tgname = 'song_pages_files_left' AND tgenabled <> 'D')
       AND NOT has_table_privilege('authenticated', 'public.song_page_files_left', 'SELECT')
UNION ALL
SELECT 'My songs can hold pages, bands keep their guard',
       NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.song_pages'::regclass AND tgname = 'aa_bw_personal_band')
       AND public.bw_personal_band_tables() @> ARRAY['song_pages']
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT l.fn, ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_336_lines() l
UNION ALL
SELECT 'the app has its switch', EXISTS (SELECT 1 FROM public.app_flags WHERE key = 'song_pages');
