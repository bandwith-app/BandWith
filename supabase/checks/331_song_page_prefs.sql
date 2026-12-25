-- After 331: every line must say true. Read only.
SELECT 'row security is on' AS what, relrowsecurity AS ok FROM pg_class WHERE oid = 'public.song_page_prefs'::regclass
UNION ALL SELECT 'one policy, the owner''s', (SELECT count(*) = 1 AND bool_and(qual LIKE '%auth.uid()%' AND with_check LIKE '%auth.uid()%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'song_page_prefs')
UNION ALL SELECT 'nobody signed out reads it', NOT has_table_privilege('anon', 'public.song_page_prefs', 'SELECT')
UNION ALL SELECT 'signed-in people keep theirs', has_table_privilege('authenticated', 'public.song_page_prefs', 'SELECT') AND has_table_privilege('authenticated', 'public.song_page_prefs', 'INSERT') AND has_table_privilege('authenticated', 'public.song_page_prefs', 'UPDATE');
