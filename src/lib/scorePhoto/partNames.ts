/**
 * Which staff of a page is which part of the score. The first page prints the
 * names in full, the next ones shorten them ("Violin I" → "Vln. I") or leave
 * them out, and a staff that rests may be missing.
 */

/** Short forms that aren't simply letters of the word itself. */
const SHORT: Record<string, string> = {
  vc: 'cello', vcl: 'cello', vlc: 'cello', violoncello: 'cello', vla: 'viola', br: 'viola', vn: 'violin', vl: 'violin', vno: 'violin',
  cb: 'contrabass', db: 'contrabass', kb: 'contrabass', double: 'contrabass', hn: 'horn', cor: 'horn', kl: 'clarinet',
  tp: 'trumpet', tr: 'trumpet', trp: 'trumpet', tpt: 'trumpet', tb: 'trombone', trb: 'trombone', tbn: 'trombone', pos: 'trombone',
  fg: 'bassoon', fag: 'bassoon', bn: 'bassoon', pno: 'piano', pf: 'piano', klav: 'piano', kbd: 'keyboard', keys: 'keyboard', keyboards: 'keyboard',
  saxophone: 'sax', sx: 'sax', vox: 'voice', vocal: 'voice', vocals: 'voice', voc: 'voice', dr: 'drums', drs: 'drums', drumset: 'drums', gtr: 'guitar', rh: 'right', lh: 'left',
};
const NUMBERS: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', '1st': '1', '2nd': '2', '3rd': '3' };
/** "in Bb", "hand": they tell nothing apart that the other words don't. */
const IDLE = new Set(['in', 'bb', 'eb', 'f', 'c', 'flat', 'b♭', 'e♭', 'hand', 'solo', 'the']);

function words(name: string): { words: string[]; number: string } {
  const all = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z])(\d)/g, '$1 $2').split(/[^a-z0-9♭]+/).filter(Boolean);
  let number = '';
  const out: string[] = [];
  all.forEach((w, i) => {
    const n = /^\d$/.test(w) ? w : i > 0 ? NUMBERS[w] : undefined;
    if (n) number = n;
    else if (!(i > 0 && IDLE.has(w))) out.push(SHORT[w] ?? w);
  });
  return { words: out, number };
}

/** "fl" for "flute", "trbn" for "trombone": the same first letter, the others in order. */
function shortens(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short[0] !== long[0]) return false;
  let at = 0;
  for (const ch of short) {
    at = long.indexOf(ch, at) + 1;
    if (!at) return false;
  }
  return true;
}

/** 4 the same name, 3 the same one shortened, 2 it may be (a word or the number is missing on one side), 0 another one or nothing to go by. */
export function sameName(a: string, b: string): 0 | 2 | 3 | 4 {
  const x = words(a);
  const y = words(b);
  if (!x.words.length || !y.words.length) return 0;
  if (x.words.join(' ') === y.words.join(' ') && x.number === y.number) return 4;
  if (x.number && y.number && x.number !== y.number) return 0;
  const [few, many] = x.words.length <= y.words.length ? [x.words, y.words] : [y.words, x.words];
  let at = 0;
  for (const w of few) {
    while (at < many.length && !shortens(w, many[at])) at++;
    if (at++ >= many.length) return 0;
  }
  return few.length === many.length && x.number === y.number ? 3 : 2;
}

export interface LineMatch {
  /** The part this staff belongs to; -1: one that wasn't there before. */
  part: number;
  /** false: a guess, somebody has to say. */
  sure: boolean;
}

/** The staves of a page → the parts so far, best names first, then by place. */
export function matchLines(page: readonly string[], parts: readonly string[]): LineMatch[] {
  const out: (LineMatch | null)[] = page.map(() => null);
  const taken = new Set<number>();
  const pairs = page.flatMap((name, i) => parts.map((part, k) => ({ i, k, score: sameName(name, part) as number })));
  const sameCount = page.length === parts.length;
  pairs.sort((a, b) => b.score - a.score || Math.abs(a.i - a.k) - Math.abs(b.i - b.k));
  for (const { i, k, score } of pairs) {
    if (out[i] || taken.has(k) || !score) continue;
    const others = pairs.some((p) => p.i === i && p.k !== k && p.score === score && !taken.has(p.k));
    out[i] = { part: k, sure: score >= 3 ? !others || sameCount : sameCount };
    taken.add(k);
  }
  // No name to go by: the free places, in order. As many staves as before is
  // good enough; fewer means one is missing, and nobody can tell which.
  page.forEach((name, i) => {
    if (out[i]) return;
    const free = parts.map((_, k) => k).filter((k) => !taken.has(k));
    const k = free.includes(i) ? i : free[0];
    const mayBe = k !== undefined && (sameCount || !name || !parts[k]);
    if (!mayBe) {
      out[i] = { part: -1, sure: false };
      return;
    }
    out[i] = { part: k, sure: sameCount && (!name || !parts[k]) };
    taken.add(k);
  });
  return out as LineMatch[];
}
