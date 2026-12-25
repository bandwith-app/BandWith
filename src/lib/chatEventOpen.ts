/**
 * The chat of an event, among the chats this device has (the Chat tab's list,
 * kept for when there is no signal): the event's button opens it without
 * asking the server.
 */
export const eventChatInList = <C extends { type: string; eventId?: string; uuid?: string }>(chats: readonly C[], eventId: string): C | undefined =>
  chats.find((c) => c.type === 'event' && !!c.uuid && c.eventId === eventId);
