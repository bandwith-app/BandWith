-- Is 343 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/343_quote_sent_over_answer.sql
SELECT 'the trigger is on quotes, on, before an update of the status' AS what,
       EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.quotes'::regclass AND t.tgname = 'bw_quote_sent_kept' AND t.tgenabled = 'O'
                  AND t.tgfoid = to_regprocedure('public.bw_trg_quote_sent_kept()') AND pg_get_triggerdef(t.oid) LIKE '%BEFORE UPDATE OF status%') AS ok
UNION ALL
SELECT 'it runs as whoever writes (not SECURITY DEFINER), so the database''s own functions are not held back',
       EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure('public.bw_trg_quote_sent_kept()') AND NOT p.prosecdef
                  AND strpos(p.prosrc, 'NEW.sent_at := OLD.sent_at;') > 0)
UNION ALL
SELECT 'no app can call its function',
       NOT coalesce(has_function_privilege('authenticated', to_regprocedure('public.bw_trg_quote_sent_kept()'), 'EXECUTE'), true)
       AND NOT coalesce(has_function_privilege('anon', to_regprocedure('public.bw_trg_quote_sent_kept()'), 'EXECUTE'), true)
UNION ALL
SELECT 'no function that runs as the caller writes "sent" on its own (it would be held back)',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND NOT p.prosecdef AND p.proname <> 'bw_trg_quote_sent_kept'
                      AND p.prosrc ~* 'update\s+(public\.)?quotes\M[^;]*status\s*=\s*''sent''');
