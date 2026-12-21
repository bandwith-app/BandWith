-- ============================================================================
-- 285: who saved a song last (Dec 20 feedback #251, block 3)
-- ----------------------------------------------------------------------------
-- Two admins edit the same song. The editor saves "only if unchanged": its
-- update carries .eq('updated_at', <as loaded>), so a bandmate's save made
-- meanwhile is never written over. When that happens, the editor shows both
-- versions: "Marta changed these notes", Yours / Marta's, Keep both / Use
-- mine. To say who, it reads songs.updated_by.
--
--   songs.updated_by  the user whose write last changed the row (auth.uid()
--                     at that write); NULL for a server write (no user) and
--                     for songs not changed since 285.
--
-- The trigger sets it on every insert and update, so a client can't send
-- someone else's id. It changes nothing else, and no row is changed by the
-- migration itself (no backfill: nobody is known for older saves; the app
-- then says "Someone changed these notes").
--
-- Access is today's, unchanged (members read songs, admins write them). The
-- column is readable by the band like the rest of the song (SELECT grant,
-- for column grants as in 172/199); it is written only by the trigger: a
-- value a client sends is replaced (the app never sends it). The app reads
-- it only after a save was refused, and retries without it while the column is missing, so
-- it is safe to apply before or after the web build.
--
-- Idempotent; safe to re-run.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.songs ADD COLUMN IF NOT EXISTS updated_by uuid;

COMMENT ON COLUMN public.songs.updated_by IS
  'Who last changed the song (auth.uid() at that write, set by bw_song_updated_by, 285); null = a server write or not changed since 285.';

CREATE OR REPLACE FUNCTION public.bw_trg_song_updated_by()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  -- 285 (12-20 #251): the editor names who saved meanwhile; never what a client sent.
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.bw_trg_song_updated_by() FROM PUBLIC;

DROP TRIGGER IF EXISTS bw_song_updated_by ON public.songs;
CREATE TRIGGER bw_song_updated_by
  BEFORE INSERT OR UPDATE ON public.songs
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_song_updated_by();

GRANT SELECT (updated_by) ON public.songs TO authenticated;

COMMIT;
