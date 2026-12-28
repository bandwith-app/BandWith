-- Is 364 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/364_gig_needs_by_kind.sql
SELECT 'the column is there, empty for a band that changed nothing, and held to its shape and size' AS what,
       EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'bands' AND c.column_name = 'gig_not_needed' AND c.is_nullable = 'NO' AND c.column_default LIKE '''{}''%')
       AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.bands'::regclass AND k.conname = 'bands_gig_not_needed_check') AS ok
UNION ALL
SELECT 'signed-in users read and write it, the anonymous do neither',
       has_column_privilege('authenticated', 'public.bands', 'gig_not_needed', 'SELECT')
       AND has_column_privilege('authenticated', 'public.bands', 'gig_not_needed', 'UPDATE')
       AND NOT has_column_privilege('anon', 'public.bands', 'gig_not_needed', 'SELECT')
       AND NOT has_column_privilege('anon', 'public.bands', 'gig_not_needed', 'UPDATE')
UNION ALL
SELECT 'rows are written by the admins alone',
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.bands'::regclass);
