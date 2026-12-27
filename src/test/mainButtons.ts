/** The main buttons of pages and sheets, read from the source: the lime PillButton as wide as its page, and BottomAction. */
export interface MainButton {
  line: number;
  /** The texts it can show: the English keys, context included ("Open|verb"). */
  labels: string[];
}

/** From `<Name` to the `>` that closes the tag, minding braces and arrows. */
const tagEnd = (s: string, from: number) => {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') depth--;
    else if (s[i] === '>' && depth === 0 && s[i - 1] !== '=') return i;
  }
  return s.length;
};

/** What `name={…}` or `name="…"` holds, braces matched. */
const attr = (tag: string, name: string): string => {
  const at = tag.search(new RegExp(`(^|\\s)${name}=`));
  if (at < 0) return '';
  const start = tag.indexOf('=', at) + 1;
  if (tag[start] !== '{') return tag.slice(start, tag.indexOf('"', start + 1) + 1);
  let depth = 0;
  for (let i = start; i < tag.length; i++) {
    if (tag[i] === '{') depth++;
    else if (tag[i] === '}' && --depth === 0) return tag.slice(start, i + 1);
  }
  return tag.slice(start);
};

/** The keys of the t() calls in a piece of code. Icons' and badges' own texts are not in it. */
export const keysIn = (code: string): string[] =>
  [...code.matchAll(/\btr?\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")(?:\s*,\s*\{([^}]*)\})?/g)].map((m) => {
    const context = m[3]?.match(/context: '([^']+)'/)?.[1];
    return (m[1] ?? m[2]).replace(/\\(.)/g, '$1') + (context ? `|${context}` : '');
  });

/** `{addLabel}`: what `const addLabel = …;` can say, where the words are kept under a name. */
const keysNamed = (source: string, code: string): string[] =>
  [...code.matchAll(/[{(?:]\s*(\w+)\s*(?=[})?:])/g)].flatMap(([, name]) => {
    const from = source.search(new RegExp(`\\bconst ${name}(: [^=]+)? =(?!>)`));
    return from < 0 ? [] : keysIn(source.slice(from, source.indexOf(';\n', from)));
  });

export function mainButtons(source: string): MainButton[] {
  const found: MainButton[] = [];
  for (const m of source.matchAll(/<(PillButton|BottomAction)\b(?=\s)/g)) {
    const from = m.index + m[0].length;
    const end = tagEnd(source, from);
    const tag = source.slice(from, end);
    let code: string;
    if (m[1] === 'BottomAction') code = attr(tag, 'words');
    else {
      const size = attr(tag, 'size');
      const variant = attr(tag, 'variant');
      if (tag.includes('fullWidth={false}') || (variant && !variant.includes("'primary'") && variant !== '"primary"')) continue;
      if (size && !/"lg"|"main"/.test(size)) continue;
      code = tag.endsWith('/') ? '' : source.slice(end + 1, source.indexOf('</PillButton>', end));
    }
    found.push({ line: source.slice(0, m.index).split('\n').length, labels: [...keysIn(code), ...keysNamed(source, code)] });
  }
  return found;
}

/** The words a sheet or a list of actions is handed for its main button: `confirmLabel={…}`, `words: …` of a page's next step. */
export function handedLabels(source: string): MainButton[] {
  const at = (i: number) => source.slice(0, i).split('\n').length;
  return [
    ...[...source.matchAll(/\s(confirmLabel|nextLabel|saveLabel|sendLabel|doneLabel)=\{/g)].map((m) => ({
      line: at(m.index),
      labels: keysIn(attr(source.slice(m.index), m[1])),
    })),
    // Only a page that draws them with BottomAction: elsewhere `words` are a song's.
    ...(!source.includes('<BottomAction') ? [] : [...source.matchAll(/\bwords: ((?:[^,{]|\{[^}]*\})+),/g)]).map((m) => ({ line: at(m.index), labels: keysIn(m[1]) })),
  ];
}

/** What a button shows and what it says to a screen reader (`spoken`): the keys of both, as they can be paired. */
export function spokenPairs(source: string): { line: number; seen: string[]; spoken: string[] }[] {
  return [...source.matchAll(/<(PillButton|BottomAction)\b(?=\s)/g)].flatMap((m) => {
    const from = m.index + m[0].length;
    const end = tagEnd(source, from);
    const tag = source.slice(from, end);
    const says = attr(tag, 'spoken');
    if (!says) return [];
    const shows = m[1] === 'BottomAction' ? attr(tag, 'words') : source.slice(end + 1, source.indexOf('</PillButton>', end));
    const keys = (code: string) => [...new Set([...keysIn(code), ...keysNamed(source, code)])];
    return [{ line: source.slice(0, m.index).split('\n').length, seen: keys(shows), spoken: keys(says) }];
  });
}
