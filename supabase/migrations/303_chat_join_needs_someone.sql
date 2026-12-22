-- ============================================================================
-- 303: a chat whose creator is gone is joined only by who is already in it
-- ----------------------------------------------------------------------------
-- bw_can_add_chat_participant (104) refuses a direct or group chat to who
-- neither opened it nor is in it, with IF NOT (c.created_by = actor OR EXISTS
-- (…)). With chats.created_by empty (the creator's profile deleted) the test is
-- NULL, not false: IF NOT NULL is skipped, and any signed-in person who has the
-- chat's id could add themselves, read it and, since 299, open its files.
-- Found by the audit of block 8 (12-21); no sign that anyone did it: ids are
-- random and listed nowhere.
--
-- 104's body, one line changed. Same signature, so 175's grants and its insert
-- policy stay as they are. No data. Needs only 104; idempotent.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.bw_can_add_chat_participant(p_chat_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  -- 303: a chat whose creator is gone is not open to everyone.
DECLARE
  c record;
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL THEN
    RETURN false;
  END IF;

  SELECT id, type, band_id, event_id, created_by INTO c FROM chats WHERE id = p_chat_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF c.type = 'band' AND c.band_id IS NOT NULL THEN
    RETURN public.bw_is_band_member(c.band_id, actor)
       AND public.bw_is_band_member(c.band_id, p_user_id);
  END IF;

  IF c.type = 'event' AND c.event_id IS NOT NULL THEN
    RETURN public.bw_is_event_participant(c.event_id, actor)
       AND public.bw_is_event_participant(c.event_id, p_user_id);
  END IF;

  -- Direct / other chats: the actor must own or already be in the chat.
  IF NOT (
    coalesce(c.created_by = actor, false)
    OR EXISTS (SELECT 1 FROM chat_participants WHERE chat_id = p_chat_id AND user_id = actor)
  ) THEN
    RETURN false;
  END IF;

  IF p_user_id = actor
     OR EXISTS (SELECT 1 FROM chat_participants WHERE chat_id = p_chat_id AND user_id = p_user_id) THEN
    RETURN true;
  END IF;

  -- Direct messages: members write only to admins of a band they share.
  IF c.type = 'direct' THEN
    -- Never a third person: they would read the whole history.
    IF (
      SELECT count(*) FROM (
        SELECT c.created_by AS u
        UNION SELECT cp.user_id FROM chat_participants cp WHERE cp.chat_id = p_chat_id
        UNION SELECT m.sender_id FROM messages m WHERE m.chat_id = p_chat_id
        UNION SELECT p_user_id
      ) people
      WHERE u IS NOT NULL
    ) > 2 THEN
      RETURN false;
    END IF;
    RETURN public.bw_shares_band_with_admin(p_user_id, actor);
  END IF;

  RETURN p_user_id = c.created_by OR public.bw_shares_band(p_user_id, actor);
END;
$function$;
-- As 175.
REVOKE ALL ON FUNCTION public.bw_can_add_chat_participant(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bw_can_add_chat_participant(uuid, uuid) TO authenticated;

COMMIT;
