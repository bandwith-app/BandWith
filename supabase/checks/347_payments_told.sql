-- Is 347 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/347_payments_told.sql
SELECT 'its lines are in the nine live functions' AS what,
       (SELECT bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_347_lines() l) AS ok
UNION ALL
SELECT 'no app can read or write its three tables',
       (SELECT count(*) = 3 AND bool_and(c.relrowsecurity
               AND NOT has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
               AND NOT has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE'))
          FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('payment_waits', 'billing_troubles', 'billing_alerts'))
UNION ALL
SELECT 'the app calls three of its functions, and none of the others',
       (SELECT count(*) = 29 AND bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE') = (p.proname IN ('bw_my_subscriptions', 'bw_payment_sent', 'bw_send_counts'))
               AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
           AND p.proname IN ('bw_billing_states', 'bw_payer_billing', 'bw_my_subscriptions', 'bw_payment_open', 'bw_payment_sent', 'bw_checkout_hold', 'bw_billing_trouble',
                             'bw_billing_alerts', 'bw_billing_open_items', 'bw_billing_alerts_nightly', 'bw_billing_settle', 'bw_send_counts', 'bw_347_lines',
                             'bw_app_store_request', 'bw_billing_here', 'bw_refused_until', 'bw_payment_proved', 'bw_band_plan_gives_way', 'bw_billing_gives_way',
                             'bw_refunded_status', 'bw_billing_note_account', 'bw_billing_problem',
                             'bw_payment_account', 'bw_other_pays', 'bw_other_waits', 'bw_two_payers_text', 'bw_two_payers_notices', 'bw_other_plan_running', 'bw_band_paid_for_real'))
UNION ALL
SELECT 'the four columns are there, and a payment failing now has its first day',
       (SELECT count(*) = 4 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'billing_accounts' AND column_name IN ('past_due_since', 'grace_until', 'refunded_until', 'two_told'))
       AND NOT EXISTS (SELECT 1 FROM public.billing_accounts WHERE status = 'past_due' AND past_due_since IS NULL)
UNION ALL
SELECT 'the three jobs run',
       (SELECT count(*) = 3 FROM cron.job WHERE jobname IN ('bw-billing-alerts', 'bw-billing-alerts-nightly', 'bw-two-payers') AND active)
UNION ALL
-- Read on the evening it goes in: a row here is something nobody was told of yet, within five minutes.
SELECT 'nothing from before waits to be told',
       NOT EXISTS (SELECT 1 FROM public.billing_events WHERE error IS NOT NULL AND error <> 'stale' AND alerted_at IS NULL AND received_at < now() - interval '1 hour')
UNION ALL
SELECT 'the text for a founding band is there, the date the American way',
       public.bw_plan_ending_text('body.founding', 'en', 'x', DATE '2027-03-31') LIKE '%Mar 31, 2027%';
