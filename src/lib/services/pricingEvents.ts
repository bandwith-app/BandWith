/**
 * A price list was written (review 12-20 (3) L4): readers that keep a copy of it for the
 * session (the quotes' old line names) drop theirs. A tiny module of its own so neither
 * service has to import the other.
 */
const listeners = new Set<(bandId: string) => void>();

export const onBandPricingSaved = (fn: (bandId: string) => void): (() => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};

export const notifyBandPricingSaved = (bandId: string): void => {
  for (const fn of Array.from(listeners)) {
    try { fn(bandId); } catch { /* a listener never fails a save */ }
  }
};
