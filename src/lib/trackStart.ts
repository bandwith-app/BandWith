/**
 * How long a recording takes to be heard once it is told to play. On Android that is 100 ms and more (Antonio's
 * Samsung, 12-29): counted in, the track came in late against the count and stayed late. Measured on this device for
 * each sound output, from the file's own clock; the file is then told to play that much earlier, and what is left is
 * taken up by playing a touch faster or slower, never by a jump.
 *
 * Android only: iPhone and iPad start in time as they are, and nothing here touches them.
 */
import { Capacitor } from '@capacitor/core';

const KEY = 'bw.trackStart';
/** A longer lead would be a fault, not a start. */
export const MAX_LEAD_MS = 400;
/** Nothing heard by then: not measured. */
const GIVE_UP_MS = 1500;
const POLL_MS = 20;
/** Read over this long once it moves. */
const READ_MS = 200;
/** Closer than this is left as it is. */
const CLOSE_MS = 20;
/** Further off than this isn't a start: left to the stall's own way back. */
const FAR_MS = 300;
/** How much faster or slower: not heard as such. */
const NUDGE = 0.04;

export const startsLate = (): boolean =>
  Capacitor.getPlatform?.() === 'android' || (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent));

const read = (): Record<string, number[]> => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};

let output = 'default';
/** Where the sound goes now: each way out has its own delay. */
export const startsOn = (key: string) => {
  output = key;
};

/** The shortest of the last three: a little late is put right as it goes, early is never heard. Null: not measured. */
export const leadOf = (key = output): number | null => {
  const last = read()[key];
  return Array.isArray(last) && last.length ? Math.min(MAX_LEAD_MS, Math.max(0, Math.min(...last))) : null;
};

export function remember(lag: number, key = output): void {
  if (!Number.isFinite(lag) || lag < -CLOSE_MS || lag > MAX_LEAD_MS + FAR_MS) return;
  try {
    const all = read();
    all[key] = [...(Array.isArray(all[key]) ? all[key] : []), Math.round(Math.max(0, lag))].slice(-3);
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode: measured again next time */
  }
}

/** How late `el` is heard, told to play now: call before play(). Null: it didn't move, or was stopped. */
export function measureStart(el: HTMLMediaElement): () => Promise<number | null> {
  const from = el.currentTime;
  const at = performance.now();
  return () =>
    new Promise((resolve) => {
      const got: number[] = [];
      let moved: number | null = null;
      const look = () => {
        const now = performance.now();
        if (el.paused || el.ended || now - at > GIVE_UP_MS) return resolve(null);
        // Its first moments are not steady.
        if (el.currentTime > from + 0.03) {
          moved ??= now;
          got.push(now - at - (el.currentTime - from) * 1000);
          if (now - moved >= READ_MS) return resolve(got.sort((a, b) => a - b)[got.length >> 1]);
        }
        setTimeout(look, POLL_MS);
      };
      look();
    });
}

/** Late (`ms` > 0) or early: a touch faster or slower until it is in place. Paused or moved meanwhile: as it was. */
export function nudge(el: HTMLMediaElement, ms: number): void {
  if (Math.abs(ms) <= CLOSE_MS || Math.abs(ms) > FAR_MS) return;
  const end = () => {
    clearTimeout(timer);
    el.removeEventListener('pause', end);
    el.removeEventListener('seeking', end);
    el.playbackRate = 1;
  };
  el.playbackRate = ms > 0 ? 1 + NUDGE : 1 - NUDGE;
  const timer = setTimeout(end, Math.abs(ms) / NUDGE);
  el.addEventListener('pause', end);
  el.addEventListener('seeking', end);
}

/**
 * Play, told `lead` ms before its moment: measured as it starts, remembered, and put in place. `measured`: from
 * measureStart, taken before play().
 */
export async function settle(el: HTMLMediaElement, lead: number, measured: () => Promise<number | null>): Promise<void> {
  const lag = await measured();
  if (lag == null) return;
  remember(lag);
  nudge(el, lag - lead);
}
