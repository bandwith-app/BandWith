import type { DoubtReason } from '@/lib/scorePhoto/checks';
import type { Bar, Part } from '@/lib/scorePhoto/score';
import type { ReadProblem } from '@/lib/scorePhoto/client';
import type { PageProblem } from '@/lib/scorePhoto/pagePhoto';
import { parseNote, pitchName, type NoteItem } from '@/lib/scorePhoto/notes';
import type { NoteAt } from '@/lib/scorePhoto/edit';
import type { useT } from '@/lib/i18n';

type T = ReturnType<typeof useT>;

/** Why a bar is shown, in one short sentence. */
export const reasonText = (reason: DoubtReason, bar: Bar, t: T): string =>
  ({
    length: t('The notes don’t add up to {time}.', { time: bar.time }),
    range: t('A note is out of reach for this instrument.'),
    accidental: t('A sharp or flat doesn’t fit the key.'),
    tie: t('A tie doesn’t lead to the same note.'),
    group: t('A triplet isn’t complete.'),
    notes: t('The two readings found different notes.'),
    chords: t('The two readings found different chords.'),
    symbol: t('A chord symbol isn’t clear.'),
    signs: t('The two readings found different signs.'),
    words: t('The two readings found different words.'),
    line: t('Which instrument is this line for? Check it.'),
    missing: t('Only one reading found this bar.'),
    added: t('You added this bar. Fill it in.'),
    tied: t('This bar changed with the note tied to it.'),
    unsure: t('This bar was hard to read.'),
    page: t('Much of this page was hard to read.'),
  })[reason];

export const problemText = (p: PageProblem | string, t: T): string =>
  (({
    dark: t('Too dark. Take it again with more light.'),
    blurred: t('Blurred. Hold still and take it again.'),
    cut: t('The music is cut off at the edge. Take the whole page.'),
    small: t('Small notes. Take half the page at a time, from closer.'),
    'no-staves': t('No staff lines found. Is this a page of music?'),
  }) as Record<string, string>)[p] ?? '';

export const readProblemText = (p: ReadProblem, t: T): string =>
  ({
    off: t('Reading photos isn’t available right now.'),
    member: t('You’re not a member of this band anymore.'),
    allowance: t('No pages left this month.'),
    gone: t('This took too long. Start again.'),
    offline: t('You’re offline. Try again when you have signal.'),
    tries: t('This page couldn’t be read. Take the photo again.'),
    failed: t('That didn’t work. Try again.'),
  })[p];

export const partName = (part: Part | undefined, index: number, t: T) => part?.name || t('Part {number}', { number: index + 1 });

/** A pick-up is the bar before bar 1, as people count and as it is printed. */
export const barName = (number: number, t: T) => (number ? t('Bar {number}', { number }) : t('Pick-up bar'));

const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
const signed = (s: string) => s.replace('#', '♯').replace('b', '♭');
/** "2♯ · D / Bm": what is on the staff first, that is what the photo shows. */
export const keyName = (key: number, t: T) => `${key ? `${Math.abs(key)}${key > 0 ? '♯' : '♭'}` : t('No sharps or flats')} · ${signed(MAJOR[key + 7])} / ${signed(MINOR[key + 7])}m`;
export const clefName = (clef: string, t: T): string =>
  (({ treble: t('Treble clef'), bass: t('Bass clef'), alto: t('Alto clef'), tenor: t('Tenor clef'), treble8vb: t('Treble clef, an octave lower'), percussion: t('Percussion clef') }) as Record<string, string>)[clef] ?? clef;
/** "Beat 2½" */
export const beatName = (beat: number, t: T) => t('Beat {beat}', { beat: `${Math.floor(beat)}${beat % 1 === 0.5 ? '½' : beat % 1 ? String(beat % 1).slice(1) : ''}` });

const lengthName = (n: NoteItem, t: T): string =>
  n.kind === 'bar-rest'
    ? t('whole bar')
    : ({ w: t('whole note'), h: t('half note'), q: t('quarter note'), e: t('eighth note'), s: t('sixteenth note'), t: t('thirty-second note'), x: t('sixty-fourth note') })[n.length];

export const spokenPitch = (p: NoteItem['pitches'][number], t: T) => spoken(pitchName(p), t);
const spoken = (name: string, t: T) =>
  name.replace(/^([A-G])(##|#|bb|b)?(\d)$/, (_, step: string, sign: string | undefined, octave: string) => `${step}${sign ? ` ${sign.startsWith('#') ? t('sharp') : t('flat')}` : ''} ${octave}`);

/** "Note 2: B flat 4, quarter note", for screen readers. */
export function noteName(bar: Bar, at: NoteAt, t: T): string {
  const n = parseNote(bar[at.voice][at.index] ?? '');
  if (!n) return '';
  const chosen = at.pitch !== undefined && n.pitches[at.pitch] ? [n.pitches[at.pitch]] : n.pitches;
  const what = chosen.length ? chosen.map((p) => spoken(pitchName(p), t)).join(', ') : t('rest');
  return t('Note {number}: {what}, {length}', { number: at.index + 1, what, length: lengthName(n, t) });
}
