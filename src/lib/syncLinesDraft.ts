import { lyricsHash } from './lineTiming';
import { audioKey } from './tempoMap';

/** The furthest all lines can be moved together, ms (MoveLines). */
export const MOVE_LIMIT_MS = 30_000;

/**
 * Case 38 (12-20 feedback, DF7): lines tapped and not saved yet stay on this
 * device, per song, per words and per recording, so closing the screen never
 * loses them and opening it again picks up where I was. Gone after Save or
 * Discard.
 */
export interface SyncDraft {
  v: 1;
  mode: 'tap' | 'bars';
  taps: number[];
  bars?: number[];
  /** All lines moved together and not saved, ms (moveLines), and the starts they were moved from. */
  shift?: number;
  from?: number[];
  /** Two voices at once (LineTiming.over), changed and not saved. */
  over?: [number, number][];
  /** Taps that don't say their recording, once asked about: asked again until answered, never picked up by themselves. */
  ask?: true;
}
const PREFIX = 'bw:sync-lines-draft:';

/** One recording told from another: a stored file by its address, one just picked by its name and size. */
export const recordingKey = (source: File | string | null | undefined): string | null =>
  !source ? null : typeof source === 'string' ? audioKey(source) : `${source.name}:${source.size}`;

/** With no recording (bars per line only), and before taps were kept per recording: the song and its words alone. */
export const draftKeyOf = (songId: string | undefined, lyrics: string, recording?: string | null): string | null =>
  songId ? `${PREFIX}${songId}:${lyricsHash(lyrics)}${recording ? `:${recording}` : ''}` : null;

export function readDraft(key: string | null): SyncDraft | null {
  if (!key) return null;
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null') as SyncDraft | null;
    if (!v || v.v !== 1 || !Array.isArray(v.taps) || !v.taps.every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
    return { v: 1, mode: v.mode === 'bars' ? 'bars' : 'tap', taps: v.taps, ...(Array.isArray(v.bars) ? { bars: v.bars } : {}), ...(typeof v.shift === 'number' && Math.abs(v.shift) <= MOVE_LIMIT_MS ? { shift: v.shift, from: Array.isArray(v.from) ? v.from : [] } : {}), ...(Array.isArray(v.over) ? { over: v.over } : {}), ...(v.ask ? { ask: true } : {}) };
  } catch {
    return null;
  }
}

/** False: the device can't store it (full or blocked storage). */
export function writeDraft(key: string | null, draft: SyncDraft | null): boolean {
  if (!key) return !draft;
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * What was kept for these words on this recording. The app before (1.1.0) didn't say on which recording: on the song's
 * own that is picked up as it was; on a file just `picked`, or with taps of this recording here already, only what
 * belongs to the words (bars per line, two voices), and its taps are `asked` about. They go only when somebody says so.
 */
export function draftFor(songId: string | undefined, lyrics: string, recording: string | null | undefined, picked = false): { draft: SyncDraft | null; asked: number[] | null } {
  const own = readDraft(draftKeyOf(songId, lyrics, recording));
  const loose = recording ? readDraft(draftKeyOf(songId, lyrics)) : null;
  if (!loose) return { draft: own, asked: null };
  if (!own && !picked && !loose.ask) return { draft: loose, asked: null };
  const words: SyncDraft | null = loose.bars || loose.over ? { v: 1, mode: loose.bars ? 'bars' : 'tap', taps: [], ...(loose.bars ? { bars: loose.bars } : {}), ...(loose.over ? { over: loose.over } : {}) } : null;
  return { draft: own ?? words, asked: loose.taps.length ? loose.taps : null };
}

/** Asked about, and not answered yet: the next opening asks again. */
export function keepAsking(songId: string | undefined, lyrics: string): void {
  const key = draftKeyOf(songId, lyrics);
  const loose = readDraft(key);
  if (loose && !loose.ask) writeDraft(key, { ...loose, ask: true });
}

/** A picked file got its place on the server: the taps made on it go with it. */
export function keepTapsWith(songId: string, from: string | null, to: string | null): void {
  if (!from || !to || from === to) return;
  try {
    const mine = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(`${PREFIX}${songId}:`) && k.endsWith(`:${from}`));
    for (const k of mine) {
      const kept = localStorage.getItem(k);
      if (kept) localStorage.setItem(`${k.slice(0, -from.length)}${to}`, kept);
      localStorage.removeItem(k);
    }
  } catch {
    // Storage blocked: nothing was kept there either.
  }
}
