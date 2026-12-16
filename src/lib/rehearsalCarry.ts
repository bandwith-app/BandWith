import { newDraftId, type EventDraft } from './wizardDrafts';
import type { RehearsalCarry } from '@/app/components/rehearsal/types';

/**
 * Owner L1 (Dec 15): "Poll availability" → "Schedule directly" keeps what
 * was typed. The rehearsal wizard already restores an unsaved draft, so the
 * poll's title, place, notes, day and times come back as one (never saved
 * until the admin keeps it). Null when nothing was typed.
 */
export function carryDraft(carry: RehearsalCarry, who: { userId?: string | null; bandId?: string | null }): EventDraft | null {
  const data = Object.fromEntries(
    Object.entries({ title: carry.title, location: carry.location, notes: carry.notes, date: carry.date, time: carry.start }).filter(([, v]) => !!v),
  );
  if (!Object.keys(data).length && !carry.end) return null;
  return {
    id: newDraftId(),
    userId: who.userId || '',
    bandId: who.bandId ?? null,
    title: carry.title || '',
    eventType: 'rehearsal',
    savedAt: new Date().toISOString(),
    state: { step: 0, data, ...(carry.end ? { endTime: carry.end } : {}), dated: !!carry.date },
  };
}
