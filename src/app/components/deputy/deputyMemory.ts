/**
 * What Sub gigs holds while the screen is open, whichever layout draws it (turned, a Duo folded): what was typed,
 * and which requests stand with live buttons, so that none is swapped for another by itself.
 */
import React from 'react';
import type { DeputyGig } from '@/lib/services/deputies';

export interface DeputyMemory {
  /** Messages typed and not sent, by request. */
  drafts: Map<string, string>;
  /** The cards standing whole on top on one column, by request; null: not chosen yet. */
  top: string[] | null;
  /** A page was opened over them: chosen again once it closes. */
  opened: boolean;
  /** The one beside the list on two columns. */
  beside: string | null;
  /** The requests held, as last read. */
  seen: Map<string, DeputyGig>;
}

export const useDeputyMemory = (): DeputyMemory =>
  React.useState<DeputyMemory>(() => ({ drafts: new Map(), top: null, opened: false, beside: null, seen: new Map() }))[0];

/**
 * The requests, with the held ones the list no longer has: they stay, as withdrawn, with nothing left to answer.
 */
export function withGone(gigs: DeputyGig[], memory: DeputyMemory, held: readonly (string | null | undefined)[]): DeputyGig[] {
  const gone: DeputyGig[] = [];
  for (const id of new Set(held)) {
    if (!id) continue;
    const now = gigs.find((g) => g.id === id);
    if (now) memory.seen.set(id, now);
    else {
      const last = memory.seen.get(id);
      if (last) gone.push({ ...last, status: 'cancelled', closed: true, waiting: undefined, changes: [] });
    }
  }
  return gone.length > 0 ? [...gigs, ...gone] : gigs;
}
