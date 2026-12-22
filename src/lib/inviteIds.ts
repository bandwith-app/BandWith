/**
 * One invite, one notification row (#742 R2, R4): the row's id comes from the
 * event, the person and their place on its lineup, so sending it again (a lost
 * answer, Try again, a second sync) meets the same row. Taken off and added
 * again is a new place on the lineup, so a new invitation.
 */
export function inviteRowId(eventId: string, userId: string, memberRowId: string): string {
  const key = `bw-invite:${eventId}:${userId}:${memberRowId}`;
  // Four FNV-1a lanes, each mixed once more: 128 bits, the same on every device.
  const hex = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b]
    .map((seed, lane) => {
      let h = seed >>> 0;
      for (let i = 0; i < key.length; i++) h = Math.imul(h ^ (key.charCodeAt(i) + lane), 0x01000193) >>> 0;
      h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
      return ((h ^ (h >>> 13)) >>> 0).toString(16).padStart(8, '0');
    })
    .join('');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`;
}

/**
 * Invites with the same key are one invite sent twice: the inbox shows it once.
 * A residency's invitation asks for all its nights and names only the first, so
 * a question about that night alone is not a copy of it. Null: not an invite.
 */
export function inviteKey(n: { type: string; data?: Record<string, unknown> | null }): string | null {
  const eventId = n.data?.event_id;
  if (n.type !== 'event_invite' || !eventId) return null;
  return n.data?.residency ? `residency:${String(eventId)}` : String(eventId);
}
