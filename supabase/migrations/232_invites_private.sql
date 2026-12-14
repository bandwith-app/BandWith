-- 232: invitations stay private (external review 12-13, privacy P13 and P1).
--
-- P13. Member search masks the address of an account ("ni•••@example.com"),
-- but once the admin invited that person from the search, the band's Invited
-- list (bw_band_invitations, 166) showed the full address, and so did a
-- direct read of band_invitations (policy "Band admins can manage
-- invitations" + Supabase's default table grants). Anyone can create a band,
-- so anyone could turn a name into an e-mail address.
--
-- P1. The legacy policy "Users can join via invitation" (band_members INSERT)
-- let an invitee write their own membership row by hand-made API call, with
-- their own default_fee / fee_percentage (the fee guard is UPDATE-only), and
-- rejoin after an admin removed them while the invitation was still valid.
-- The app never used it: joining goes through bw_accept_invitation.
--
-- After:
--   * "Users can join via invitation" is gone: bw_accept_invitation (and the
--     admin's band_members_insert_admin) are the only ways in.
--   * band_invitations is closed to clients: both client policies dropped and
--     every table grant to anon / authenticated revoked. Nothing in the app
--     reads it directly; every reader is a SECURITY DEFINER function or an
--     edge function on the service role.
--   * bw_band_invitations: for someone who already has an account (the invite
--     waits in their app, no e-mail needed) it returns the masked address, as
--     the search does, and their name; `email_hidden` says so. Invites to an
--     address with no account yet keep it in full (the admin typed it, and the
--     invite e-mail goes there).
--   * "Send again" for an invite with a hidden address goes by its id
--     (invite-member, invitationId), never by the masked text.
--
-- What changes for people: an admin's Invited list shows "Nina New ·
-- ni•••@example.com" for people who already use BandWith instead of their
-- full address. Nothing else.
--
-- Order: deploy invite-member (invitationId, masked addresses refused) before
-- this, so "Send again" never sends a masked address.
--
-- Test: supabase/tests/invites_private.pglite.mjs.

BEGIN;

-- P1
DROP POLICY IF EXISTS "Users can join via invitation" ON public.band_members;

-- P13: no client reads or writes the table itself.
DROP POLICY IF EXISTS "Band admins can manage invitations" ON public.band_invitations;
DROP POLICY IF EXISTS "Users can see their invitations" ON public.band_invitations;
REVOKE ALL ON public.band_invitations FROM anon, authenticated;

-- P13: the Invited list. The return type gains two columns: drop, then create.
DROP FUNCTION IF EXISTS public.bw_band_invitations(uuid);
CREATE FUNCTION public.bw_band_invitations(p_band_id uuid)
RETURNS TABLE (
  id uuid,
  email text,
  role text,
  status text,
  created_at timestamptz,
  expires_at timestamptz,
  email_sent_at timestamptz,
  token uuid,
  inviter_name text,
  has_account boolean,
  email_hidden boolean,
  invitee_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT bw_is_band_admin(p_band_id) THEN
    RAISE EXCEPTION 'not_band_admin' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    bi.id,
    -- 232: an account's address is masked, as in bw_search_invitable_users.
    CASE WHEN acc.id IS NOT NULL
         THEN left(split_part(bi.email, '@', 1), 2) || '•••@' || split_part(bi.email, '@', 2)
         ELSE bi.email END,
    bi.role,
    -- A pending invite past its date is expired, whatever the row says yet.
    CASE
      WHEN bi.status = 'pending' AND bi.expires_at IS NOT NULL AND bi.expires_at <= now() THEN 'expired'
      ELSE bi.status
    END,
    bi.created_at,
    bi.expires_at,
    bi.email_sent_at,
    bi.token,
    nullif(btrim(p.full_name), ''),
    acc.id IS NOT NULL,
    acc.id IS NOT NULL,
    CASE WHEN acc.id IS NOT NULL
              AND strpos(coalesce(acc.full_name, ''), '@') = 0
              AND lower(btrim(acc.full_name)) IS DISTINCT FROM lower(split_part(bi.email, '@', 1))
         THEN nullif(btrim(acc.full_name), '') END
  FROM band_invitations bi
  LEFT JOIN profiles p ON p.id = bi.invited_by
  LEFT JOIN LATERAL (
    SELECT x.id, x.full_name FROM profiles x WHERE lower(x.email) = lower(bi.email) LIMIT 1
  ) acc ON true
  WHERE bi.band_id = p_band_id
    AND (
      bi.status IN ('pending', 'expired')
      OR (bi.status = 'declined' AND bi.created_at > now() - interval '30 days')
    )
    -- Someone who joined some other way is a member, not an invite.
    AND NOT EXISTS (
      SELECT 1
      FROM band_members bm
      JOIN profiles m ON m.id = bm.user_id
      WHERE bm.band_id = bi.band_id
        AND bm.is_active
        AND bm.left_at IS NULL
        AND lower(m.email) = lower(bi.email)
    )
  ORDER BY bi.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.bw_band_invitations(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_band_invitations(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
