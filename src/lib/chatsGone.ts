/**
 * A chat that is no longer on the server. An event's chat goes with the event
 * (ON DELETE CASCADE), and nothing says so to the list on the phone: it kept a
 * chat that opened empty and could not be removed (owner, Dec 23). Whoever
 * learns it says it here; the list (useChats) drops the chat, its unread
 * number and its offline copy, and is read again.
 */
export interface ChatsGone {
  chatIds?: readonly string[];
  eventIds?: readonly string[];
}

const NAME = 'bw:chats-gone';

/** No ids: something was deleted, which is not known; the list is only read again. */
export const chatsGone = (gone: ChatsGone = {}) => {
  window.dispatchEvent(new CustomEvent<ChatsGone>(NAME, { detail: gone }));
};

export function onChatsGone(run: (gone: ChatsGone) => void): () => void {
  const on = (e: Event) => run((e as CustomEvent<ChatsGone>).detail ?? {});
  window.addEventListener(NAME, on);
  return () => window.removeEventListener(NAME, on);
}

export const isGone = (c: { id: string; event_id?: string | null }, gone: ChatsGone): boolean =>
  !!gone.chatIds?.includes(c.id) || (!!c.event_id && !!gone.eventIds?.includes(c.event_id));
