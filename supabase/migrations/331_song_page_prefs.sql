-- 331 (Repertoire 2.0): how a person reads their songs, on every device of theirs.
--
-- `prefs`: the view songs open on, what the app has learned of it (and the views they said no to),
-- the chords over the words, how many times the menus were opened by hand. What belongs to a device
-- (text size, Fit the screen, a song's own key) stays on it.
--
-- Only its owner reads or writes it: never a band, never an admin. Deleted with the account.
-- Additive. The app works without it: the choices stay on the device.
-- Quiet hour; on lock timeout nothing is applied, run it again.
--
-- To take it off (the choices kept in accounts go with it; each device keeps its own copy):
-- @undo
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TABLE IF EXISTS public.song_page_prefs;
-- COMMIT;
-- @end
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.song_page_prefs (
  user_id    uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  prefs      jsonb NOT NULL DEFAULT '{}'::jsonb
             CONSTRAINT song_page_prefs_shape CHECK (jsonb_typeof(prefs) = 'object' AND octet_length(prefs::text) <= 8192),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.song_page_prefs IS 'How a person reads their songs, on every device of theirs. Owner only (331).';

ALTER TABLE public.song_page_prefs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.song_page_prefs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.song_page_prefs TO authenticated;
GRANT ALL ON public.song_page_prefs TO service_role;

DROP POLICY IF EXISTS song_page_prefs_own ON public.song_page_prefs;
CREATE POLICY song_page_prefs_own ON public.song_page_prefs
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

COMMIT;
