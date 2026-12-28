/**
 * What this phone last showed of a gig to who plays it: a time, the date, the
 * place or what is for the band (359) that is another one now is said at the top of its page until
 * it is closed there (review of 2.0, point 1). On the device only, under the account;
 * a sign-out takes it away. A gig never opened here has nothing to compare.
 */
import { useCallback, useEffect, useState } from 'react';
import { deviceAccount } from '@/lib/deviceAccount';

export const SEEN_PARTS = ['date', 'loadIn', 'soundcheck', 'show', 'end', 'place', 'sets', 'dress', 'meal', 'arrival', 'there'] as const;
export type SeenPart = (typeof SEEN_PARTS)[number];
export type GigFacts = Record<SeenPart, string>;
export interface GigChange {
  key: SeenPart;
  /** '' : it was not set. */
  before: string;
  now: string;
}

const KEY = 'bw-gig-seen:';
const KEEP = 60;
type Kept = Record<string, GigFacts & { at: number }>;

const read = (userId: string): Kept => {
  try {
    return (JSON.parse(localStorage.getItem(KEY + userId) ?? '{}') as Kept) || {};
  } catch {
    return {};
  }
};

export function rememberGig(eventId: string, facts: GigFacts, userId: string | null | undefined = deviceAccount()): void {
  if (!userId) return;
  const all = Object.entries({ ...read(userId), [eventId]: { ...facts, at: Date.now() } });
  try {
    localStorage.setItem(KEY + userId, JSON.stringify(Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, KEEP))));
  } catch {
    /* storage blocked: nothing to compare next time */
  }
}

export function forgetGigsSeen(userId: string | null | undefined): void {
  try {
    if (userId) localStorage.removeItem(KEY + userId);
  } catch {
    /* storage blocked: nothing was kept */
  }
}

/** null: never shown on this phone. */
export function gigChanges(eventId: string, facts: GigFacts, userId: string | null | undefined = deviceAccount()): GigChange[] | null {
  const seen = userId ? read(userId)[eventId] : undefined;
  if (!seen) return null;
  // A part this phone never kept (kept by an older version) says nothing.
  return SEEN_PARTS.filter((k) => seen[k] !== undefined && seen[k] !== facts[k]).map((key) => ({ key, before: seen[key], now: facts[key] }));
}

/** `facts` null: not this page's to say. */
export function useGigChanges(eventId: string | null | undefined, facts: GigFacts | null): { changes: GigChange[]; gotIt: () => void } {
  const [, again] = useState(0);
  const said = facts && JSON.stringify(facts);
  const account = deviceAccount();
  const changes = eventId && facts ? gigChanges(eventId, facts) : [];
  const first = changes === null;
  useEffect(() => {
    if (!eventId || !said) return;
    const now = JSON.parse(said) as GigFacts;
    if (first) return rememberGig(eventId, now);
    // Kept now, to be compared the next time; what was kept before stays as it was.
    const seen = account ? read(account)[eventId] : undefined;
    if (seen && SEEN_PARTS.some((k) => seen[k] === undefined)) rememberGig(eventId, { ...now, ...seen });
  }, [first, eventId, said, account]);
  const gotIt = useCallback(() => {
    if (eventId && said) rememberGig(eventId, JSON.parse(said) as GigFacts);
    again((n) => n + 1);
  }, [eventId, said]);
  return { changes: changes ?? [], gotIt };
}
