-- Is 327 live, whole? Read only, changes nothing. Every row must be ok = true.
--   npx supabase db query --remote=elvlzpowkohjbhxjasvd --yes -f supabase/checks/327_my_songs_proposals.sql
-- The last row is information: how many versions wait for an admin.
SELECT 'a whole version is a kind of suggestion' AS what,
       (SELECT pg_get_constraintdef(oid) LIKE '%version%' FROM pg_constraint WHERE conrelid = 'public.song_suggestions'::regclass AND conname = 'song_suggestions_kind_check') AS ok,
       NULL::bigint AS n
UNION ALL
SELECT 'no app inserts one by itself',
       (SELECT with_check NOT LIKE '%version%' FROM pg_policies WHERE schemaname = 'public' AND tablename = 'song_suggestions' AND policyname = 'song_suggestions_insert')
       AND (SELECT count(*) = 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'song_suggestions' AND policyname = 'song_suggestions_not_by_hand' AND permissive = 'RESTRICTIVE' AND cmd = 'INSERT' AND with_check LIKE '%NOT from_my_songs%'), NULL
UNION ALL
SELECT 'the five live functions know it, with the size limits',
       (SELECT count(*) = 5 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND (
             (proname = 'bw_trg_song_suggestion_fill' AND prosrc LIKE '%NEW.kind = ''version''%' AND prosrc LIKE '%bw_song_proposal_fits%')
          OR (proname = 'bw_song_suggestion_text' AND prosrc LIKE '%version.title%' AND prosrc LIKE '%version.body%')
          OR (proname = 'bw_trg_song_suggested' AND prosrc LIKE '%from_my_songs%')
          OR (proname = 'bw_review_song_suggestion' AND prosrc LIKE '%Update BandWith to review this%')
          OR (proname = 'bw_notify_song_updated' AND prosrc LIKE '%bw_song_proposed_quietly%' AND prosrc LIKE '%g.reviewed_by = v_uid%'))), NULL
UNION ALL
SELECT 'the two calls are for people signed in, the inner ones for nobody',
       (SELECT count(*) = 2 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_propose_song', 'bw_review_song_version')
           AND has_function_privilege('authenticated', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE'))
       AND NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('bw_accept_song_parts', 'bw_suggest_my_song', 'bw_pick_song_parts', 'bw_keep_voice_parts', 'bw_tidy_voice_lines', 'bw_whole_line_voice', 'bw_is_lyric_heading', 'bw_without_chords', 'bw_song_proposal_fits', 'bw_take_back_my_proposal')
           AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))), NULL
UNION ALL
SELECT 'a song proposed from My songs is for the admins until accepted',
       (SELECT count(*) = 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'songs' AND policyname = 'songs_proposed_admins_only' AND permissive = 'RESTRICTIVE' AND cmd = 'SELECT'), NULL
UNION ALL
SELECT 'what waits goes with the place, my song or my leaving; sent again, no push',
       (SELECT count(*) = 4 FROM pg_trigger WHERE tgenabled <> 'D' AND (tgrelid, tgname) IN (('public.bands'::regclass, 'bw_my_songs_going'), ('public.band_members'::regclass, 'bw_my_songs_left_band'),
          ('public.song_links'::regclass, 'bw_my_songs_link_gone'), ('public.notifications'::regclass, 'bw_notifications_my_songs_again'))), NULL
UNION ALL
SELECT 'versions waiting for an admin', true, (SELECT count(*) FROM public.song_suggestions WHERE kind = 'version' AND status = 'pending');
