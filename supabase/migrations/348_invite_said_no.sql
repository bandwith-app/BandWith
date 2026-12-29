-- ============================================================================
-- 348: what became of an invite, and a no taken back
-- ----------------------------------------------------------------------------
-- The link of an invite that was already used said "This invite link isn't valid any more" to the person who had used
-- it: bw_preview_invitation answers only for one still open. And one tap on Decline was the end of it.
--
--   bw_invitation_state(token)       what became of it, for whoever holds the link, signed in or not:
--                                    {"state": "pending" | "member" | "accepted" | "declined" | "expired" | "gone"}
--                                    with the band's name; band_id only to a member of that band ("member": the app
--                                    opens the band); can_undo when a no can still be taken back. Never an address.
--   bw_undecline_invitation(token)   a no taken back while the invite would still be good: it is open again, and the
--                                    notice "declined" goes from whoever sent it. Three times at most: each no is a push.
--
-- The token is the proof, as for bw_preview_invitation (053) and bw_decline_invitation_by_token (106): a random uuid
-- that only the invited person and the band's admins have.
--
-- Additive: one new column, in a table closed to the apps (232); no row changed; 053, 106 and 113 as they are. An app
-- from before calls neither; the new app without this migration says what it said before. Idempotent. Needs 044 and 293.
--
-- To take it off:
-- @undo
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.bw_undecline_invitation(uuid), public.bw_invitation_state(uuid);
-- ALTER TABLE public.band_invitations DROP COLUMN IF EXISTS declines_undone;
-- COMMIT;
-- @end
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.band_invitations ADD COLUMN IF NOT EXISTS declines_undone smallint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.bw_invitation_state(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_inv band_invitations%ROWTYPE;
  v_band text;
  v_over boolean;
BEGIN
  SELECT * INTO v_inv FROM band_invitations bi WHERE bi.token = p_token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('state', 'gone');
  END IF;
  SELECT b.name::text INTO v_band FROM bands b WHERE b.id = v_inv.band_id;
  -- In the band already, by this invite or another way.
  IF auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM band_members m
       WHERE m.band_id = v_inv.band_id AND m.user_id = auth.uid() AND COALESCE(m.is_active, true)) THEN
    RETURN jsonb_build_object('state', 'member', 'band_name', v_band, 'band_id', v_inv.band_id);
  END IF;
  v_over := v_inv.expires_at IS NOT NULL AND v_inv.expires_at <= now();
  RETURN jsonb_build_object(
    'state', CASE WHEN v_inv.status = 'accepted' THEN 'accepted'
                  WHEN v_inv.status = 'declined' THEN 'declined'
                  WHEN v_inv.status = 'pending' AND NOT v_over THEN 'pending'
                  WHEN v_inv.status IN ('pending', 'expired') THEN 'expired'
                  ELSE 'gone' END,
    'band_name', v_band,
    'can_undo', v_inv.status = 'declined' AND NOT v_over AND v_inv.declines_undone < 3);
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_invitation_state(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_invitation_state(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.bw_undecline_invitation(p_token uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  UPDATE band_invitations bi
     SET status = 'pending', declines_undone = bi.declines_undone + 1
   WHERE bi.token = p_token
     AND bi.status = 'declined'
     AND (bi.expires_at IS NULL OR bi.expires_at > now())
     AND bi.declines_undone < 3
  RETURNING bi.id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'invite_not_found' USING ERRCODE = 'P0002';
  END IF;
  -- It is waiting for an answer again: nobody is left with "declined".
  DELETE FROM notifications n
   WHERE n.type::text = 'system' AND n.data ->> 'kind' = 'invite_declined' AND n.data ->> 'invitation_id' = v_id::text;
END;
$function$;
REVOKE ALL ON FUNCTION public.bw_undecline_invitation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bw_undecline_invitation(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
