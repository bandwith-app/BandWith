-- Is 335 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/335_song_two_files.sql
SELECT 'both columns are read and written by people signed in, and by nobody else' AS what,
       (SELECT count(*) = 6 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'songs' AND column_name LIKE 'other\_audio\_%'
           AND grantee = 'authenticated' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE'))
       AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'songs' AND column_name LIKE 'other\_audio\_%' AND grantee IN ('anon', 'PUBLIC')) AS ok
UNION ALL
SELECT 'the two files are kept in order, before any other trigger of a song looks at them',
       (SELECT min(tgname) = 'aa_bw_song_two_files' FROM pg_trigger WHERE tgname <> 'a_bw_song_files_named' AND tgrelid = 'public.songs'::regclass AND NOT tgisinternal AND tgname NOT LIKE 'aa\_bw\_personal%' AND (tgtype & 2) = 2)
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.songs'::regclass AND tgname = 'aa_bw_song_two_files' AND tgenabled <> 'D')
UNION ALL
SELECT 'an app that shows one file can''t lose the other: the two halves of the rule, around the order',
       (SELECT array_agg(tgname::text ORDER BY tgname) = ARRAY['a_bw_song_files_named', 'aa_bw_song_two_files', 'ab_bw_song_files_kept', 'ac_bw_song_timing_file']
          FROM pg_trigger WHERE tgrelid = 'public.songs'::regclass AND tgenabled <> 'D'
           AND tgname IN ('a_bw_song_files_named', 'aa_bw_song_two_files', 'ab_bw_song_files_kept', 'ac_bw_song_timing_file'))
       AND (SELECT bool_and(NOT prosecdef) FROM pg_proc WHERE oid IN ('public.bw_trg_song_files_named()'::regprocedure, 'public.bw_trg_song_files_kept()'::regprocedure))
UNION ALL
SELECT 'a file''s key is the app''s', public.bw_song_audio_key('sb://song-files/b/audio/take.mp3?token=1') = '8fd2aadb'
UNION ALL
SELECT 'the clean-up of songs'' files looks at the second one too',
       (SELECT count(*) = 2 FROM pg_trigger t JOIN pg_attribute a ON a.attrelid = t.tgrelid AND a.attname = 'other_audio_url'
         WHERE t.tgrelid = 'public.songs'::regclass AND t.tgname IN ('songs_file_not_removed', 'songs_file_left') AND a.attnum = ANY (t.tgattr))
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT l.fn, ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_335_lines() l
UNION ALL
SELECT 'no song has a second file without a first',
       NOT EXISTS (SELECT 1 FROM public.songs WHERE other_audio_url IS NOT NULL AND (audio_url IS NULL OR audio_url = other_audio_url));
