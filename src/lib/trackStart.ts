/**
 * How long a recording takes to be heard once it is told to play. On Android that is 100 ms and more (Antonio's
 * Samsung, 12-29): counted in, the track came in late against the count and stayed late. Measured on this device for
 * each sound output, from the file's own clock; the file is then told to play that much earlier, and what is left is
 * taken up by playing a touch faster or slower, never by a jump.
 *
 * Android only: iPhone and iPad start in time as they are, and nothing here touches them.
 */
import { Capacitor } from '@capacitor/core';
import { noteMeasured } from './trackStatus';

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
const FAR_MS = MAX_LEAD_MS;
/** One start alone is trusted only this far: a cold one can take far longer than the next. */
const ALONE_MS = 100;
/** Told to play further into the file than this: its seek is in what was measured. */
const FROM_TOP_S = 0.5;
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

const timesOf = (key: string): number[] => {
  const last = read()[key];
  return Array.isArray(last) ? last : [];
};
/** Starts of a file with nothing in it, kept apart from the Plays that were heard. */
const quiet = (key: string) => `${key}|quiet`;
/** A heard start this far over the silent ones is a cold one. */
const COLD_MS = 60;

/** How many starts are known on this output. */
export const startsKnown = (key = output): number => timesOf(key).length || timesOf(quiet(key)).length;
/** Too little known to lead a Play by. */
export const needsStarts = (): boolean => timesOf(output).length < 2 && timesOf(quiet(output)).length < 2;

/**
 * The shortest of the last three heard: a little late is put right as it goes, early is never heard. One heard start
 * alone is not believed far: with silent ones beside it, only if it isn't far over them. Nothing known: null.
 */
export const leadOf = (key = output): number | null => {
  const heard = timesOf(key);
  const silent = timesOf(quiet(key));
  const shortest = (times: number[]) => Math.max(0, Math.min(times.length > 1 ? MAX_LEAD_MS : ALONE_MS, ...times));
  if (heard.length > 1 || (heard.length && !silent.length)) return shortest(heard);
  if (!silent.length) return null;
  const least = Math.min(...silent);
  if (!heard.length) return shortest(silent);
  return Math.max(0, Math.min(MAX_LEAD_MS, heard[0] > least + COLD_MS ? least : heard[0]));
};

export function remember(lag: number, key = output): void {
  if (!Number.isFinite(lag) || lag < -CLOSE_MS || lag > MAX_LEAD_MS + FAR_MS) return;
  try {
    const all = read();
    all[key] = [...timesOf(key), Math.round(Math.max(0, lag))].slice(-3);
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private mode: measured again next time */
  }
}

/** What is being put right on an element, to end it. */
const nudged = new WeakMap<HTMLMediaElement, () => void>();

/** What it plays first, up to `to` seconds (or its end), is in the element already. */
function holds(el: HTMLMediaElement, to: number): boolean {
  const got = el.buffered;
  const at = el.currentTime;
  const end = Math.min(to, el.duration || to);
  for (let i = 0; i < (got?.length ?? 0); i++) if (got.start(i) <= at + 0.01 && got.end(i) >= end - 0.01) return true;
  return false;
}

export interface Start {
  /** How long after play() it was heard. */
  ms: number;
  /** It says what a start takes here: from the top of the file, with nothing waited for. */
  usual: boolean;
}

/** How late `el` is heard, told to play now: call before play(). Null: it didn't move, or was stopped. */
export function measureStart(el: HTMLMediaElement): () => Promise<Start | null> {
  nudged.get(el)?.();
  const from = el.currentTime;
  const at = performance.now();
  let usual = from <= FROM_TOP_S;
  // Chrome says `waiting` for a play right after a seek too (Live seeks before each counted Play): with the file
  // already here and nothing heard yet, that is not a wait for data.
  const here = holds(el, from + FROM_TOP_S);
  const waited = () => {
    if (!here || el.currentTime > from + 0.03) usual = false;
  };
  el.addEventListener('waiting', waited);
  return () =>
    new Promise((resolve) => {
      const got: number[] = [];
      let moved: number | null = null;
      const done = (ms: number | null) => {
        el.removeEventListener('waiting', waited);
        resolve(ms == null ? null : { ms, usual });
      };
      const look = () => {
        const now = performance.now();
        if (el.paused || el.ended || now - at > GIVE_UP_MS) return done(null);
        // Its first moments are not steady.
        if (el.currentTime > from + 0.03) {
          moved ??= now;
          got.push(now - at - (el.currentTime - from) * 1000);
          if (now - moved >= READ_MS) return done(got.sort((a, b) => a - b)[got.length >> 1]);
        }
        setTimeout(look, POLL_MS);
      };
      look();
    });
}

/** Late (`ms` > 0) or early: a touch faster or slower until it is in place. Paused, moved or another file: as written. */
export function nudge(el: HTMLMediaElement, ms: number): void {
  nudged.get(el)?.();
  if (Math.abs(ms) <= CLOSE_MS || Math.abs(ms) > FAR_MS) return;
  const events = ['pause', 'seeking', 'emptied'];
  const end = () => {
    clearTimeout(timer);
    events.forEach((e) => el.removeEventListener(e, end));
    nudged.delete(el);
    el.playbackRate = 1;
  };
  el.playbackRate = ms > 0 ? 1 + NUDGE : 1 - NUDGE;
  const timer = setTimeout(end, Math.abs(ms) / NUDGE);
  events.forEach((e) => el.addEventListener(e, end));
  nudged.set(el, end);
}

/**
 * A start of `src`, a file with nothing in it, on an element of its own, played as anything heard is (a muted one
 * can start sooner than that): nothing of the player's moves.
 */
export async function rehearse(src: string, within: number): Promise<void> {
  const on = output;
  const el = new Audio();
  el.preload = 'auto';
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      (async () => {
        await new Promise<void>((resolve, reject) => {
          el.addEventListener('canplay', () => resolve(), { once: true });
          el.addEventListener('error', () => reject(new Error('unplayable')), { once: true });
          el.src = src;
        });
        const measured = measureStart(el);
        await el.play();
        const got = await measured();
        if (got?.usual) remember(got.ms, quiet(on));
      })(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, within);
      }),
    ]);
  } catch {
    /* not measured: the first Play does it */
  } finally {
    clearTimeout(timer);
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
}

/**
 * A count that is being said (lib/track/countRight): the lead it was told by, which its track takes too, and how much
 * after their moment its ticks come.
 */
let counted: { lead: number; shift: Promise<number> } | null = null;
export const countedBy = (count: { lead: number; shift: Promise<number> } | null) => {
  counted = count;
};
export const countLead = (): number | null => counted?.lead ?? null;

/**
 * Play, told `lead` ms before its moment: measured as it starts, remembered, and put in place. `measured`: from
 * measureStart, taken before play().
 */
export async function settle(el: HTMLMediaElement, lead: number, measured: () => Promise<Start | null>): Promise<void> {
  const on = output;
  const beside = counted?.shift;
  counted = null;
  const got = await measured();
  if (!got) return;
  if (import.meta.env.VITE_TRACK_STATUS === '1') noteMeasured(el, got.ms, got.usual);
  // Not of this output if the sound moved meanwhile.
  if (got.usual && on === output) remember(got.ms, on);
  // A count that comes late takes the file with it; an early one never does: the file stays with our clock.
  nudge(el, got.ms - lead - Math.max(0, beside ? await beside : 0));
}
