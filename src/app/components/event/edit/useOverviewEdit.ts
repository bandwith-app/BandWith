import { useCallback } from 'react';
import type { EventData } from '@/app/components/dashboard/EventCard';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useOptionalAuth } from '@/lib/AuthContext';
import { personName } from '@/lib/personName';
import { userMessage } from '@/lib/userError';
import { eventDataPatch, type EditKind } from '@/lib/eventOverviewEdit';
import { saveEventFields, saveLineupEdit, saveTasksEdit, isStaleFeeError } from '@/lib/services/eventEdits';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { moveRehearsalDateOnly } from '@/lib/services/rehearsalSkip';
import type { LineupRow } from '@/lib/services/eventMemberMoney';
import type { EventTaskDraft } from '@/lib/services/eventTasks';

export type OverviewToast = (message: string, type: 'success' | 'error' | 'info') => void;

/** A save that failed after the fee was stored: the fee now in the database (12-20 #118(b), review M2). */
export type FeeSavedFn = (fee: number | null) => void;

export interface OverviewEditApi {
  /** One card's event fields (null: nothing changed). Resolves an error message, or null when saved. */
  /** `expectedFee`: the fee the fee sheet loaded (null when empty); the save is refused if it changed meanwhile (12-20 #118(b)). */
  saveFields: (patch: Record<string, unknown> | null, expectedFee?: number | null, onFeeSaved?: FeeSavedFn) => Promise<string | null>;
  /** The whole lineup after the edit, and the gig fee that follows it. */
  /** `loadedIds`: the lineup the sheet showed (only the change from it is saved, A3). */
  saveLineup: (
    wanted: LineupRow[],
    eventPatch: Record<string, unknown> | null,
    feeTbd?: boolean,
    loadedIds?: string[],
    expectedFee?: number | null,
    onFeeSaved?: FeeSavedFn,
  ) => Promise<string | null>;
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
  onToast?: OverviewToast;
  reloadMembers: () => void;
  reloadTasks: () => void;
}): OverviewEditApi {
  const { event, kind, currentUserId, onPatched, onSaved, onToast, reloadMembers, reloadTasks } = opts;
  const t = useT();
  const auth = useOptionalAuth();

  const done = useCallback(
    (offline?: boolean) => {
      haptic.confirm();
      onToast?.(offline ? t('Saved offline · Will sync when connected') : t('Event updated!'), offline ? 'info' : 'success');
      onSaved?.();
    },
    [onToast, onSaved, t],
  );

  // The fee was changed by someone else (12-20 #118(b)): read it again so the
  // sheet shows the latest (the lineup's fees too). Best effort: the refusal
  // is what the person sees either way.
  const refreshFee = useCallback(async () => {
    if (!event.eventId) return;
    try {
      const { data } = await getEventPrivate([event.eventId]);
      const priv = data.find((r) => r.event_id === event.eventId)?.private;
      if (priv && 'fee' in priv) {
        const fresh: Record<string, unknown> = { fee: priv.fee };
        if (typeof priv.payment_status === 'string') fresh.payment_status = priv.payment_status;
        onPatched(eventDataPatch(fresh, event) as Partial<EventData>);
      }
    } catch {
      /* the message stays */
    }
    reloadMembers();
  }, [event, onPatched, reloadMembers]);

  // A later step failed after the fee was stored (M2): show it, and let the
  // sheet's retry start from it, not from the fee it loaded.
  const feeStored = useCallback(
    (fee: number | null | undefined, onFeeSaved?: FeeSavedFn) => {
      if (fee === undefined) return;
      onPatched(eventDataPatch({ fee }, event) as Partial<EventData>);
      onFeeSaved?.(fee);
    },
    [event, onPatched],
  );

  const saveFields = useCallback<OverviewEditApi['saveFields']>(
    async (patch, expectedFee, onFeeSaved) => {
      if (!patch) return null;
      if (!event.eventId) return t('Could not save the event. Please try again.');
      try {
        const res = await saveEventFields(event.eventId, patch, event.title, expectedFee);
        if (res.error) {
          if (isStaleFeeError(res.error)) await refreshFee();
          else feeStored(res.feeSaved, onFeeSaved);
          return userMessage(res.error, t('Could not save the event. Please try again.'));
        }
        onPatched(eventDataPatch(patch, event) as Partial<EventData>);
        done(res.offline);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the event. Please try again.'));
      }
    },
    [event, onPatched, done, refreshFee, feeStored, t],
  );

  const saveLineup = useCallback<OverviewEditApi['saveLineup']>(
    async (wanted, eventPatch, feeTbd, loadedIds, expectedFee, onFeeSaved) => {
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
            expectedFee,
          },
          wanted,
          eventPatch,
        );
        if (res.error) {
          if (isStaleFeeError(res.error)) await refreshFee();
          else feeStored(res.feeSaved, onFeeSaved);
          return userMessage(res.error, t('Could not save the lineup.'));
        }
        if (eventPatch) onPatched(eventDataPatch(eventPatch, event) as Partial<EventData>);
        reloadMembers();
        done(res.offline);
        return null;
      } catch (err) {
        return userMessage(err, t('Could not save the lineup.'));
      }
    },
    [event, kind, auth, currentUserId, onPatched, reloadMembers, done, refreshFee, feeStored, t],
  );

  const saveTasks = useCallback<OverviewEditApi['saveTasks']>(
    async (drafts, originalIds) => {
      if (!event.eventId) return t('Could not save the tasks.');
      try {
        const res = await saveTasksEdit(event.eventId, drafts, event.date || null, originalIds, event.title);
        if (res.error) return userMessage(res.error, t('Could not save the tasks.'));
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
