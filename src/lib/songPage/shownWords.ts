import { isChordToken } from '@/lib/lyrics';
import { lyricHeading } from '@/lib/lyricHeading';

/**
 * What the text box of Lyrics & chords shows. A section's name is stored as
 * "# Chorus" (or "[Chorus]") under an empty line: a musician sees the name
 * alone, close to its lines. Each sign that isn't shown is there as a character
 * of no width, one for one, so every place in the box is the same place in the
 * words, and what is stored keeps its signs.
 */
const HASH = '\u2061';
const GAP = '\u2063';
const OPEN = '\u2060';
const CLOSE = '\u2062';
const LINE = '\u2064';
const SIGN: Record<string, string> = { [HASH]: '#', [GAP]: ' ', [OPEN]: '[', [CLOSE]: ']', [LINE]: '\n' };
const ANY = /[\u2060-\u2064]/;
const ALL = /[\u2060-\u2064]/g;
/** Before the name: the caret has no business among them. */
const LEAD = /[\u2060\u2061\u2063\u2064]/;

/** A section's name still to be written. */
export const emptyName = (line: string) => /^#{1,6} $/.test(line);
/** What is saved: a name nobody wrote is no section. */
export const withoutEmptyNames = (text: string) => text.replace(/^#{1,6} ?$/gm, '');
const hashed = (line: string) => /^#{1,6} /.test(line) && (emptyName(line) || !!lyricHeading(line));
const bracketed = (line: string) => {
  const m = line.match(/^\[([^[\]]{1,40})\]$/);
  return !!m && !!m[1].trim() && !isChordToken(m[1].trim());
};

/** A line that names a section. */
export const isName = (line: string) => /^\s{0,3}#{1,6}\s/.test(line) || bracketed(line);

export function hide(plain: string): string {
  // Words that hold such characters themselves (almost none do): everything is shown.
  if (ANY.test(plain)) return plain;
  let was: string | null = null;
  let out = '';
  for (const line of plain.split('\n')) {
    const h = hashed(line);
    const b = !h && bracketed(line);
    if (was !== null) out += (h || b) && was === '' ? LINE : '\n';
    if (h) out += line.replace(/^(#+) /, (_, n: string) => HASH.repeat(n.length) + GAP);
    else if (b) out += OPEN + line.slice(1, -1) + CLOSE;
    else out += line;
    was = line;
  }
  return out;
}
const reveal = (value: string) => value.replace(ALL, (c) => SIGN[c]);

/**
 * The words after an edit made in the box. A name that lost one of its signs
 * (Backspace at its start) or was joined to a line of words is words again;
 * letters typed before the signs go after them.
 */
export function settle(value: string, caret: number, was: string): { plain: string; caret: number } {
  // The words hold such characters themselves: nothing was hidden, nothing is brought back.
  if (ANY.test(was)) return { plain: value, caret };
  const plain = reveal(value);
  if (!ANY.test(value)) return { plain, caret };
  const should = hide(plain);
  let fine = true;
  for (let i = 0; i < value.length && fine; i++) if (ANY.test(value[i]) && value[i] !== should[i]) fine = false;
  if (fine) return { plain, caret };
  const typed = plain.length > was.length && plain.split('\n').length === was.split('\n').length;
  let out = '';
  let at = 0;
  let to = caret;
  for (const part of value.split(/([\n\u2064])/)) {
    const from = at;
    at += part.length;
    if (part === '\n' || part === LINE) {
      out += '\n';
      continue;
    }
    const signs = part.replace(/[^\u2060-\u2063]/g, '');
    if (!signs) {
      out += part;
      continue;
    }
    const body = part.replace(ALL, '');
    const [head, tail] = /^\u2061+\u2063$/.test(signs) ? [signs, ''] : signs === OPEN + CLOSE ? [OPEN, CLOSE] : ['', ''];
    const whole = head && (part.startsWith(head) || typed) && (!tail || part.endsWith(tail) || typed);
    if (caret >= from && caret <= at) {
      const before = part.slice(0, caret - from).replace(ALL, '').length;
      to = out.length + (whole ? head.length : 0) + before;
    } else if (caret > at) to = caret + (out.length + (whole ? head.length + tail.length : 0) + body.length - at);
    out += whole ? reveal(head) + body + reveal(tail) : body;
  }
  return { plain: out, caret: to };
}

/** The caret beside signs that aren't seen: on the name's side of them. `from`: where it was, so an arrow key gets past them. */
export function caretAt(shown: string, at: number, from: number): number {
  if (LEAD.test(shown[at] ?? '')) {
    let end = at;
    while (LEAD.test(shown[end] ?? '')) end++;
    let start = at;
    while (start > 0 && LEAD.test(shown[start - 1])) start--;
    return from === end && at < end && start > 0 ? start - 1 : end;
  }
  if (shown[at - 1] !== CLOSE) return at;
  return from === at - 1 && at < shown.length ? caretAt(shown, at + 1, -1) : at - 1;
}
