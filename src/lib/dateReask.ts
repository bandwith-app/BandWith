/**
 * A band event's new day or start time asks the lineup again (owner 12-16,
 * migration 258): the yes and maybe answers go back to "not answered" on the
 * server, and each of those members gets the question again. The same rule
 * as the trigger, so the edit sheet can say so before Save:
 *   · band events only (a personal gig has no lineup to ask);
 *   · not a quote (178's hold asks again on its own), a draft, a cancelled
 *     or completed event, nor a day already past;
 *   · the day or the start time changed (the end time, the venue, the notes:
 *     nothing).
 * Rehearsals too: a repeating one is opened on one of its dates (`date`), so
 * the same check covers the whole series and "Only this date" (the server
 * asks that date's copy again).
 * 'date' when the day moved, 'time' when only the start did; null otherwise.
 *
 * A cancelled gig (audit of #760, migration 290): nobody is told while it is
 * off; put back on another day or start, everyone is asked again. Moved then,
 * it answers 'back_date' / 'back_time'.
 */
import { isCancelledGig } from './eventStatus';
import { isQuoteEvent } from './eventVisibility';

export interface ReaskEvent {
  band_id?: string | null;
  status?: string;
  eventType?: string;
  draftOf?: string;
  cancelled?: boolean;
}

export type Reask = 'date' | 'time' | 'back_date' | 'back_time';

export interface ReaskWhen {
  date: string;
  startTime: string;
}

const LEFT_ALONE = new Set(['draft', 'cancelled', 'canceled', 'completed']);

/** The line under the date, in the sheet's own `t`. */
export const reaskNote = (t: (key: string) => string, reask: Reask): string =>
  reask === 'date'
    ? t('Everyone who said yes will be asked again for the new date.')
    : reask === 'time'
      ? t('Everyone who said yes will be asked again for the new time.')
      : reask === 'back_date'
        ? t('The gig is cancelled, so nobody is told now. When you put it back, everyone is asked again for the new date.')
        : t('The gig is cancelled, so nobody is told now. When you put it back, everyone is asked again for the new time.');

export function asksLineupAgain(ev: ReaskEvent, before: ReaskWhen, after: ReaskWhen, today: string): Reask | null {
  if (!ev.band_id || isQuoteEvent(ev) || ev.draftOf) return null;
  const off = isCancelledGig(ev);
  if (!off && LEFT_ALONE.has(String(ev.status || '').toLowerCase())) return null;
  if (!after.date || after.date < today) return null;
  if (after.date !== before.date) return off ? 'back_date' : 'date';
  if ((after.startTime || '') !== (before.startTime || '')) return off ? 'back_time' : 'time';
  return null;
}
