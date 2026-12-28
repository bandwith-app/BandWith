-- Is 346 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/346_song_score_shift.sql
SELECT 'the column is read and written by people signed in, and by nobody else' AS what,
       (SELECT count(*) = 3 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'score_shift'
           AND grantee = 'authenticated' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE'))
       AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'score_shift' AND grantee IN ('anon', 'PUBLIC')) AS ok
UNION ALL
SELECT 'another score file, or none, puts it back to 0',
       (SELECT count(*) = 2 FROM pg_trigger WHERE tgrelid = 'public.song_scores'::regclass AND tgname IN ('bw_score_shift_reset', 'bw_score_shift_replaced') AND tgenabled <> 'D')
UNION ALL
SELECT 'it goes with the key between My songs and the band',
       (SELECT count(*) = 4 AND bool_and(strpos(p.prosrc, 'score_shift') > 0) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_copy_song_row', 'bw_take_band_song', 'bw_propose_song', 'bw_review_song_version'))
UNION ALL
SELECT 'a change to it refreshes the offline copies',
       coalesce((SELECT pg_get_triggerdef(oid) LIKE '%old.score_shift IS DISTINCT FROM new.score_shift%' FROM pg_trigger WHERE tgname = 'bw_live_pack_song' AND tgrelid = 'public.songs'::regclass), false)
       AND strpos(pg_get_functiondef('public.bw_trg_live_pack_stale_song()'::regprocedure), '''score_shift''') > 0
UNION ALL
SELECT 'no app can call its two functions',
       NOT has_function_privilege('authenticated', 'public.bw_346_lines()', 'EXECUTE')
       AND NOT has_function_privilege('authenticated', 'public.bw_trg_score_shift_reset()', 'EXECUTE');
