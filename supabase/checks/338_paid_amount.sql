-- Is 338 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/338_paid_amount.sql
SELECT 'what a client paid can''t be read from the gig by any app' AS what,
       (SELECT count(*) = 4 AND NOT bool_or(has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') OR has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT'))
          FROM pg_attribute a WHERE a.attrelid = 'public.events'::regclass AND NOT a.attisdropped AND a.attname IN ('paid_amount', 'paid_later_amount', 'paid_later_on', 'kept_amount')) AS ok
UNION ALL
SELECT 'it is kept on every write of a gig''s payment, price or currency',
       (SELECT count(*) = 1 FROM pg_trigger t WHERE t.tgrelid = 'public.events'::regclass AND t.tgname = 'bw_event_paid_amount' AND t.tgenabled <> 'D'
          AND (SELECT array_agg(a.attname::text ORDER BY a.attname) FROM pg_attribute a WHERE a.attrelid = t.tgrelid AND a.attnum = ANY (t.tgattr::int2[]))
              = ARRAY['currency', 'deposit_amount', 'deposit_paid', 'fee', 'kept_amount', 'paid_amount', 'paid_later_amount', 'paid_later_on', 'payment_status', 'status'])
UNION ALL
SELECT 'its functions can''t be called by an app',
       (SELECT count(*) = 2 AND NOT bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))
          FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_338_lines', 'bw_trg_event_paid_amount'))
UNION ALL
SELECT 'every changed line is in its live function: ' || string_agg(DISTINCT l.fn, ', '),
       bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0)
  FROM public.bw_338_lines() l
UNION ALL
SELECT 'no gig that isn''t marked paid has an amount',
       NOT EXISTS (SELECT 1 FROM public.events e WHERE (e.paid_amount IS NOT NULL OR e.paid_later_amount IS NOT NULL) AND lower(coalesce(e.payment_status::text, '')) <> 'paid');
