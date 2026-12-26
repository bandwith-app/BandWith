-- Is 342 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/342_client_wants_to_accept.sql
SELECT 'the client''s yes refused for the dates tells the admins' AS what,
       coalesce((SELECT count(*) = 1 AND bool_and(strpos(pg_get_functiondef(p.oid), 'PERFORM public.bw_quote_tell_apart(v_link.quote_id); -- 342') > 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)')), false) AS ok
UNION ALL
SELECT 'the client''s page can still answer',
       coalesce(has_function_privilege('anon', to_regprocedure('public.bw_quote_link_respond(text,text,text,text,integer,text)'), 'EXECUTE'), false)
UNION ALL
SELECT 'its two functions, with a fixed search_path, called by no app',
       (SELECT count(*) = 2 AND bool_and('search_path=public' = ANY (p.proconfig))
               AND NOT bool_or(has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_quote_tell_apart', 'bw_quote_apart_text'))
UNION ALL
SELECT 'what was told, closed to every app',
       coalesce((SELECT c.relrowsecurity AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
                        AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
                   FROM pg_class c WHERE c.oid = to_regclass('public.quote_apart_told')), false);
