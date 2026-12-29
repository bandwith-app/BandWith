/**
 * The tab in another key. The engraver moves each fret along its string, which is right until a string has no
 * fret left (an open string, key down): then it moved that note alone, and a chord came apart (3-2-1-0 → 13-1-0-3).
 * Here the frets of a chord are chosen together, within a hand's reach; where nothing fits, the tab says so.
 */

import { putFor, tagsOf, without } from './tags';

/** A note on the neck. String 1 is the highest. */
export interface Fretted { string: number; fret: number }
/** A note to place: where the file has it, and the strings it may go on (its slide or tie goes with it). */
export interface ToPlace extends Fretted { only?: readonly number[] }
export interface Neck {
  /** The open strings in semitones, from string 1. */
  open: readonly number[];
  frets: number;
}

/** Frets one hand covers, from its first finger to its last. Higher up the neck they are closer. */
const reach = (first: number) => (first >= 5 ? 4 : 3);
const pressed = (shape: readonly Fretted[]) => shape.map((n) => n.fret).filter((f) => f > 0);
const span = (shape: readonly Fretted[]) => { const f = pressed(shape); return f.length ? Math.max(...f) - Math.min(...f) : 0; };

/** The fingers a shape takes: strings side by side on one fret are one, and so is a bar across the first fret of the hand. */
function fingers(shape: readonly Fretted[]): number {
  const down = shape.filter((n) => n.fret > 0).sort((a, b) => a.string - b.string);
  if (!down.length) return 0;
  const first = Math.min(...down.map((n) => n.fret));
  const low = down.filter((n) => n.fret === first);
  const under = shape.some((n) => n.fret < first && n.string > low[0].string && n.string < low[low.length - 1].string);
  const runs = (of: Fretted[]) => of.filter((n) => !of.some((m) => m.fret === n.fret && m.string === n.string - 1)).length;
  return (under ? runs(low) : 1) + runs(down.filter((n) => n.fret > first));
}

/** One hand can hold it. `stretch`: how far the file's own shape already goes. */
export function playable(shape: readonly Fretted[], stretch = 0): boolean {
  const f = pressed(shape);
  if (new Set(shape.map((n) => n.string)).size < shape.length) return false;
  return !f.length || (span(shape) <= Math.max(reach(Math.min(...f)), stretch) && fingers(shape) <= 4);
}

const pitchOf = (n: Fretted, neck: Neck) => neck.open[n.string - 1] + n.fret;
const mod = (n: number) => ((n % 12) + 12) % 12;

/**
 * The same notes `by` semitones away, each with its string and fret, all in one hand. A note is null when it is left
 * out: one the chord has twice, when all of them don't fit. All null: no shape has these notes.
 * `held`: what already rings under them. `hand`: the fret the hand was at.
 */
export function shapeFor(notes: readonly ToPlace[], by: number, neck: Neck, held: readonly Fretted[] = [], hand?: number): (Fretted | null)[] {
  const on = (n: ToPlace) => n.fret >= 0 && n.fret <= neck.frets && (!n.only || n.only.includes(n.string));
  const along = notes.map((n) => ({ string: n.string, fret: n.fret + by }));
  // The file's own fingering, moved along the neck: what the player knows. One we wouldn't call playable is still theirs.
  if (along.every((n, i) => on({ ...n, only: notes[i].only })) && (playable([...along, ...held], span(notes)) || !playable(notes))) return along;

  const targets = notes.map((n) => pitchOf(n, neck) + by);
  const places = notes.map((n, i) =>
    neck.open.map((open, s): ToPlace => ({ string: s + 1, fret: targets[i] - open, only: n.only })).filter((p) => on(p) && !held.some((h) => h.string === p.string)).map(({ string, fret }): Fretted => ({ string, fret })),
  );
  const first = pressed(notes);
  const want = Math.max(1, hand ?? (first.length ? Math.min(...first) + by : 1));
  const skipped = (shape: readonly Fretted[]) => (shape.length ? Math.max(...shape.map((n) => n.string)) - Math.min(...shape.map((n) => n.string)) + 1 - shape.length : 0);
  const gaps = skipped(notes);
  const top = targets.indexOf(Math.max(...targets));
  const bottom = targets.indexOf(Math.min(...targets));

  let best: { cost: number; shape: (Fretted | null)[] } | null = null;
  const weigh = (shape: (Fretted | null)[]) => {
    const put = shape.filter((n): n is Fretted => !!n);
    const down = pressed(put);
    const at = down.length ? Math.min(...down) : want;
    const cost =
      span(put) * 2 + fingers(put) + Math.abs(at - want) * 0.5 +
      (at > 4 && put.some((n) => n.fret === 0) ? 6 : 0) +
      Math.max(0, skipped(put) - gaps) * 3 +
      shape.reduce((n, p, i) => n + (p ? Math.abs(p.string - notes[i].string) * 2 : 0), 0) +
      (shape[top] ? 0 : 30) + (shape[bottom] ? 0 : 20);
    if (!best || cost < best.cost) best = { cost, shape };
  };
  /** Every way to put the notes from `i` on, with `out` of them left out. */
  const go = (i: number, out: number, shape: (Fretted | null)[]) => {
    if (i === notes.length) {
      const put = shape.filter((n): n is Fretted => !!n);
      const kept = new Set(targets.filter((_, k) => shape[k]).map(mod));
      if (!out && put.length && targets.every((t) => kept.has(mod(t))) && playable([...put, ...held], span(notes))) weigh(shape);
      return;
    }
    for (const p of places[i]) if (!shape.some((n) => n?.string === p.string)) go(i + 1, out, [...shape, p]);
    if (out) go(i + 1, out - 1, [...shape, null]);
  };
  for (let out = 0; out < notes.length && !best; out++) go(0, out, []);
  return (best as { shape: (Fretted | null)[] } | null)?.shape ?? notes.map(() => null);
}

// ── On the engraver's own reading of a file ──

type Lib = typeof import('opensheetmusicdisplay');
type Sheet = import('opensheetmusicdisplay').MusicSheet;
type Note = import('opensheetmusicdisplay').Note;
type TabNote = import('opensheetmusicdisplay').TabNote;
type Staff = Note['ParentStaffEntry']['ParentStaff'];

/** What the tab doesn't show as the file has it: chords with a note fewer, and moments with nothing (a "?" in the tab). */
export interface TabGaps { lighter: number; none: number }
/** What stands in the tab where nothing fits. */
export const NO_FRET = '?';

// Open strings when the file doesn't say them, from string 1.
const TUNINGS: Record<number, number[]> = { 4: [31, 26, 21, 16], 5: [31, 26, 21, 16, 11], 6: [52, 47, 43, 38, 33, 28], 7: [52, 47, 43, 38, 33, 28, 23] };
const neckOf = (staff: Staff, frets: number): Neck | null => {
  const open = staff.StringTuning?.length ? [...staff.StringTuning].reverse() : TUNINGS[staff.StafflineCount];
  return open ? { open, frets } : null;
};
const isTab = (n: Note): n is TabNote => 'FretNumber' in n && Number.isFinite((n as TabNote).FretNumber) && Number.isFinite((n as TabNote).StringNumberTab);

/** The notes that share a string with this one: its ties, slides, hammer-ons and pull-offs. */
function together(from: TabNote): TabNote[] {
  const all = [from];
  for (const n of all) {
    for (const m of [...(n.NoteTies ?? []).flatMap((t) => t.Notes), n.NoteGlissando?.StartNote, n.NoteGlissando?.EndNote]) if (m && isTab(m) && !all.includes(m)) all.push(m);
  }
  return all;
}

/** Whether the file shows each fret; kept, since ours hides some. */
const shows = new WeakMap<TabNote, boolean>();
const pin = (n: TabNote, name: 'TransposedFretNumber' | 'TransposedStringNumberTab', value: unknown) =>
  // The engraver clears and sets these as it draws: ours stay.
  Object.defineProperty(n, name, { configurable: true, enumerable: true, get: () => value, set: () => {} });
function free(n: TabNote) {
  if (!shows.has(n)) shows.set(n, n.FretVisible);
  n.FretVisible = shows.get(n)!;
  for (const name of ['TransposedFretNumber', 'TransposedStringNumberTab'] as const) {
    delete (n as Partial<TabNote>)[name];
  }
}

/** The frets of every tab in the sheet for the key it is about to be drawn in. After `Sheet.Transpose`, before the graphic. */
export function placeTab(sheet: Sheet, lib: Pick<Lib, 'MidiInstrument'>, frets = 24): TabGaps {
  const gaps: TabGaps = { lighter: 0, none: 0 };
  const known = new Map<string, (Fretted | null)[]>();
  const placed = new Map<TabNote, Fretted | null>();
  /** By staff: what still rings, and where the hand was. */
  const rings = new Map<Staff, { until: number; at: Fretted }[]>();
  const hands = new Map<Staff, number>();
  for (const measure of sheet.SourceMeasures) {
    for (const container of measure.VerticalSourceStaffEntryContainers) {
      for (const entry of container.StaffEntries) {
        const staff = entry?.ParentStaff;
        if (!staff?.isTab) continue;
        const own = staff.ParentInstrument;
        const by = own.MidiInstrumentId === lib.MidiInstrument.Percussion ? 0 : sheet.Transpose + own.Transpose;
        const neck = neckOf(staff, frets);
        // Ornaments before the note are played before it: a moment each.
        const voices = entry.VoiceEntries.map((v) => ({ v, notes: v.Notes.filter(isTab) }));
        const main = voices.filter((x) => !x.v.IsGrace).flatMap((x) => x.notes);
        for (const notes of [...voices.filter((x) => x.v.IsGrace).map((x) => x.notes), main]) {
          notes.forEach(free);
          if (!by || !neck || !notes.length || notes.some((n) => n.StringNumberTab < 1 || n.StringNumberTab > neck.open.length)) continue;
          const start = measure.AbsoluteTimestamp.RealValue + container.Timestamp.RealValue;
          const ringing = notes === main ? (rings.get(staff) ?? []).filter((r) => r.until > start + 1e-6) : [];
          const asked = notes.map((n): ToPlace => {
            const chain = together(n);
            const at = { string: n.StringNumberTab, fret: n.FretNumber };
            if (chain.length < 2 || chain.some((m) => m.StringNumberTab !== n.StringNumberTab)) return at;
            const before = chain.find((m) => placed.get(m));
            if (before) return { ...at, only: [placed.get(before)!.string] };
            const fits = neck.open.map((_, s) => s + 1).filter((s) => chain.every((m) => { const f = pitchOf({ string: m.StringNumberTab, fret: m.FretNumber }, neck) + by - neck.open[s - 1]; return f >= 0 && f <= neck.frets; }));
            return fits.length ? { ...at, only: fits } : at;
          });
          const place = (held: Fretted[]) => {
            const as = JSON.stringify([asked, by, neck, held, hands.get(staff)]);
            const shape = known.get(as) ?? shapeFor(asked, by, neck, held, hands.get(staff));
            known.set(as, shape);
            return shape;
          };
          let shape = place(ringing.map((r) => r.at));
          if (ringing.length && shape.some((p) => !p)) shape = place([]);
          const none = shape.every((p) => !p);
          if (none) gaps.none++;
          else if (shape.some((p) => !p)) gaps.lighter++;
          const taken = new Set(shape.map((p) => p?.string));
          notes.forEach((n, i) => {
            const at = shape[i];
            placed.set(n, at);
            // One left out is still a note to the engraver: it stands, unseen, on a string nobody plays.
            const string = at?.string ?? (none ? n.StringNumberTab : (neck.open.findIndex((_, s) => !taken.has(s + 1)) + 1 || n.StringNumberTab));
            taken.add(string);
            pin(n, 'TransposedStringNumberTab', string);
            pin(n, 'TransposedFretNumber', at?.fret ?? (none && !i ? NO_FRET : n.FretNumber));
            if (!at && !(none && !i)) n.FretVisible = false;
            else if (none) n.FretVisible = true;
          });
          const put = shape.filter((p): p is Fretted => !!p);
          const down = pressed(put);
          if (down.length) hands.set(staff, Math.min(...down));
          if (notes === main) rings.set(staff, [...ringing.filter((r) => !put.some((p) => p.string === r.at.string)), ...notes.flatMap((n, i) => (shape[i] ? [{ until: start + n.Length.RealValue, at: shape[i]! }] : []))]);
        }
      }
    }
  }
  return gaps;
}

/** A part written only as a tab, as notes on a staff: for a key its strings can't play. */
export function tabAsNotes(xml: string): string {
  // Its strings, frets and slides of the hand go with it.
  const notes = without(xml, 'technical');
  return putFor(notes, tagsOf(notes, 'attributes'), (a) => {
    const clef = tagsOf(a.text, 'clef').find((c) => /<sign>\s*TAB\s*</.test(c.inner));
    if (!clef) return without(a.text, 'staff-details');
    const strings = Number(tagsOf(a.text, 'staff-lines')[0]?.inner ?? 6);
    const bass = strings === 4 || strings === 5;
    return without(putFor(a.text, tagsOf(a.text, 'clef'), (c) => (c.text === clef.text ? `${c.open}<sign>${bass ? 'F' : 'G'}</sign><line>${bass ? 4 : 2}</line><clef-octave-change>-1</clef-octave-change></clef>` : c.text)), 'staff-details');
  });
}
/** The part has a tab and no staff of notes: every clef in it is a tab's. */
export function onlyTab(xml: string): boolean {
  const clefs = tagsOf(xml, 'clef');
  return clefs.length > 0 && clefs.every((c) => /<sign>\s*TAB\s*</.test(c.inner));
}
