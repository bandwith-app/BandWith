-- ============================================================================
-- 262 · A payout notice keeps its own words (Codex audit 12-17, 01-db-fns #7).
--
-- 254 writes "Mike sent you $200" (fee_changed, data.kind 'payout_sent') and
-- "Marta received $200" (payment_received, data.kind 'payout_received') already
-- in the recipient's language (bw_payout_note_text), with data.server = true.
-- 090's trigger bw_notifications_server_text then rewrote both for anyone not
-- reading English: 195's bw_trg_server_notification_text reads new_fee /
-- old_fee and transaction_id, which these rows don't carry, so a Spanish
-- member read "Tu caché ha cambiado … 0,00 € (antes 0,00 €)" and the admin the
-- lineup's "La banda ha registrado un pago de …".
--
-- Only the trigger's WHEN changes: the two payout kinds skip the translator.
-- No function body, table, column, grant or row changes; the notices already
-- sent stay as they are. The other server notices are translated as before.
-- ============================================================================
BEGIN;

DROP TRIGGER IF EXISTS bw_notifications_server_text ON public.notifications;
CREATE TRIGGER bw_notifications_server_text
  BEFORE INSERT ON public.notifications
  FOR EACH ROW
  WHEN ((NEW.type IN ('event_cancelled', 'event_confirmed', 'event_update', 'member_joined', 'member_left',
                      'fee_changed', 'payment_received', 'setlist_updated')
         AND NEW.data ->> 'server' = 'true'
         -- 262: 254's payout notices are written in the recipient's language already.
         AND coalesce(NEW.data ->> 'kind', '') NOT IN ('payout_sent', 'payout_received'))
        OR NEW.type = 'invite_received')
  EXECUTE FUNCTION public.bw_trg_server_notification_text();

COMMIT;
