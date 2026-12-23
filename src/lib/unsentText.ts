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
  /**
   * 'deleted': the deletion of its event was heard. 'event': the event can't be
   * read (deleted, or no longer mine to see: from here they look the same).
   * 'chat': only the chat is known to be gone.
   */
  why: 'deleted' | 'event' | 'chat';
}
export interface UnsentTexts {
  userId: string;
  items: UnsentText[];
}
/** What a list said about a chat, for when it is gone. */
export interface KnownChat {
  id: string;
  event_id?: string | null;
}

const NAME = 'bw:unsent-text';

export function onUnsentText(run: (t: UnsentTexts) => void): () => void {
  const on = (e: Event) => run((e as CustomEvent<UnsentTexts>).detail);
  window.addEventListener(NAME, on);
  return () => window.removeEventListener(NAME, on);
}

/**
 * The whole chat list was read (every chat of the account is in `ids`): "Not
 * sent" messages of chats outside it are said. `known`: what earlier lists said
 * of each chat; `heard`: the events whose deletion this phone was told of.
 */
export async function tellUnsentText(userId: string, ids: readonly string[], known: ReadonlyMap<string, KnownChat>, heard: ReadonlySet<string>): Promise<void> {
  const lost = await refusedOutsideChats(userId, ids);
  if (!lost.length) return;
  const eventOf = (chatId: string) => known.get(chatId)?.event_id ?? '';
  const asked = [...new Set(lost.map((x) => eventOf(x.chatId)).filter((id) => id && !heard.has(id)))];
  const gone = asked.length ? await eventsNotThere(asked) : new Set<string>();
  if (!isDeviceAccount(userId)) return;
  const why = (event: string): UnsentText['why'] => (heard.has(event) ? 'deleted' : gone.has(event) ? 'event' : 'chat');
  const items = lost.map((x) => ({ clientId: x.clientId, body: x.body, why: why(eventOf(x.chatId)) }));
  window.dispatchEvent(new CustomEvent<UnsentTexts>(NAME, { detail: { userId, items } }));
}

/** Seen (Done): these texts leave the phone. */
export const unsentTextSeen = (userId: string, items: readonly UnsentText[]): Promise<unknown> =>
  Promise.all(items.map((x) => dropChatOutbox(userId, x.clientId)));
