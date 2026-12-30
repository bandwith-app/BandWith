-- Is 366 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/366_set_names.sql
SELECT 'the two columns are there, empty allowed, the name held to 40 letters' AS what,
       (SELECT count(*) FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'setlist_songs' AND c.column_name IN ('set_name', 'spare') AND c.is_nullable = 'YES') = 2
       AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.setlist_songs'::regclass AND k.conname = 'setlist_songs_set_name_check') AS ok
UNION ALL
SELECT 'signed-in users read and write them',
       has_column_privilege('authenticated', 'public.setlist_songs', 'set_name', 'SELECT')
       AND has_column_privilege('authenticated', 'public.setlist_songs', 'set_name', 'INSERT')
       AND has_column_privilege('authenticated', 'public.setlist_songs', 'set_name', 'UPDATE')
       AND has_column_privilege('authenticated', 'public.setlist_songs', 'spare', 'SELECT')
       AND has_column_privilege('authenticated', 'public.setlist_songs', 'spare', 'INSERT')
       AND has_column_privilege('authenticated', 'public.setlist_songs', 'spare', 'UPDATE')
UNION ALL
SELECT 'the save writes them, and keeps them for a list that has none',
       strpos(pg_get_functiondef('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)'::regprocedure), 'bw_setlist_set_marks(p_setlist_id') > 0
       AND strpos(pg_get_functiondef('public.bw_save_setlist_songs(uuid, jsonb, text, jsonb)'::regprocedure), 'its song in its own set') > 0
       AND NOT has_function_privilege('authenticated', 'public.bw_setlist_set_marks(uuid, jsonb, jsonb)', 'EXECUTE')
UNION ALL
SELECT 'subs'' pages and songs taken into another band get them',
       strpos(pg_get_functiondef('public.bw_deputy_request_extras(text)'::regprocedure), 'ss.set_name') > 0
       AND strpos(pg_get_functiondef('public.bw_deputy_request_rehearsal(text)'::regprocedure), 'ss.set_name') > 0
       AND strpos(pg_get_functiondef('public.bw_bring_songs(uuid, uuid[], uuid)'::regprocedure), '''set_name''') > 0
UNION ALL
SELECT 'an offline copy is not ready when they change',
       strpos(pg_get_triggerdef((SELECT oid FROM pg_trigger WHERE tgname = 'bw_live_pack_stale_setlist_songs_upd')), 'spare') > 0;
