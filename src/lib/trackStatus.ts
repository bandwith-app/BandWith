/**
 * What a try-out build says on screen about the recording in Live: the output, the head start, what a start took and
 * how far the file is from our own clock. Only in a build made with VITE_TRACK_STATUS=1 (vite.config.ts): every
 * call sits behind that switch, so no other build holds any of this. It reads; it changes no timing, and what it
 * knows stays in memory, for the screen.
 */
/** Read every this often by the line. */
export const STATUS_MS = 250;
/** A start settles in this long: what is off before isn't counted. */
const SETTLE_MS = 1000;
/** The file fell this far behind our clock between two looks: a stall. */
const STALL_MS = 80;

export interface StartNote {
  output: string;
  /** Nothing measured on this output before it. Null: not asked (no head start on this system). */
  first: boolean | null;
  lead: number | null;
  measured: number | null;
  /** Measured from further into the file, or after a wait: not remembered. */
  odd: boolean;
  /** The file's position minus our clock, ms: now, and the furthest since it settled. */
  gap: number | null;
  worst: number | null;
  stalls: number;
  lost: number;
}

interface Where {
  /** Where the file is, ms. */
  position: number;
  /** Where our clock says it should be. */
  want: number;
}

let notes: StartNote[] = [];
let element: unknown = null;
let asked: boolean | null = null;
let output = '?';
let clock: (() => Where | null) | null = null;
let from: number | null = null;
let last: Where | null = null;

export const setTrackClock = (read: () => Where | null) => {
  clock = read;
};

/** Before the silent starts: how many this output already had. */
export const noteKnown = (known: number) => {
  asked = known === 0;
};

const KINDS: Record<string, string> = { speaker: 'speaker', wired: 'cable', usb: 'cable', hdmi: 'cable', bluetooth: 'bt', airplay: 'airplay' };

/** Where the sound goes now, told by the line (this module is read by the players: it asks the phone nothing). */
export const noteOutput = (kind: string) => {
  output = KINDS[kind] ?? kind;
};

/** Android, the song page: how long after their moment the count's ticks came. */
let count: number | null = null;
export const noteCount = (ms: number) => {
  count = ms;
};

/** The file is told to play. */
export function noteStart(el: unknown, lead: number | undefined): void {
  const note: StartNote = { output, first: asked, lead: lead ?? null, measured: null, odd: false, gap: null, worst: null, stalls: 0, lost: 0 };
  asked = null;
  element = el;
  from = null;
  last = null;
  notes = [...notes, note].slice(-3);
}

export function noteMeasured(el: unknown, ms: number, usual: boolean): void {
  const note = notes[notes.length - 1];
  if (!note || el !== element) return;
  note.measured = Math.round(ms);
  note.odd = !usual;
}

/** One look at the file against our clock. */
export function sample(): void {
  const note = notes[notes.length - 1];
  const now = clock?.() ?? null;
  if (!note || !now) {
    last = null;
    return;
  }
  note.gap = Math.round(now.position - now.want);
  from ??= now.want;
  if (now.want - from < SETTLE_MS) return;
  if (note.worst == null || Math.abs(note.gap) > Math.abs(note.worst)) note.worst = note.gap;
  if (last) {
    const lost = now.want - last.want - (now.position - last.position);
    // Our clock moved (Sync here): not the file's doing.
    const moved = Math.abs(now.want - last.want) > STATUS_MS * 8;
    if (lost > STALL_MS && !moved) {
      note.stalls += 1;
      note.lost += Math.round(lost);
    }
  }
  last = now;
}

const n = (v: number | null) => (v == null ? '-' : String(v));
const said = (s: StartNote) =>
  `${s.output} · first ${s.first == null ? '-' : s.first ? 'yes' : 'no'} · lead ${n(s.lead)} · start ${n(s.measured)}${s.odd ? '*' : ''} · now ${n(s.gap)} · worst ${n(s.worst)} · stalls ${s.stalls}${s.stalls ? ` (${s.lost}ms)` : ''}`;

/** The line, and under it the last three starts, the newest first. */
export function statusLines(delay: number | null): string[] {
  const latest = notes[notes.length - 1];
  const top = `delay ${n(delay)}${count == null ? '' : ` · count ${count}`}`;
  const head = latest ? `${top} · ${said(latest)}` : `${top} · no start yet`;
  return [head, ...[...notes].reverse().map((s, i) => `${i + 1}) ${said(s)}`)];
}

/** Tests: as a fresh app. */
export function resetTrackStatus(): void {
  notes = [];
  element = null;
  asked = null;
  output = '?';
  count = null;
  clock = null;
  from = null;
  last = null;
}
