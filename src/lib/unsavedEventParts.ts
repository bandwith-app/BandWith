/**
 * The parts of a new (or edited) gig or rehearsal that did not save (Dec 20
 * feedback 78 and 79). The event row is saved; its lineup, to-dos, setlist
 * or rider & stage may not be. Each part keeps what was typed and how to
 * save it again, so the event's page names it and offers Try again, instead
 * of a toast that goes away with the typed work.
 *
 * The lineup's invitations go out only once the lineup is saved: its retry
 * saves first, then invites.
 *
 * Kept for this app session (the page reads it; nothing to sync).
 */
import { useSyncExternalStore } from 'react';

export type UnsavedPartKey = 'lineup' | 'tasks' | 'setlist' | 'stage';

export interface UnsavedPart {
  key: UnsavedPartKey;
  /** People waiting for their invite (lineup) or to-dos not saved (tasks). */
  count?: number;
  /** Saves the part again (the lineup: then sends its invites). True once saved. */
  retry: () => Promise<boolean>;
}

const ORDER: UnsavedPartKey[] = ['lineup', 'tasks', 'setlist', 'stage'];
const store = new Map<string, UnsavedPart[]>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const NONE: UnsavedPart[] = [];

/** Puts the parts not saved for an event (replaces what was kept for it). */
export function keepUnsavedParts(eventId: string, parts: UnsavedPart[]): void {
  if (!eventId) return;
  if (parts.length === 0) store.delete(eventId);
  else store.set(eventId, [...parts].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)));
  emit();
}

export function unsavedParts(eventId: string | null | undefined): UnsavedPart[] {
  return (eventId && store.get(eventId)) || NONE;
}

/**
 * Tries every part again, in order (lineup first: its invites follow it).
 * What saves leaves the list; true when nothing is left.
 */
export async function retryUnsavedParts(eventId: string): Promise<boolean> {
  const parts = unsavedParts(eventId);
  const left: UnsavedPart[] = [];
  for (const part of parts) {
    let ok = false;
    try {
      ok = await part.retry();
    } catch {
      ok = false;
    }
    if (!ok) left.push(part);
  }
  keepUnsavedParts(eventId, left);
  return left.length === 0;
}

export function useUnsavedParts(eventId: string | null | undefined): UnsavedPart[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => unsavedParts(eventId),
    () => NONE,
  );
}

/** Tests only. */
export function clearUnsavedPartsForTests(): void {
  store.clear();
  emit();
}
