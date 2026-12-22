import { useCallback } from 'react';
import type { EventData } from '@/app/components/dashboard/EventCard';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useOptionalAuth } from '@/lib/AuthContext';
import { personName } from '@/lib/personName';
import { userMessage } from '@/lib/userError';
import { dropUnsavedPart, unsavedParts } from '@/lib/unsavedEventParts';
import { eventDataPatch, type EditKind } from '@/lib/eventOverviewEdit';
import { saveEventFields, saveLineupEdit, saveTasksEdit } from '@/lib/services/eventEdits';
import { moveRehearsalDateOnly } from '@/lib/services/rehearsalSkip';
import { rehearsalWhen, tellSubsNotEmailed } from '@/lib/rehearsalTell';
import type { LineupRow } from '@/lib/services/eventMemberMoney';
import type { EventTaskDraft } from '@/lib/services/eventTasks';

export type OverviewToast = (message: string, type: 'success' | 'error' | 'info') => void;

export interface OverviewEditApi {
  /** One card's event fields (null: nothing changed). Resolves an error message, or null when saved. */
  saveFields: (patch: Record<string, unknown> | null) => Promise<string | null>;
  /** The whole lineup after the edit, and the gig fee that follows it. */
  /** `loadedIds`: the lineup the sheet showed (only the change from it is saved, A3). */
  saveLineup: (wanted: LineupRow[], eventPatch: Record<string, unknown> | null, feeTbd?: boolean, loadedIds?: string[]) => Promise<string | null>;
  saveTasks: (drafts: EventTaskDraft[], originalIds: string[]) => Promise<string | null>;
  /** One later date of a series to a new date, that date only (Claude #297 round 3). */
  moveDateOnly?: (values: { title: string; date: string; startTime: string; endTime: string; clientId?: string }) => Promise<string | null>;
}

/**
 * The saves behind the overview's card editors. The overview shows a save at
 * once (onPatched), then the events list reloads (onSaved), which also brings
 * the change to everyone else with the event open.
 */
export function useOverviewEdit(opts: {
  event: EventData;
  kind: EditKind;
  currentUserId?: string;
  onPatched: (patch: Partial<EventData>) => void;
  onSaved?: () => void;
  /**
   * A card's event fields were saved online (case 194: booked subs with no
   * account are told of a new date, time or place). Returns true when it
   * shows the toast itself ("Saved. 4 people told"), in place of "Event updated!".
   */
  onFieldsSaved?: (patch: Record<string, unknown>) => boolean | void;
  onToast?: OverviewToast;
  reloadMembers: () => void;
  reloadTasks: () => void;
}): OverviewEditApi {
  const { event, kind, currentUserId, onPatched, onSaved, onFieldsSaved, onToast, reloadMembers, reloadTasks } = opts;
  const t = useT();
  const auth = useOptionalAuth();

  const done = useCallback(
    (offline?: boolean, toastShown?: boolean) => {
      haptic.confirm();
      if (!toastShown) onToast?.(offline ? t('Saved offline · Will sync when connected') : t('Event updated!'), offline ? 'info' : 'success');
      onSaved?.();
    },
    [onToast, onSaved, t],
  );

  const saveFields = useCallback<OverviewEditApi['saveFields']>(
    async (patch) => {
      if (!patch) return null;
      if (!event.eventId) return t('Could not save the event. Please try again.');
      try {
        const res = await saveEventFields(event.eventId, patch, event.title);
        if (res.error) return userMessage(res.error, t('Could not save the event. Please try again.'));
        onPatched(eventDataPatch(patch, event) as Partial<EventData>);
        // Kept offline: nobody is told yet, so nobody is counted.
        const toastShown = !res.offline && onFieldsSaved?.(patch) === true;
        done(res.offline, toastShown);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the event. Please try again.'));
      }
    },
    [event, onPatched, onFieldsSaved, done, t],
  );

  const saveLineup = useCallback<OverviewEditApi['saveLineup']>(
    async (wanted, eventPatch, feeTbd, loadedIds) => {
      if (!event.eventId || !event.band_id) return t('Could not save the lineup.');
      const user = auth?.user;
      const actorId = currentUserId || user?.id || '';
      const actorName = personName(
        { full_name: auth?.profile?.full_name || user?.user_metadata?.full_name, email: user?.email },
        'Someone',
      );
      try {
        const res = await saveLineupEdit(
          {
            eventId: event.eventId,
            bandId: event.band_id,
            eventType: kind === 'rehearsal' ? 'rehearsal' : event.eventType || 'other',
            title: event.title,
            date: event.date,
            time: event.timeSet === false ? '' : (event.time || '').slice(0, 5),
            venue: event.venueName || undefined,
            actorId,
            actorName,
            feeTbd,
            loadedIds,
          },
          wanted,
          eventPatch,
        );
        if (res.error) return userMessage(res.error, t('Could not save the lineup.'));
        if (eventPatch) onPatched(eventDataPatch(eventPatch, event) as Partial<EventData>);
        reloadMembers();
        // Filled in by hand: "Lineup not saved" must not write the old one back.
        dropUnsavedPart(event.eventId, 'lineup');
        if (res.invitesFailed) {
          haptic.confirm();
          onToast?.(t('Lineup saved, but the invites were not sent.'), 'error');
          onSaved?.();
          return null;
        }
        done(res.offline);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the lineup.'));
      }
    },
    [event, kind, auth, currentUserId, onPatched, reloadMembers, done, t, onToast, onSaved],
  );

  const saveTasks = useCallback<OverviewEditApi['saveTasks']>(
    async (drafts, originalIds) => {
      if (!event.eventId) return t('Could not save the tasks.');
      try {
        const res = await saveTasksEdit(event.eventId, drafts, event.date || null, originalIds, event.title);
        if (res.error) return userMessage(res.error, t('Could not save the tasks.'));
        // The kept to-dos typed again by hand: Try again would add them twice.
        const kept = unsavedParts(event.eventId).find((p) => p.key === 'tasks')?.titles;
        const saved = new Set(drafts.map((d) => d.title.trim()));
        if (kept && kept.every((title) => saved.has(title.trim()))) dropUnsavedPart(event.eventId, 'tasks');
        reloadTasks();
        done(res.offline);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the tasks.'));
      }
    },
    [event, reloadTasks, done, t],
  );

  const moveDateOnly = useCallback<NonNullable<OverviewEditApi['moveDateOnly']>>(
    async (values) => {
      try {
        const { error } = await moveRehearsalDateOnly(event, values);
        if (error) return userMessage(error, t('Could not save the event. Please try again.'));
        // 284: the subs not emailed that the date moved (291).
        const { eventId, band_id, date } = event;
        if (eventId && band_id && date) void tellSubsNotEmailed({ what: 'skipped', now: true, bandId: band_id, eventId, date, whenLabel: rehearsalWhen(date) });
        done();
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the event. Please try again.'));
      }
    },
    [event, done, t],
  );

  return { saveFields, saveLineup, saveTasks, moveDateOnly };
}
