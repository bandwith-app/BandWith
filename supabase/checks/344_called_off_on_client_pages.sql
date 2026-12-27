-- Is 344 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/344_called_off_on_client_pages.sql
SELECT 'the client''s page says that the gig was called off, in both spellings, with no sum' AS what,
       coalesce((SELECT strpos(p.prosrc, '''called_off'', coalesce(v_gig_status = ''cancelled'', false)') > 0
                    AND strpos(p.prosrc, 'SELECT replace(lower(coalesce(e.status, '''')), ''canceled'', ''cancelled''),') > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_quote_link_view(text)')), false) AS ok
UNION ALL
SELECT 'the rider and the contract say it too, the contract also while it is being changed',
       (SELECT count(*) = 2 FROM pg_proc p
         WHERE p.oid IN (to_regprocedure('public.bw_rider_view(text,boolean)'), to_regprocedure('public.bw_contract_view(text,boolean)'))
           AND strpos(p.prosrc, '''called_off'', ') > 0
           AND (p.proname = 'bw_rider_view' OR (strpos(p.prosrc, 'jsonb_build_object(''called_off'', EXISTS') > 0 AND strpos(p.prosrc, '           ''called_off'', EXISTS') > 0)))
UNION ALL
SELECT 'the lines of 187, and of 342 where it is, are still in the client''s page',
       coalesce((SELECT strpos(p.prosrc, '''balance'', CASE WHEN v_show_balance THEN v_link.balance_sent END,') > 0
                    AND (to_regprocedure('public.bw_342_lines()') IS NULL
                         OR strpos(p.prosrc, 'least(v_link.deposit_received_amount, (SELECT least(round(e.kept_amount, 2),') > 0)
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_quote_link_view(text)')), false)
UNION ALL
SELECT 'who may open the three pages is as before: anyone with the link',
       (SELECT count(*) = 3 AND bool_and(p.prosecdef AND has_function_privilege('anon', p.oid, 'EXECUTE') AND has_function_privilege('authenticated', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_quote_link_view', 'bw_rider_view', 'bw_contract_view'))
UNION ALL
SELECT 'no app can call the list of its lines',
       NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_344_lines()'), 'EXECUTE'), true)
       AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_344_lines()'), 'EXECUTE'), true);
