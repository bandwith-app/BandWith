-- 325 (Dec 25): My songs. Each musician gets a private place for songs and setlists of their own.
--
-- The place is a row of bands with its owner written on it (bands.personal_owner) and NO row in
-- band_members. Songs, setlists, lyrics, files and scores in it are ordinary ones, so everything
-- the app does for a band's song works for a person's own, under the rules already there:
--   the four questions every rule asks (is member, is admin, my bands, my admin bands)
--   also say yes to the owner of the place, and to nobody else.
-- With no member row, whatever counts or lists bands through their members (the band switcher,
-- plan limits, the quiet-band email, Bandleader) never sees it.
--
-- What it is not: a band. A trigger on every table with a band_id keeps out all that belongs to a
-- band's life (members, gigs, chats, money, plans...):
--   songs and all that hangs from them, setlists, folders   allowed (bw_personal_band_tables)
--   notifications, band_plans, band_usage                   dropped quietly: server sweeps write
--                                                           them for many bands in one go
--   anything else                                           refused ('personal_space')
-- A table added later is refused too once its migration calls bw_guard_personal_bands(); the test
-- my_songs_counts.pglite.mjs fails until it does. To let a person keep something else there one day
-- (their own dates, say), add its table to bw_personal_band_tables() and call it again.
-- Files the same way: a place holds song files and scores. A logo, a quote (both public) or a band
-- file is refused, whatever bucket comes next too.
--
-- The place is made by bw_my_space(true), the first time it is needed, one per person. The apps
-- can't write personal_owner, and can't rename or delete the place (those rules read members).
-- The bands rows seen by an app: none of these, not even one's own (no member row, no created_by).
--
-- Seven functions get one more line in the body that is live (read, not copied; if it isn't as
-- expected, nothing is applied):
--   bw_is_band_member, bw_is_band_admin, bw_my_band_ids, bw_my_admin_band_ids (042, 047, 073)
--     one more way to answer yes. Not touched: is_user_band_admin, get_user_band_ids (they guard
--     the bands row itself).
--   bw_checkout_offer (311): who asks must be an admin among the band's members. While My songs is
--     open it is the app's current "band", so a sheet about plans could ask for it; it answers
--     'not_admin' and nobody pays for nothing.
--   bw_account_deletion_begin, bw_prepare_account_deletion (180): deleting an account takes the
--     place with it. Without this it would still go with the person (ON DELETE CASCADE), but its id
--     would not be noted and its files would stay in Storage for good. delete-account already
--     empties the folders of every id noted there, now or in the server job if it is cut short.
--     The place never stops a deletion and never makes one wait: it has nobody else in it.
-- Three triggers on bands (first admin, plan limit, early months) are the same functions, made
-- again with WHEN (personal_owner IS NULL).
--
-- Locks: the tables with a band_id first, Storage's next, bands last and for a moment. For a quiet
-- hour: on "lock timeout" or "deadlock detected" nothing is applied; run it again.
--
-- Additive: no row is changed. Older apps never see the place. Run twice: same result.
-- No Edge Function is needed; owner-stats goes out with it (My songs is no active band).
--
-- Undo, only if the owners say so: the places go, with their songs.
--   1. If 327 and 326 are in, undo them first (theirs is written there).
--   2. Note the ids, then empty the folder of each in Storage (song-files/<id>/, song-scores/<id>/;
--      band-files, band-branding and quotes/quotes hold none): the rows alone would leave the files.
--        SELECT id FROM public.bands WHERE personal_owner IS NOT NULL;
--   3. All of this, in one go (my_songs_space.pglite.mjs runs it and compares the whole schema):
-- @undo
-- BEGIN;
-- DO $u$
-- DECLARE
--   r record;
--   v_def text;
-- BEGIN
--   IF to_regclass('public.song_links') IS NOT NULL THEN
--     RAISE EXCEPTION 'undo 327 and 326 first';
--   END IF;
--   -- The functions as they were, before anything they read goes: an account can always be deleted.
--   FOR r IN SELECT * FROM (VALUES
--     ('public.bw_account_deletion_begin(uuid)', E'\n  -- 325: and their My songs, which has no member row.\n  v_solo := v_solo || ARRAY(SELECT b.id FROM public.bands b WHERE b.personal_owner = p_uid);', ''),
--     ('public.bw_prepare_account_deletion(uuid)', E'    -- 325: their My songs, or a band as below (AND goes before OR).\n    WHERE b.personal_owner = p_uid OR ', '    WHERE '),
--     ('public.bw_is_band_member(uuid, uuid)', ' OR EXISTS (SELECT 1 FROM bands WHERE id = p_band_id AND personal_owner = p_user_id)', ''),
--     ('public.bw_is_band_admin(uuid, uuid)', ' OR EXISTS (SELECT 1 FROM bands WHERE id = p_band_id AND personal_owner = p_user_id)', ''),
--     ('public.bw_my_band_ids()', ' || ARRAY(SELECT id::text FROM bands WHERE personal_owner = auth.uid())', ''),
--     ('public.bw_my_admin_band_ids()', ' || ARRAY(SELECT id::text FROM bands WHERE personal_owner = auth.uid())', ''),
--     ('public.bw_checkout_offer(uuid, text)', 'public.is_user_band_admin(v_uid, p_band_id)', 'public.bw_is_band_admin(p_band_id, v_uid)')
--   ) x(fn, added, was) LOOP
--     v_def := pg_get_functiondef(r.fn::regprocedure);
--     IF strpos(v_def, r.added) = 0 THEN
--       RAISE EXCEPTION '% is not as 325 left it', r.fn;
--     END IF;
--     EXECUTE replace(v_def, r.added, r.was);
--   END LOOP;
-- END
-- $u$;
-- DELETE FROM public.bands WHERE personal_owner IS NOT NULL;
-- DO $u$
-- DECLARE
--   t regclass;
-- BEGIN
--   FOR t IN SELECT tgrelid::regclass FROM pg_trigger WHERE tgname = 'aa_bw_personal_band' LOOP
--     EXECUTE format('DROP TRIGGER aa_bw_personal_band ON %s', t);
--   END LOOP;
-- END
-- $u$;
-- DROP POLICY bw_place_uploads_insert ON storage.objects;
-- DROP POLICY bw_place_uploads_update ON storage.objects;
-- DROP TRIGGER aa_bw_personal_owner ON public.bands;
-- DROP TRIGGER aa_bw_personal_owner_new ON public.bands;
-- DROP TRIGGER on_band_created ON public.bands;
-- DROP TRIGGER bw_plan_bands ON public.bands;
-- DROP TRIGGER bw_early_months_new_band ON public.bands;
-- CREATE TRIGGER on_band_created AFTER INSERT ON public.bands FOR EACH ROW EXECUTE FUNCTION public.handle_new_band();
-- CREATE TRIGGER bw_plan_bands BEFORE INSERT ON public.bands FOR EACH ROW EXECUTE FUNCTION public.bw_trg_plan_bands();
-- CREATE TRIGGER bw_early_months_new_band AFTER INSERT ON public.bands FOR EACH ROW EXECUTE FUNCTION public.bw_trg_early_months_new_band();
-- DROP FUNCTION public.bw_my_space(boolean), public.bw_guard_personal_bands(), public.bw_trg_personal_band(),
--   public.bw_personal_band_tables(), public.bw_trg_personal_owner(), public.bw_place_upload_ok(text, text);
-- ALTER TABLE public.bands DROP COLUMN personal_owner;
-- COMMIT;
-- @end
-- Check: supabase/checks/325_my_songs.sql.
-- Tests: supabase/tests/my_songs_space.pglite.mjs, my_songs_counts.pglite.mjs

BEGIN;
SET LOCAL lock_timeout = '5s';

-- ── What a personal place may hold ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_personal_band_tables()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT ARRAY['songs', 'setlists', 'song_folders', 'song_scores',
               -- the record keeping of songs' files (197)
               'song_file_adoptions', 'song_file_band_scan', 'song_file_copies', 'song_file_orphan_seen', 'song_file_removals'];
$$;

CREATE OR REPLACE FUNCTION public.bw_trg_personal_band()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM bands b WHERE b.id = NEW.band_id AND b.personal_owner IS NOT NULL) THEN
    IF TG_ARGV[0] = 'drop' THEN
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'personal_space' USING ERRCODE = 'P0001', DETAIL = TG_TABLE_NAME,
      HINT = 'My songs holds songs and setlists only.';
  END IF;
  RETURN NEW;
END;
$$;

/* Puts the guard on every table with a band_id, but the allowed ones. A migration that adds such a
   table, or changes bw_personal_band_tables(), ends with SELECT public.bw_guard_personal_bands(); */
CREATE OR REPLACE FUNCTION public.bw_guard_personal_bands()
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  r record;
  v_n integer := 0;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS tbl, c.relname::text AS name,
           (SELECT encode(t.tgargs, 'escape') FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgname = 'aa_bw_personal_band') AS now_mode,
           CASE WHEN c.relname::text = ANY (public.bw_personal_band_tables()) THEN NULL
                WHEN c.relname IN ('notifications', 'band_plans', 'band_usage') THEN 'drop'
                ELSE 'refuse' END AS mode
      FROM pg_class c
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'band_id' AND a.atttypid = 'uuid'::regtype AND NOT a.attisdropped
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
     ORDER BY c.relname
  LOOP
    -- Right already: not locked again.
    CONTINUE WHEN r.now_mode IS NOT DISTINCT FROM r.mode || '\000';
    IF r.now_mode IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER aa_bw_personal_band ON %s', r.tbl);
    END IF;
    IF r.mode IS NOT NULL THEN
      EXECUTE format('CREATE TRIGGER aa_bw_personal_band BEFORE INSERT OR UPDATE OF band_id ON %s FOR EACH ROW WHEN (NEW.band_id IS NOT NULL) EXECUTE FUNCTION public.bw_trg_personal_band(%L)', r.tbl, r.mode);
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_personal_band_tables() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_trg_personal_band() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bw_guard_personal_bands() FROM PUBLIC, anon, authenticated;
SELECT public.bw_guard_personal_bands();

-- ── What it may keep in Storage ─────────────────────────────────────────────
/** False for a file of my place anywhere but among the songs' files and scores. The buckets' own
    rules let a band's admin in, and I'm the admin of my place: this one takes the rest away. */
CREATE OR REPLACE FUNCTION public.bw_place_upload_ok(p_bucket text, p_name text)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN p_bucket IN ('song-files', 'song-scores')
      OR NOT EXISTS (SELECT 1 FROM bands b WHERE b.personal_owner = auth.uid() AND b.id::text = ANY (string_to_array(p_name, '/')));
END;
$$;
REVOKE ALL ON FUNCTION public.bw_place_upload_ok(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_place_upload_ok(text, text) TO authenticated;
DROP POLICY IF EXISTS bw_place_uploads_insert ON storage.objects;
CREATE POLICY bw_place_uploads_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.bw_place_upload_ok(bucket_id, name));
DROP POLICY IF EXISTS bw_place_uploads_update ON storage.objects;
CREATE POLICY bw_place_uploads_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (true) WITH CHECK (public.bw_place_upload_ok(bucket_id, name));

-- ── The owner, on the bands row ─────────────────────────────────────────────
ALTER TABLE public.bands ADD COLUMN IF NOT EXISTS personal_owner uuid REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS bands_personal_owner_key ON public.bands (personal_owner) WHERE personal_owner IS NOT NULL;
COMMENT ON COLUMN public.bands.personal_owner IS 'Set: not a band but this person''s own songs (My songs, 325). Every count or list of bands leaves these out.';

-- ── A new band's triggers: not for a personal place ─────────────────────────
DROP TRIGGER IF EXISTS on_band_created ON public.bands;
CREATE TRIGGER on_band_created AFTER INSERT ON public.bands
  FOR EACH ROW WHEN (NEW.personal_owner IS NULL) EXECUTE FUNCTION public.handle_new_band();
DROP TRIGGER IF EXISTS bw_plan_bands ON public.bands;
CREATE TRIGGER bw_plan_bands BEFORE INSERT ON public.bands
  FOR EACH ROW WHEN (NEW.personal_owner IS NULL) EXECUTE FUNCTION public.bw_trg_plan_bands();
DROP TRIGGER IF EXISTS bw_early_months_new_band ON public.bands;
CREATE TRIGGER bw_early_months_new_band AFTER INSERT ON public.bands
  FOR EACH ROW WHEN (NEW.personal_owner IS NULL) EXECUTE FUNCTION public.bw_trg_early_months_new_band();

-- ── The owner is written once, by bw_my_space ───────────────────────────────
-- Not SECURITY DEFINER: current_user is who writes (an app's role, or the function's owner).
CREATE OR REPLACE FUNCTION public.bw_trg_personal_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  -- For everyone: a band never becomes a personal place, nor a place a band or someone else's.
  IF TG_OP = 'UPDATE' OR current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'personal_owner can''t be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_personal_owner() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS aa_bw_personal_owner ON public.bands;
DROP TRIGGER IF EXISTS aa_bw_personal_owner_new ON public.bands;
CREATE TRIGGER aa_bw_personal_owner BEFORE UPDATE ON public.bands
  FOR EACH ROW WHEN (NEW.personal_owner IS DISTINCT FROM OLD.personal_owner) EXECUTE FUNCTION public.bw_trg_personal_owner();
CREATE TRIGGER aa_bw_personal_owner_new BEFORE INSERT ON public.bands
  FOR EACH ROW WHEN (NEW.personal_owner IS NOT NULL) EXECUTE FUNCTION public.bw_trg_personal_owner();

-- ── One more line in seven live functions ───────────────────────────────────
DO $do$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- The four questions: also yes to the owner of the place.
    ('public.bw_is_band_member(uuid, uuid)',
     $a$AND COALESCE(is_active, true)
  );$a$,
     $b$AND COALESCE(is_active, true)
  ) OR EXISTS (SELECT 1 FROM bands WHERE id = p_band_id AND personal_owner = p_user_id);$b$),
    ('public.bw_is_band_admin(uuid, uuid)',
     $a$AND COALESCE(is_active, true)
  );$a$,
     $b$AND COALESCE(is_active, true)
  ) OR EXISTS (SELECT 1 FROM bands WHERE id = p_band_id AND personal_owner = p_user_id);$b$),
    ('public.bw_my_band_ids()',
     $a$COALESCE(array_agg(band_id::text), '{}')
$a$,
     $b$COALESCE(array_agg(band_id::text), '{}') || ARRAY(SELECT id::text FROM bands WHERE personal_owner = auth.uid())
$b$),
    ('public.bw_my_admin_band_ids()',
     $a$COALESCE(array_agg(band_id::text), '{}')
$a$,
     $b$COALESCE(array_agg(band_id::text), '{}') || ARRAY(SELECT id::text FROM bands WHERE personal_owner = auth.uid())
$b$),
    -- No plan for a place: only the admins among a band's members are offered one.
    ('public.bw_checkout_offer(uuid, text)',
     $a$IF NOT public.bw_is_band_admin(p_band_id, v_uid) THEN$a$,
     $b$IF NOT public.is_user_band_admin(v_uid, p_band_id) THEN$b$),
    -- Deleting the account: the place is noted, then goes with the bands that go.
    ('public.bw_account_deletion_begin(uuid)',
     $a$o.user_id <> p_uid AND coalesce(o.is_active, true));

  INSERT INTO public.account_deletions_pending AS p (user_id, started_at, band_ids)$a$,
     $b$o.user_id <> p_uid AND coalesce(o.is_active, true));
  -- 325: and their My songs, which has no member row.
  v_solo := v_solo || ARRAY(SELECT b.id FROM public.bands b WHERE b.personal_owner = p_uid);

  INSERT INTO public.account_deletions_pending AS p (user_id, started_at, band_ids)$b$),
    ('public.bw_prepare_account_deletion(uuid)',
     $a$    DELETE FROM bands b
    WHERE EXISTS (SELECT 1 FROM band_members me WHERE$a$,
     $b$    DELETE FROM bands b
    -- 325: their My songs, or a band as below (AND goes before OR).
    WHERE b.personal_owner = p_uid OR EXISTS (SELECT 1 FROM band_members me WHERE$b$)
  ) AS x(fn, was, now)
  LOOP
    v_def := pg_get_functiondef(r.fn::regprocedure);
    CONTINUE WHEN strpos(v_def, r.now) > 0;
    IF (length(v_def) - length(replace(v_def, r.was, ''))) / length(r.was) <> 1 THEN
      RAISE EXCEPTION '325: % is not as expected', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now);
  END LOOP;
END
$do$;

-- ── My place ────────────────────────────────────────────────────────────────
/** The caller's own place, or null while there is none. p_create makes it. */
CREATE OR REPLACE FUNCTION public.bw_my_space(p_create boolean DEFAULT false)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO v_id FROM bands WHERE personal_owner = v_uid;
  IF v_id IS NULL AND coalesce(p_create, false) THEN
    -- Two devices at once: the second finds the first's.
    INSERT INTO bands (name, personal_owner) VALUES ('My songs', v_uid)
    ON CONFLICT (personal_owner) WHERE personal_owner IS NOT NULL DO NOTHING;
    SELECT id INTO v_id FROM bands WHERE personal_owner = v_uid;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_my_space(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_my_space(boolean) TO authenticated;

COMMIT;
