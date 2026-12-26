import { chordLabel } from '@/lib/ireal';
import { chartChords, songChords, type SongContent } from '@/lib/songFormat';

/** Every chord of a song once, by the name it is read with: the ones over the words, or the chart's. */
export function chordsUsed(song: Pick<SongContent, 'lyrics' | 'chart'>): string[] {
  const words = songChords(song.lyrics);
  return [...new Set((words.length ? words : chartChords(song.chart)).map((c) => chordLabel(c)))];
}
/**
 * Chord shapes for guitar. A shape is six characters, from the low E string to the high one: "x32010"; a letter past 9 ("a" is fret 10).
 * The common ones are written out, the others come from the shapes that slide along the neck. The band can draw its own.
 */
const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pc = (n: string) => (NOTE[n[0]] + (n[1] === '#' || n[1] === '♯' ? 1 : n[1] === 'b' || n[1] === '♭' ? 11 : 0)) % 12;
export const STRINGS = [4, 9, 2, 7, 11, 4];
const OPEN: Record<string, string[]> = {
  C: ['x32010'], C7: ['x32310'], Cmaj7: ['x32000'], Cadd9: ['x32030'], D: ['xx0232'], Dm: ['xx0231'], D7: ['xx0212'], Dm7: ['xx0211'], Dmaj7: ['xx0222'], Dsus2: ['xx0230'], Dsus4: ['xx0233'],
  E: ['022100'], Em: ['022000'], E7: ['020100'], Em7: ['022030', '020000'], Emaj7: ['021100'], Esus4: ['022200'], F: ['133211', 'xx3211'], Fmaj7: ['xx3210'],
  G: ['320003', '320033'], G7: ['320001'], Gmaj7: ['320002'], A: ['x02220'], Am: ['x02210'], A7: ['x02020'], Am7: ['x02010'], Amaj7: ['x02120'], Asus2: ['x02200'], Asus4: ['x02230'], B7: ['x21202'],
  'G/B': ['x20033'], 'C/G': ['332010'], 'C/E': ['032010'], 'D/F#': ['200232'], 'Am/G': ['302210'], 'F/C': ['x33211'], 'A/C#': ['x42220'], 'E/G#': ['422100'], 'Am/E': ['002210'],
};
/** What slides: frets from the root's, with the string the root is on. */
const SLIDE: [number, Record<string, (number | null)[]>][] = [
  [0, { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, null, 1, 1, 0, null], sus4: [0, 2, 2, 2, 0, 0] }],
  [1, { '': [null, 0, 2, 2, 2, 0], m: [null, 0, 2, 2, 1, 0], '7': [null, 0, 2, 0, 2, 0], m7: [null, 0, 2, 0, 1, 0], maj7: [null, 0, 2, 1, 2, 0], sus2: [null, 0, 2, 2, 0, 0], sus4: [null, 0, 2, 2, 3, 0], dim: [null, 0, 1, 2, 1, null], m7b5: [null, 0, 1, 0, 1, null], '6': [null, 0, 2, 2, 2, 2], m6: [null, 0, 2, 2, 1, 2], aug: [null, 0, 3, 2, 2, null], '9': [null, 0, -1, 0, 0, 0] }],
  [2, { '': [null, null, 0, 2, 3, 2], m: [null, null, 0, 2, 3, 1], '7': [null, null, 0, 2, 1, 2], m7: [null, null, 0, 2, 1, 1], maj7: [null, null, 0, 2, 2, 2], dim7: [null, null, 0, 1, 0, 1] }],
];
/** The notes each kind of chord is made of. */
export const TONES: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus2: [0, 2, 7], sus4: [0, 5, 7], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], aug: [0, 4, 8], '9': [0, 4, 7, 10, 2], add9: [0, 4, 7, 2] };
const KIND: [RegExp, string][] = [[/^(maj7|M7|\^7?|Δ7?)$/, 'maj7'], [/^(m7b5|ø7?|h7?|-7b5)$/, 'm7b5'], [/^(m7|-7|min7)$/, 'm7'], [/^(m6|-6)$/, 'm6'], [/^(m|-|min)$/, 'm'], [/^(dim7|o7|°7)$/, 'dim7'], [/^(dim|o|°)$/, 'dim'], [/^(aug|\+)$/, 'aug'], [/^sus$/, 'sus4']];
export interface Named { root: number; kind: string; bass: number | null }
export function chordOf(name: string): Named | null {
  const m = name.match(/^([A-G][b#♭♯]?)([^/]*)(?:\/([A-G][b#♭♯]?))?$/); if (!m) return null;
  const kind = KIND.find(([re]) => re.test(m[2]))?.[1] ?? m[2]; return kind in TONES ? { root: pc(m[1]), kind, bass: m[3] ? pc(m[3]) : null } : null;
}
export const fretsOf = (s: string) => [...s].map((c) => (c === 'x' ? null : parseInt(c, 36)));
export const writeShape = (f: (number | null)[]) => f.map((x) => (x == null ? 'x' : x.toString(36))).join('');
const slid = (c: Named): string[] => SLIDE.flatMap(([str, kinds]) => { const k = kinds[c.kind]; if (!k) return []; let at = (c.root - STRINGS[str] + 12) % 12; if (k.some((f) => f != null && at + f < 0) || !at) at += 12; return at > 11 ? [] : [k.map((f) => (f == null ? null : at + f))]; }).sort((a, b) => Math.max(...a.map((x) => x ?? 0)) - Math.max(...b.map((x) => x ?? 0))).map(writeShape);
/** Slash chords with no shape of their own: the first easy one with that bass, on neighbouring strings. */
function found(c: Named): string[] {
  const want = new Set(TONES[c.kind].map((t) => (c.root + t) % 12)), bass = c.bass ?? c.root, out: [number, string][] = [];
  for (let low = 0; low < 3; low++) for (let at = 1; at < 9; at++) {
    const pick: number[][] = []; for (let s = low; s < 6; s++) pick.push([0, at, at + 1, at + 2, at + 3].filter((f, i, l) => { const n = (STRINGS[s] + f) % 12; return l.indexOf(f) === i && (s === low ? n === bass : want.has(n)); }));
    const go = (i: number, f: number[]) => { if (i === pick.length || (i >= 4 && f.length >= 4)) { const on = f.filter(Boolean), have = new Set(f.map((x, j) => (STRINGS[low + j] + x) % 12)); if ([...want].every((n) => have.has(n)) && on.length <= 4) out.push([on.reduce((a, x) => a + x, 0) + on.length * 2 - f.length * 3, writeShape([...Array(low).fill(null), ...f, ...Array(6 - low - f.length).fill(null)])]); } if (i < pick.length) for (const x of pick[i]) go(i + 1, [...f, x]); };
    go(0, []);
  }
  return [...new Set(out.sort((a, b) => a[0] - b[0]).map((x) => x[1]))].slice(0, 3);
}
const memo = new Map<string, string[]>();
/** The shapes to choose from, easiest first. None for a chord the app doesn't know: the band draws it. */
export function shapesFor(name: string): string[] {
  const was = memo.get(name); if (was) return was;
  const c = chordOf(name), out = !c ? [] : [...new Set([...(OPEN[name] ?? []), ...(c.bass == null || c.bass === c.root ? slid(c) : [])])]; if (c && !out.length) out.push(...found(c));
  memo.set(name, out); return out;
}
/** How a shape is drawn: the first fret shown, the barre, the dots. */
export function drawing(shape: string) {
  const f = fretsOf(shape), on = f.filter((x): x is number => !!x), top = Math.max(0, ...on), from = top <= 4 ? 1 : Math.min(...on), rows = Math.max(4, top - from + 1);
  const low = on.length ? Math.min(...on) : 0, at = f.flatMap((x, i) => (x === low ? [i] : [])), a = at[0], z = at[at.length - 1];
  // One finger across, when four aren't enough and no open string rings under it.
  const barre = low && at.length > 1 && on.length > 4 && !f.slice(a, z + 1).some((x) => x === 0) ? { fret: low, a, z } : null;
  return { from, rows, barre, dots: f.flatMap((x, i) => (x && !(barre && x === low) ? [{ s: i, fret: x }] : [])), heads: f.map((x) => (x == null ? 'x' : x === 0 ? 'o' : '')) };
}
/** Whether a shape sounds the chord: its notes only, the bass it asks for, and nothing missing but the fifth. */
export function sounds(shape: string, name: string): boolean {
  const c = chordOf(name), f = fretsOf(shape); if (!c) return false;
  const notes = f.flatMap((x, i) => (x == null ? [] : [(STRINGS[i] + x) % 12])), want = TONES[c.kind].map((t) => (c.root + t) % 12), bass = c.bass ?? c.root;
  return notes[0] === bass && notes.every((n) => want.includes(n) || n === bass) && want.every((n) => notes.includes(n) || n === (c.root + 7) % 12);
}
