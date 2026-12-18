import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { answerOwnInvite, readOwnAnswerRow, respondToEventInvite } from './events';
import { answerResidency } from './residency';
import { residencyErrorText } from '@/lib/residency';
import { forgetAnswers, newAnswerRequestId, waitingAnswers } from '@/lib/offline/rsvpQueue';
import { ownAnswerRequests, rememberOwnAnswerRequest, setUnansweredRequest, unansweredRequest } from '@/lib/offline/syncQueue';
import type { InviteWhen } from '@/lib/inviteWhen';

/** The answer was not saved; the message is translated and safe to show. */
export class InviteResponseError extends Error {}

/**
 * Records the signed-in user's own answer to an event invite (notification
 * RSVP sheet, inbox Going / Can't make it). Throws InviteResponseError when
 * nothing was saved (offline, removed from the event, event deleted, moved,
 * invited again), so the caller neither tells the admins nor shows the answer
 * as sent. `changed` is false when that was already the answer: the caller
 * tells no one again (no second "is going" / "dropped out"). `previous` is the
 * answer it replaced on the server.
 */
export const respondToOwnInvite = async (
  eventId: string,
  userId: string,
  status: 'confirmed' | 'declined',
  /** The day and time the sheet showed (H12), read from the event: written only if it is still on them. */
  shown?: InviteWhen,
  /** When the invitation answered was made (rev2 #7): a row made after it is another invitation. */
  opts: { invitedAt?: string } = {},
): Promise<{ changed: boolean; previous: string | null }> => {
  // Only for a day and time read from the event, never the notification's copy (rev2 #1).
  if (shown?.source !== 'event') throw new InviteResponseError(t('Check your connection and try again.'));
  // This phone's requests for the event begun before this one (rev3 #5).
  const own = await ownAnswerRequests(eventId);
  // A request whose reply never came goes again, as itself (rev2 #10), after a restart too (rev3 #8).
  const key = `${eventId}:${status}`;
  const requestId = (await unansweredRequest(key)) ?? newAnswerRequestId();
  await setUnansweredRequest(key, requestId);
  // Waiting on this phone from before: older (rev2 #8).
  const older = await waitingAnswers(eventId);
  // The row as it is now: written over it, or over this phone's earlier requests, nothing newer.
  const row = await readOwnAnswerRow(eventId, { userId });
  if (row.error) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
  // 265: checked and written in one step by the server.
  await rememberOwnAnswerRequest(eventId, requestId);
  const r = await answerOwnInvite(eventId, status, {
    day: shown.date ?? null, start: shown.time ?? null, requestId, invitedAt: opts.invitedAt,
    memberId: row.data?.id, seenAt: row.data?.responded_at ?? null, own: own.filter((x) => x !== requestId),
    user: userId, series: shown.series,
  });
  if (!r.missing) {
    if (r.error) throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
    await setUnansweredRequest(key, null);
    const result = r.data?.result;
    if (result === 'moved') {
      throw new InviteResponseError(t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title: t('This event') }));
    }
    if (result === 'replaced' || result === 'stale') {
      throw new InviteResponseError(t('Your answer to {title} wasn’t sent: the invitation changed since. Open it to answer again.', { title: t('this event') }));
    }
    if (result === 'other_user') throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
    if (result !== 'saved' && result !== 'unchanged') {
      throw new InviteResponseError(t('You are no longer on this event, so there is nothing to answer.'));
    }
    // This answer is the server's now: the older ones waiting on this phone are dropped (M5).
    await forgetAnswers(older);
    return { changed: result === 'saved', previous: r.data?.previous ?? null };
  }
  await setUnansweredRequest(key, null);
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
  // This answer is the server's now: the older ones waiting on this phone are dropped (M5).
  await forgetAnswers(older);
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
