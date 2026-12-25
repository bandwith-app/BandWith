-- 324 (Dec 25): band and gig chat notices reach the whole band and the whole lineup.
--
-- Who is told about a message was read from chat_participants, and a row there is only made when
-- somebody opens the chat (193's bw_open_group_chat). A member who had never opened the band chat
-- heard nothing about it: no inbox notice, no push, no number on the icon.
-- Now the band and the lineup are the source: when a message is written, whoever should
-- have the chat and has no row yet gets one, before send-push asks who to tell.
--
--   band chat: the band's active members.
--   gig chat:  the gig's lineup, but not who declined, dropped out or was removed.
--
-- Everything else stays as it is, because the row goes through the same guards as opening the chat
-- (193 may-join, 175 chat rule, 178 quote gigs) and is read by the same code afterwards: muted and
-- "remove from my list" (252) rows are never touched, blocked senders (314) still make no notice,
-- the purge (192) and the icon number (309) see an ordinary participant.
-- The new row starts at this message (joined_at = its time, read up to just before it): only it and
-- later ones count as unread, earlier ones are not marked "read by" them (the app leaves people who
-- joined after a message out of its receipts), and the history is all there when they open the chat.
-- A problem here never stops the message.
--
-- No row is changed when this is applied. No app or Edge Function to deploy: apps and send-push
-- already read the participants. Needs 193 (raises without it). Run twice: same result.
-- Undo: DROP TRIGGER IF EXISTS bw_messages_chat_roster ON public.messages;
--       DROP FUNCTION IF EXISTS public.bw_trg_message_chat_roster();
--       (rows already made stay: they are what opening the chat makes.)
-- Check: supabase/checks/324_chat_roster.sql. Test: supabase/tests/chat_notices_whole_band.pglite.mjs

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.bw_chat_joinable_rule(text, uuid, uuid, uuid)') IS NULL THEN
    RAISE EXCEPTION '324 needs 193 (bw_chat_joinable_rule)';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.bw_trg_message_chat_roster()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_type text;
  v_band uuid;
  v_event uuid;
  v_at timestamptz := least(coalesce(NEW.created_at, now()), now());
  v_user uuid;
BEGIN
  SELECT c.type::text, c.band_id, c.event_id INTO v_type, v_band, v_event FROM chats c WHERE c.id = NEW.chat_id;
  FOR v_user IN
    SELECT m.user_id
      FROM (SELECT b.user_id FROM band_members b
             WHERE v_type = 'band' AND b.band_id = v_band AND coalesce(b.is_active, true)
            UNION
            SELECT em.user_id FROM event_members em
             WHERE v_type = 'event' AND em.event_id = v_event
               AND lower(btrim(coalesce(em.status::text, ''))) NOT IN ('declined', 'dropped_out', 'removed')) m
     -- Only who has none: the insert's guards run for every row offered to them.
     WHERE m.user_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM chat_participants cp WHERE cp.chat_id = NEW.chat_id AND cp.user_id = m.user_id)
     ORDER BY m.user_id
  LOOP
    BEGIN
      INSERT INTO chat_participants (chat_id, user_id, joined_at, last_read_at)
      VALUES (NEW.chat_id, v_user, v_at, v_at - interval '1 millisecond')
      ON CONFLICT (chat_id, user_id) DO NOTHING;
    EXCEPTION WHEN others THEN
      RAISE WARNING 'bw_trg_message_chat_roster: %', SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN others THEN
  RAISE WARNING 'bw_trg_message_chat_roster: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.bw_trg_message_chat_roster() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bw_messages_chat_roster ON public.messages;
CREATE TRIGGER bw_messages_chat_roster
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.bw_trg_message_chat_roster();

COMMIT;
