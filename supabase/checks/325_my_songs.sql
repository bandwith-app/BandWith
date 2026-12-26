-- Is 325 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/325_my_songs.sql
-- The last row is information: how many people have a My songs place.
-- A grant to write the whole bands table reaches the new column too: the two triggers refuse it then.
SELECT 'the owner is written on the band, and the apps can''t read it or write it' AS what,
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bands' AND column_name = 'personal_owner')
       AND NOT EXISTS (SELECT 1 FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'bands'
                          AND column_name = 'personal_owner' AND grantee IN ('anon', 'authenticated', 'PUBLIC') AND privilege_type = 'SELECT')
       AND (SELECT count(*) = 2 FROM pg_trigger WHERE tgrelid = 'public.bands'::regclass AND tgname IN ('aa_bw_personal_owner', 'aa_bw_personal_owner_new') AND tgenabled <> 'D') AS ok,
       NULL::bigint AS n
UNION ALL
SELECT 'the four questions know the owner',
       (SELECT count(*) = 4 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc LIKE '%personal_owner%'
           AND proname IN ('bw_is_band_member', 'bw_is_band_admin', 'bw_my_band_ids', 'bw_my_admin_band_ids')), NULL
UNION ALL
SELECT 'a new band''s triggers skip it',
       (SELECT count(*) = 3 FROM pg_trigger WHERE tgrelid = 'public.bands'::regclass AND pg_get_triggerdef(oid) LIKE '%personal_owner IS NULL%'
           AND tgname IN ('on_band_created', 'bw_plan_bands', 'bw_early_months_new_band')), NULL
UNION ALL
-- False: a table with a band_id was added without SELECT public.bw_guard_personal_bands().
SELECT 'every other table with a band_id refuses it',
       NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'band_id' AND a.atttypid = 'uuid'::regtype AND NOT a.attisdropped
                    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
                      AND NOT c.relname::text = ANY (public.bw_personal_band_tables())
                      AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = 'aa_bw_personal_band' AND t.tgenabled <> 'D')), NULL
UNION ALL
SELECT 'deleting an account takes it',
       (SELECT count(*) = 2 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc LIKE '%personal_owner = p_uid%'
           AND proname IN ('bw_account_deletion_begin', 'bw_prepare_account_deletion')), NULL
UNION ALL
SELECT 'no plan is offered for one',
       (SELECT count(*) = 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'bw_checkout_offer' AND prosrc LIKE '%is_user_band_admin(v_uid, p_band_id)%'), NULL
UNION ALL
SELECT 'its files are songs'' files and scores only',
       (SELECT count(*) = 2 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND permissive = 'RESTRICTIVE'
           AND policyname IN ('bw_place_uploads_insert', 'bw_place_uploads_update')), NULL
UNION ALL
SELECT 'nobody is a member of one',
       NOT EXISTS (SELECT 1 FROM public.bands b JOIN public.band_members m ON m.band_id = b.id WHERE b.personal_owner IS NOT NULL), NULL
UNION ALL
SELECT 'people with a My songs place', true, (SELECT count(*) FROM public.bands WHERE personal_owner IS NOT NULL);
