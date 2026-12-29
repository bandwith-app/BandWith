/**
 * "Missing info" on a calendar card (Dec 20 feedback 91): a tap on what is
 * missing opens the event with that field's editor already up. The calendar
 * leaves the editor to open here; the event page takes it once it is on
 * screen for that event.
 */
import type { EditCard } from './eventOverviewEdit';

/** 'delete': the page asks to delete it (a night's "Cancel this date" in its series' list). */
type Asked = EditCard | 'delete';

let pending: { eventId: string; card: Asked; at: number } | null = null;
const listeners = new Set<() => void>();

export function requestEventEdit(eventId: string, card: Asked): void {
  pending = { eventId, card, at: Date.now() };
  listeners.forEach((l) => l());
}

/** A page already on screen (two panes) hears of a request made after it opened. */
export function subscribeEventEdit(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The editor asked for this event, once (it is cleared). A request older than 10 s is dropped. */
export function takeEventEdit(eventId: string | null | undefined): Asked | null {
  if (!pending || !eventId || pending.eventId !== eventId) return null;
  const { card, at } = pending;
  pending = null;
  return Date.now() - at < 10_000 ? card : null;
}
