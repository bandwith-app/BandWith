-- Is 337 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/337_song_news_once.sql
SELECT 'what waits to be told is closed to everybody' AS what,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.song_notice_queue'::regclass)
       AND NOT has_table_privilege('authenticated', 'public.song_notice_queue', 'SELECT, INSERT, UPDATE, DELETE')
       AND NOT has_table_privilege('anon', 'public.song_notice_queue', 'SELECT, INSERT, UPDATE, DELETE') AS ok
UNION ALL
SELECT 'its functions can''t be called by an app',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                    AND p.proname IN ('bw_337_lines', 'bw_song_notice_flush', 'bw_song_news_write', 'bw_song_updated_write', 'bw_song_news_text', 'bw_trg_song_news', 'bw_trg_song_added_once')
                    AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE')))
UNION ALL
SELECT 'a new song waits in line, and an older app''s own row is left out',
       (SELECT count(*) = 2 FROM pg_trigger WHERE tgrelid = 'public.songs'::regclass AND tgname IN ('songs_news_insert', 'songs_news_update') AND tgenabled <> 'D')
       AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.notifications'::regclass AND tgname = 'bw_notifications_song_added_once' AND tgenabled <> 'D')
UNION ALL
SELECT 'the job runs every minute',
       (SELECT count(*) = 1 FROM cron.job WHERE jobname = 'bw-song-notices' AND schedule = '* * * * *' AND active)
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT l.fn, ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_337_lines() l;
