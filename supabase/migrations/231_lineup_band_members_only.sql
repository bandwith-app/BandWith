-- 231: a band gig's lineup holds only that band's members, and a lineup row
-- alone opens nobody's contacts or payout details (external review 12-13,
-- privacy P3 and P6).
--
-- Before: event_members_insert let a band admin add ANY account to a band
-- gig (only "who manages the event" was checked, never "who is added"). Any
-- signed-in user could create a band, find a stranger by name
-- (bw_search_invitable_users), put them on a gig and then read
--   * their payout method and handle (IBAN, Zelle e-mail or phone) through
--     bw_event_payout_prefs (221), which trusts every non-declined lineup row;
--   * their whole profile (e-mail, phone, location) through
--     profiles_select_related → bw_shares_event (050/073), whose second branch
--     needs only ONE side to be an active member of the gig's band.
-- The stranger got no notification. The same second branch let a FORMER
-- member keep reading every current member's profile through an old lineup
-- row (P6), members who joined after they left included.
--
-- After:
--   1. event_members_insert: a band gig takes only active members of that
--      band; a personal gig only the creator's own row (as before). The app
--      already adds only band members (bw_save_event_lineup and
--      bw_quote_save_musicians drop anyone else); deputies never get a lineup
--      row (084 works with its own requests and links).
--   2. bw_event_payout_prefs: a lineup row counts only while that person is an
--      active member of the gig's band.
--   3. bw_shares_event: two people "share an event" only on a gig of a band
--      they are BOTH active members of, and it always answers for the caller
--      (auth.uid()), never for a user id passed in.
--   4. bw_lineup_names(p_user_ids): the display name only (no e-mail, phone or
--      anything else) of people on the lineup of a band gig the caller can
--      see. Lineups and member stats still name former members on past gigs
--      without opening their profile (the app falls back to the profiles read
--      where this function is missing).
--
-- What changes for people: an admin can no longer put a non-member on a band
-- gig by hand-made API calls (the app never did). Current members no longer
-- read a former member's e-mail / phone, and a former member no longer reads
-- the band's; names on past gigs stay (through 4, once the app has it).
--
-- Test: supabase/tests/lineup_band_members_only.pglite.mjs (the whole chain).

BEGIN;

-- 1. Who can be put on a lineup.
DROP POLICY IF EXISTS "event_members_insert" ON public.event_members;
CREATE POLICY "event_members_insert" ON public.event_members
  AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_can_manage_event(event_id)
    AND CASE
      WHEN public.bw_event_band_id(event_id) IS NULL THEN user_id = auth.uid()
      ELSE public.bw_is_band_member(public.bw_event_band_id(event_id), user_id)
    END
  );

-- 2. Payout details: members of the gig's band only.
CREATE OR REPLACE FUNCTION public.bw_event_payout_prefs(p_event_id uuid)
RETURNS TABLE (user_id uuid, method text, handle text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT p.user_id, p.method, p.handle
  FROM member_payout_prefs p
  JOIN event_members em ON em.user_id = p.user_id AND em.event_id = p_event_id
  JOIN events e ON e.id = em.event_id
  WHERE auth.uid() IS NOT NULL
    AND e.band_id IS NOT NULL
    AND public.bw_is_band_admin(e.band_id, auth.uid())
    -- 231: a lineup row alone is not enough (P3): an active member of this band.
    AND public.bw_is_band_member(e.band_id, em.user_id)
    AND COALESCE(em.status, '') <> 'declined';
$$;

REVOKE ALL ON FUNCTION public.bw_event_payout_prefs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_event_payout_prefs(uuid) TO authenticated;

-- 3. Profile visibility through a shared gig.
CREATE OR REPLACE FUNCTION public.bw_shares_event(p_other uuid, p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- 231: both on the same gig AND both active members of its band (P3, P6).
  SELECT EXISTS (
    SELECT 1
    FROM event_members a
    JOIN event_members b ON b.event_id = a.event_id
    JOIN events e ON e.id = a.event_id
    WHERE a.user_id = coalesce(auth.uid(), p_user_id)
      AND b.user_id = p_other
      AND e.band_id IS NOT NULL
      AND public.bw_is_band_member(e.band_id, a.user_id)
      AND public.bw_is_band_member(e.band_id, b.user_id)
  );
$function$;

REVOKE ALL ON FUNCTION public.bw_shares_event(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_shares_event(uuid, uuid) TO authenticated;

-- 4. Names, and nothing else, of people on gigs the caller can see.
CREATE OR REPLACE FUNCTION public.bw_lineup_names(p_user_ids uuid[])
RETURNS TABLE (user_id uuid, full_name text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT pr.id, nullif(btrim(pr.full_name), '')
  FROM profiles pr
  WHERE auth.uid() IS NOT NULL
    AND pr.id = ANY (p_user_ids[1:200])
    AND nullif(btrim(pr.full_name), '') IS NOT NULL
    -- An e-mail, or its part before the @ (older accounts stored it as the
    -- name), is not a name (src/lib/personName.ts, realName).
    AND strpos(pr.full_name, '@') = 0
    AND lower(btrim(pr.full_name)) IS DISTINCT FROM lower(split_part(coalesce(pr.email, ''), '@', 1))
    AND EXISTS (
      SELECT 1
      FROM event_members em
      JOIN events e ON e.id = em.event_id
      WHERE em.user_id = pr.id
        AND e.band_id IS NOT NULL
        AND public.bw_can_view_event(e.id, auth.uid())
    );
$$;

REVOKE ALL ON FUNCTION public.bw_lineup_names(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_lineup_names(uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
