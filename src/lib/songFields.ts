/**
 * A song's key, length and tempo, read the same way everywhere (song editor
 * redesign, 12-15): the song form, the quick add, the onboarding, the song
 * picker and a member's suggested change.
 *   key      · the 12 roots × major/minor, kept as the band writes them
 *              ("Bb", "A#", "Dm"; never uppercased to "BB" or "DM")
 *   length   · "3:30", "3.30" or "330" (a phone keypad has no colon)
 *   tempo    · digits only, ÷2 / ×2 inside the tempo range
 */
import { MAX_BPM, MIN_BPM } from './tempo';

/** The 12 roots, both spellings of each black key, in keyboard order. */
export const SONG_KEY_ROOTS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'] as const;

/**
 * The picker's spelling of a key typed or stored any way ("C maj" → "C",
 * "a minor" → "Am", "bb" → "Bb", "B♭" → "Bb"), its sharp or flat kept; null
 * when it isn't a plain major or minor key ("C7", "Dorian").
 */
export function writtenKey(value: string | null | undefined): string | null {
  const m = (value || '').trim().match(/^([A-Ga-g])([b#♭♯]?)\s*(.*)$/);
  if (!m) return null;
  const root = m[1].toUpperCase() + (m[2] === '♭' ? 'b' : m[2] === '♯' ? '#' : m[2]);
  if (!(SONG_KEY_ROOTS as readonly string[]).includes(root)) return null;
  const rest = m[3].trim().toLowerCase();
  if (/^(|maj|major)$/.test(rest)) return root;
  if (/^(m|-|min|minor)$/.test(rest)) return `${root}m`;
  return null;
}

/**
 * Seconds from what was typed in the length box: "3:30" / "3.30" / "3,30",
 * or digits only, where the last two are the seconds ("330" → 3:30) and one
 * or two digits are minutes ("4" → 4:00). undefined: nothing typed; null:
 * not a length (seconds over 59, letters, zero).
 */
export function parseDurationText(text: string): number | undefined | null {
  const s = text.trim();
  if (!s) return undefined;
  let min: number;
  let sec: number;
  const sep = s.match(/^(\d{1,3})\s*[:.,]\s*(\d{1,2})$/);
  if (sep) {
    min = Number(sep[1]);
    sec = Number(sep[2]);
  } else if (/^\d{1,4}$/.test(s)) {
    if (s.length <= 2) {
      min = Number(s);
      sec = 0;
    } else {
      min = Number(s.slice(0, -2));
      sec = Number(s.slice(-2));
    }
  } else return null;
  if (sec > 59) return null;
  const total = min * 60 + sec;
  return total > 0 ? total : null;
}

/** "3:30" for 210 seconds; "" for none. */
export function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return '';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The BPM box keeps digits only, three at most. */
export const cleanBpm = (text: string) => text.replace(/\D/g, '').slice(0, 3);

/** Half or double tempo; the same value when it would leave the tempo range. */
export function scaleBpm(bpm: string, factor: number): string {
  const n = Number(bpm);
  if (!(n > 0)) return bpm;
  const next = Math.round(n * factor);
  return next >= MIN_BPM && next <= MAX_BPM ? String(next) : bpm;
}
