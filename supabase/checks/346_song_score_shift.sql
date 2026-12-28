-- Is 346 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/346_song_score_shift.sql
SELECT 'the column is read and written by people signed in, and by nobody else' AS what,
       (SELECT count(*) = 3 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'score_shift'
           AND grantee = 'authenticated' AND privilege_type IN ('SELECT', 'INSERT', 'UPDATE'))
       AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'score_shift' AND grantee IN ('anon', 'PUBLIC')) AS ok
UNION ALL
SELECT 'another score file, or none, puts it back to 0, and a linked song of mine takes its place',
       (SELECT count(*) = 2 FROM pg_trigger WHERE tgrelid = 'public.song_scores'::regclass AND tgname IN ('bw_score_shift_reset', 'bw_score_shift_replaced') AND tgenabled <> 'D')
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.song_links'::regclass AND tgname = 'bw_score_shift_linked' AND tgenabled <> 'D')
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.band_members'::regclass AND tgname = 'bw_score_shift_member' AND tgenabled <> 'D')
UNION ALL
SELECT 'it follows a song moved without it, and by the interval between My songs and the band',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.songs'::regclass AND tgname = 'bw_score_shift_follow' AND tgenabled <> 'D')
       AND strpos(pg_get_functiondef('public.bw_write_song_parts(uuid, jsonb, text[])'::regprocedure), '''bw.score_parts'', ''1''') > 0
UNION ALL
SELECT 'a change to it refreshes the offline copies',
       coalesce((SELECT pg_get_triggerdef(oid) LIKE '%old.score_shift IS DISTINCT FROM new.score_shift%' FROM pg_trigger WHERE tgname = 'bw_live_pack_song' AND tgrelid = 'public.songs'::regclass), false)
       AND strpos(pg_get_functiondef('public.bw_trg_live_pack_stale_song()'::regprocedure), '''score_shift''') > 0
UNION ALL
SELECT 'no app can call its functions',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_346_lines', 'bw_fold_semitones', 'bw_note_pc', 'bw_key_move', 'bw_chart_roots', 'bw_lyric_roots', 'bw_chords_moved',
                             'bw_trg_score_shift_follow', 'bw_score_shift_lent', 'bw_score_shift_source', 'bw_score_shift_apart', 'bw_in_key', 'bw_trg_score_shift_member', 'bw_trg_score_shift_reset', 'bw_trg_score_shift_linked')
           AND has_function_privilege('authenticated', p.oid, 'EXECUTE'));
