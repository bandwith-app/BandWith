/**
 * The number on the app icon: what the bell shows plus the unread messages the
 * Chat tab shows. The server counts it the same way for a push (migration 309,
 * bw_icon_number); both are checked on supabase/tests/icon_number.fixture.json.
 */
export function iconNumber(shown: readonly { read: boolean }[], unreadMessages: number): number {
  return shown.filter((n) => !n.read).length + Math.max(0, unreadMessages || 0);
}
