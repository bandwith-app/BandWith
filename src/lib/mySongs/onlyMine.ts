/**
 * Songs I keep for me: I answered "Only my version" after a Save, so saving them again doesn't ask. On this device;
 * Versions still offers it, and tapping Suggest or Update there makes the question possible again.
 */
const KEY = 'bw-only-my-version';
const MOST = 500;

const read = (): string[] => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const write = (ids: string[]) => {
  try {
    if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids.slice(-MOST)));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: it asks again */
  }
};

export const isOnlyMine = (songId: string): boolean => read().includes(songId);
export const keepOnlyMine = (songId: string): void => write([...read().filter((x) => x !== songId), songId]);
export const mayAskAgain = (songId: string): void => {
  const ids = read();
  if (ids.includes(songId)) write(ids.filter((x) => x !== songId));
};
