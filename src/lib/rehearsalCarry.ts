import { newDraftId, type EventDraft } from './wizardDrafts';
import type { RehearsalCarry } from '@/app/components/rehearsal/types';

/**
 * Owner L1 (Dec 15): "Poll availability" → "Schedule directly" keeps what
 * was typed. The rehearsal wizard already restores an unsaved draft, so the
 * poll's title, place, notes, day and times come back as one (never saved
 * until the admin keeps it). Null when nothing was typed.
 */
export function carryDraft(carry: RehearsalCarry, who: { userId?: string | null; bandId?: string | null }): EventDraft | null {
  const data: Record<string, unknown> = Object.fromEntries(
    Object.entries({ title: carry.title, location: carry.location, notes: carry.notes, date: carry.date, time: carry.start }).filter(([, v]) => !!v),
  );
  // Dec 20 feedback 104: people, songs, tasks, the room, the repeat and the
  // session type come back too.
  if (carry.audienceIds?.length) data.audienceIds = carry.audienceIds;
  if (carry.audienceNone) data.audienceNone = true;
  if (carry.setlist?.length) data.setlist = carry.setlist;
  if (carry.tasks?.length) data.tasks = carry.tasks;
  if (carry.cost && carry.cost.venueType !== 'free') Object.assign(data, carry.cost);
  if (carry.recurrence && carry.recurrence !== 'once') data.recurrence = carry.recurrence;
  if (carry.seriesEnd) data.seriesEnd = carry.seriesEnd;
  if (carry.type && carry.type !== 'full_band') data.type = carry.type;
  if (carry.forEventId) {
    data.forEventId = carry.forEventId;
    if (carry.subIds) data.subIds = carry.subIds;
  }
  if (!Object.keys(data).length && !carry.end) return null;
  return {
    id: newDraftId(),
    userId: who.userId || '',
    bandId: who.bandId ?? null,
    title: carry.title || '',
    eventType: 'rehearsal',
    savedAt: new Date().toISOString(),
    state: { carried: true, data, ...(carry.end ? { endTime: carry.end } : {}), dated: !!carry.date },
  };
}
