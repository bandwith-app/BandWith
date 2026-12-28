/**
 * Chords written the other usual ways, read into the app's letters at paste
 * time (walk D3): DO RE MI ("LA-", "Sol7", "FA diesis"), German ("Hm",
 * "Fis7", "B" for B flat), "(Am)" and "Am - F - C".
 *
 * Careful by design: a line is read only when all of it is clearly chords.
 * "La", "Si", "Do", "Sim", "As" are words people sing: on their own, repeated
 * or in a sentence they stay words. The preview says what was read and can
 * keep the text as it was.
 */
import { isChordToken, ROW_MARK } from './lyrics';

export interface ChordReading {
  text: string;
  /** Each way of writing that was read, once: "LA-" → "Am". */
  read: { from: string; to: string }[];
  /** Lines that look like chords and were left as words. */
  unread: string[];
}

const SOLFEGE: Record<string, string> = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
const SHARP = '#|♯|diesis|sostenido|sustenido|di[eè]se';
const FLAT = 'b|♭|bemolle|bemol|bémol';
/** What can follow a root: "-", "m", "7", "maj7", "sus4", "add9", "(b5)"… */
const QUALITY = '(?:maj|min|dim|aug|sus|add|M|m|°|ø|\\+|-|\\^|\\d{1,2}|[#♯♭]\\d{1,2}|b\\d{1,2}|\\([#♯b♭]?\\d{1,2}\\))*';
const NAMES = 'do|dó|re|ré|mi|fa|fá|sol|la|lá|si';
const SOLFEGE_RE = new RegExp(`^(${NAMES})(${SHARP}|${FLAT})?(${QUALITY})(?:/(${NAMES}|[A-GH])(${SHARP}|${FLAT})?)?$`, 'i');
/** "FA diesis", "Si bemolle": the word after the name, joined to it before the line is split. */
const SPACED = new RegExp(`(^|[^\\p{L}])(${NAMES}) (diesis|bemolle|sostenido|sustenido|bemol|bémol|di[eè]se)(?: ?(m|-|7)(?![\\p{L}]))?(?![\\p{L}])`, 'giu');
const joinNames = (line: string) => line.replace(SPACED, (all, before: string, name: string, acc: string, q?: string) => before + `${name}${acc}${q ?? ''}`.padEnd(all.length - before.length, ' '));
/** Names with "m" or "b" that are words on their own: "yes", "gift", "lab". */
const WORD_ALONE = /^(sim|dom|lab)$/i;

/** German roots: "H", "Fis", "Des", "Es", "As" (also with what follows, and a bass). */
const GERMAN_ROOT = '(?:[CDFGA]is|[CDFG]es|Es|As|H|[A-G])';
const GERMAN_RE = new RegExp(`^(${GERMAN_ROOT})(${QUALITY})(?:/(${GERMAN_ROOT}|h|[a-g](?:is|es)))?$`);
const GERMAN_ONLY = /^(?:[CDFGA]is|[CDFG]es|Es|As|H)/;

const REPEAT = /^\(?(?:[x×]\s?\d{1,2}|\d{1,2}\s?[x×])\)?$/i;
const DASH = /^[-–—]+$/;

const accidental = (a: string | undefined) => (!a ? '' : new RegExp(`^(?:${SHARP})$`, 'i').test(a) ? '#' : 'b');
const rootName = (name: string) => SOLFEGE[name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
/** "-" is how Italian charts write minor. */
const quality = (q: string) => q.replace(/^-/, 'm').replace(/^min/, 'm');

interface Token {
  /** As written, without its parentheses. */
  raw: string;
  at: number;
  length: number;
  chord: string;
  kind: 'letters' | 'solfege' | 'german';
}

function solfege(raw: string): string | null {
  const m = raw.match(SOLFEGE_RE);
  if (!m) return null;
  const [, root, acc, q, bass, bassAcc] = m;
  const under = bass ? `/${rootName(bass) ?? bass.toUpperCase()}${accidental(bassAcc)}` : '';
  const chord = `${rootName(root)}${accidental(acc)}${quality(q)}${under}`;
  return isChordToken(chord) ? chord : null;
}

function germanRoot(r: string): string {
  if (r === 'H' || r === 'h') return 'B';
  if (r === 'B') return 'Bb';
  const up = r[0].toUpperCase();
  return r.length === 1 ? up : up + (r.slice(1) === 'is' ? '#' : 'b');
}

function german(raw: string): string | null {
  const m = raw.match(GERMAN_RE);
  if (!m) return null;
  const [, root, q, bass] = m;
  const chord = `${germanRoot(root)}${q}${bass ? `/${germanRoot(bass)}` : ''}`;
  return isChordToken(chord) ? chord : null;
}

/** A mark no word has: "-", "#", a number, a bass note, "diesis". "m" and "b" alone are weaker ("Sim", "Lab"). */
const strong = (raw: string) => /[-#♯♭\d/°ø+^]|dim|sus|aug|maj|diesis|bemol|sostenido|sustenido|di[eè]se/i.test(raw);
const marked = (raw: string) => {
  const m = raw.match(SOLFEGE_RE);
  return !!m && !!(m[2] || m[3] || m[4]);
};

interface Line {
  tokens: Token[];
  /** Words of the line that are no chord in any writing. */
  others: number;
  dashes: boolean;
  brackets: boolean;
  wide: boolean;
}

/** A line split into what could be chords. `germanDoc`: "B" is B flat there. */
function readLine(line: string, germanDoc: boolean): Line {
  const out: Line = { tokens: [], others: 0, dashes: false, brackets: false, wide: /\S {2,}\S/.test(line) };
  const re = /[^\s|]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (DASH.test(m[0])) {
      out.dashes = true;
      continue;
    }
    // A mark ("x2", "%", "|:") is neither a chord nor a word.
    if (REPEAT.test(m[0]) || ROW_MARK.test(m[0]) || m[0] === ':') continue;
    // "Am-F-C": chords joined by dashes, when the whole isn't one chord itself.
    const whole = m[0].replace(/^\((.*)\)$/, '$1');
    const joined = whole.split(/[-–—]/);
    const pieces = !isChordToken(whole) && !solfege(whole) && joined.length > 1 && joined.every((p) => isChordToken(p)) ? joined : [whole];
    if (pieces.length > 1) out.dashes = true;
    if (whole !== m[0]) out.brackets = true;
    let at = m.index;
    for (const raw of pieces) {
      const length = pieces.length > 1 ? raw.length + 1 : m[0].length;
      const it = solfege(raw);
      const de = germanDoc || GERMAN_ONLY.test(raw) ? german(raw) : null;
      if (it) out.tokens.push({ raw, at, length, chord: it, kind: 'solfege' });
      else if (de && (de !== raw || !isChordToken(raw))) out.tokens.push({ raw, at, length, chord: de, kind: 'german' });
      else if (isChordToken(raw)) out.tokens.push({ raw, at, length, chord: raw, kind: 'letters' });
      else out.others++;
      at += length;
    }
  }
  return out;
}

const distinct = (tokens: Token[]) => new Set(tokens.map((t) => t.raw.toLowerCase())).size;

/**
 * Is this line, all chord-shaped, clearly chords? `sure`: another line of the
 * same text already is (in the same writing), which settles a lone "SOL".
 */
function clear({ tokens, others, dashes, wide }: Line, sure: { solfege: boolean; german: boolean; letters: boolean }): boolean {
  if (others || !tokens.length) return false;
  const many = distinct(tokens) > 1;
  const sol = tokens.filter((t) => t.kind === 'solfege');
  const de = tokens.filter((t) => t.kind === 'german');
  if (sol.length) {
    // Mixed with letters that aren't DO RE MI: a chart writes one or the other.
    if (sol.length !== tokens.length) return false;
    if (tokens.some((t) => strong(t.raw))) return true;
    const caps = tokens.every((t) => t.raw.slice(0, 2) === t.raw.slice(0, 2).toUpperCase());
    // "Sim", "Lab", "Dom" alone or sung again and again are words.
    if (tokens.every((t) => marked(t.raw))) return many || (tokens.length === 1 && sure.solfege && !WORD_ALONE.test(tokens[0].raw));
    // Plain names: two different ones at least ("La la la", "Si, si" are sung), written as chords are.
    if (!many) return tokens.length === 1 && caps && sure.solfege && tokens[0].raw.length > 2;
    const capital = tokens.every((t) => t.raw[0] === t.raw[0].toUpperCase());
    if (caps) return tokens.length > 2 || wide || dashes || sure.solfege;
    return capital && (tokens.some((t) => marked(t.raw)) || sure.solfege || (wide && tokens.length > 2));
  }
  if (de.length) {
    if (tokens.some((t) => strong(t.raw)) || (many && tokens.length > 1)) return true;
    return tokens.length === 1 && (sure.german || sure.letters);
  }
  return true;
}

/** The line with its chords in letters, each where it was (the words under keep their places). */
function rewritten(line: string, tokens: Token[]): string {
  let out = '';
  let pos = 0;
  for (const t of tokens) {
    out += line.slice(pos, t.at).replace(/[-–—]+/g, (d) => ' '.repeat(d.length));
    // Never glued to the one before.
    if (out && !/[\s|]$/.test(out)) out += ' ';
    out += t.chord.padEnd(t.length, ' ');
    pos = t.at + t.length;
  }
  return (out + line.slice(pos).replace(/(^|\s)[-–—]+(?=\s|$)/g, '$1 ')).replace(/\s+$/, '');
}

/** "(Am) Paper (F) lanterns": chords in round brackets among the words. */
const BRACKETED = /\(([A-G][#b♯♭]?(?:m|maj|min|dim|aug|sus|add|\d)*(?:\/[A-G][#b♯♭]?)?)\) ?/g;
const sung = (chord: string) => /^(?:Do|Go|Bo|Ah|Eh)$/.test(chord);

export function readChordNotation(text: string): ChordReading {
  const asWritten = text.split('\n');
  const lines = asWritten.map(joinNames);
  // German when the text says so somewhere: a chord only German writes, on a line of chords.
  const germanDoc = lines.some((l) => {
    const r = readLine(l, true);
    return !r.others && r.tokens.length > 1 && distinct(r.tokens) > 1 && r.tokens.some((t) => GERMAN_ONLY.test(t.raw) && t.kind === 'german');
  });
  const parsed = lines.map((l) => readLine(l, germanDoc));
  const none = { solfege: false, german: false, letters: false };
  const firm = parsed.filter((r) => clear(r, none));
  const sure = {
    solfege: firm.some((r) => r.tokens.some((t) => t.kind === 'solfege')),
    german: firm.some((r) => r.tokens.some((t) => t.kind === 'german')),
    letters: firm.some((r) => r.tokens.some((t) => t.kind === 'letters' && t.raw.length > 1)),
  };
  const read = new Map<string, string>();
  const unread: string[] = [];
  const out = lines.map((line, i) => {
    const r = parsed[i];
    if (clear(r, sure)) {
      // Nothing to translate: the line stays as it is for the usual reader.
      const changes = r.dashes || r.brackets || r.tokens.some((t) => t.chord !== t.raw);
      // "A - E" needs two chords around the dash: a lone "- A" is a list's mark.
      if (!changes || (r.tokens.every((t) => t.kind === 'letters') && r.tokens.length < 2 && !r.brackets)) return asWritten[i];
      r.tokens.forEach((t) => t.chord !== t.raw && read.set(t.raw, t.chord));
      return rewritten(line, r.tokens);
    }
    if (r.others) {
      // Words with chords in round brackets among them.
      const found = [...line.matchAll(BRACKETED)].map((x) => x[1]);
      if (found.length && (found.length > 1 ? !found.every(sung) : found[0].length > 1 && !sung(found[0]))) {
        return line.replace(BRACKETED, (whole, chord: string) => {
          read.set(`(${chord})`, chord);
          return `[${chord}]`;
        });
      }
    }
    // Looks like chords, wasn't read: said, never guessed. Sung syllables are not worth saying.
    const odd = r.tokens.length >= 2 && distinct(r.tokens) > 1 && r.tokens.length >= (r.tokens.length + r.others) * 0.75;
    const written = r.tokens.every((t) => t.raw[0] === t.raw[0].toUpperCase());
    if (odd && written && r.tokens.some((t) => t.kind !== 'letters' || strong(t.raw) || /m$/.test(t.raw))) unread.push(asWritten[i].trim());
    return asWritten[i];
  });
  return { text: out.join('\n'), read: [...read].map(([from, to]) => ({ from, to })), unread };
}
