-- After 333: every line must say true. Read only.
SELECT 'songs.band_marks is there' AS what,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'band_marks' AND data_type = 'jsonb') AS ok
UNION ALL SELECT 'an object of 64 KB at most', EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'songs_band_marks_shape' AND conrelid = 'public.songs'::regclass AND convalidated)
UNION ALL SELECT 'who reads and writes a song reads and writes it (the table''s RLS)', has_column_privilege('authenticated', 'public.songs', 'band_marks', 'SELECT') AND has_column_privilege('authenticated', 'public.songs', 'band_marks', 'INSERT') AND has_column_privilege('authenticated', 'public.songs', 'band_marks', 'UPDATE')
UNION ALL SELECT 'the offline copies are refreshed when it changes',
       coalesce((SELECT pg_get_triggerdef(oid) LIKE '%old.band_marks IS DISTINCT FROM new.band_marks%' AND pg_get_triggerdef(oid) LIKE '%old.track_arrangement IS DISTINCT FROM new.track_arrangement%' FROM pg_trigger WHERE tgname = 'bw_live_pack_song' AND tgrelid = 'public.songs'::regclass), false)
UNION ALL SELECT p.proname || ' knows it', (length(pg_get_functiondef(p.oid)) - length(replace(pg_get_functiondef(p.oid), 'band_marks', ''))) / 10 = CASE WHEN p.proname LIKE 'bw_copy%' OR p.proname = 'bw_song_fields' THEN 2 ELSE 1 END
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_copy_song_to_band', 'bw_copy_song_row', 'bw_trg_live_pack_stale_song', 'bw_song_fields', 'bw_take_band_song')
UNION ALL SELECT 'the links by My songs know what mine had', (SELECT count(*) = 2 AND bool_and(pg_get_functiondef(p.oid) LIKE '%bw_link_base(%' AND pg_get_functiondef(p.oid) NOT LIKE '%id, public.bw_song_fields(%')
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_bring_songs', 'bw_propose_song'))
UNION ALL SELECT 'a chart accepted keeps the copy of its signs', (SELECT count(*) = 2 AND bool_and(pg_get_functiondef(p.oid) LIKE '%public.bw_keep_bar_marks(%')
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_accept_song_parts', 'bw_review_song_suggestion'))
UNION ALL SELECT 'its five helpers are there, called by no app',
       (SELECT count(*) = 5 AND bool_and(NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_said_marks', 'bw_take_band_marks', 'bw_link_base', 'bw_bars_of', 'bw_keep_bar_marks'));
