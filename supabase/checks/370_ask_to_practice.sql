-- Is 370 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/370_ask_to_practice.sql
SELECT 'a note can have no rehearsal behind it, only for people' AS what,
       NOT (SELECT attnotnull FROM pg_attribute WHERE attrelid = 'public.rehearsal_notes'::regclass AND attname = 'event_id')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rehearsal_notes_ask_to_people' AND convalidated) AS ok
UNION ALL
SELECT 'only an admin writes one',
       (SELECT count(*) = 2 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rehearsal_notes'
           AND policyname IN ('rehearsal_notes_insert', 'rehearsal_notes_update') AND strpos(with_check, 'bw_is_band_admin') > 0 AND strpos(with_check, 'event_id IS NULL') > 0)
UNION ALL
SELECT 'they are told, a rehearsal''s note stays one, a deleted song takes its asks',
       (SELECT count(*) = 3 FROM pg_trigger WHERE tgenabled <> 'D' AND tgname IN ('rehearsal_note_assignees_asked', 'rehearsal_notes_kind_stays', 'rehearsal_notes_song_gone'))
UNION ALL
SELECT 'no app can call its functions',
       NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                      AND p.proname IN ('bw_trg_practice_asked', 'bw_trg_note_kind_stays', 'bw_trg_ask_song_gone', 'bw_practice_text')
                      AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE')));
