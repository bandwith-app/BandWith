-- Is 363 live, whole? Read only, changes nothing. Every row must be ok = true.
SELECT 'every band has a choice, and it is the app unless changed' AS what,
       EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'bands' AND c.column_name = 'count_in_by'
                 AND c.is_nullable = 'NO' AND c.column_default LIKE '''app''%') AS ok
UNION ALL
SELECT 'members read it, nobody signed out does',
       coalesce(has_column_privilege('authenticated', 'public.bands', 'count_in_by', 'SELECT')
                AND has_column_privilege('authenticated', 'public.bands', 'count_in_by', 'UPDATE')
                AND NOT has_column_privilege('anon', 'public.bands', 'count_in_by', 'SELECT'), false);
