/**
 * When each thing written in a bar is heard. A player can take another instrument, or a key can change, in the
 * middle of a bar: what is there changes from that moment, not for the whole bar, and not by its place in the file
 * alone (a second voice is written after the first one, from the start of the bar again).
 *
 * Pure: durations in, times out. Used by the reader of a file (musicxml.ts) and by a player's own page (written.ts).
 */
export interface Written {
  /** note, harmony, attributes, backup, forward; anything else takes no time. */
  name: string;
  duration?: number;
  /** <divisions>, of an <attributes> that says it: how many make a quarter note. */
  divisions?: number;
  /** A <harmony> can be put before or after its place; never before its bar. */
  offset?: number;
  /** A note over the one before it, at the same time. */
  chord?: boolean;
}
/**
 * Where a thing is: quarter notes from the start of the bar, its place in the file, and how many times the bar was
 * started over before it. `starts`: it sounds from that moment on, whatever is written after it in the file.
 */
export interface Place { at: number; i: number; pass: number; starts?: boolean }

const EVEN = 1e-6;

/** Reads a part from its first bar to its last. */
export class Clock {
  private divisions = 1;
  private now = 0;
  private note = 0;
  private i = 0;
  private pass = 0;
  bar(): void {
    this.now = this.note = this.i = this.pass = 0;
  }
  place(w: Written): Place {
    if (w.divisions && w.divisions > 0) this.divisions = w.divisions;
    const long = Math.max(0, w.duration ?? 0) / this.divisions;
    const here = (at: number, starts = false): Place => ({ at, i: this.i++, pass: this.pass, ...(starts ? { starts } : {}) });
    if (w.name === 'backup') {
      this.now = Math.max(0, this.now - long);
      this.pass++;
    } else if (w.name === 'forward') this.now += long;
    else if (w.name === 'note') {
      if (w.chord) return here(this.note);
      this.note = this.now;
      this.now += long;
      return here(this.note);
    } else if (w.name === 'harmony') return here(Math.max(0, this.now + (w.offset ?? 0) / this.divisions), true);
    return here(this.now);
  }
}

/** What a change that is in force from its place on. */
export interface Change<T> { place: Place; to: T }

/**
 * Whether a change is in force at a place: it comes earlier; or at the same moment, and before it in the file. (A grace
 * note written just before the change is still the old one's.) Two things don't look at the file's order: another voice's
 * note, and a chord, which is of who plays from its moment on, though many files write it before the change.
 */
const holds = (c: Place, p: Place) => c.at < p.at - EVEN || (c.at <= p.at + EVEN && (c.i <= p.i || c.pass !== p.pass || !!p.starts));

/** What is in force at a place of the bar: the last change up to it, or what the bar started with. */
export function inForce<T>(changes: Change<T>[], before: T, p: Place): T {
  let last: Change<T> | null = null;
  for (const c of changes) if (holds(c.place, p) && (!last || c.place.at >= last.place.at - EVEN)) last = c;
  return last ? last.to : before;
}
/** What the next bar starts with. */
export const atTheEnd = <T>(changes: Change<T>[], before: T): T => inForce(changes, before, { at: Infinity, i: Infinity, pass: 0 });
