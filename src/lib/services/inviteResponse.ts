import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { answerOwnInvite, respondToEventInvite } from './events';
import { answerResidency } from './residency';
import { residencyErrorText } from '@/lib/residency';
import { forgetWaitingAnswers } from '@/lib/offline/rsvpQueue';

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
  status: 'confirmed' | 'declined',
  /** The day and time the sheet showed (H12): written only if the event is still on them. */
  shown?: { date?: string; time?: string | null },
): Promise<{ changed: boolean; previous: string | null }> => {
  // 265: checked and written in one step by the server.
  const r = await answerOwnInvite(eventId, status, shown ? { day: shown.date, start: shown.time } : {});
  if (!r.missing) {
    if (r.error) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
    const result = r.data?.result;
    if (result === 'moved') {
      throw new InviteResponseError(t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title: t('This event') }));
    }
    if (result !== 'saved' && result !== 'unchanged') {
      throw new InviteResponseError(t('You are no longer on this event, so there is nothing to answer.'));
    }
    // This answer is the server's now: an older one waiting on this phone must not follow it (M5).
    await forgetWaitingAnswers(eventId, r.data?.member?.id);
    return { changed: result === 'saved', previous: r.data?.previous ?? null };
  }
  const { data: membership, error } = await supabase
    .from('event_members')
    .select('id, status')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
  if (!membership) throw new InviteResponseError(t('You are no longer on this event, so there is nothing to answer.'));
  const previous = membership.status ? String(membership.status) : null;
  if (membership.status !== status) {
    const { data, error: saveError } = await respondToEventInvite(membership.id, status);
    if (saveError || !data) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
  }
  // This answer is the server's now: an older one waiting on this phone must not follow it (M5).
  await forgetWaitingAnswers(eventId, membership.id);
  return { changed: membership.status !== status, previous };
};

/**
 * A residency invite answered from the inbox (Codex audit 12-17 #2): one
 * answer for the nights (250's bw_answer_gig_series), which also tells the
 * admins once. Throws InviteResponseError when nothing was saved.
 */
export const respondToOwnResidencyInvite = async (seriesId: string, cant: string[], today: string): Promise<void> => {
  const r = await answerResidency(seriesId, cant, today);
  if (r.error || !r.data) throw new InviteResponseError(residencyErrorText(r.error?.message));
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
