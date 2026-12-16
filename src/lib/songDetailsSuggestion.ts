/**
 * A member suggests the key, the tempo or the length of a band song (song
 * editor, 12-15, hub option A: no migration). It travels as a 'note'
 * suggestion: the note holds the readable lines (what the admin's
 * notification shows), the message holds one line the app reads back, with
 * the member's own words inside it (notifications skip a note's message):
 *
 *   note:    Key: Bb to C\nBPM: 92 to 96
 *   message: bw:details {"v":1,"key":"C","bpm":96,"message":"Since the spring"}
 *
 * The admin applies it in Song info; accepting never appends it to the band
 * notes. A real 'details' kind (migration + policy) is a follow-up.
 */
import { MAX_BPM, MIN_BPM } from '@/lib/tempo';

export interface SongDetails {
  key?: string;
  bpm?: number | null;
  duration_seconds?: number | null;
}

const MARK = 'bw:details ';

/** What changes from the song's values; null when nothing does. */
export function detailsChanges(
  song: { key?: string | null; bpm?: number | null; duration_seconds?: number | null },
  next: { key: string; bpm: string; durationSeconds: number | undefined },
): SongDetails | null {
  const out: SongDetails = {};
  if (next.key !== (song.key || '')) out.key = next.key;
  const bpm = Number(next.bpm) > 0 ? Math.round(Number(next.bpm)) : null;
  if (bpm !== (song.bpm || null)) out.bpm = bpm;
  const secs = next.durationSeconds && next.durationSeconds > 0 ? next.durationSeconds : null;
  if (secs !== (song.duration_seconds || null)) out.duration_seconds = secs;
  return Object.keys(out).length ? out : null;
}

/** The suggestion's message: the values, and the member's words. */
export function encodeDetailsMessage(proposed: SongDetails, message?: string): string {
  const msg = message?.trim();
  return `${MARK}${JSON.stringify({ v: 1, ...proposed, ...(msg ? { message: msg } : {}) })}`;
}

const isNum = (v: unknown, min: number, max: number) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max);

/** The values in a details suggestion's message, or null for any other message. */
export function parseDetailsMessage(text: string | null | undefined): { proposed: SongDetails; message?: string } | null {
  const line = text?.trim();
  if (!line || !line.startsWith(MARK)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(line.slice(MARK.length));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const proposed: SongDetails = {};
  if ('key' in r) {
    if (typeof r.key !== 'string' || r.key.length > 8) return null;
    proposed.key = r.key;
  }
  if ('bpm' in r) {
    if (!isNum(r.bpm, MIN_BPM, MAX_BPM)) return null;
    proposed.bpm = r.bpm as number | null;
  }
  if ('duration_seconds' in r) {
    if (!isNum(r.duration_seconds, 1, 24 * 3600)) return null;
    proposed.duration_seconds = r.duration_seconds as number | null;
  }
  if (!Object.keys(proposed).length) return null;
  const message = typeof r.message === 'string' && r.message.trim() ? r.message.trim() : undefined;
  return message ? { proposed, message } : { proposed };
}
