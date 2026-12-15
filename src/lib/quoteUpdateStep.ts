// Point 10 (owner, Dec 15): "I edit a quote I already sent and the process
// stays confusing." Kept apart from quoteLinks.ts (no Supabase) so the
// screens that save a quote can import it on its own.
import type { QuoteMessageKind } from '@/lib/services/quoteLinks';

/**
 * Point 10 (owner, Dec 15): what follows the save of an edited quote. A
 * quote the client already has (its page now shows a new version) opens the
 * update sheet ("Send the update"), sending the email by itself when the
 * admin pressed Send to client. A draft, a quote not sent with the link, a
 * new client: the share sheet only when asked, as a first send. Nothing new
 * for the client (same version) and nothing asked: no sheet.
 */
export function shareStepAfterEdit(
  opts: { share?: boolean; send?: boolean } | undefined,
  republished: { data: number | null; error: Error | null; newRecipient?: boolean; previous?: number },
): { kind: QuoteMessageKind; autoSend: boolean } | null {
  const asked = !!opts?.share || !!opts?.send;
  const autoSend = !!opts?.send;
  if (republished.newRecipient) return asked ? { kind: 'sent', autoSend } : null;
  const sentBefore = typeof republished.previous === 'number';
  // Not published (offline, refused): the sheet publishes it itself, as an update.
  if (republished.error) return asked ? { kind: sentBefore ? 'updated' : 'sent', autoSend } : null;
  if (republished.data != null && sentBefore && republished.data > (republished.previous as number)) return { kind: 'updated', autoSend };
  return asked ? { kind: 'sent', autoSend } : null;
}
