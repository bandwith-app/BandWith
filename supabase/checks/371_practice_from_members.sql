-- Is 371 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/371_practice_from_members.sql
SELECT 'what a member keeps to practice is read by them only' AS what,
       (SELECT count(*) = 2 FROM pg_policies WHERE schemaname = 'public' AND permissive = 'RESTRICTIVE' AND cmd = 'ALL'
           AND policyname IN ('rehearsal_notes_only_mine', 'rehearsal_note_assignees_only_mine') AND strpos(qual, 'only_me') > 0 AND strpos(with_check, 'only_me') > 0)
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rehearsal_notes_only_me_is_an_ask' AND convalidated) AS ok
UNION ALL
SELECT 'nobody can turn it into the band''s, or write whose idea it was',
       NOT has_column_privilege('authenticated', 'public.rehearsal_notes', 'only_me', 'UPDATE') AND NOT has_column_privilege('authenticated', 'public.rehearsal_notes', 'idea_by', 'INSERT')
       AND NOT has_column_privilege('authenticated', 'public.rehearsal_notes', 'ideas', 'UPDATE') AND has_column_privilege('authenticated', 'public.rehearsal_notes', 'only_me', 'INSERT')
UNION ALL
SELECT 'an idea for the band can be suggested',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'song_suggestions_kind_check' AND strpos(pg_get_constraintdef(oid), 'practice') > 0)
       AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND policyname = 'song_suggestions_insert' AND strpos(with_check, 'practice') > 0)
UNION ALL
SELECT 'every line is in the live functions',
       NOT EXISTS (SELECT 1 FROM public.bw_371_lines() l WHERE strpos(pg_get_functiondef(l.fn::regprocedure), l.now) = 0)
UNION ALL
SELECT 'the ask answers its ideas, and no app can call its functions',
       (SELECT count(*) = 2 FROM pg_trigger WHERE tgenabled <> 'D' AND tgname IN ('rehearsal_note_assignees_idea_taken', 'rehearsal_note_assignees_mine_gone'))
       AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
                          AND p.proname IN ('bw_trg_practice_idea_taken', 'bw_trg_note_mine_gone', 'bw_practice_idea', 'bw_practice_ideas_off', 'bw_practice_name_gone', 'bw_371_lines')
                          AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE')));
