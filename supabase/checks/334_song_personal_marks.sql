-- After 334: every line must say true. Read only.
SELECT 'row security is on' AS what, relrowsecurity AS ok FROM pg_class WHERE oid = 'public.song_personal_marks'::regclass
UNION ALL SELECT 'four policies, each its author''s', (SELECT count(*) = 4 AND bool_and(coalesce(qual, with_check) LIKE '%user_id = %auth.uid()%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'song_personal_marks')
UNION ALL SELECT 'written only on a song of theirs', (SELECT bool_and(with_check LIKE '%bw_song_in_my_bands(song_id)%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'song_personal_marks' AND cmd IN ('INSERT', 'UPDATE'))
UNION ALL SELECT 'nobody signed out touches it', NOT has_table_privilege('anon', 'public.song_personal_marks', 'SELECT, INSERT, UPDATE, DELETE')
UNION ALL SELECT 'signed-in people keep theirs', has_table_privilege('authenticated', 'public.song_personal_marks', 'SELECT') AND has_table_privilege('authenticated', 'public.song_personal_marks', 'INSERT') AND has_table_privilege('authenticated', 'public.song_personal_marks', 'UPDATE') AND has_table_privilege('authenticated', 'public.song_personal_marks', 'DELETE')
UNION ALL SELECT 'at most five hundred on a song', EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.song_personal_marks'::regclass AND tgname = 'song_personal_marks_keep' AND tgenabled <> 'D')
UNION ALL SELECT 'they come with a song brought to My songs', strpos(pg_get_functiondef('public.bw_bring_songs(uuid, uuid[], uuid)'::regprocedure), 'INSERT INTO song_personal_marks') > 0;
