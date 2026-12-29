-- Is 359 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/359_gig_for_the_band.sql
SELECT 'the six columns of For the band are on events' AS what,
       (SELECT count(*) = 6 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'events'
          AND c.column_name IN ('set_count', 'meal_included', 'meal_time', 'meal_place', 'arrival_notes', 'on_site')) AS ok
UNION ALL
SELECT 'members read them, nobody signed out does',
       (SELECT bool_and(coalesce(has_column_privilege('authenticated', 'public.events', k, 'SELECT') AND NOT has_column_privilege('anon', 'public.events', k, 'SELECT'), false))
          FROM unnest(ARRAY['set_count', 'meal_included', 'meal_time', 'meal_place', 'arrival_notes', 'on_site']) k)
UNION ALL
SELECT 'a sub who said yes or not sure reads them, a residency''s nights are made with them, and one function alone tells a sub of a change',
       (SELECT count(*) = 4 AND bool_and(strpos(pg_get_functiondef(l.fn::regprocedure), l.now) > 0) FROM public.bw_359_lines() l)
UNION ALL
SELECT 'a series keeps them, held to a size, out of the apps'' reach',
       EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.gig_series'::regclass AND k.conname = 'gig_series_for_band_check')
         AND EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'gig_series' AND c.column_name = 'for_band')
         AND NOT has_column_privilege('authenticated', 'public.gig_series', 'for_band', 'SELECT')
UNION ALL
SELECT 'a change is told by 359''s own function, on the six columns, the name, the notes, the length and the dress code',
       EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgname = 'bw_event_details_notice' AND tg.tgrelid = 'public.events'::regclass
                 AND tg.tgfoid = to_regprocedure('public.bw_trg_event_band_notice()') AND array_length(tg.tgattr::int2[], 1) = 10)
UNION ALL
SELECT 'no app can call its notice or its words',
       (SELECT bool_and(NOT has_function_privilege(r, f, 'EXECUTE'))
          FROM unnest(ARRAY['anon', 'authenticated']) r, unnest(ARRAY['public.bw_trg_event_band_notice()', 'public.bw_359_notice_words(text[], text)']) f)
UNION ALL
SELECT 'no app can call its lines',
       NOT has_function_privilege('anon', 'public.bw_359_lines()', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.bw_359_lines()', 'EXECUTE');
