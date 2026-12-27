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
import { deviceAccount, LINE_TIMES_PREFIX } from '@/lib/deviceAccount';
import { t } from '@/lib/i18n';
import { lrcTimesFor, SONG_SAVED } from '@/lib/songEdit';
import { supabase } from '@/lib/supabase';

export interface KeptLineTimes {
  /** The suggestion answered: how it ended says if the times are to go. */
  suggestion: string;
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

/** The song's fields an answer writes: the words, and what the beats are counted with. */
type Accepted = Record<string, unknown>;
export interface AnsweredSong {
  id: string;
  title: string;
  suggestion: string;
}
const CLOCK = ['chord_chart', 'bpm', 'time_signature'];

/** What the times will be once `to` is on the song; null: nothing to move. Throws when it can't be read. */
async function lineTimesBefore({ id: songId, title, suggestion }: AnsweredSong, to: Accepted): Promise<KeptLineTimes | null> {
  if (!('lyrics' in to) && !CLOCK.some((f) => f in to)) return null;
  const { data, error } = await supabase.from('songs').select('lyrics, line_timing').eq('id', songId).maybeSingle();
  if (error) throw error;
  const row = data as { lyrics?: string | null; line_timing?: unknown } | null;
  if (!row || !validLineTiming(row.line_timing, row.lyrics)) return null;
  const words = ('lyrics' in to ? to.lyrics : row.lyrics) as string | null | undefined;
  const carried = carryLineTiming(row.lyrics, words, row.line_timing)?.timing;
  // Not one line of the old words left: nothing to carry.
  if (!carried) return null;
  // The lines of a .lrc file keep their moment under a chart with other bars, or a new tempo.
  const clock = Object.fromEntries(CLOCK.filter((f) => f in to).map((f) => [f, to[f] ?? null]));
  const placed = Object.keys(clock).length ? await lrcTimesFor(songId, clock as Parameters<typeof lrcTimesFor>[1], carried) : null;
  // The same words with other chords: their times are still theirs.
  if (!placed && validLineTiming(row.line_timing, words)) return null;
  return { suggestion, songId, title, lyrics: row.lyrics ?? null, timing: row.line_timing, next: placed ?? carried };
}

/**
 * Writes them, over the times they come from only: someone who timed the song since wins. The lines to tap
 * again; null: nothing to write, and there never will be (the song gone or out of reach, all its words new).
 * Throws when it can't.
 */
async function writeLineTimes(k: KeptLineTimes): Promise<number[] | null> {
  for (let tries = 0; ; tries++) {
    const { data, error } = await supabase.from('songs').select('lyrics, line_timing, updated_at').eq('id', k.songId).maybeSingle();
    if (error) throw error;
    const row = data as { lyrics?: string | null; line_timing?: unknown; updated_at?: string } | null;
    if (!row || stable(row.line_timing) !== stable(k.timing)) return null;
    // Words saved over these since: the old times follow those.
    const next = lyricsHash(row.lyrics) === k.next.hash ? k.next : asLineTiming(carryLineTiming(k.lyrics, row.lyrics, k.timing)?.timing);
    if (!next || stable(next) === stable(row.line_timing)) return null;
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

/** After the answer. Never silent: what it returns is said (lineTimesNotSaved). */
async function lineTimesAfter(userId: string | null | undefined, k: KeptLineTimes, kept: boolean): Promise<LineTimesAfter> {
  for (let tries = 0; tries < 2; tries++) {
    try {
      const lines = await writeLineTimes(k);
      if (userId) forgetLineTimes(userId, k);
      return lines && { state: 'saved', lines };
    } catch {
      /* once more, then kept */
    }
  }
  return { state: kept ? 'waiting' : 'lost' };
}

/** The suggestions being answered now: their times are not the sender's yet. */
const answering = new Set<string>();

/**
 * An answer that writes `to` on the song, its line times with it. They are
 * read before: when they can't be, it throws and nothing is accepted.
 * `written`: false when the answer was not taken (nothing to do after it),
 * null when nobody knows (its reply was lost): then they wait here.
 */
export async function withLineTimes<T>(song: AnsweredSong, to: Accepted, answer: () => PromiseLike<T>, written: (r: T) => boolean | null): Promise<{ res: T; times: LineTimesAfter }> {
  const me = deviceAccount();
  const lines = await lineTimesBefore(song, to);
  if (!lines) return { res: await answer(), times: null };
  answering.add(song.suggestion);
  try {
    const kept = !!me && keepLineTimes(me, lines);
    const res = await answer();
    const done = written(res);
    if (me && done === false) forgetLineTimes(me, lines);
    return { res, times: done ? await lineTimesAfter(me, lines, kept) : null };
  } finally {
    answering.delete(song.suggestion);
  }
}

/** What to tell who accepted, when the times aren't on the song. */
export const lineTimesNotSaved = (times: LineTimesAfter | undefined): { text: string; type: 'info' | 'error' } | null =>
  times?.state === 'waiting'
    ? { text: t('Accepted. The line times aren’t saved yet: they’re kept on this device and go by themselves.'), type: 'info' }
    : times?.state === 'lost'
      ? { text: t('Accepted, but the line times couldn’t be saved. Tap them again in Tempo & track.'), type: 'error' }
      : null;

let sending = false;
/** How the suggestion ended, from the server. */
async function ended(id: string): Promise<string | null> {
  const { data, error } = await supabase.from('song_suggestions').select('status').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as { status?: string } | null)?.status ?? null;
}

/**
 * The ones kept here, now that there may be signal: gives back those written. Still to answer (the reply was
 * lost, or Accept is on its way), they stay; refused, or with nothing to go on, they are let go in silence.
 */
export async function sendKeptLineTimes(userId: string): Promise<KeptLineTimes[]> {
  if (sending) return [];
  sending = true;
  const done: KeptLineTimes[] = [];
  try {
    for (const k of read(userId)) {
      if (answering.has(k.suggestion)) continue;
      try {
        const status = await ended(k.suggestion);
        if (status === 'pending') continue;
        const lines = status === 'accepted' || status === 'accepted_edited' ? await writeLineTimes(k) : null;
        forgetLineTimes(userId, k);
        if (lines) done.push(k);
      } catch {
        /* no signal yet: next time */
      }
    }
  } finally {
    sending = false;
  }
  return done;
}
