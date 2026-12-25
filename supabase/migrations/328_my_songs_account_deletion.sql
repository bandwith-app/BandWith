-- 328 (Dec 25): deleting an account takes My songs (325) with it, files included.
--
-- The account deletion finds what goes through band_members, and My songs has no member row there.
-- Without this the place would still go when Auth removes the person (its key to auth.users is ON
-- DELETE CASCADE), but nobody would have noted its id, and its files would stay in Storage for good.
-- Now:
--   bw_account_deletion_begin     notes the place among what will go (nothing is deleted yet)
--   bw_prepare_account_deletion   deletes it with the bands that go, songs, setlists, scores and
--                                 all, and notes its id: delete-account already empties the
--                                 folders of every id noted there (song-files, song-scores, ...),
--                                 now or in the server job if it is cut short
-- The place never stops a deletion and never makes one wait: it has nobody else in it.
-- Songs the person proposed and a band accepted are the band's own copies: they stay, as every
-- song a former member added does.
--
-- Both functions are the bodies live on Dec 25 (compared with production) with only the lines
-- marked "328" added. 323 and 324 don't touch them.
-- Not needed, so not here: the early months (313) for a personal place. 325's guard drops that row
-- (my_songs_counts.pglite.mjs runs it).
--
-- Additive: no row is changed. No Edge Function to deploy for the deletion. Needs 325. Run twice: same result.
-- Undo: the two functions without the lines marked 328 (bodies: 180, last version).
-- Check: supabase/checks/325_my_songs.sql. Test: supabase/tests/my_songs_space.pglite.mjs

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'bands' AND column_name = 'personal_owner') THEN
    RAISE EXCEPTION '328 needs 325 (bands.personal_owner)';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.bw_account_deletion_begin(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_band record;
  v_conflict text;
  v_blocked text[] := '{}';
  v_busy boolean := false;
  v_solo uuid[];
  v_bands uuid[];
BEGIN
  IF p_uid IS NULL THEN
    RAISE EXCEPTION 'p_uid is required' USING ERRCODE = '22004';
  END IF;
  -- Exclusive: waits for membership changes in flight, holds new ones.
  PERFORM public.bw_band_deletion_lock(NULL);

  -- A retry once committed (round 4, 5): part of the account is already gone
  -- and the hold kept the bands as prepare left them, so the band checks
  -- passed for good. Only finish the job (started_at: the job leaves a row
  -- alone for 5 minutes after this).
  SELECT p.band_ids INTO v_bands
    FROM public.account_deletions_pending p
   WHERE p.user_id = p_uid AND p.committed_at IS NOT NULL;
  IF FOUND THEN
    UPDATE public.account_deletions_pending SET started_at = now() WHERE user_id = p_uid;
    RETURN jsonb_build_object('ok', true, 'committed', true, 'band_ids', to_jsonb(v_bands));
  END IF;

  FOR v_band IN
    SELECT b.id, b.name::text AS name
      FROM public.bands b
     WHERE b.id IN (SELECT bm.band_id FROM public.band_members bm WHERE bm.user_id = p_uid)
     ORDER BY b.name
  LOOP
    v_conflict := public.bw_account_deletion_conflict(v_band.id, p_uid, true, false);
    IF v_conflict = 'last_admin' THEN
      v_blocked := v_blocked || v_band.name;
    ELSIF v_conflict IS NOT NULL THEN
      v_busy := true;
    END IF;
  END LOOP;
  IF cardinality(v_blocked) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'bands', to_jsonb(v_blocked));
  END IF;
  -- Everyone else in a band is deleting too: wait until they are done.
  IF v_busy THEN
    RETURN jsonb_build_object('ok', false, 'code', 'deletion_in_progress', 'bands', '[]'::jsonb);
  END IF;

  SELECT coalesce(array_agg(DISTINCT me.band_id), '{}') INTO v_solo
    FROM public.band_members me
   WHERE me.user_id = p_uid
     AND NOT EXISTS (SELECT 1 FROM public.band_members o
                      WHERE o.band_id = me.band_id AND o.user_id <> p_uid AND coalesce(o.is_active, true));
  -- 328: and their My songs (325), which has no member row.
  v_solo := v_solo || ARRAY(SELECT b.id FROM public.bands b WHERE b.personal_owner = p_uid);

  INSERT INTO public.account_deletions_pending AS p (user_id, started_at, band_ids)
  VALUES (p_uid, now(), v_solo)
  ON CONFLICT (user_id) DO UPDATE
    SET started_at = now(),
        band_ids = ARRAY(SELECT DISTINCT x FROM unnest(p.band_ids || EXCLUDED.band_ids) AS x)
  RETURNING band_ids INTO v_bands;
  RETURN jsonb_build_object('ok', true, 'band_ids', to_jsonb(v_bands));
END;
$function$;

CREATE OR REPLACE FUNCTION public.bw_prepare_account_deletion(p_uid uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_band uuid;
BEGIN
  -- The guard's locks, in its order (round 3, B4). A membership change holds
  -- its row (and a new member its band, through the FK) before the guard
  -- takes the deletion lock shared and then the band's lock, so prepare
  -- takes them the same way: the bands and their member rows first, then
  -- the deletion lock shared, then each band's lock by id. A co-admin leaving
  -- at the same moment either commits first (prepare then sees it) or waits
  -- and sees the deletion prepared; neither side can wait on the other.
  PERFORM 1 FROM public.bands b
   WHERE b.id IN (SELECT bm.band_id FROM public.band_members bm WHERE bm.user_id = p_uid)
   ORDER BY b.id FOR UPDATE;
  PERFORM 1 FROM public.band_members bm
   WHERE bm.band_id IN (SELECT me.band_id FROM public.band_members me WHERE me.user_id = p_uid)
   ORDER BY bm.band_id, bm.user_id FOR UPDATE;
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('bw_account_deletion', 0));
  FOR v_band IN
    SELECT DISTINCT bm.band_id FROM public.band_members bm WHERE bm.user_id = p_uid ORDER BY bm.band_id
  LOOP
    PERFORM public.bw_band_deletion_lock(v_band);
  END LOOP;

  -- A retry after prepare skips the band check: it passed, and the hold has
  -- kept it true since (round 4).
  IF NOT EXISTS (SELECT 1 FROM public.account_deletions_pending p
                  WHERE p.user_id = p_uid AND p.committed_at IS NOT NULL)
     AND EXISTS (SELECT 1 FROM public.bw_account_deletion_blockers(p_uid)) THEN
    RAISE EXCEPTION 'account_has_bands' USING ERRCODE = 'P0001';
  END IF;

  -- Bands with no other active member go with the account. Their ids are
  -- kept with the pending deletion, so delete-account cleans their files
  -- even if this attempt fails later (180, Codex review #282).
  WITH gone AS (
    DELETE FROM bands b
    -- 328: their My songs (325) goes too, with its songs, setlists and files.
    WHERE b.personal_owner = p_uid
       OR (EXISTS (SELECT 1 FROM band_members me WHERE me.band_id = b.id AND me.user_id = p_uid)
      AND NOT EXISTS (
        SELECT 1 FROM band_members o
        WHERE o.band_id = b.id AND o.user_id <> p_uid AND COALESCE(o.is_active, true)))
    RETURNING b.id
  )
  INSERT INTO public.account_deletions_pending AS p (user_id, band_ids, committed_at)
  SELECT p_uid, coalesce(array_agg(id), '{}'), now() FROM gone
  ON CONFLICT (user_id) DO UPDATE
    -- The band folders to clean: every band actually deleted (round 8,
    -- Codex). The bands deleted here, plus those begin noted that are gone
    -- already (deleted another way since); a band begin noted that still
    -- exists was joined by someone after begin (round 6, Codex B2): it
    -- stays, with its files, and is not noted. A retry once committed keeps
    -- everything noted before. Never a reason to delete a band: that is
    -- only the DELETE above.
    SET band_ids = ARRAY(
          SELECT DISTINCT x FROM unnest(EXCLUDED.band_ids || ARRAY(
            SELECT y FROM unnest(p.band_ids) AS y
             WHERE p.committed_at IS NOT NULL
                OR NOT EXISTS (SELECT 1 FROM public.bands b WHERE b.id = y))) AS x),
        committed_at = coalesce(p.committed_at, now());

  -- Personal gigs are deleted with the account.
  DELETE FROM events WHERE band_id IS NULL AND created_by = p_uid;

  -- Their polls keep the time zone their vote-by deadline is read in
  -- (round 3: without it a closed New York poll reopened under UTC-12).
  UPDATE public.rehearsal_polls rp
     SET creator_timezone = nullif(trim(pr.timezone), '')
    FROM public.profiles pr
   WHERE pr.id = p_uid AND rp.created_by = p_uid AND nullif(trim(pr.timezone), '') IS NOT NULL;

  -- A poll they were invited to vote on no longer counts them (round 4,
  -- 5; again in the last step, round 8).
  PERFORM public.bw_account_deletion_polls(p_uid);

  -- Notifications first: they find the person's chat messages by sender.
  PERFORM public.bw_account_deletion_notifications(p_uid);
  PERFORM public.bw_account_deletion_messages(p_uid);

  -- Whatever else would stop Auth (059's foreign keys, round 6: checks).
  PERFORM public.bw_account_deletion_release_refs(p_uid);
END;
$function$;

COMMIT;
