-- 325 (Dec 25): My songs. Each musician gets a private place for songs and setlists of their own.
--
-- The place is a row of bands with its owner written on it (bands.personal_owner) and NO row in
-- band_members. Songs, setlists, lyrics, files and scores in it are ordinary ones, so everything
-- the app does for a band's song works for a person's own, under the rules already there:
--   the four questions every rule asks (is member, is admin, my bands, my admin bands)
--   also say yes to the owner of the place, and to nobody else.
-- With no member row, whatever counts or lists bands through their members (the band switcher,
-- plan limits, the quiet-band email, deleting an account, Bandleader) never sees it.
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
--
-- The place is made by bw_my_space(true), the first time it is needed, one per person. The apps
-- can't write personal_owner, and can't rename or delete the place (those rules read members).
-- The bands rows seen by an app: none of these, not even one's own (no member row, no created_by).
--
-- Redefined, from the bodies live on Dec 25 (042, 047 and later; compared with production):
--   bw_is_band_member, bw_is_band_admin, bw_my_band_ids, bw_my_admin_band_ids: one more way to
--   answer yes, the rest word for word. Not touched: is_user_band_admin, get_user_band_ids
--   (they guard the bands row itself).
-- bw_checkout_offer: one call changed in the body that is live (read, not copied): who asks must be
--   an admin among the band's members. While My songs is open it is the app's current "band", so a
--   sheet about plans could ask for it; it answers 'not_admin' and nobody pays for nothing.
-- Three triggers on bands (first admin, plan limit, early months) are the same functions, made
-- again with WHEN (personal_owner IS NULL). 323 and 324 redefine none of these; 324 reads the
-- members, and a personal place has none and can have no chat.
--
-- Additive: no row is changed. Older apps never see the place. Run twice: same result.
-- Deleting an account needs 328, which goes in together with this one.
--
-- Undo (first remove the places, with their songs: only if the owners say so):
--   DELETE FROM public.bands WHERE personal_owner IS NOT NULL;
--   DO $$ DECLARE t regclass; BEGIN FOR t IN SELECT tgrelid::regclass FROM pg_trigger WHERE tgname = 'aa_bw_personal_band'
--     LOOP EXECUTE format('DROP TRIGGER aa_bw_personal_band ON %s', t); END LOOP; END $$;
--   the four functions from their last migrations (118 and 047), the three triggers without WHEN;
--   bw_checkout_offer from 311;
--   DROP FUNCTION public.bw_my_space(boolean), public.bw_guard_personal_bands(),
--     public.bw_trg_personal_band(), public.bw_personal_band_tables();
--   DROP TRIGGER aa_bw_personal_owner ON public.bands; DROP FUNCTION public.bw_trg_personal_owner();
--   ALTER TABLE public.bands DROP COLUMN personal_owner;
-- Check: supabase/checks/325_my_songs.sql.
-- Tests: supabase/tests/my_songs_space.pglite.mjs, my_songs_counts.pglite.mjs

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.bands ADD COLUMN IF NOT EXISTS personal_owner uuid REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS bands_personal_owner_key ON public.bands (personal_owner) WHERE personal_owner IS NOT NULL;
COMMENT ON COLUMN public.bands.personal_owner IS 'Set: not a band but this person''s own songs (My songs, 325). Every count or list of bands leaves these out.';

-- ── The four questions ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bw_is_band_member(p_band_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM band_members
    WHERE band_id = p_band_id AND user_id = p_user_id AND COALESCE(is_active, true)
  ) OR EXISTS (SELECT 1 FROM bands WHERE id = p_band_id AND personal_owner = p_user_id);
$function$;

CREATE OR REPLACE FUNCTION public.bw_is_band_admin(p_band_id uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM band_members
    WHERE band_id = p_band_id AND user_id = p_user_id
      AND role = 'admin' AND COALESCE(is_active, true)
  ) OR EXISTS (SELECT 1 FROM bands WHERE id = p_band_id AND personal_owner = p_user_id);
$function$;

CREATE OR REPLACE FUNCTION public.bw_my_band_ids()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_agg(band_id::text), '{}')
  FROM (
    SELECT band_id FROM band_members
    WHERE user_id = auth.uid() AND COALESCE(is_active, true)
    UNION ALL
    SELECT id FROM bands WHERE personal_owner = auth.uid()
  ) mine;
$function$;

CREATE OR REPLACE FUNCTION public.bw_my_admin_band_ids()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_agg(band_id::text), '{}')
  FROM (
    SELECT band_id FROM band_members
    WHERE user_id = auth.uid() AND role = 'admin' AND COALESCE(is_active, true)
    UNION ALL
    SELECT id FROM bands WHERE personal_owner = auth.uid()
  ) mine;
$function$;

-- No plan for a personal place: only the admins among a band's members are offered one.
DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.bw_checkout_offer(uuid, text)'::regprocedure);
  v_old text := 'IF NOT public.bw_is_band_admin(p_band_id, v_uid) THEN';
  v_new text := 'IF NOT public.is_user_band_admin(v_uid, p_band_id) THEN';
BEGIN
  IF strpos(v_def, v_new) = 0 THEN
    IF strpos(v_def, v_old) = 0 THEN
      RAISE EXCEPTION '325: bw_checkout_offer doesn''t ask who is an admin where 311 left it';
    END IF;
    EXECUTE replace(v_def, v_old, v_new);
  END IF;
END
$do$;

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
