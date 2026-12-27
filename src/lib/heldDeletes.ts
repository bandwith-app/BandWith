/** What was deleted here and isn't gone from the server yet (heldWrites.ts): off every list, also right after the app opens again. */
import { useEffect, useRef } from 'react';
import { isDeleting } from './deferredDelete';
import { deviceAccount } from './deviceAccount';
import { kept, type ToHold } from './heldWrites';
import { LIVE_REFUSED_EVENT, type DeletedUses, type DeletedWhat } from './liveOutbox';

const goneIds = (what: DeletedWhat): Set<string> => new Set(kept('delete').flatMap((o) => (o.what === what ? o.ids : [])));

export const isGone = (what: DeletedWhat, id: string): boolean => goneIds(what).has(id);

/** The rows of a list without them. */
export function withoutGone<T extends { id: string }>(what: DeletedWhat, rows: T[]): T[] {
  const gone = goneIds(what);
  return gone.size ? rows.filter((r) => !gone.has(r.id)) : rows;
}

/** Of the songs and setlists deleted on a screen, those still waiting to be: under Undo, or kept with no signal. */
export const stillGone = (ids: ReadonlySet<string>): ReadonlySet<string> =>
  new Set([...ids].filter((id) => (['song', 'setlist'] as const).some((what) => isDeleting(`${what}:${id}`) || isGone(what, id))));

/** A row's delete as it is kept from the tap: over the row as it was on screen only, and what had it then (services/deleteUses.ts; null: not known). */
export const deleteOp = (what: DeletedWhat, row: { id: string; updated_at?: string | null }, title: string, uses?: DeletedUses | null): ToHold => ({
  kind: 'delete', key: `${what}:${row.id}`, what, ids: [row.id], title, ...(row.updated_at ? { seen: row.updated_at } : {}), ...(uses ? { uses } : {}),
});

/** One of them was not deleted after all (changed by somebody else, not allowed): its list is read again. */
export function useDeleteRefused(readAgain: () => unknown): void {
  const again = useRef(readAgain);
  again.current = readAgain;
  useEffect(() => {
    const refused = (e: Event) => {
      const d = (e as CustomEvent<{ userId?: string; kind?: string }>).detail;
      // Said before the delete leaves the outbox: read once it has.
      if (d?.kind === 'delete' && d.userId === deviceAccount()) setTimeout(() => void again.current(), 0);
    };
    window.addEventListener(LIVE_REFUSED_EVENT, refused);
    return () => window.removeEventListener(LIVE_REFUSED_EVENT, refused);
  }, []);
}
