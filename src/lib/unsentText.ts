import { dropChatOutbox, refusedOutsideChats } from '@/lib/chatOutbox';
import { isDeviceAccount } from '@/lib/deviceAccount';
import { eventsNotThere } from '@/lib/services/chats';

/**
 * Text typed for a chat that went before it could be sent (an event deleted
 * while the phone was offline). It is shown with a way to copy it
 * (UnsentTextSheet) and stays in the outbox until the person says Done: typed
 * text never goes in silence (hub, Dec 23).
 */
export interface UnsentText {
  clientId: string;
  body: string;
  /** The chat was an event's, and the event is no longer there. */
  deleted: boolean;
}
export interface UnsentTexts {
  userId: string;
  items: UnsentText[];
}
/** What a list said about a chat, for when it is gone. */
export interface KnownChat {
  id: string;
  type?: string;
  event_id?: string | null;
  band_id?: string | null;
}

const NAME = 'bw:unsent-text';

export function onUnsentText(run: (t: UnsentTexts) => void): () => void {
  const on = (e: Event) => run((e as CustomEvent<UnsentTexts>).detail);
  window.addEventListener(NAME, on);
  return () => window.removeEventListener(NAME, on);
}

/**
 * The whole chat list was read (`now`, every chat of the account in `ids`):
 * "Not sent" messages of chats outside it are said. An event's chat says the
 * event was deleted only when the event can't be read and its band is still
 * mine (another of its chats is in the list): having left the band looks the
 * same from here, and then the words don't say why.
 */
export async function tellUnsentText(userId: string, ids: readonly string[], now: readonly KnownChat[], known: ReadonlyMap<string, KnownChat>): Promise<void> {
  const lost = await refusedOutsideChats(userId, ids);
  if (!lost.length) return;
  const eventOf = (chatId: string) => {
    const c = known.get(chatId);
    return c?.event_id && c.band_id && now.some((n) => n.band_id === c.band_id) ? c.event_id : null;
  };
  const asked = [...new Set(lost.map((x) => eventOf(x.chatId)).filter((x): x is string => !!x))];
  const gone = asked.length ? await eventsNotThere(asked) : new Set<string>();
  if (!isDeviceAccount(userId)) return;
  const items = lost.map((x) => ({ clientId: x.clientId, body: x.body, deleted: gone.has(eventOf(x.chatId) ?? '') }));
  window.dispatchEvent(new CustomEvent<UnsentTexts>(NAME, { detail: { userId, items } }));
}

/** Seen (Done): these texts leave the phone. */
export const unsentTextSeen = (userId: string, items: readonly UnsentText[]): Promise<unknown> =>
  Promise.all(items.map((x) => dropChatOutbox(userId, x.clientId)));
