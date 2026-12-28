-- Is 360 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/360_song_track_plan.sql
SELECT 'a song keeps its Track page: signed-in users read and write it, nobody signed out reads it' AS what,
       coalesce(has_column_privilege('authenticated', 'public.songs', 'track_plan', 'SELECT')
                AND has_column_privilege('authenticated', 'public.songs', 'track_plan', 'UPDATE')
                AND NOT has_column_privilege('anon', 'public.songs', 'track_plan', 'SELECT'), false) AS ok
UNION ALL
SELECT 'the copy to another band brings it, naming the copied file',
       strpos(pg_get_functiondef('public.bw_copy_song_to_band(uuid, uuid, text, text, text, text, uuid)'::regprocedure), 'END IF; -- 360') > 0
UNION ALL
SELECT 'the click of a track comes with the paid plans (the row added by hand: free / click_track / 0)',
       EXISTS (SELECT 1 FROM public.plan_limits WHERE plan = 'free' AND key = 'click_track' AND value = 0);
