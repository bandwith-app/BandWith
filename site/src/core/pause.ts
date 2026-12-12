/**
 * Gives the browser a turn between two pieces of work: whatever waits (a tap, a scroll, a frame) goes first, then
 * the next piece runs. The home's motion starts in a few such pieces, each one short, instead of one long task that
 * kept the page from answering for a second or more on a slow phone (Lighthouse 12-12).
 */
type Yielding = { scheduler?: { yield?: () => Promise<void> } };

export function pause(): Promise<void> {
  const y = (globalThis as Yielding).scheduler?.yield;
  if (typeof y === 'function') return y.call((globalThis as Yielding).scheduler);
  return new Promise((ok) => setTimeout(ok, 0));
}
