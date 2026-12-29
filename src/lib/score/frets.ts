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
  /** A banjo's short string: it starts at the neck's fifth fret, and its frets are counted from the nut all the same: the sixth is a semitone over the open string. */
  short?: number;
}
/** Where a banjo's short string starts. */
const PEG = 5;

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

const pitchOf = (n: Fretted, neck: Neck) => neck.open[n.string - 1] + (n.string === neck.short && n.fret ? n.fret - PEG : n.fret);
/** The fret for a pitch on a string; under 0, it isn't there. */
const fretFor = (pitch: number, string: number, neck: Neck) => { const up = pitch - neck.open[string - 1]; return string === neck.short && up > 0 ? up + PEG : up; };
const mod = (n: number) => ((n % 12) + 12) % 12;

/**
 * The same notes `by` semitones away, each with its string and fret, all in one hand. A note is null when it is left
 * out: one the chord has twice, when all of them don't fit. All null: no shape has these notes.
 * `held`: what already rings under them. `hand`: the fret the hand was at.
 */
export function shapeFor(notes: readonly ToPlace[], by: number, neck: Neck, held: readonly Fretted[] = [], hand?: number): (Fretted | null)[] {
  // The short string: open, or past where it starts for a note that was there already.
  const there = (n: Fretted, was: Fretted) => n.string !== neck.short || !n.fret || (n.fret > PEG && was.string === neck.short && was.fret > PEG);
  const on = (n: ToPlace, was: ToPlace) => n.fret >= 0 && n.fret <= neck.frets && (!was.only || was.only.includes(n.string)) && (!neck.short || there(n, was));
  const along = notes.map((n) => ({ string: n.string, fret: n.string === neck.short ? fretFor(pitchOf(n, neck) + by, n.string, neck) : n.fret + by }));
  // The file's own fingering, moved along the neck: what the player knows. Up, always, while the neck lasts. One we wouldn't
  // call playable is still theirs.
  if (along.every((n, i) => on(n, notes[i])) && (by > 0 || playable([...along, ...held], span(notes)) || !playable(notes))) return along;

  const targets = notes.map((n) => pitchOf(n, neck) + by);
  const places = notes.map((n, i) =>
    neck.open.map((_, s): Fretted => ({ string: s + 1, fret: fretFor(targets[i], s + 1, neck) })).filter((p) => on(p, n) && !held.some((h) => h.string === p.string)),
  );
  const first = pressed(notes);
  const want = Math.max(1, hand ?? (first.length ? Math.min(...first) + by : 1));
  /** The short string sounds higher than the first. */
  const place = (string: number) => (string === neck.short ? 0 : string);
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
      // A banjo's short string rings open wherever the hand is.
      (at > 4 && put.some((n) => n.fret === 0 && n.string !== neck.short) ? 6 : 0) +
      Math.max(0, skipped(put) - gaps) * 3 +
      shape.reduce((n, p, i) => n + (p ? Math.abs(place(p.string) - place(notes[i].string)) * 2 : 0), 0) +
      (shape[top] ? 0 : 30) + (shape[bottom] ? 0 : 20);
    if (!best || cost < best.cost) best = { cost, shape };
  };
  const widest = Math.max(reach(5), span(notes));
  /** Every way to put the notes from `i` on, with `out` of them left out. */
  const go = (i: number, out: number, shape: (Fretted | null)[]) => {
    if (i === notes.length) {
      const put = shape.filter((n): n is Fretted => !!n);
      const kept = new Set(targets.filter((_, k) => shape[k]).map(mod));
      if (!out && put.length && targets.every((t) => kept.has(mod(t))) && playable([...put, ...held], span(notes))) weigh(shape);
      return;
    }
    for (const p of places[i]) if (!shape.some((n) => n && (n.string === p.string || (n.fret && p.fret && Math.abs(n.fret - p.fret) > widest)))) go(i + 1, out, [...shape, p]);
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

/**
 * What the tab doesn't show as the file has it: chords with a note fewer, and moments with nothing (a "?" in the tab).
 * `bare`: the parts with a "?" and, in their file, no staff of notes to read it from.
 */
export interface TabGaps { lighter: number; none: number; bare: string[] }
/** What stands in the tab where nothing fits. */
export const NO_FRET = '?';

// Open strings when the file doesn't say them, from string 1.
const TUNINGS: Record<number, number[]> = { 4: [31, 26, 21, 16], 5: [31, 26, 21, 16, 11], 6: [52, 47, 43, 38, 33, 28], 7: [52, 47, 43, 38, 33, 28, 23] };
/** No instrument has more: a higher number is a damaged file's. */
const STRINGS = 12;
const usual = (all: number[]) => all.reduce<[number, number]>((best, n) => { const times = all.filter((m) => m === n).length; return times > best[1] ? [n, times] : best; }, [NaN, 0])[0];
/** The open strings of a staff: as the file tunes them; for a string it leaves out, from its notes, each a pitch and a fret; for one never played, the usual tuning. */
function openOf(staff: Staff, notes: readonly TabNote[], harmonic: (n: TabNote) => boolean): number[] {
  const file = (staff.StringTuning ?? []).slice(0, STRINGS);
  while (file.length && !Number.isFinite(file[file.length - 1])) file.pop();
  const count = Math.max(Math.min(staff.StafflineCount, STRINGS), file.length, ...notes.map((n) => n.StringNumberTab));
  const strings = Array.from({ length: count }, (_, s) => s);
  // The file's lines go up from the lowest string, and may have gaps.
  const said = strings.map((s) => file[count - 1 - s] ?? NaN);
  if (said.every(Number.isFinite)) return said;
  // A harmonic doesn't sound the pitch of its fret.
  const pitched = notes.filter((n) => !harmonic(n));
  const heard = strings.map((s) => usual(pitched.filter((n) => n.StringNumberTab === s + 1).slice(0, 200).map((n) => n.halfTone - n.FretNumber)));
  // With a capo, or written an octave up, notes and tuning differ by the same step on every string.
  const step = usual(heard.map((h, s) => h - said[s]).filter(Number.isFinite)) || 0;
  const known = strings.map((s) => (Number.isFinite(said[s]) ? said[s] : heard[s] - step));
  const plain = TUNINGS[count];
  const off = plain ? usual(known.map((k, s) => k - plain[s]).filter(Number.isFinite)) : NaN;
  // NaN: a string we know nothing of. No note goes there.
  return known.map((k, s) => (Number.isFinite(k) ? k : plain ? plain[s] + off : NaN));
}
const isTab = (n: Note): n is TabNote => 'FretNumber' in n && Number.isFinite((n as TabNote).FretNumber) && Number.isFinite((n as TabNote).StringNumberTab);

/** The notes that share a string with this one: its ties, slides, hammer-ons and pull-offs. */
function together(from: TabNote): TabNote[] {
  const all = new Set([from]);
  // A set grows as it is read: every note once, however long the chain.
  for (const n of all) {
    for (const m of [...(n.NoteTies ?? []).flatMap((t) => t.Notes), n.NoteGlissando?.StartNote, n.NoteGlissando?.EndNote]) if (m && isTab(m)) all.add(m);
  }
  return [...all];
}
/** The notes a staff plays at one moment, voices together; ornaments before the note are played before it, a moment each. */
function moments(entry: Note['ParentStaffEntry']): { notes: TabNote[]; grace: boolean }[] {
  const voices = entry.VoiceEntries.map((v) => ({ grace: v.IsGrace, notes: v.Notes.filter(isTab) }));
  return [...voices.filter((v) => v.grace), { grace: false, notes: voices.filter((v) => !v.grace).flatMap((v) => v.notes) }];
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

/** The frets of every tab in the sheet for the key it is about to be drawn in. After `Sheet.Transpose`, before the graphic. `added`: the parts whose notes are ours (`tabWithNotes`). */
export function placeTab(sheet: Sheet, lib: Pick<Lib, 'MidiInstrument' | 'NoteHeadShape' | 'ArticulationEnum'>, frets = 24, added: readonly string[] = []): TabGaps {
  const gaps = { lighter: 0, none: 0 };
  const bare = new Set<string>();
  const known = new Map<string, (Fretted | null)[]>();
  const placed = new Map<TabNote, Fretted | null>();
  /** The string a note should start on, for the chord it is held or slides into. */
  const wish = new Map<TabNote, number>();
  /** By staff: what still rings, and where the hand was. */
  const rings = new Map<Staff, { until: number; at: Fretted }[]>();
  const hands = new Map<Staff, number>();
  /** A muted string has no pitch: no key moves it. */
  const dead = (n: TabNote) => n.Notehead?.Shape === lib.NoteHeadShape.X;
  /** Each chain is followed once, for all its notes: a run of hammer-ons can be hundreds long. */
  const chains = new Map<TabNote, { notes: TabNote[]; fits?: number[] }>();
  const chainOf = (n: TabNote) => {
    if (!chains.has(n)) {
      const all = together(n);
      const one = all.every((m) => m.StringNumberTab === n.StringNumberTab);
      const whole = { notes: all.filter((m) => !dead(m)) };
      for (const m of all) chains.set(m, one ? whole : { notes: [m] });
    }
    return chains.get(n)!;
  };
  /** What is played with a note, itself included; the muted strings aside. */
  const chords = new Map<TabNote, TabNote[]>();
  const chordOf = (n: TabNote) => {
    if (!chords.has(n)) for (const { notes } of moments(n.ParentStaffEntry)) { const live = notes.filter((m) => !dead(m)); notes.forEach((m) => chords.set(m, live)); }
    return chords.get(n)!;
  };

  const harmonic = (n: TabNote) => n.ParentVoiceEntry.Articulations.some((a) => a.articulationEnum === lib.ArticulationEnum.naturalharmonic);
  /** Every staff's neck, read once. */
  const necks = new Map<Staff, Neck>();
  const played = new Map<Staff, TabNote[]>();
  for (const e of sheet.SourceMeasures.flatMap((m) => m.VerticalSourceStaffEntryContainers.flatMap((c) => c.StaffEntries))) {
    if (!e?.ParentStaff.isTab) continue;
    const of = played.get(e.ParentStaff) ?? [];
    played.set(e.ParentStaff, of);
    of.push(...moments(e).flatMap((x) => x.notes).filter((n) => !dead(n) && n.StringNumberTab >= 1 && n.StringNumberTab <= STRINGS));
  }
  played.forEach((notes, staff) => {
    const open = openOf(staff, notes, harmonic);
    // Some files count its frets from its own peg: then it is a string like the others.
    const own = usual(notes.filter((n) => n.StringNumberTab === 5 && n.FretNumber > 0 && !harmonic(n)).map((n) => n.halfTone - n.FretNumber)) === usual(notes.filter((n) => n.StringNumberTab === 5 && !n.FretNumber).map((n) => n.halfTone));
    necks.set(staff, { open, frets, short: open.length === 5 && open[4] > open[3] && !own ? 5 : undefined });
  });

  /** The chord's shape, with the strings its notes may go on: `by` what is placed, by what is wished too, or by neither. */
  const shaped = (notes: TabNote[], by: number, neck: Neck, held: Fretted[], hand: number | undefined, bound: 'wished' | 'placed' | 'free'): (Fretted | null)[] => {
    // Two voices on the same fret are one finger.
    const one = new Map<string, ToPlace>();
    const key = (n: TabNote) => `${n.StringNumberTab}:${n.FretNumber}`;
    for (const n of notes) {
      const at = { string: n.StringNumberTab, fret: n.FretNumber };
      const chain = chainOf(n);
      let only: number[] | undefined;
      if (chain.notes.length > 1) {
        const before = bound === 'free' ? undefined : (placed.get(chain.notes.find((m) => placed.get(m)) ?? n)?.string ?? (bound === 'wished' ? wish.get(n) : undefined));
        const fits = (chain.fits ??= neck.open.map((_, s) => s + 1).filter((s) => chain.notes.every((m) => { const f = fretFor(pitchOf({ string: m.StringNumberTab, fret: m.FretNumber }, neck) + by, s, neck); return f >= 0 && f <= neck.frets; })));
        only = before ? [before] : fits.length ? fits : undefined;
      }
      if (only || !one.has(key(n))) one.set(key(n), { ...at, only: only ?? one.get(key(n))?.only });
    }
    const asked = [...one.values()];
    const as = JSON.stringify([asked, by, neck, held, hand]);
    const shape = known.get(as) ?? shapeFor(asked, by, neck, held, hand);
    known.set(as, shape);
    const keys = [...one.keys()];
    return notes.map((n) => shape[keys.indexOf(key(n))]);
  };
  const missing = (shape: (Fretted | null)[]) => shape.filter((p) => !p).length;

  for (const measure of sheet.SourceMeasures) {
    for (const container of measure.VerticalSourceStaffEntryContainers) {
      for (const entry of container.StaffEntries) {
        const staff = entry?.ParentStaff;
        if (!staff?.isTab) continue;
        const own = staff.ParentInstrument;
        const by = own.MidiInstrumentId === lib.MidiInstrument.Percussion ? 0 : sheet.Transpose + own.Transpose;
        const neck = necks.get(staff)!;
        const inTab = (ns: TabNote[]) => ns.every((n) => n.StringNumberTab >= 1 && n.StringNumberTab <= neck.open.length);
        for (const { notes: all, grace } of moments(entry)) {
          all.forEach(free);
          if (!by || !all.length || !inTab(all)) continue;
          const notes = all.filter((n) => !dead(n));
          const hand = hands.get(staff);
          // Held or sliding into a fuller chord: that chord says which string.
          for (const n of notes) {
            const next = chainOf(n).notes.reduce<TabNote[]>((most, m) => {
              if (m === n || placed.has(m) || wish.has(m)) return most;
              const chord = chordOf(m);
              return chord.length > most.length && inTab(chord) ? chord : most;
            }, notes);
            if (next === notes) continue;
            shaped(next, by, neck, [], hand, 'placed').forEach((p, i) => p && chainOf(next[i]).notes.forEach((m) => { if (!wish.has(m)) wish.set(m, p.string); }));
          }
          const start = measure.AbsoluteTimestamp.RealValue + container.Timestamp.RealValue;
          const ringing = grace ? [] : (rings.get(staff) ?? []).filter((r) => r.until > start + 1e-6);
          let shape = shaped(notes, by, neck, ringing.map((r) => r.at), hand, 'wished');
          // Not all of it: without what rings, then without the chord that follows; a string changed under a tie only for a chord that would be lost.
          for (const bound of ['wished', 'placed', 'free'] as const) {
            if (!missing(shape) || (bound === 'free' && missing(shape) < notes.length)) break;
            const other = shaped(notes, by, neck, [], hand, bound);
            if (missing(other) < missing(shape)) shape = other;
          }
          // A note held into the next chord: the string on which that one loses nothing, when this one loses nothing by it.
          const heldOn = notes.flatMap((n) => { const m = chainOf(n).notes.find((x) => !placed.has(x) && !notes.includes(x)); return m && chordOf(m).length > 1 && inTab(chordOf(m)) ? [{ n, m }] : []; });
          if (heldOn.length) {
            const next = [...new Set(heldOn.map((h) => chordOf(h.m)))];
            const alone = next.map((c) => shaped(c, by, neck, [], hand, 'free'));
            const lost = (as: (Fretted | null)[]) => {
              notes.forEach((n, i) => placed.set(n, as[i]));
              const all = missing(as) + next.reduce((sum, c) => sum + missing(shaped(c, by, neck, [], hand, 'placed')), 0);
              notes.forEach((n) => placed.delete(n));
              return all;
            };
            const best = alone.reduce((sum, c) => sum + missing(c), 0);
            let fewest = lost(shape);
            if (fewest > missing(shape) + best) {
              const tries = [new Map(heldOn.flatMap(({ n, m }) => { const i = next.indexOf(chordOf(m)); const at = alone[i][next[i].indexOf(m)]; return at ? [[n, at.string] as const] : []; })),
                ...(heldOn.length === 1 ? (chainOf(heldOn[0].n).fits ?? []).map((string) => new Map([[heldOn[0].n, string]])) : [])];
              const was = new Map(heldOn.map(({ n }) => [n, wish.get(n)]));
              for (const strings of tries) {
                strings.forEach((string, n) => wish.set(n, string));
                const other = shaped(notes, by, neck, ringing.map((r) => r.at), hand, 'wished');
                const cost = lost(other);
                if (cost < fewest) { fewest = cost; shape = other; }
                was.forEach((string, n) => (string ? wish.set(n, string) : wish.delete(n)));
              }
            }
          }
          const none = notes.length > 0 && missing(shape) === notes.length;
          if (none) {
            gaps.none++;
            if (added.includes(own.IdString) || own.Staves.every((s) => s.isTab)) bare.add(own.IdString);
          } else if (missing(shape)) gaps.lighter++;
          const taken = new Set(shape.map((p) => p?.string));
          /** The nearest string nobody plays: its own first. */
          const spare = (own: number) => neck.open.map((_, s) => s + 1).filter((s) => !taken.has(s)).sort((a, b) => Math.abs(a - own) - Math.abs(b - own))[0];
          notes.forEach((n, i) => {
            const at = shape[i];
            placed.set(n, at);
            // One left out is still a note to the engraver: it stands, unseen, on a string nobody plays.
            const string = at?.string ?? (none ? n.StringNumberTab : (spare(n.StringNumberTab) ?? n.StringNumberTab));
            taken.add(string);
            pin(n, 'TransposedStringNumberTab', string);
            pin(n, 'TransposedFretNumber', at?.fret ?? (none && !i ? NO_FRET : n.FretNumber));
            if (!at && !(none && !i)) n.FretVisible = false;
            else if (none) n.FretVisible = true;
          });
          for (const n of all.filter(dead)) {
            const string = spare(n.StringNumberTab);
            if (!string) n.FretVisible = false;
            taken.add(string);
            pin(n, 'TransposedStringNumberTab', string ?? n.StringNumberTab);
            pin(n, 'TransposedFretNumber', n.FretNumber);
          }
          const put = shape.filter((p): p is Fretted => !!p);
          const down = pressed(put);
          if (down.length) hands.set(staff, Math.min(...down));
          if (!grace) rings.set(staff, [...ringing.filter((r) => !put.some((p) => p.string === r.at.string)), ...notes.flatMap((n, i) => (shape[i] ? [{ until: start + n.Length.RealValue, at: shape[i]! }] : []))]);
        }
      }
    }
  }
  return { ...gaps, bare: [...bare] };
}

const isTabClef = (clef: string) => /<sign>\s*TAB\s*</.test(clef);
/** Which staff of the part a tag is about. */
const staffOf = (open: string) => /\snumber=["'](\d+)/.exec(open)?.[1] ?? '1';

const atStaff = (open: string, n: number) => (/\snumber=/.test(open) ? open.replace(/(\snumber=["'])[^"']*/, `$1${n}`) : open.replace(/^<[\w-]+/, `$& number="${n}"`));
const NUMBER = /\snumber=(?:"[^"]*"|'[^']*')/;

/** Parts written only as a tab, with their notes on a staff over it: for a key their strings can't play all of. */
export function tabWithNotes(xml: string, parts: readonly string[]): string {
  return putFor(xml, tagsOf(xml, 'part'), (part) => {
    if (!parts.includes(/\sid=["']([^"']*)/.exec(part.open)?.[1] ?? '')) return part.text;
    // The clef of each staff, from its strings; said once, for every time the tab's own clef comes back.
    const clefs = new Map<string, string>();
    for (const d of tagsOf(part.inner, 'staff-details')) {
      const octaves = tagsOf(d.inner, 'tuning-octave').map((o) => Number(o.inner));
      const strings = Number(tagsOf(d.inner, 'staff-lines')[0]?.inner ?? octaves.length) || 6;
      const low = octaves.length ? Math.min(...octaves) : strings < 6 ? 1 : 2;
      // Its notes are written an octave up already, or it isn't a low instrument.
      const asRead = low > 2 || tagsOf(part.inner, 'octave-change').some((o) => Number(o.inner) === -1);
      const bass = low < 1 || (low === 1 && strings < 6);
      if (!clefs.has(staffOf(d.open))) clefs.set(staffOf(d.open), `<sign>${bass ? 'F' : 'G'}</sign><line>${bass ? 4 : 2}</line>${asRead ? '' : '<clef-octave-change>-1</clef-octave-change>'}`);
    }
    const guitar = '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>';
    const most = (name: string) => tagsOf(part.inner, name).reduce((n, t) => Math.max(n, Number(t.inner) || 0), 1);
    // The notes' staves first, then the tab's, with voices of their own.
    const staves = Math.max(most('staves'), most('staff'));
    const voices = most('voice');
    let told = false;
    const attributes = (a: string) => {
      const out = putFor(a, tagsOf(a, 'staves', 'clef', 'staff-details', 'key', 'time', 'transpose', 'measure-style'), (t) => {
        if (t.name === 'staves') return '';
        const at = Number(staffOf(t.open));
        const own = `${atStaff(t.open, at + staves)}${t.text.slice(t.open.length)}`;
        if (t.name === 'staff-details') return own;
        // The key and the time are everybody's.
        if (t.name !== 'clef') return at > 1 ? '' : t.text.replace(NUMBER, '');
        return `${atStaff(t.open, at)}${isTabClef(t.inner) ? (clefs.get(`${at}`) ?? guitar) : t.inner}</clef>${own}`;
      });
      if (told) return out;
      told = true;
      return out.replace('</attributes>', `<staves>${staves * 2}</staves></attributes>`);
    };
    /** The same note, or space, on the tab under it. */
    const under = (t: string) => {
      const at = (name: string, by: number, or: number) => (text: string) => {
        const [tag] = tagsOf(text, name);
        return tag ? putFor(text, [tag], () => `<${name}>${(Number(tag.inner) || 1) + by}</${name}>`) : text.replace(/<\/\w+\s*>$/, `<${name}>${or}</${name}>$&`);
      };
      return at('staff', staves, 1 + staves)(at('voice', voices, 1 + voices)(without(t, 'lyric')));
    };
    const bar = (inner: string) => {
      const all = tagsOf(inner, 'note', 'backup', 'forward', 'attributes');
      const events = all.filter((t) => t.name !== 'attributes');
      const last = events[events.length - 1];
      const time = events.reduce((sum, t) => {
        if (t.name === 'note' && tagsOf(t.inner, 'chord', 'grace').length) return sum;
        return Math.max(0, sum + (Number(tagsOf(t.inner, 'duration')[0]?.inner) || 0) * (t.name === 'backup' ? -1 : 1));
      }, 0);
      return putFor(inner, all, (t) => {
        if (t.name === 'attributes') return attributes(t.text);
        const notes = t.name === 'note' ? without(t.text, 'technical').replace(/<stem>\s*none\s*<\/stem>/, '') : t.text;
        if (t !== last) return notes;
        return `${notes}${time ? `<backup><duration>${time}</duration></backup>` : ''}${events.map((e) => (e.name === 'backup' ? e.text : under(e.text))).join('')}`;
      });
    };
    return `${part.open}${putFor(part.inner, tagsOf(part.inner, 'measure'), (m) => `${m.open}${bar(m.inner)}</measure>`)}</part>`;
  });
}
