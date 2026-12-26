-- Stops the run when one of the migrations App 2.0 goes out with is not in: the journeys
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
    ('332 its two switches on', (SELECT count(*) = 2 FROM public.app_flags WHERE key IN ('song_page_v2', 'my_songs') AND enabled))
  ) v(what, there) WHERE NOT there;
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'Not in the database: %', missing; END IF;
END $$;
