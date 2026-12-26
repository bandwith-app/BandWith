-- After 330: every line must say true. Read only.
SELECT 'setlist_songs.key is there' AS what,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'setlist_songs' AND column_name = 'key') AS ok
UNION ALL SELECT 'members can read it, admins write it (RLS, 074)', has_column_privilege('authenticated', 'public.setlist_songs', 'key', 'SELECT') AND has_column_privilege('authenticated', 'public.setlist_songs', 'key', 'INSERT') AND has_column_privilege('authenticated', 'public.setlist_songs', 'key', 'UPDATE')
UNION ALL SELECT 'a new key makes the offline copies "not ready"',
       coalesce((SELECT pg_get_triggerdef(oid) LIKE '%old.key IS DISTINCT FROM new.key%' FROM pg_trigger WHERE tgname = 'bw_live_pack_stale_setlist_songs_upd'), false)
UNION ALL SELECT p.proname || ' shows the setlist''s key', pg_get_functiondef(p.oid) LIKE '%coalesce(ss.key,%'
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_deputy_request_extras', 'bw_deputy_request_rehearsal');
