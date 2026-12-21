/**
 * Invites that were refused after the lineup saved (Dec 20 feedback 78): kept
 * on the event's page, with Try again that only sends them. Never "Gig
 * created" or "Saved" alone while someone has not been told.
 */
import { supabase } from '@/lib/supabase';
import { dropUnsavedPart, putUnsavedPart, unsavedParts } from '@/lib/unsavedEventParts';

/** Writes the invites; notifyEventMembersCreated answers { error }, it does not throw. */
export type SendInvites = (ids: string[]) => Promise<{ error: unknown } | void>;

async function sent(send: SendInvites, ids: string[]): Promise<boolean> {
  try {
    return !(await send(ids))?.error;
  } catch (err) {
    console.error('Notify error:', err);
    return false;
  }
}

/**
 * Sends the invites to `ids` (none: the whole band, a rehearsal with no list).
 * Refused: kept for the event, and false.
 */
export async function sendOrKeepInvites(eventId: string, ids: string[], send: SendInvites, actorId: string): Promise<boolean> {
  if (await sent(send, ids)) {
    invitesSent(eventId, ids);
    return true;
  }
  keepInvites(eventId, [...new Set([...(unsavedParts(eventId).find((p) => p.key === 'invites')?.ids ?? []), ...ids.filter((id) => id !== actorId)])], send);
  return false;
}

/** These people have been told since: they are not told again. */
function invitesSent(eventId: string, ids: string[]): void {
  const part = unsavedParts(eventId).find((p) => p.key === 'invites');
  if (!part?.ids) return;
  const left = part.ids.filter((id) => !ids.includes(id));
  if (left.length === 0) dropUnsavedPart(eventId, 'invites');
  else if (left.length < part.ids.length) keepInvites(eventId, left, sendOf.get(part)!);
}

const sendOf = new WeakMap<object, SendInvites>();

function keepInvites(eventId: string, ids: string[], send: SendInvites): void {
  const part = {
    key: 'invites' as const,
    ids,
    count: ids.length,
    retry: async () => {
      if (ids.length === 0) return sent(send, []);
      // Only who is still on the lineup: nobody taken off since is invited.
      const { data, error } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
      if (error) return false;
      const on = new Set(((data || []) as { user_id: string; status?: string | null }[]).filter((r) => r.status !== 'declined').map((r) => r.user_id));
      const still = ids.filter((id) => on.has(id));
      // An empty list would mean the whole band.
      return still.length === 0 ? true : sent(send, still);
    },
  };
  sendOf.set(part, send);
  putUnsavedPart(eventId, part);
}
