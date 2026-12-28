-- Is 352 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/352_change_accepted_quote.sql
SELECT 'the change of an accepted quote has its place, and its two answers in the history' AS what,
       EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = 'public.quote_links'::regclass AND a.attname = 'change' AND NOT a.attisdropped)
       AND EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid = 'public.quote_activity'::regclass AND c.conname = 'quote_activity_kind_check'
                      AND strpos(pg_get_constraintdef(c.oid), 'change_withdrawn') > 0) AS ok
UNION ALL
SELECT 'every line of it is in the live functions',
       (SELECT count(*) = 13 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_352_lines() l)
UNION ALL
SELECT 'the client answers with the link; asking, settling and replacing are for who is signed in',
       (SELECT count(*) = 5 AND bool_and(p.prosecdef AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
                 AND has_function_privilege('anon', p.oid, 'EXECUTE') = (p.proname IN ('bw_quote_change_respond', 'bw_contract_message')))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_quote_change_ask', 'bw_quote_change_settle', 'bw_quote_replace', 'bw_quote_change_respond', 'bw_contract_message'))
UNION ALL
SELECT 'what they are made of can''t be called by an app',
       (SELECT count(*) = 22 AND NOT bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_quote_change_apply', 'bw_quote_change_close', 'bw_quote_change_shown', 'bw_quote_accepted_by_band', 'bw_also_that_day', 'bw_352_lines', 'bw_352_text', 'bw_quote_terms_of',
                             'bw_quote_change_told', 'bw_352_client_moves', 'bw_quote_gig_carry', 'bw_quote_money_in', 'bw_trg_quote_money_kept', 'bw_352_title',
                             'bw_quote_other_received', 'bw_quote_other_on', 'bw_quote_deposit_in', 'bw_quote_balance_again',
                             'bw_balance_day_moved', 'bw_quote_balance_day', 'bw_trg_event_balance_day', 'bw_trg_link_balance_day'))
UNION ALL
-- Apps can't read a gig's money (081, 338): the trigger's function reads it as an owner who can, and only the app's own
-- deletes are asked. Otherwise every delete of a quote fails with 42501, or a band can't be deleted.
SELECT 'a quote with money recorded isn''t deleted by the app, any other is',
       EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                WHERE t.tgrelid = 'public.quotes'::regclass AND t.tgname = 'bw_quote_money_kept' AND t.tgenabled = 'O'
                  AND pg_get_triggerdef(t.oid) ~* 'WHEN .*current_user.*authenticated'
                  AND p.prosecdef AND p.proconfig @> ARRAY['search_path=public']
                  AND has_column_privilege(p.proowner, 'public.events', 'kept_amount', 'SELECT') AND has_column_privilege(p.proowner, 'public.events', 'deposit_paid', 'SELECT')
                  AND has_column_privilege(p.proowner, 'public.events', 'payment_status', 'SELECT') AND has_table_privilege(p.proowner, 'public.quote_links', 'SELECT'))
       AND has_table_privilege('authenticated', 'public.quotes', 'DELETE')
UNION ALL
SELECT 'the day to pay a balance by follows its gig',
       EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                WHERE t.tgrelid = 'public.events'::regclass AND t.tgname = 'bw_event_balance_day' AND t.tgenabled = 'O' AND p.prosecdef AND p.proname = 'bw_trg_event_balance_day'
                  -- It holds the gig: waiting for the link would deadlock with the client's answer (quote, link, gig).
                  AND strpos(p.prosrc, 'FOR UPDATE SKIP LOCKED') > 0)
       AND EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                WHERE t.tgrelid = 'public.quote_links'::regclass AND t.tgname = 'bw_link_balance_day' AND t.tgenabled = 'O' AND p.prosecdef AND p.proname = 'bw_trg_link_balance_day')
UNION ALL
SELECT 'who may open the client''s page is as before: anyone with the link',
       has_function_privilege('anon', 'public.bw_quote_link_view(text)', 'EXECUTE') AND has_function_privilege('authenticated', 'public.bw_quote_link_view(text)', 'EXECUTE');
