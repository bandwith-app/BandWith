/**
 * What comes after each song of a setlist: Stop, the next one waits for Play; Continue, it starts by itself. On this
 * device, for who runs the setlist from here. Nothing chosen: as every setlist on this device does (practiceSession).
 */
const KEY = 'bw-set-passages';
/** No more than this many are kept: the last ones chosen. */
const MOST = 500;

const all = (): Record<string, boolean> => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || '{}');
    return kept && typeof kept === 'object' ? kept : {};
  } catch {
    return {};
  }
};

/** One song in one setlist: its row, or the song where the row isn't saved yet. */
export const passageKey = (setlistId: string | null | undefined, row: string | null | undefined) => `${setlistId ?? ''}:${row ?? ''}`;
/** true: continues. undefined: not chosen. */
export const passage = (key: string): boolean | undefined => all()[key];
/** null: as every setlist here. */
export function setPassage(key: string, goesOn: boolean | null): void {
  const { [key]: _was, ...others } = all();
  const kept = goesOn === null ? Object.entries(others) : [...Object.entries(others), [key, goesOn] as const];
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept.slice(-MOST))));
  } catch {
    // This visit only.
  }
}
