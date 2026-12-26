import type { SongChart } from '../ireal';

/**
 * What draws notes on a staff, on this device before the signal goes. The apps carry it inside; on the
 * web it comes down only when needed (src/sw/shellWorker.ts, isOnDemandChunk), and is kept from then on.
 * False when it was asked for and did not come.
 */
export const keepEngraver = async (): Promise<boolean> =>
  typeof navigator === 'undefined' || !navigator.serviceWorker?.controller || import('opensheetmusicdisplay').then(() => true, () => false);

/** One of these charts has notes on the staff. */
export const hasStaff = (charts: readonly (SongChart | null | undefined)[]): boolean =>
  charts.some((c) => c?.sections?.some((s) => s?.bars?.some((b) => b?.phrase)));
