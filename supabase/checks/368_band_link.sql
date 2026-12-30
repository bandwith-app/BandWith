-- Is 368 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/368_band_link.sql
SELECT 'its line is in the four functions the apps already call' AS what,
       (SELECT count(*) = 4 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_368_lines() l) AS ok
UNION ALL
SELECT 'the links are closed to every app',
       (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.band_invite_links'::regclass)
       AND NOT has_table_privilege('anon', 'public.band_invite_links', 'SELECT, INSERT, UPDATE, DELETE')
       AND NOT has_table_privilege('authenticated', 'public.band_invite_links', 'SELECT, INSERT, UPDATE, DELETE')
UNION ALL
SELECT 'signed in: six functions; before signing in: only the page of the link',
       (SELECT count(*) = 7 AND bool_and(p.prosecdef AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                                         AND has_function_privilege('anon', p.oid, 'EXECUTE') = (p.proname = 'bw_band_link_look'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_band_link', 'bw_band_link_new', 'bw_band_link_off', 'bw_band_link_look', 'bw_band_link_ask', 'bw_join_request_people', 'bw_my_join_requests'))
UNION ALL
SELECT 'the other seven are nobody''s to call',
       (SELECT count(*) = 7 AND bool_and(NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_band_link_preview', 'bw_band_link_decide', 'bw_band_link_inviter', 'bw_band_link_text', 'bw_368_lines',
                             'bw_band_link_accept', 'bw_trg_band_link_members'))
UNION ALL
SELECT 'what lasts is closed to every app',
       (SELECT count(*) = 2 AND bool_and(c.relrowsecurity AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
                                         AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE'))
          FROM pg_class c WHERE c.oid IN (to_regclass('public.band_link_asks'), to_regclass('public.band_past_members')))
UNION ALL
SELECT 'a membership that starts or ends is seen',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_band_member_zz_link' AND tgrelid = 'public.band_members'::regclass AND tgenabled <> 'D')
UNION ALL
SELECT 'a request comes from an invitation or from a link, never from neither',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'band_join_requests_one_door' AND conrelid = 'public.band_join_requests'::regclass);
