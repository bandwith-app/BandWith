/** A download that failed waits before the app tries it again by itself: 2 minutes, then 4, 8… up to an hour. */
const FIRST_MS = 2 * 60 * 1000;
const MAX_MS = 60 * 60 * 1000;
export const retryWait = (tries: number): number => Math.min(FIRST_MS * 2 ** Math.max(0, tries - 1), MAX_MS);
