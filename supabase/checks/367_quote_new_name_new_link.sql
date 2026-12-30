-- Is 367 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/367_quote_new_name_new_link.sql
SELECT 'another name on a sent quote makes a new link' AS what,
       coalesce((SELECT strpos(p.prosrc, 'OR (v_renamed AND NOT v_no_name AND v_sent AND NOT v_accepted);') > 0
                   FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_trg_quote_recipient_changed()')), false) AS ok
UNION ALL
SELECT 'the save still runs it, once',
       (SELECT count(*) = 1 FROM pg_trigger t WHERE t.tgname = 'bw_quote_recipient_changed' AND t.tgrelid = to_regclass('public.quotes')
          AND t.tgfoid = to_regprocedure('public.bw_trg_quote_recipient_changed()') AND NOT t.tgisinternal)
UNION ALL
SELECT 'nobody can call it',
       NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_trg_quote_recipient_changed()'), 'EXECUTE'), true)
       AND NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_trg_quote_recipient_changed()'), 'EXECUTE'), true);
