-- Is 340 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/340_setlist_keys_saved_together.sql
WITH f AS (
  SELECT p.oid, p.prosecdef, p.proconfig, pg_get_functiondef(p.oid) AS def
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'bw_save_setlist_songs'
)
SELECT 'one bw_save_setlist_songs only' AS what, (SELECT count(*) = 1 FROM f) AS ok
UNION ALL
SELECT 'a song that stays gets the key sent, or keeps its own',
       coalesce((SELECT bool_and(strpos(def, 'key = CASE WHEN k.has_key THEN k.key ELSE ss.key END') > 0
                                 AND strpos(def, 'OR (k.has_key AND ss.key IS DISTINCT FROM k.key)') > 0) FROM f), false)
UNION ALL
SELECT 'a new song goes in with its key',
       coalesce((SELECT bool_and(strpos(def, '(setlist_id, song_id, position, set_number, notes, key)') > 0) FROM f), false)
UNION ALL
SELECT 'the answer says the keys are in, only to an app that sent some',
       coalesce((SELECT bool_and(strpos(def, 'THEN jsonb_build_object(''key'', ss.key) ELSE ''{}''::jsonb END') > 0) FROM f), false)
UNION ALL
SELECT 'signed-in users only, as the owner of the table, with a fixed search_path',
       coalesce((SELECT bool_and(prosecdef AND 'search_path=public' = ANY (proconfig) AND has_function_privilege('authenticated', oid, 'EXECUTE')
                                 AND NOT has_function_privilege('anon', oid, 'EXECUTE')) FROM f), false);
