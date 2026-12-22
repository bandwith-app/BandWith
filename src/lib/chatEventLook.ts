/**
 * How an event chat looks in the chat list and its header (P6, 28 Nov): the
 * event's kind (gig, rehearsal, quote) and, once the event is over, the same
 * colour desaturated, so gig and rehearsal stay recognisable. Today is never
 * past; a repeating rehearsal uses its next date (none left: past).
 */
import type React from 'react';
import { eventKindOf, type EventKind } from '@/app/components/bw/EventMark';
import { occurrenceOn } from '@/lib/recurrenceSkips';
import { todayLocal } from '@/lib/dates';

/** The event columns an event chat carries (members may read them: 081). */
export interface ChatEventInfo {
  event_type?: string | null;
  status?: string | null;
  event_date?: string | null;
  date?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
}

/** 'past': a cancelled gig, neutral as everywhere else (a gone-by event keeps its kind, desaturated). */
export type ChatEventKind = EventKind;

export interface ChatEventLook {
  kind: ChatEventKind;
  /** YYYY-MM-DD: the event's day, or a repeating rehearsal's next one. */
  date?: string;
  past: boolean;
}

const day = (d?: string | null) => (d || '').slice(0, 10);

export function chatEventLook(ev: ChatEventInfo | null | undefined, today: string = todayLocal()): ChatEventLook {
  if (!ev) return { kind: 'gig', past: false, date: undefined };
  const kind = eventKindOf({ event_type: ev.event_type || undefined, status: ev.status || undefined }) as ChatEventKind;
  const base = day(ev.event_date) || day(ev.date);
  if (!base) return { kind, past: false, date: undefined };
  if (ev.is_recurring && ev.recurrence_rule) {
    const next = occurrenceOn(
      { date: base, is_recurring: true, recurrence_rule: ev.recurrence_rule as Record<string, unknown> },
      null,
      today,
    );
    if (next) return { kind, date: day(next.date), past: false };
    return { kind, date: base, past: true };
  }
  return { kind, date: base, past: base < today };
}

/** The round tile's colours: the kind's, or desaturated toward grey once past. */
export function eventTileStyle(look: Pick<ChatEventLook, 'kind' | 'past'>): React.CSSProperties {
  if (!look.past) return { backgroundColor: `var(--accent-${look.kind})`, color: `var(--accent-${look.kind}-fg)` };
  return {
    backgroundColor: `color-mix(in oklab, var(--accent-${look.kind}) 38%, var(--accent-past))`,
    color: 'var(--accent-past-fg)',
  };
}
