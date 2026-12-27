/**
 * A member's words accepted onto a song whose lines are timed. The review
 * writes the words (and the chart) only: the times would no longer be those
 * words' own, and nothing could bring them back. So they are read before it,
 * and follow the words after it, as when an admin saves the song.
 *
 * Kept on this device from before the answer until they are written: the
 * signal gone in between, they go when it is back (sendKeptLineTimes).
 */
import { carryLineTiming, retapLineNumbers } from '@/lib/lineTimingCarry';
import { asLineTiming, lyricsHash, validLineTiming, type LineTiming } from '@/lib/lineTiming';
import { LINE_TIMES_PREFIX } from '@/lib/deviceAccount';
import { lrcTimesFor, SONG_SAVED } from '@/lib/songEdit';
import type { SongChart } from '@/lib/ireal';
import { supabase } from '@/lib/supabase';

export interface KeptLineTimes {
  songId: string;
  title: string;
  /** The words and their times as they were. */
  lyrics: string | null;
  timing: unknown;
  /** The times for the words accepted. */
  next: LineTiming;
}
/** `lines`: which ones to tap again. `waiting`: kept here, sent later. `lost`: neither written nor kept. */
export type LineTimesAfter = { state: 'saved'; lines: number[] } | { state: 'waiting' | 'lost' } | null;

/** The same value, in whatever order the database gives its keys back. */
const stable = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

const read = (userId: string): KeptLineTimes[] => {
  try {
    const v = JSON.parse(localStorage.getItem(LINE_TIMES_PREFIX + userId) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const write = (userId: string, list: KeptLineTimes[]): boolean => {
  try {
    if (list.length) localStorage.setItem(LINE_TIMES_PREFIX + userId, JSON.stringify(list));
    else localStorage.removeItem(LINE_TIMES_PREFIX + userId);
    return true;
  } catch {
    return false;
  }
};
const same = (a: KeptLineTimes, b: KeptLineTimes) => a.songId === b.songId && stable(a.timing) === stable(b.timing) && a.next.hash === b.next.hash;
export const keepLineTimes = (userId: string, k: KeptLineTimes): boolean => write(userId, [...read(userId).filter((x) => !same(x, k)), k]);
export const forgetLineTimes = (userId: string, k: KeptLineTimes): boolean => write(userId, read(userId).filter((x) => !same(x, k)));

/** What the times will be once `to` is on the song; null: nothing to move. Throws when it can't be read. */
export async function lineTimesBefore(songId: string, title: string, to: { lyrics?: string | null; chord_chart?: SongChart | null }): Promise<KeptLineTimes | null> {
  if (!('lyrics' in to) && !('chord_chart' in to)) return null;
  const { data, error } = await supabase.from('songs').select('lyrics, line_timing').eq('id', songId).maybeSingle();
  if (error) throw error;
  const row = data as { lyrics?: string | null; line_timing?: unknown } | null;
  if (!row || !validLineTiming(row.line_timing, row.lyrics)) return null;
  const words = 'lyrics' in to ? to.lyrics : row.lyrics;
  const carried = carryLineTiming(row.lyrics, words, row.line_timing)?.timing;
  // Not one line of the old words left: nothing to carry.
  if (!carried) return null;
  // The lines of a .lrc file keep their moment under a chart with other bars.
  const placed = 'chord_chart' in to ? await lrcTimesFor(songId, { chord_chart: to.chord_chart ?? null } as Parameters<typeof lrcTimesFor>[1], carried) : null;
  // The same words with other chords: their times are still theirs.
  if (!placed && validLineTiming(row.line_timing, words)) return null;
  return { songId, title, lyrics: row.lyrics ?? null, timing: row.line_timing, next: placed ?? carried };
}

/** Writes them, over the times they come from only: someone who timed the song since wins. Throws when it can't. */
export async function writeLineTimes(k: KeptLineTimes): Promise<number[]> {
  for (let tries = 0; ; tries++) {
    const { data, error } = await supabase.from('songs').select('lyrics, line_timing, updated_at').eq('id', k.songId).maybeSingle();
    if (error) throw error;
    const row = data as { lyrics?: string | null; line_timing?: unknown; updated_at?: string } | null;
    if (!row || stable(row.line_timing) !== stable(k.timing)) return [];
    // Words saved over these since: the old times follow those.
    const next = lyricsHash(row.lyrics) === k.next.hash ? k.next : asLineTiming(carryLineTiming(k.lyrics, row.lyrics, k.timing)?.timing);
    if (!next || stable(next) === stable(row.line_timing)) return [];
    const res = await supabase.from('songs').update({ line_timing: next }).eq('id', k.songId).eq('updated_at', row.updated_at!).select('id');
    if (res.error) throw res.error;
    if (res.data?.length) {
      window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: k.songId, patch: { line_timing: next } } }));
      return retapLineNumbers(row.lyrics, next.retap);
    }
    // Saved by someone in between: looked at once more.
    if (tries) throw new Error('line times not written');
  }
}

/** After the answer. Never silent: what it returns is said. */
export async function lineTimesAfter(userId: string | null | undefined, k: KeptLineTimes, kept: boolean): Promise<LineTimesAfter> {
  for (let tries = 0; tries < 2; tries++) {
    try {
      const lines = await writeLineTimes(k);
      if (userId) forgetLineTimes(userId, k);
      return { state: 'saved', lines };
    } catch {
      /* once more, then kept */
    }
  }
  return { state: kept ? 'waiting' : 'lost' };
}

let sending = false;
/** The ones kept here, now that there may be signal. `done`: written, or no longer needed. */
export async function sendKeptLineTimes(userId: string): Promise<KeptLineTimes[]> {
  if (sending) return [];
  sending = true;
  const done: KeptLineTimes[] = [];
  try {
    for (const k of read(userId)) {
      try {
        await writeLineTimes(k);
      } catch {
        continue;
      }
      forgetLineTimes(userId, k);
      done.push(k);
    }
  } finally {
    sending = false;
  }
  return done;
}
