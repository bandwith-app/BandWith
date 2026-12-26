/**
 * Where the band was in Live, kept on the device: closing Live (or the phone
 * closing the app) and opening it again finds the same song, not song 1.
 *
 * Per event and date, for the same setlist, and only for tonight: a place is
 * forgotten RESUME_MS after the last change of song. One kept before the
 * start (the soundcheck) lasts EARLY_RESUME_MS, and never past the start: it
 * must not decide where the show begins. The last EARLY_SHOW_MS before the
 * start are the show (it began early). No start time set: RESUME_MS.
 *
 * One key for all events, pruned by age, so nothing piles up. The songs are
 * named by their setlist row, with their song beside it, never by number.
 */
export const RESUME_KEY = 'bw-stage-place';
export const RESUME_MS = 6 * 3600_000;
export const EARLY_RESUME_MS = 3600_000;
export const EARLY_SHOW_MS = 15 * 60_000;

export interface StagePlace {
  setlistId: string;
  /** setlist_songs row of the current song. */
  row: string;
  /** The live order then: [row, song] pairs, to find the next one if the song is gone. */
  order: [string, string][];
  /** The newest state's seq then (stageLive.ts): how old this place is for the band. 0: none yet. */
  seq: number;
  /** When the song became the current one (Date.now ms). */
  at: number;
}

export interface ResumeRef {
  /** Event id and date (a weekly rehearsal's nights are apart). */
  id: string;
  /** When it starts, if known. */
  start?: number | null;
}

type PlaceRow = { id?: string; songId?: string };

const isPlace = (v: unknown): v is StagePlace => {
  const p = v as StagePlace | null;
  return (
    !!p && typeof p === 'object' && typeof p.setlistId === 'string' && typeof p.row === 'string' && Number.isFinite(p.at) && Number.isFinite(p.seq) &&
    Array.isArray(p.order) && p.order.every((o) => Array.isArray(o) && typeof o[0] === 'string' && typeof o[1] === 'string')
  );
};
/** A date ahead of now (the phone's clock was moved) is not tonight's. */
const fresh = (p: StagePlace, now: number, ms = RESUME_MS) => p.at <= now && now - p.at < ms;

const readAll = (now: number): Record<string, StagePlace> => {
  try {
    const all = JSON.parse(localStorage.getItem(RESUME_KEY) || '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(all).filter((e): e is [string, StagePlace] => isPlace(e[1]) && fresh(e[1], now)));
  } catch {
    return {};
  }
};

export function readPlace(ref: ResumeRef, setlistId: string | undefined, now = Date.now()): StagePlace | null {
  const p = readAll(now)[ref.id];
  if (!p || p.setlistId !== (setlistId ?? '')) return null;
  const soundcheck = !!ref.start && p.at < ref.start - EARLY_SHOW_MS;
  return soundcheck && (now >= ref.start! || !fresh(p, now, EARLY_RESUME_MS)) ? null : p;
}

/** Keeps `place`, or forgets the event's (null). */
export function writePlace(ref: ResumeRef, place: StagePlace | null, now = Date.now()) {
  try {
    const all = readAll(now);
    if (place) all[ref.id] = place;
    else delete all[ref.id];
    if (Object.keys(all).length) localStorage.setItem(RESUME_KEY, JSON.stringify(all));
    else localStorage.removeItem(RESUME_KEY);
  } catch {
    /* storage blocked: Live opens on the first song */
  }
}

/**
 * The row to open on: the song, wherever it is now; its new row if it was
 * taken out and put back; removed: the next one still there and not struck
 * off, else the last one before it. Null: nothing left to go by.
 */
export function findPlace(songs: readonly PlaceRow[], place: Pick<StagePlace, 'row' | 'order'>, skipped: ReadonlySet<string>): string | null {
  const here = new Set(songs.map((s) => s.id));
  if (here.has(place.row)) return place.row;
  const known = new Set(place.order.map(([row]) => row));
  const i = place.order.findIndex(([row]) => row === place.row);
  if (i < 0) return null;
  const song = place.order[i][1];
  const back = songs.find((s) => !!s.id && !known.has(s.id) && !!song && s.songId === song);
  if (back?.id) return back.id;
  const left = (rows: [string, string][]) => rows.find(([row]) => here.has(row) && !skipped.has(row))?.[0];
  return left(place.order.slice(i + 1)) ?? left(place.order.slice(0, i).reverse()) ?? null;
}

/** An event's start as a moment on this phone, or null when it isn't set. */
export function startOf(date: string | undefined, time: string | undefined): number | null {
  if (!date || !time || !/^\d{1,2}:\d{2}/.test(time)) return null;
  const [h, m] = time.split(':').map(Number);
  const [y, mo, d] = date.slice(0, 10).split('-').map(Number);
  const at = new Date(y, mo - 1, d, h, m).getTime();
  return Number.isFinite(at) ? at : null;
}
