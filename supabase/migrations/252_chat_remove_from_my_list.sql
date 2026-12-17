-- 252 · UX audit 12-15 B-2: "Delete chat" never erases anyone else's words.
--
-- Until now bw_delete_chat_history (067, then 175) deleted every message of a
-- direct chat with two people, and the caller's own messages in a band or gig
-- chat: one swipe on the list erased the other person's side of a DM, for
-- both, with no way back. Every store build up to 1.0.33 calls it from
-- "Delete chat".
--
-- Now the same call only takes the chat off the caller's list (their
-- cleared_at, exactly what the app's "Remove from my list" writes): no
-- message is deleted, for anyone. A new message brings the chat back with
-- only what was written after. Deleting for everyone is one of your own
-- messages at a time, after a confirmation, in the app (#634).
--
-- Same name, arguments, return type, owner and grants (CREATE OR REPLACE
-- keeps the ACL); same refusals as 175 (no user, not a participant, or a row
-- the chat rule refuses). Returns 0: nothing deleted. Old builds read only
-- the error, so they go on working and simply stop erasing.
--
-- Needs 175's bw_chat_scope_ok_for (hard: raises without it).
-- Owner OK 12-15 ("Sì, approvo", through the hub). Applied ahead of the PR
-- because it stops live data loss.
BEGIN;

DO $guard$
BEGIN
  IF to_regprocedure('public.bw_chat_scope_ok_for(uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '252 needs 175 first (public.bw_chat_scope_ok_for)';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION public.bw_delete_chat_history(p_chat_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  -- Round 4 (175): a kept row the rule refuses (left the band) is no participant.
  IF NOT EXISTS (
    SELECT 1 FROM chat_participants WHERE chat_id = p_chat_id AND user_id = v_uid
  ) OR NOT coalesce(public.bw_chat_scope_ok_for(p_chat_id, v_uid), false) THEN
    RAISE EXCEPTION 'Not a participant of this chat' USING ERRCODE = '42501';
  END IF;

  -- 252: remove from my list only; nobody's messages are deleted.
  UPDATE chat_participants
     SET cleared_at = now()
   WHERE chat_id = p_chat_id AND user_id = v_uid;

  RETURN 0;
END;
$function$;

COMMENT ON FUNCTION public.bw_delete_chat_history(uuid) IS
  '252: takes the chat off the caller''s list (cleared_at); deletes no message (UX audit B-2).';

COMMIT;
