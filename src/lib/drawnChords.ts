import { isChordToken } from './lyrics';

/** What someone typed in a note, its chords as the app draws them: "to Eb7" → "to E♭7". A German sentence starts with "Ab" (from): that one stays. */
export const drawnChords = (text: string): string =>
  text.replace(/[A-G][b#][^\s,;:!?“”"]*/g, (found, at: number) => {
    if (/[\p{L}\d]$/u.test(text.slice(0, at))) return found;
    const end = found.match(/[.)]+$/)?.[0] ?? '';
    const chord = isChordToken(found) ? found : found.slice(0, found.length - end.length);
    if (!isChordToken(chord) || (chord === 'Ab' && /(^|[.!?\n])\s*$/.test(text.slice(0, at)))) return found;
    return chord.replace(/b/g, '♭').replace(/#/g, '♯') + found.slice(chord.length);
  });
