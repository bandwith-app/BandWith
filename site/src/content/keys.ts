/**
 * Keys and chords moved by semitones, for the song demo (ui/demos/songs.ts) and
 * /guides/transpose-a-song/. The names are the app's (src/lib/transpose.ts):
 * test/transpose.test.ts compares the two, key by key.
 */

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Major keys written with flats (pitch class): F, Bb, Eb, Ab, Db, and C. F# rather than Gb. */
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 0]);
/** Minor keys written with flats: Dm, Gm, Cm, Fm, Bbm, Ebm. */
const FLAT_MINORS = new Set([2, 7, 0, 5, 10, 3]);
const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function pitchClass(note: string): number | null {
  const m = note.match(/^([A-G])([b#♭♯]*)$/);
  if (!m) return null;
  let pc = PC[m[1]];
  for (const c of m[2]) pc += c === '#' || c === '♯' ? 1 : -1;
  return mod12(pc);
}

/** −11…+11 folded the nearest way round (−5…+6): +7 is −5. */
export const foldSemitones = (n: number) => { const m = mod12(n); return m > 6 ? m - 12 : m; };
/** "+2", "−3", "0". */
export const semitoneLabel = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** A minor and the chords around it: Bb and Eb, but G#, C# and F#. */
const MIXED = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
/** How accidentals are written: all flats, all sharps, or A minor's own mix. */
export type Spelling = boolean | 'am';

/** Flats or sharps for a key ("G", "F#m") moved by `semitones`. */
export function prefersFlats(key: string, semitones: number): Spelling {
  const m = key.match(/^([A-G][b#]?)(m?)/);
  const pc = m ? pitchClass(m[1]) : null;
  if (pc == null) return true;
  const to = mod12(pc + semitones);
  if (m![2]) return to === 9 ? 'am' : FLAT_MINORS.has(to);
  return FLAT_MAJORS.has(to);
}

const moveNote = (note: string, n: number, flats: Spelling) => {
  const pc = pitchClass(note);
  return pc == null ? note : (flats === 'am' ? MIXED : flats ? FLATS : SHARPS)[mod12(pc + n)];
};

/** One chord moved: root and bass note, the quality untouched ("G/B" +1 in Ab → "Ab/C"). */
export function transposeChord(chord: string, semitones: number, flats: Spelling): string {
  if (!semitones) return chord;
  const m = chord.match(/^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/);
  if (!m) return chord;
  return `${moveNote(m[1], semitones, flats)}${m[2]}${m[3] ? `/${moveNote(m[3], semitones, flats)}` : ''}`;
}

/** The song's key moved, keeping its style ("G" +1 → "Ab", "Em" +2 → "F#m"). */
export function transposeKey(key: string, semitones: number): string {
  const m = key.match(/^([A-G][b#]?)(.*)$/);
  if (!m || !semitones) return key;
  return `${moveNote(m[1], semitones, prefersFlats(key, semitones))}${m[2]}`;
}

/** Every chord of the song for a reader `semitones` away from the band's key. */
export const transposeAll = (chords: string[], key: string, semitones: number) =>
  chords.map((c) => transposeChord(c, semitones, prefersFlats(key, semitones)));

/** "Bb" → "B♭", "F#m" → "F♯m": how the reader prints accidentals. */
export const pretty = (s: string) => s.replace(/([A-G])b/g, '$1♭').replace(/#/g, '♯');

/** The twelve keys by pitch class, as the app writes them. */
export const MAJORS = Array.from({ length: 12 }, (_, n) => transposeKey('C', n));
export const MINORS = Array.from({ length: 12 }, (_, n) => transposeKey('Am', n + 3));
export const isMinor = (key: string) => key.endsWith('m');
export const keyPc = (key: string) => pitchClass(key.replace(/m$/, ''))!;

/** What may follow the root of a chord: "m7b5", "sus4", "maj7", "(add9)", and "6/9", where the slash comes before a number and not a bass note. Not a word that begins with A to G. */
const QUALITY = /^(?:maj|min|dim|aug|sus|add|alt|omit|no|ma|mi|m|M|[oh](?=7)|[+\-^°øΔ△]|\/?[b#]?\d{1,2}|[(),])*$/;
/** Root, quality and bass note, cut where the app cuts them (transposeChord above and in src/lib/transpose.ts): "C6/9/E" is C, 6/9, E. */
const CHORD = /^([A-G][b#]?)(.*?)(?:\/([A-G][b#]?))?$/;
export const isChord = (s: string) => { const m = CHORD.exec(s); return !!m && QUALITY.test(m[2]); };

/** What stands between two chords: spaces, bar lines, commas, a dash before the next one, the brackets around it. */
const BETWEEN = /(\s+|[|,;:[\]–—>]|-(?=[A-Ga-g])|\((?=[A-G])|\)(?=[\s|,)]|$))/;

export type Piece = { text: string; unread?: boolean };

/** What a chart writes that is neither a chord nor a word: "N.C.", "%", "x2", "2x", "/". */
const MARKS = /^(?:N\.?C\.?|[xX×]?\d+[xX×.]?|[^\p{L}]*)$/u;

/** Typed chords, moved, piece by piece: every chord in the text. "g" counts as "G". What can't be read as a chord stays as typed, and says so. */
export function transposePieces(text: string, key: string, semitones: number): Piece[] {
  const flats = prefersFlats(key, semitones);
  return text.split(BETWEEN).map((w, i): Piece => {
    if (i % 2 || !w) return { text: w ?? '' };
    const c = (w[0].toUpperCase() + w.slice(1)).replace(/♭/g, 'b').replace(/♯/g, '#').replace(/\/([a-g])([b#]?)$/, (_, n: string, a: string) => `/${n.toUpperCase()}${a}`);
    if (isChord(c)) return { text: pretty(transposeChord(c, semitones, flats)) };
    return MARKS.test(w) ? { text: w } : { text: w, unread: true };
  }).filter((p) => p.text);
}
export const transposeText = (text: string, key: string, semitones: number) => transposePieces(text, key, semitones).map((p) => p.text).join('');
/** What the calculator couldn't read, each once, in order. */
export const unreadIn = (pieces: Piece[]) => [...new Set(pieces.filter((p) => p.unread).map((p) => p.text))];
