/** A setlist reordered in Live with no signal: what waits to be sent, and how the gig and Live show it. */
import { readLiveOutbox, seenOf, type LiveOp, type OrderSeen } from '../liveOutbox';

type LiveOrder = Extract<LiveOp, { kind: 'order' }>;

export const seenRows = (order: OrderSeen[]) =>
  order.map((b) => ({
    ...(b.id ? { id: b.id } : {}),
    song_id: b.songId,
    set_number: b.setNumber ?? 1,
    ...(b.spare !== undefined ? { set_name: b.setName ?? null, spare: b.spare } : {}),
  }));
/** What the server may hold while an order waits, all of it mine to save over: as it was before, or one of mine that landed. */
export const versionsUnder = (op: LiveOrder) => [op.before, ...(op.tried ?? []), seenOf(op.rows)].map(seenRows);

/** The order this person's device still has to send for a setlist; null: none waits. */
export function waitingLiveOrder(userId?: string | null, setlistId?: string | null): LiveOrder | null {
  if (!userId || !setlistId) return null;
  return (readLiveOutbox(userId).filter((o): o is LiveOrder => o.kind === 'order' && o.setlistId === setlistId).pop()) ?? null;
}

/**
 * The songs in the order that waits, by their row: Live closed and opened again with no signal (the
 * app quit, updated, a phone restarted) goes on with the order the band was playing. A song added
 * since stays, after mine in its set; one taken out since stays out.
 */
export function withWaitingOrder<S extends { id?: string; setNumber?: number; setName?: string; spare?: boolean }>(shown: S[], order: LiveOrder | null): S[] {
  if (!order) return shown;
  const at = new Map(shown.filter((s) => s.id).map((s) => [s.id!, s]));
  const mine = [...order.rows]
    .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position)
    .filter((r) => at.has(r.id))
    .map((r) => ({ ...at.get(r.id)!, setNumber: r.set_number ?? 1, ...(r.spare !== undefined ? { setName: r.set_name ?? undefined, spare: r.spare || undefined } : {}) }));
  if (!mine.length) return shown;
  const placed = new Set(mine.map((s) => s.id));
  return [...mine, ...shown.filter((s) => !s.id || !placed.has(s.id))]
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (a.s.setNumber ?? 1) - (b.s.setNumber ?? 1) || a.i - b.i)
    .map(({ s }) => s);
}
