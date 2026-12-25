/**
 * Why the page on screen is open: the notice tapped (2.0). The gig's page says
 * it in one line, so the notice needs no page of its own repeating the gig.
 * It goes when that page closes, or when another notice is tapped.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';

export interface OpenedNotice {
  eventId: string;
  title: string;
  /** The notice's own words, a musician's note included. */
  body?: string;
}

let opened: OpenedNotice | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const current = () => opened;

export function setOpenedNotice(next: OpenedNotice | null): void {
  if (opened === next) return;
  opened = next;
  listeners.forEach((l) => l());
}
onDeviceAccountLeaves(() => setOpenedNotice(null));

/** The notice that opened this event's page, until that page closes. */
export function useOpenedNotice(eventId: string | null | undefined): OpenedNotice | null {
  const notice = useSyncExternalStore(subscribe, current, current);
  const mine = notice && eventId && notice.eventId === eventId ? notice : null;
  useEffect(() => {
    if (!mine) return;
    return () => {
      if (opened === mine) setOpenedNotice(null);
    };
  }, [mine]);
  return mine;
}
