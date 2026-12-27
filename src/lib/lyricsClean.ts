/**
 * Lyrics copied from a page, made ready for a song (owner, 12-22):
 *   · what the page left around the words goes ("12 Contributors", "Embed",
 *     "You might also like", credits, addresses, doubled blank lines);
 *   · words with no section names get them: a stanza sung again is the
 *     chorus, the others are the verses.
 *
 * Careful by design: a line goes only when all of it is a known leftover.
 * A word that could be sung ("Share", "Print") goes only above the first
 * line or below the last. What went is given back, so the preview can say it.
 *
 * Pure: works on the text the person pasted, nothing is looked up.
 */
import { chordRow, isChordToken } from './lyrics';
import { parseSectionName } from './songFormat';

export interface CleanedLyrics {
  text: string;
  /** The lines left out, as they were pasted. */
  removed: string[];
}

/** Leftovers wherever they are: the whole line is one. */
const LEFTOVER: RegExp[] = [
  /^\d[\d.,]*\s*[kK]?\s*[Cc]ontributors?(?:$|[\sA-Z].*$)/,
  /^you might also like$/i,
  /^see .{1,80} live\s*get tickets\b.*$/i,
  /^get tickets as low as\b.*$/i,
  /^submit corrections$/i,
  /^(song)?writers?\s*(\(s\))?\s*:.*$/i,
  /^(publisher|copyright)s?\s*:.*$/i,
  /^lyrics\s+(licensed|provided|powered)\b.*$/i,
  /^lyrics\s*(©|\(c\)).*$/i,
  // "(C)" is a chord too: copyright only with a year or the word after it.
  /^(©|\(c\)\s*(©|\d{4}|copyright|all rights)).*$/i,
  /^(https?:\/\/|www\.)\S+$/i,
  /^(source|fonte|fuente|quelle)\s*:\s*(https?:\/\/|www\.)?\S+$/i,
  /^\d[\d.,]*\s*k?\s*embed$/i,
];

/** The whole line is a page's leftover or a credit, not words of the song. */
export const isLeftoverLine = (line: string): boolean => LEFTOVER.some((re) => re.test(line.trim()));

/** Words of a page's buttons, which a song could also sing: only above the first line or below the last. */
const EDGE = /^(embed|share|print|save|copy|translations?|advertisement|read more|follow|play|report a problem|add to favou?rites|lyrics)$/i;
/** Of those, the ones a song may well end on: they go only next to another leftover. */
const SUNG_EDGE = /^(share|print|save|copy|follow|play)$/i;

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const PAGE_WORD = /^(lyrics|testo|letra|paroles|songtext)$/;

/** "Paper Boats Lyrics", "Paper Boats", "The Test Band - Paper Boats": the page's title above the words. */
function isPageTitle(line: string, title: string, artist: string): boolean {
  const t = fold(title);
  if (!t) return false;
  const rest = ` ${fold(line)} `;
  if (!rest.includes(` ${t} `)) return false;
  let left = rest.replace(` ${t} `, '  ');
  const a = fold(artist);
  const hadArtist = !!a && left.includes(` ${a} `);
  if (hadArtist) left = left.replace(` ${a} `, '  ');
  const words = left.split(/\s+/).filter(Boolean);
  // The title alone may be the first line sung: it stays unless something says it is a heading.
  if (!words.length) return hadArtist && /[-–—|:·•,/]/.test(line);
  // "Di notte" for "Notte" is sung: small words count only beside the artist or a word for lyrics.
  return words.every((w) => PAGE_WORD.test(w) || /^(by|di|de|von)$/.test(w)) && (hadArtist || words.some((w) => PAGE_WORD.test(w)));
}

/** "[Verse 1]", "# Chorus", "Bridge:": where the words begin. */
const isSection = (line: string): boolean => /^#{1,6}\s+\S/.test(line) || !!parseSectionName(line.replace(/^\[(.*)\]$/, '$1').replace(/:$/, '')).kind;

/**
 * The title alone above the first section's name, or with the artist's under it: a sheet of chords starts like
 * that, and nobody sings before "[Verse 1]". `next`: the lines with words after it.
 */
function isTitleOverSections(line: string, next: string[], title: string, artist: string): boolean {
  // "Intro" in a song called Intro.
  if (isSection(line)) return false;
  const t = fold(title);
  const a = fold(artist);
  if (!t || (fold(line) !== t && !(a && fold(line).replace(/^by /, '') === a))) return false;
  if (!next.length) return false;
  if (isSection(next[0])) return true;
  return fold(line) === t && !!a && fold(next[0]).replace(/^by /, '') === a && !!next[1] && isSection(next[1]);
}

const STANZA_MIN = 8;
/** More than any song: a whole site copied by mistake is not read to its end. */
const MAX_PASTE = 200_000;
/** Chords are placed by their spaces, but never by hundreds of them. */
export const notEndless = (raw: string): string => raw.slice(0, MAX_PASTE).replace(/[^\S\n\r]{200,}/g, ' '.repeat(200));

/** Pages that put a blank line after every line: the single ones go, the wider gaps stay as stanzas. */
function closeDoubleSpacing(lines: string[]): string[] {
  const sung = lines.flatMap((l, i) => (l.trim() ? [i] : []));
  if (sung.length < STANZA_MIN) return lines;
  const gaps = sung.slice(1).map((at, k) => at - sung[k] - 1);
  if (gaps.some((g) => g === 0)) return lines;
  const out: string[] = [];
  sung.forEach((at, k) => {
    if (k && gaps[k - 1] > 1) out.push('');
    out.push(lines[at]);
  });
  return out;
}

export function cleanPastedLyrics(raw: string, song: { title?: string | null; artist?: string | null } = {}): CleanedLyrics {
  const removed: string[] = [];
  const artistLive = fold(`see ${song.artist ?? ''} live`);
  const lines = notEndless(raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    // Zero-width marks and a BOM: never seen, but they break a chord or a name.
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .split('\n')
    .flatMap((line, i, all) => {
      const s = line.trim();
      if (!s) return [''];
      // Glued to the next section: "You might also like[Chorus]".
      const glued = s.match(/^(you might also like|\d[\d.,]*\s?k?\s?contributors?\b.*?)\s*(\[[^\]]+\].*)$/i) ?? s.match(/^(\d[\d.,]*\s?[kK]?\s?[Cc]ontributors?[A-Z].*?)\s*(\[[^\]]+\].*)$/);
      if (glued) {
        removed.push(glued[1]);
        return ['', glued[2]];
      }
      // "[Verse 1: Name of who sings it]": the section's name is enough.
      const by = s.match(/^\[\s*([^\]:]{1,40}?)\s*:([^\]]*)\]$/);
      if (by && parseSectionName(by[1]).kind) return [`[${[by[1], by[2].match(/\b(x\s?\d+|\d+\s?x)\b/i)?.[1]].filter(Boolean).join(' ')}]`];
      // "See … live" is sung too: its tickets, or the artist in it, tell the page's own.
      const live = /^see .{1,80} live$/i.test(s) && ((!!song.artist?.trim() && fold(s) === artistLive) || /^get tickets\b/i.test(all.slice(i + 1).find((l) => l.trim())?.trim() ?? ''));
      if (live || isLeftoverLine(s)) {
        removed.push(s);
        return [];
      }
      return [line];
    });

  // Above the first line and below the last: buttons, the page's title, "…word123Embed".
  const edge = (from: 'start' | 'end') => {
    // "Play" is a button next to another one ("Share", "Print") or on a page that left other things; said twice, it is sung.
    const isButton = (word: string): boolean => {
      if (!SUNG_EDGE.test(word)) return true;
      const full = lines.map((l) => l.trim()).filter(Boolean);
      const seen = from === 'start' ? full : full.reverse();
      const end = seen.findIndex((l) => !EDGE.test(l));
      const run = seen.slice(0, end < 0 ? seen.length : end).map((l) => l.toLowerCase());
      return run[1] !== run[0] && (removed.length > 0 || run.length > 1);
    };
    for (;;) {
      const full = lines.flatMap((l, i) => (l.trim() ? [i] : []));
      if (!full.length) return;
      const at = from === 'start' ? full[0] : full[full.length - 1];
      const s = lines[at].trim();
      if ((EDGE.test(s) && isButton(s)) || (from === 'start' && (isPageTitle(s, song.title ?? '', song.artist ?? '') || isTitleOverSections(s, full.slice(1, 3).map((i) => lines[i].trim()), song.title ?? '', song.artist ?? '')))) {
        removed.push(s);
        lines.splice(at, 1);
        continue;
      }
      const tail = from === 'end' ? s.match(/^(.*[^\s\d])(\d[\d.,]*k?embed|Embed)$/i) : null;
      // Without a number only the capital letter tells it from a word of the song.
      if (tail && (/^\d/.test(tail[2]) || tail[2] === 'Embed')) {
        removed.push(tail[2]);
        lines[at] = tail[1];
      }
      return;
    }
  };
  edge('start');
  edge('end');

  const text = closeDoubleSpacing(lines)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\s+$/g, '');
  return { text, removed };
}

const isHeading = (line: string) => {
  const s = line.trim();
  if (/^#{1,6}\s+\S/.test(s)) return true;
  const b = s.match(/^\[([^\]]{1,40})\]$/);
  return !!b && !isChordToken(b[1]);
};

const wordsOnly = (line: string) => fold(line.replace(/\[([^\]\s]{1,16})\]/g, (m, c: string) => (isChordToken(c) ? '' : m)));

/** The same stanza sung again: the same words, or all but one line in four. */
function sameStanza(a: string[], b: string[]): boolean {
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length - short.length > Math.floor(long.length / 4)) return false;
  const left = [...long];
  let same = 0;
  for (const l of short) {
    const at = left.indexOf(l);
    if (at < 0) continue;
    same++;
    left.splice(at, 1);
  }
  return same >= Math.ceil(long.length * 0.75);
}

/**
 * Section names for lyrics that have none (in the app's format: chords
 * inline, a blank line between stanzas). The stanza sung most often is the
 * chorus; one sung again just before it each time is the pre-chorus, just
 * after it the post-chorus, only after the last one the outro; the others
 * are verses, numbered (one sung again keeps its number). Lyrics with any name of their own, or one
 * stanza only, stay as they are.
 */
export function nameSections(lyrics: string): string {
  const lines = lyrics.split('\n');
  if (lines.some(isHeading)) return lyrics;
  const stanzas: string[][] = [[]];
  for (const l of lines) {
    if (l.trim()) stanzas[stanzas.length - 1].push(l);
    else if (stanzas[stanzas.length - 1].length) stanzas.push([]);
  }
  if (!stanzas[stanzas.length - 1].length) stanzas.pop();
  const sung = stanzas.map((s) => s.filter((l) => !chordRow(l)).map(wordsOnly).filter(Boolean));
  if (sung.filter((s) => s.length).length < 2) return lyrics;

  // Which stanza each one repeats (its first time).
  const first = sung.map((s, i) => {
    if (!s.length) return -1;
    const at = sung.findIndex((o, j) => j < i && sameStanza(o, s));
    return at < 0 ? i : at;
  });
  // A stanza like one that is itself a repeat belongs to the same first one.
  first.forEach((f, i) => {
    if (f >= 0 && first[f] !== f) first[i] = first[f];
  });
  const times = new Map<number, number[]>();
  first.forEach((f, i) => f >= 0 && times.set(f, [...(times.get(f) ?? []), i]));
  const again = [...times.entries()].filter(([, at]) => at.length > 1);
  // One line sung again ("Na na na") is the chorus only when nothing longer is.
  const longer = again.filter(([f]) => sung[f].length > 1);
  const often = longer.length ? longer : again;
  const most = Math.max(0, ...often.map(([, at]) => at.length));
  const tied = often.filter(([, at]) => at.length === most);
  const longest = Math.max(0, ...tied.map(([f]) => sung[f].length));
  // Sung as often: the one that comes later (a pre-chorus leads into the chorus), not a tail half as long.
  const chorus = tied.filter(([f]) => sung[f].length * 2 > longest).sort((a, b) => b[0] - a[0])[0]?.[0] ?? -1;
  const others = again.filter(([f]) => f !== chorus);
  // Between a verse and the chorus each time; a verse itself opens the song, or follows a chorus.
  const pre = others.find(([, at]) => at.every((i) => i > 0 && first[i - 1] !== chorus && first[i + 1] === chorus))?.[0] ?? -1;
  const post = others.find(([f, at]) => f !== pre && at.every((i) => first[i - 1] === chorus) && at.some((i) => i < first.lastIndexOf(chorus)))?.[0] ?? -1;
  const outro = others.find(([f, at]) => f !== pre && f !== post && at.every((i) => i > first.lastIndexOf(chorus)))?.[0] ?? -1;

  const verses = new Map<number, number>();
  return stanzas
    .map((s, i) => {
      const f = first[i];
      if (f < 0) return s.join('\n');
      if (f === outro && first[i - 1] === outro) return s.join('\n');
      if (![chorus, pre, post, outro].includes(f) && !verses.has(f)) verses.set(f, verses.size + 1);
      const name = f === chorus ? 'Chorus' : f === pre ? 'Pre-chorus' : f === post ? 'Post-chorus' : f === outro ? 'Outro' : `Verse ${verses.get(f)}`;
      return [`# ${name}`, ...s].join('\n');
    })
    .join('\n\n');
}
