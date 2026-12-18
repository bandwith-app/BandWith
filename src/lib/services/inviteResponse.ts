import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { respondToEventInvite } from './events';
import { answerResidencyInvite } from './residency';
import { residencyErrorText } from '@/lib/residency';
import { markAsRead } from './notifications';

/** The answer was not saved; the message is translated and safe to show. */
export class InviteResponseError extends Error {}

/**
 * Records the signed-in user's own answer to an event invite (notification
 * RSVP sheet, inbox Going / Can't make it). Throws InviteResponseError when
 * nothing was saved (offline, removed from the event, event deleted), so the
 * caller neither tells the admins nor shows the answer as sent.
 * `changed` is false when that was already the answer: nothing is written and
 * the caller tells no one again (no second "is going" / "dropped out").
 */
export const respondToOwnInvite = async (
  eventId: string,
  userId: string,
  status: 'confirmed' | 'declined'
): Promise<{ changed: boolean; previous: string | null }> => {
  const { data: membership, error } = await supabase
    .from('event_members')
    .select('id, status')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
  if (!membership) throw new InviteResponseError(t('You are no longer on this event, so there is nothing to answer.'));
  const previous = membership.status ? String(membership.status) : null;
  if (membership.status === status) return { changed: false, previous };
  const { data, error: saveError } = await respondToEventInvite(membership.id, status);
  if (saveError || !data) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
  return { changed: true, previous };
};

/**
 * A residency invite answered from the inbox (Codex audit 12-17 #2): one
 * answer for the invite's nights (263's bw_answer_gig_series_invite, Codex
 * delta 12-17 H10: only those nights), which also tells the admins once.
 * Throws InviteResponseError when nothing was saved.
 */
export const respondToOwnResidencyInvite = async (
  seriesId: string,
  eventIds: string[],
  cant: string[],
  today: string,
  notificationId?: string,
): Promise<void> => {
  const r = await answerResidencyInvite(seriesId, eventIds, cant, today);
  if (r.error || !r.data) {
    // Codex round 4 (#701): nothing left to answer (its nights were cancelled
    // or changed) is final: the invite is closed, or the launch pop-up asks
    // for it again forever. Any other failure leaves it to answer.
    if (notificationId && /invite_gone/.test(r.error?.message ?? '')) await markAsRead(notificationId);
    throw new InviteResponseError(residencyErrorText(r.error?.message));
  }
};

/** The user's answer on an event: 'confirmed', 'declined', … ; null when not on it, undefined when unknown (offline). */
export const getOwnInviteStatus = async (eventId: string, userId: string): Promise<string | null | undefined> => {
  const { data, error } = await supabase
    .from('event_members')
    .select('status')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return undefined;
  return data ? (data.status as string) : null;
};

/** An invite that needs no answer any more: already answered, or no longer on the event. */
export const inviteSettled = (status: string | null | undefined): boolean =>
  status === null || status === 'confirmed' || status === 'declined';
