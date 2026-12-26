-- 332: App 2.0 is on for everybody (docs/flags.md). The new song page and My
-- songs each get a row in app_flags (173), so either can be turned off for
-- everyone without a new app. The app is ON with no row too: these rows only
-- make the one-line switch-off an UPDATE. Additive; needs 173.

BEGIN;

INSERT INTO public.app_flags (key, enabled, note) VALUES
  ('song_page_v2', true, '2.0: the song page that opens on the music, the one editor'),
  ('my_songs',     true, '2.0: each musician''s own songs beside the bands''')
ON CONFLICT (key) DO NOTHING;

COMMIT;
