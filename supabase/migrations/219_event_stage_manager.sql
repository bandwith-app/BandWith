-- 219 · The stage manager ("Regia") of one event, given to a member (plans L4).
--
-- Until now only the band's admins could lead a gig's Stage mode: send on
-- its private channel (085, 191: bw_stage_topic_allowed with p_lead) and
-- hold the gig's Bluetooth signing key (190: bw_stage_admin_band behind
-- bw_stage_signer and bw_stage_set_signer). An admin can now name one
-- member the stage manager of ONE event: on that event, and only there,
-- that member leads like an admin. Every other event, and every member not
-- named, is as before; admins always can.
--
--   events.stage_manager_user_id   who (NULL: the admins only). Written
--                                  through the events UPDATE policy as it
--                                  is: the band's admins.
--
-- What changes in existing rules (owner OK asked for each):
--   1. GRANT SELECT on the new column (081: members read events by column);
--   2. bw_stage_topic_allowed(…, true): the event's stage manager too;
--   3. bw_stage_admin_band (so bw_stage_signer) and bw_stage_set_signer:
--      the event's stage manager too.
-- Bodies start from the live ones (191's topic helper with 178's quote rule,
-- 190's two functions; read from production on 12-05, identical to the
-- migrations).
--   4. 180's write guard on events (bw_deleting_account_writes) reads the
--      new column too, as 180 asks of a migration that adds one: someone
--      whose account is being deleted cannot be named. Same trigger, same
--      function; its column list comes from 180's catalog, as 180 built it.
--
-- New, nothing existing touched:
--   - bw_is_stage_manager(event): the caller is that event's stage manager,
--     still an active member of its band, and may see the event;
--   - only an active member of the event's band can be named (trigger); a
--     row that arrives naming someone who is not one (a copy of another
--     row: 195 moving one date of a repeating rehearsal; the gig moved to
--     another band) is kept, with nobody named;
--   - the assignment taken away or given to someone else: the gig's signing
--     pair is cleared and its version goes up, as when an admin stops being
--     one (190), so the private key the old stage manager's phone may keep
--     signs nothing members accept;
--   - the stage manager leaves the band (removed, inactive): the events
--     that named them name nobody again (the admins only), and each changes
--     its pair as above. Someone who comes back is a member like any other
--     until an admin names them again.

BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS stage_manager_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.events.stage_manager_user_id IS
  'The member who leads this event''s Stage mode like an admin (219). NULL: the band''s admins only.';

-- 081: members read events by column.
GRANT SELECT (stage_manager_user_id) ON public.events TO authenticated;

-- The caller is this event's stage manager: named on it, still an active
-- member of its band, and may see it (111, 178: never on a quote).
CREATE OR REPLACE FUNCTION public.bw_is_stage_manager(p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  band uuid;
  who uuid;
BEGIN
  IF auth.uid() IS NULL OR p_event_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT e.band_id, e.stage_manager_user_id INTO band, who FROM public.events e WHERE e.id = p_event_id;
  IF band IS NULL OR who IS NULL OR who <> auth.uid() THEN
    RETURN false;
  END IF;
  RETURN public.bw_is_band_member(band) AND public.bw_can_view_event(p_event_id) AND NOT public.bw_event_quote_hidden(p_event_id);
END;
$$;

-- Only ever called from the functions below.
REVOKE EXECUTE ON FUNCTION public.bw_is_stage_manager(uuid) FROM PUBLIC, anon, authenticated;

-- 191's stage topic helper (with 178's rule for members): leading the
-- event's channel is the band's admins', and now its stage manager's.
CREATE OR REPLACE FUNCTION public.bw_stage_topic_allowed(p_topic text, p_lead boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  ev text;
  band uuid;
BEGIN
  IF auth.uid() IS NULL OR p_topic IS NULL THEN
    RETURN false;
  END IF;
  ev := substring(p_topic FROM '^stage:event:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$');
  IF ev IS NULL THEN
    RETURN false;
  END IF;
  SELECT e.band_id INTO band FROM public.events e WHERE e.id = ev::uuid;
  IF band IS NULL THEN
    RETURN false;
  END IF;
  IF p_lead THEN
    -- The member named on this gig (219), then the admins as before (191's
    -- line, kept word for word: supabase/checks reads it).
    IF public.bw_is_stage_manager(ev::uuid) THEN
      RETURN true;
    END IF;
    RETURN public.bw_is_band_admin(band) AND public.bw_can_view_event(ev::uuid);
  END IF;
  RETURN public.bw_is_band_member(band) AND public.bw_can_view_event(ev::uuid) AND NOT public.bw_event_quote_hidden(ev::uuid);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bw_stage_topic_allowed(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_stage_topic_allowed(text, boolean) TO authenticated;

-- 190: the gig's band, when the caller is one of its admins; now also when
-- the caller is the gig's stage manager. bw_stage_signer reads the pair
-- through it, unchanged.
CREATE OR REPLACE FUNCTION public.bw_stage_admin_band(p_event_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  band uuid;
BEGIN
  IF auth.uid() IS NULL OR p_event_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT e.band_id INTO band FROM public.events e WHERE e.id = p_event_id;
  IF band IS NULL OR NOT (public.bw_is_band_admin(band) OR public.bw_is_stage_manager(p_event_id)) THEN
    RETURN NULL;
  END IF;
  RETURN band;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bw_stage_admin_band(uuid) FROM PUBLIC, anon, authenticated;

-- 190's bw_stage_set_signer, for the gig's stage manager too. As it was,
-- but for the two locked re-checks: the caller's membership row is locked
-- whatever its role (a removal waits, or is seen), and the gig's row must
-- still name the caller when they are not an admin (an assignment being
-- taken away waits for this call, and its rotation below then clears the
-- pair stored here; one that committed first is seen, and nothing is stored).
CREATE OR REPLACE FUNCTION public.bw_stage_set_signer(p_event_id uuid, p_public text, p_private text, p_replace_public text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  band uuid;
  pub_bytes bytea;
  priv_bytes bytea;
  pub text;
  priv text;
  ver integer;
  is_admin boolean;
BEGIN
  band := public.bw_stage_admin_band(p_event_id);
  IF band IS NULL THEN
    RETURN NULL;
  END IF;
  -- decode(NULL) is NULL, and NULL passes every length check below.
  IF p_public IS NULL OR p_private IS NULL THEN
    RAISE EXCEPTION 'bad stage key' USING ERRCODE = '22023';
  END IF;
  BEGIN
    pub_bytes := decode(p_public, 'base64');
    priv_bytes := decode(p_private, 'base64');
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'bad stage key' USING ERRCODE = '22023';
  END;
  -- A raw uncompressed P-256 point, and a PKCS#8 P-256 private key.
  IF length(pub_bytes) <> 65 OR get_byte(pub_bytes, 0) <> 4
     OR length(priv_bytes) < 60 OR length(priv_bytes) > 200 THEN
    RAISE EXCEPTION 'bad stage key' USING ERRCODE = '22023';
  END IF;
  -- First the band's row, FOR KEY SHARE: a band being deleted holds it FOR
  -- UPDATE and then locks its members' rows (the cascade), so this waits for
  -- that before it locks a member row, and the two can't deadlock. No
  -- trigger locks the band's row (they take its advisory lock, below), so
  -- nothing else waits on this (Claude on #288).
  PERFORM 1 FROM public.bands b WHERE b.id = band FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- Lock the caller's membership row, so this serialises with a demotion or
  -- a removal (bw_stage_rotate_signer, bw_stage_manager_left). One that
  -- commits first: the locked re-check finds no row, or a member's (READ
  -- COMMITTED re-reads it), and a member must then be the gig's stage
  -- manager (below). One that comes later waits for this call, and its
  -- rotation then clears the pair stored here.
  SELECT bm.role = 'admin' INTO is_admin
    FROM public.band_members bm
   WHERE bm.band_id = band AND bm.user_id = auth.uid()
     AND COALESCE(bm.is_active, true)
   FOR SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- Then the gig's own row, and it must still be that band's: a move to
  -- another band in progress makes this wait, and the re-check under the
  -- lock then finds the new band and stores nothing (Codex on #288). A
  -- member must still be named on it: the assignment being taken away
  -- updates this row, so it waits here, or was seen (219).
  -- FOR SHARE is enough for that (an update of the row conflicts), and it
  -- doesn't block the foreign-key checks of rows pointing at the gig
  -- (bw_stage_key's insert below). Two leaders storing at once both get it;
  -- the stage_keys update then lets only the first pair in (Claude round 7).
  PERFORM 1 FROM public.events e
   WHERE e.id = p_event_id AND e.band_id = band
     AND (COALESCE(is_admin, false) OR e.stage_manager_user_id = auth.uid())
   FOR SHARE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  -- Then the band's advisory lock, shared: a rotation (bw_stage_rotate_signer,
  -- bw_stage_event_moved, 191's key triggers, and 219's two) takes it
  -- exclusive before it looks at the pairs, so a pair stored while a leader
  -- loses the role can't slip past it unseen (READ COMMITTED skips a row
  -- whose committed pair is still empty). An advisory lock, not the band's
  -- row (Claude round 8): a band delete holds that row and cascades into the
  -- members' and gigs' rows the triggers fire on; no delete takes this lock
  -- (191's bw_stage_member_left has the whole order).
  -- Tried, never waited for (Claude round 10): this already holds the member
  -- row and the gig's row, and whoever holds the lock exclusive may need one
  -- of them next (an account being deleted: its membership first, then its
  -- gigs' rows), which would be a cycle. Busy for a moment: the app is told
  -- to ask again (40001; stageBleNative's ask does).
  IF NOT pg_try_advisory_xact_lock_shared(hashtextextended('bw-stage-band:' || band::text, 0)) THEN
    RAISE EXCEPTION 'stage keys are changing, try again' USING ERRCODE = '40001';
  END IF;
  -- The row (and the band key) are made on first use.
  PERFORM public.bw_stage_key(p_event_id);
  UPDATE public.stage_keys
     SET sign_public = p_public, sign_private = p_private,
         sign_version = sign_version + CASE WHEN sign_public IS NULL THEN 0 ELSE 1 END
   WHERE event_id = p_event_id
     AND (sign_public IS NULL OR (p_replace_public IS NOT NULL AND sign_public = p_replace_public));
  SELECT s.sign_public, s.sign_private, s.sign_version INTO pub, priv, ver FROM public.stage_keys s WHERE s.event_id = p_event_id;
  RETURN jsonb_build_object('public', pub, 'private', priv, 'version', ver);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bw_stage_set_signer(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_stage_set_signer(uuid, text, text, text) TO authenticated;

-- Only an active member of the event's band can be named (never on a
-- personal event). Checked when the value is set or changed; a NULL (and
-- the foreign key's SET NULL) always passes.
-- The member's row is read FOR SHARE: naming them and their leaving the
-- band at the same moment wait for each other, so neither misses the other
-- (the one leaving is seen here, or the name is seen by
-- bw_stage_manager_left). Order: the gig's row, then the member's row, both
-- as bw_stage_set_signer holds them (in share mode there). With an account
-- being deleted (its membership first, then its gigs' rows) this can cross
-- like 191's known case: Postgres stops one of the two, and the guard of
-- 180 refuses that name anyway.
-- Not asked for by this write, the row just arrives with it: a new row
-- (195's bw_move_rehearsal_date copies a repeating rehearsal's row whole to
-- move one date), or the gig moved to another band with the name as it was.
-- Then the row is kept with nobody named, instead of the whole write being
-- refused. A new row has no signing pair, and a band move changes the pair
-- by itself (190's bw_stage_event_moved), so nothing else is owed.
CREATE OR REPLACE FUNCTION public.bw_trg_stage_manager_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  is_member boolean := false;
BEGIN
  IF NEW.stage_manager_user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.stage_manager_user_id IS NOT DISTINCT FROM OLD.stage_manager_user_id
     AND NEW.band_id IS NOT DISTINCT FROM OLD.band_id THEN
    RETURN NEW;
  END IF;
  IF NEW.band_id IS NOT NULL THEN
    PERFORM 1 FROM public.band_members m
      WHERE m.band_id = NEW.band_id AND m.user_id = NEW.stage_manager_user_id AND COALESCE(m.is_active, true)
        FOR SHARE;
    is_member := FOUND;
  END IF;
  IF is_member THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' OR NEW.stage_manager_user_id IS NOT DISTINCT FROM OLD.stage_manager_user_id THEN
    NEW.stage_manager_user_id := NULL;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'the stage manager must be an active member of the band' USING ERRCODE = '23514';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bw_trg_stage_manager_member() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_stage_manager_member ON public.events;
CREATE TRIGGER bw_stage_manager_member
  BEFORE INSERT OR UPDATE OF stage_manager_user_id, band_id ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_stage_manager_member();

-- The assignment taken away or given to someone else: the gig's pair goes
-- and its version goes up (as 190's bw_stage_event_moved), so what the old
-- stage manager's phone may still sign is refused, and until an admin or
-- the new stage manager makes the new pair the gig is "pending" (190). Not
-- when the one who was named is an admin of the band: they hold the key as
-- an admin anyway. Only gigs that had a real pair, as in 190.
CREATE OR REPLACE FUNCTION public.bw_stage_manager_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF OLD.stage_manager_user_id IS NOT NULL
     AND NEW.stage_manager_user_id IS DISTINCT FROM OLD.stage_manager_user_id
     AND OLD.band_id IS NOT NULL
     AND NOT public.bw_is_band_admin(OLD.band_id, OLD.stage_manager_user_id) THEN
    -- The band's advisory lock, exclusive, before the key row (191's order:
    -- the gig's row is held already, then the lock, then key rows).
    PERFORM pg_advisory_xact_lock(hashtextextended('bw-stage-band:' || OLD.band_id::text, 0));
    UPDATE public.stage_keys s
       SET sign_public = NULL, sign_private = NULL, sign_version = s.sign_version + 1
     WHERE s.event_id = NEW.id
       AND (s.sign_public IS NOT NULL OR s.sign_version > 1);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bw_stage_manager_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_stage_manager_changed ON public.events;
CREATE TRIGGER bw_stage_manager_changed
  AFTER UPDATE OF stage_manager_user_id ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.bw_stage_manager_changed();

-- The stage manager leaves the band (removed, made inactive, the row moved):
-- the events that named them name nobody again. Each of those rows then
-- goes through bw_stage_manager_changed above, which changes the gig's pair
-- (they are no admin of the band any more, whatever they were). So someone
-- who is invited back is a member like any other: an admin names them again
-- (hub decision 12-06; a name left on the row would have given the role
-- back by itself).
-- Locks: the member's row is held, then each of those gigs' rows, then (in
-- bw_stage_manager_changed) the band's advisory lock and the key row. This
-- trigger fires before 191's bw_stage_member_left and 190's
-- bw_stage_rotate_signer (by name), so for one member leaving nothing but
-- their row is held while it waits for a gig's row. It is a write to gigs'
-- rows from a membership change, like an account being deleted (its
-- membership, then its gigs' rows by the foreign keys): one that crosses
-- with an admin changing the same gig's stage manager, or with that gig
-- being deleted, in the same instant can be stopped by the database and is
-- tried again (191's known limit). Only the gigs that named this member are
-- touched.
CREATE OR REPLACE FUNCTION public.bw_stage_manager_left()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- The band itself going: its gigs and their pairs go too (190, 191).
  IF NOT EXISTS (SELECT 1 FROM public.bands b WHERE b.id = OLD.band_id) THEN
    RETURN NULL;
  END IF;
  IF COALESCE(OLD.is_active, true)
     AND (TG_OP = 'DELETE'
          OR NOT COALESCE(NEW.is_active, true)
          OR NEW.band_id IS DISTINCT FROM OLD.band_id
          OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    UPDATE public.events e
       SET stage_manager_user_id = NULL
     WHERE e.band_id = OLD.band_id AND e.stage_manager_user_id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bw_stage_manager_left() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_stage_manager_left ON public.band_members;
CREATE TRIGGER bw_stage_manager_left
  AFTER UPDATE OF is_active, band_id, user_id OR DELETE ON public.band_members
  FOR EACH ROW EXECUTE FUNCTION public.bw_stage_manager_left();

-- 180's write guard: "a later migration that adds such a column attaches it
-- there itself". The same trigger on events, with the columns 180's catalog
-- lists for it now (created_by and this one), built as 180 built it.
DO $$
DECLARE
  cols text;
BEGIN
  IF to_regprocedure('public.bw_trg_deleting_account_writes()') IS NULL
     OR to_regprocedure('public.bw_account_deletion_author_columns()') IS NULL THEN
    RETURN;
  END IF;
  SELECT string_agg(quote_literal(ac.column_name), ', ' ORDER BY ac.column_name) INTO cols
    FROM public.bw_account_deletion_author_columns() ac
   WHERE ac.table_name = 'events';
  IF cols IS NULL THEN
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS bw_deleting_account_writes ON public.events;
  EXECUTE format('CREATE TRIGGER bw_deleting_account_writes AFTER INSERT OR UPDATE OR DELETE ON public.events
                    FOR EACH ROW WHEN (auth.uid() IS NOT NULL)
                    EXECUTE FUNCTION public.bw_trg_deleting_account_writes(%s)', cols);
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
