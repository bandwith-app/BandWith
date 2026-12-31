-- Stops the run when one of the migrations App 2.0 and 2.1 go out with is not in: the journeys
-- would then try an app that nobody gets.
\set ON_ERROR_STOP on
DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(what, ', ') INTO missing FROM (VALUES
    ('320 song_scores', to_regclass('public.song_scores') IS NOT NULL),
    ('323 bw_notify_setlist', to_regprocedure('public.bw_notify_setlist(uuid)') IS NOT NULL),
    ('323 bw_joined_name', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_joined_name')),
    ('325 bands.personal_owner', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bands' AND column_name = 'personal_owner')),
    ('326 song_links', to_regclass('public.song_links') IS NOT NULL),
    ('327 song_suggestions.from_my_songs', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'song_suggestions' AND column_name = 'from_my_songs')),
    ('327 bw_propose_song', EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'bw_propose_song')),
    ('330 setlist_songs.key', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'setlist_songs' AND column_name = 'key')),
    ('331 song_page_prefs', to_regclass('public.song_page_prefs') IS NOT NULL),
    ('332 its two switches on', (SELECT count(*) = 2 FROM public.app_flags WHERE key IN ('song_page_v2', 'my_songs') AND enabled)),
    ('333 songs.band_marks', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'band_marks')),
    ('334 song_personal_marks', to_regclass('public.song_personal_marks') IS NOT NULL),
    ('335 songs.other_audio_url', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'other_audio_url')),
    ('336 song_pages', to_regclass('public.song_pages') IS NOT NULL),
    ('336 its switch on', EXISTS (SELECT 1 FROM public.app_flags WHERE key = 'song_pages' AND enabled)),
    ('337 song_notice_queue', to_regclass('public.song_notice_queue') IS NOT NULL),
    ('360 songs.track_plan', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'songs' AND column_name = 'track_plan')),
    ('361 band_plug_ins, band_plug_asks', to_regclass('public.band_plug_ins') IS NOT NULL AND to_regclass('public.band_plug_asks') IS NOT NULL),
    ('361 bw_ask_plug_in, bw_set_plug_in', (SELECT count(DISTINCT proname) = 2 FROM pg_proc WHERE proname IN ('bw_ask_plug_in', 'bw_set_plug_in'))),
    ('362 bw_my_stage_units', EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'bw_my_stage_units')),
    ('363 bands.count_in_by', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bands' AND column_name = 'count_in_by')),
    ('364 bands.gig_not_needed', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'bands' AND column_name = 'gig_not_needed')),
    ('365 song_band_pencil_marks', to_regclass('public.song_band_pencil_marks') IS NOT NULL),
    ('366 setlist_songs.set_name', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'setlist_songs' AND column_name = 'set_name')),
    ('369 bw_stage_manager_notify_confirmed', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'bw_stage_manager_notify_confirmed')),
    ('370 rehearsal_note_assignees_asked', EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'rehearsal_note_assignees_asked')),
    ('371 rehearsal_notes.only_me', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rehearsal_notes' AND column_name = 'only_me'))
  ) v(what, there) WHERE NOT there;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Not in the database: %', missing; END IF;
END $$;

-- A quote's PDF is taken only from Supabase's own address (099, 176, 183, 185). Here that address is
-- this server's; the band's folder and the file's name are checked as everywhere.
DO $$
DECLARE
  f record;
  n int := 0;
BEGIN
  FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
            WHERE s.nspname = 'public' AND p.prokind = 'f' AND strpos(p.prosrc, '^https://[a-z0-9-]+\.supabase\.co/storage/') > 0 LOOP
    EXECUTE replace(pg_get_functiondef(f.oid), '^https://[a-z0-9-]+\.supabase\.co/storage/', '^http://127\.0\.0\.1:54321/storage/');
    n := n + 1;
  END LOOP;
  IF n = 0 THEN RAISE EXCEPTION 'No check of the PDF address found'; END IF;
  IF (SELECT data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'quotes' AND column_name = 'status') <> 'text' THEN
    RAISE EXCEPTION 'quotes.status is not text';
  END IF;
END $$;
