import { isChordToken } from './lyrics';

export interface NotePart {
  text: string;
  /** To be drawn as it is, also in a label in capitals: "Em7" is not "EM7". */
  chord?: true;
}

/**
 * What someone typed, its chords apart and as the app draws them: "to Eb7" → "to ", "E♭7". A bare letter is any word's;
 * a German sentence starts with "Ab" (from): that one stays.
 */
export function noteParts(text: string): NotePart[] {
  const parts: NotePart[] = [];
  let from = 0;
  for (const m of text.matchAll(/[A-G](?:[b#♭♯]|m|dim|aug|sus|add|alt|\d)[^\s,;:!?“”"]*/g)) {
    const at = m.index ?? 0;
    const before = text.slice(0, at);
    if (at < from || /[\p{L}\d]$/u.test(before)) continue;
    const end = m[0].match(/[.)]+$/)?.[0].length ?? 0;
    const chord = isChordToken(m[0]) ? m[0] : m[0].slice(0, m[0].length - end);
    if (!isChordToken(chord) || (chord === 'Ab' && /(^|[.!?\n])\s*$/.test(before))) continue;
    if (at > from) parts.push({ text: text.slice(from, at) });
    parts.push({ text: chord.replace(/b/g, '♭').replace(/#/g, '♯'), chord: true });
    from = at + chord.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
