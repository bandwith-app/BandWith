/**
 * iReal Pro chord charts (`irealb://` / `irealbook://` links, as shared on the
 * iReal Pro forums or exported from the app) → a SongChart stored in
 * `songs.chord_chart`.
 *
 * A link holds chords, sections, repeats, endings, segno/coda, style, key and
 * tempo. It never holds a melody or lyrics, and nothing here stores any.
 *
 * Format notes (community-documented):
 *   irealb://Title=Composer==Style=Key==<music>=CompStyle=BPM=Repeats===…===PlaylistName
 *   <music> starts with "1r34LbKcu7" and is scrambled in 50-character blocks.
 */

export interface ChartBar {
  /**
   * Chord tokens in iReal spelling (C^7, A-7, Bh7, D7b9/F#) and symbol tokens
   * (src/lib/musicSymbols.ts): '%' = repeat the previous bar, '%%' = repeat
   * the previous two bars, 'N.C.' = no chord, '/' = same chord, next beat.
   */
  chords: string[];
  /** "{": a repeat starts here. */
  repeatStart?: boolean;
  /** "}": repeat back from the end of this bar. */
  repeatEnd?: boolean;
  /** 1st / 2nd … ending that starts on this bar. */
  ending?: number;
  /** Every time it is played, when that is more than one ("1, 2"): `ending` is the first of them, all that apps before 2.0 read. */
  endings?: number[];
  /** Segno / coda signs on this bar. */
  segno?: boolean;
  coda?: boolean;
  /** Text written on the bar ("D.C. al Coda", "3x", "Fine"). */
  text?: string;
  /** Final bar line. */
  final?: boolean;
  /** Double bar line at the end of this bar (iReal "]"). */
  doubleEnd?: boolean;
  /** Fermata: hold (iReal "f"). */
  fermata?: boolean;
  /** The band's own word over this bar ("Stop", "drums only"). It never changes the order played: that is `text`. */
  cue?: string;
  /** The same, only one time this bar is played: 1 the first, 2 the second… */
  times?: Record<number, string>;
  /** Notes on the staff that start on this bar (src/lib/phrase.ts). */
  phrase?: Phrase;
  /** Figures over the chord, a hint of its rhythm (src/lib/rhythm.ts): "4. 8". */
  rhythm?: string;
  /** "End" sign (iReal "U"). */
  end?: boolean;
  /** Time signature change that starts on this bar ("3/4"); the first one is the chart's `time`. */
  time?: string;
  /** Bars this cell covers: 2 for the two-bar repeat. */
  span?: number;
}

export interface ChartSection {
  /** "A", "B", "Intro", "Verse"… or null before the first mark. */
  label: string | null;
  /** The band's own word on the whole section ("Drums out"). */
  cue?: string;
  times?: Record<number, string>;
  bars: ChartBar[];
}

export interface SongChart {
  v: 1;
  /**
   * Where the chart came from: an iReal Pro link, a MusicXML file (`file` =
   * its name), or chords suggested from the musician's own recording and
   * checked by them (src/lib/chordAnalyzer).
   */
  source: 'ireal' | 'musicxml' | 'audio-analysis';
  file?: string;
  /** Written by hand in the app (older versions read its `source`). */
  made?: true;
  title: string;
  composer?: string;
  style?: string;
  /** iReal key: "C", "Eb", "F#-" (minor ends with "-"). */
  key?: string;
  bpm?: number;
  /** "4/4", "3/4", "12/8"… (the first one in the chart). */
  time?: string;
  sections: ChartSection[];
  /** The song's own irealb:// link, kept to re-import or open it in iReal Pro. */
  link?: string;
}

/** The times the ending that starts on this bar is played: [1], [1, 2]; none, no ending. */
export const endingsOf = (b: Pick<ChartBar, 'ending' | 'endings'>): number[] => (!b.ending ? [] : b.endings?.includes(b.ending) ? b.endings : [b.ending]);
/** Those numbers on a bar; none, no ending. */
export const withEndings = <B extends ChartBar>(bar: B, numbers: number[]): B => {
  const { ending: _e, endings: _s, ...b } = bar;
  const all = [...new Set(numbers)].sort((x, y) => x - y);
  return { ...b, ...(all.length ? { ending: all[0] } : {}), ...(all.length > 1 ? { endings: all } : {}) } as B;
};

import type { Phrase } from './phrase';
import { chordTokenSymbol, irealMarker, irealTime, reportUnknownMarker } from './musicSymbols';

const MUSIC_PREFIX = '1r34LbKcu7';

/** Undo the 50-character block scrambling. */
const unscrambleBlock = (s: string): string => {
  const out = s.split('');
  for (let i = 0; i < 5; i++) {
    out[49 - i] = s[i];
    out[i] = s[49 - i];
  }
  for (let i = 10; i < 24; i++) {
    out[49 - i] = s[i];
    out[i] = s[49 - i];
  }
  return out.join('');
};

export const unscrambleMusic = (raw: string): string => {
  let p = raw.startsWith(MUSIC_PREFIX) ? raw.slice(MUSIC_PREFIX.length) : raw;
  let r = '';
  while (p.length > 51) {
    r += unscrambleBlock(p.slice(0, 50));
    p = p.slice(50);
  }
  r += p;
  return r.replace(/XyQ/g, '   ').replace(/LZ/g, ' |').replace(/Kcl/g, '| x');
};

/** Inverse of unscrambleMusic's block step (tests and round trips). */
export const scrambleMusic = (plain: string): string => {
  let p = plain;
  let r = '';
  while (p.length > 51) {
    r += unscrambleBlock(p.slice(0, 50));
    p = p.slice(50);
  }
  return MUSIC_PREFIX + r + p;
};

const SECTION_NAMES: Record<string, string> = { i: 'Intro', v: 'Verse', V: 'Verse' };

/** Quality, extensions and alterations after the root; "s" alone means small chords, so only "sus" is read here. */
const CHORD_RE = /^(?:[A-G][b#]?|W)(?:sus|alt|add|\^|-|h|o|\+|[#b]?\d{1,2})*(?:\/[A-G][b#]?)?/;

/** Unscrambled music → sections of bars. */
export function parseMusic(music: string): { sections: ChartSection[]; time?: string } {
  const sections: ChartSection[] = [];
  let section: ChartSection = { label: null, bars: [] };
  let bar: ChartBar = { chords: [] };
  let time: string | undefined;
  let lastTime: string | undefined;
  let fermata = false;

  const hasContent = (b: ChartBar) =>
    b.chords.length > 0 || !!(b.ending || b.segno || b.coda || b.text || b.repeatEnd || b.fermata || b.end);
  const closeBar = () => {
    if (hasContent(bar)) {
      section.bars.push(bar);
      bar = { chords: [] };
    }
  };
  const closeSection = () => {
    if (section.bars.length) sections.push(section);
  };

  let i = 0;
  while (i < music.length) {
    const c = music[i];
    const rest = music.slice(i);

    if (c === '<') {
      const end = music.indexOf('>', i);
      const text = music
        .slice(i + 1, end < 0 ? undefined : end)
        .replace(/^\*\d{2}/, '')
        .trim();
      if (text) bar.text = bar.text ? `${bar.text} ${text}` : text;
      i = end < 0 ? music.length : end + 1;
      continue;
    }
    if (c === '*' && /[A-Za-z]/.test(music[i + 1] || '')) {
      const mark = music[i + 1];
      closeBar();
      const label = SECTION_NAMES[mark] ?? mark.toUpperCase();
      if (section.bars.length) {
        closeSection();
        section = { label, bars: [] };
      } else {
        section.label = label;
      }
      i += 2;
      continue;
    }
    const ts = rest.match(/^T(\d\d)/);
    if (ts) {
      const sig = irealTime(ts[1]);
      if (sig) {
        if (!time) time = sig;
        else if (sig !== lastTime) bar.time = sig;
        lastTime = sig;
      }
      i += 3;
      continue;
    }
    if (c === '{') {
      closeBar();
      bar.repeatStart = true;
      i++;
      continue;
    }
    if (c === '}') {
      bar.repeatEnd = true;
      closeBar();
      i++;
      continue;
    }
    if (c === ']') {
      if (hasContent(bar)) bar.doubleEnd = true;
      else if (section.bars.length) section.bars[section.bars.length - 1].doubleEnd = true;
      closeBar();
      i++;
      continue;
    }
    if (c === '|' || c === '[') {
      closeBar();
      i++;
      continue;
    }
    if (c === 'Z') {
      if (hasContent(bar)) bar.final = true;
      else if (section.bars.length) section.bars[section.bars.length - 1].final = true;
      closeBar();
      i++;
      continue;
    }
    const ending = rest.match(/^N(\d)/);
    if (ending) {
      closeBar();
      bar.ending = Number(ending[1]) || undefined;
      i += 2;
      continue;
    }
    if (c === 'S') {
      bar.segno = true;
      i++;
      continue;
    }
    if (c === 'Q') {
      bar.coda = true;
      i++;
      continue;
    }
    if (c === 'x') {
      bar.chords.push('%');
      i++;
      continue;
    }
    if (c === 'r') {
      // Repeat the previous two bars: written over two bars, the second one empty.
      bar.chords.push('%%');
      bar.span = 2;
      i++;
      continue;
    }
    if (c === 'n') {
      bar.chords.push('N.C.');
      i++;
      continue;
    }
    if (c === 'p') {
      bar.chords.push('/');
      i++;
      continue;
    }
    if (c === 'f') {
      // Fermata on the chord that follows.
      fermata = true;
      i++;
      continue;
    }
    if (c === 'U') {
      bar.end = true;
      i++;
      continue;
    }
    if (c === '(') {
      // Alternate chord written small above the bar: not part of the grid.
      const end = music.indexOf(')', i);
      i = end < 0 ? music.length : end + 1;
      continue;
    }
    const chord = rest.match(CHORD_RE);
    if (chord && chord[0] !== 'W') {
      bar.chords.push(chord[0]);
      if (fermata) bar.fermata = true;
      fermata = false;
      i += chord[0].length;
      continue;
    }
    // Spaces, commas, "s"/"l" (chord size), "Y" (spacer), "W" alone: layout only.
    // Anything else is a marker the registry doesn't know yet: reported, never drawn.
    if (!irealMarker(c) && c !== 'W' && c.trim()) reportUnknownMarker(c);
    i++;
  }
  closeBar();
  closeSection();
  return { sections, time };
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * Finds the first irealb:// (or irealbook://) link in pasted text. An
 * apostrophe belongs to the link: encodeURIComponent keeps it, so a title
 * like "Don't Stop" carries one (audit 09 #11). Only a link written in single
 * quotes ('irealb://…') loses its closing quote.
 */
export const findIrealLink = (text: string): string | null => {
  const s = text || '';
  const m = /irealb(?:ook)?:\/\/[^\s"<>]+/i.exec(s);
  if (!m) return null;
  const link = s[m.index - 1] === "'" && m[0].endsWith("'") ? m[0].slice(0, -1) : m[0];
  return /^irealb(?:ook)?:\/\/./i.test(link) ? link : null;
};

const HTML_ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0' };
const decodeHtmlEntities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
    }
    return HTML_ENTITIES[e.toLowerCase()] ?? all;
  });

/**
 * The first iReal Pro link in HTML: from an <a href> (double, single or no
 * quotes; entities decoded), else from the text, else anywhere in the markup.
 * An unquoted value keeps its "=": older irealbook:// links separate their
 * fields with it.
 */
export const findIrealLinkInHtml = (html: string): string | null => {
  const s = html || '';
  // Unquoted: up to whitespace or ">" (an apostrophe is part of it, e.g.
  // irealb://Don't…; Codex review of #295).
  for (const m of s.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const href = decodeHtmlEntities((m[1] ?? m[2] ?? m[3] ?? '').trim());
    if (/^irealb(?:ook)?:\/\/./i.test(href) && !/\s/.test(href)) return href;
  }
  return findIrealLink(decodeHtmlEntities(s.replace(/<[^>]*>/g, ' '))) ?? findIrealLink(decodeHtmlEntities(s));
};

export interface IrealPlaylist {
  name: string | null;
  songs: SongChart[];
}

/**
 * Older irealbook:// links: "Title=Composer=Style=Key=n=Music" per song (six
 * fields, music not scrambled), songs one after the other.
 */
function parseIrealbookBody(body: string): IrealPlaylist {
  const songs: SongChart[] = [];
  const parts = body.includes('===') ? body.split('===').filter((p) => p.length > 0) : [body];
  for (const part of parts) {
    const f = part.split('=');
    for (let i = 0; i + 5 < f.length; i += 6) {
      const title = (f[i] || '').trim();
      const raw = f[i + 5] || '';
      if (!title || !raw) continue;
      const { sections, time } = parseMusic(raw);
      if (!sections.length) continue;
      songs.push({
        v: 1,
        source: 'ireal',
        title,
        composer: f[i + 1]?.trim() || undefined,
        style: f[i + 2]?.trim() || undefined,
        key: f[i + 3]?.trim() || undefined,
        time,
        sections,
        link: `irealbook://${encodeURIComponent(f.slice(i, i + 6).join('='))}`,
      });
    }
  }
  if (!songs.length) throw new Error('empty');
  return { name: null, songs };
}

/** irealb:// link (one song or a whole playlist) → charts. Throws on anything else. */
export function parseIrealLink(input: string): IrealPlaylist {
  const link = findIrealLink(input);
  if (!link) throw new Error('not-ireal');
  if (/^irealbook:\/\//i.test(link)) return parseIrealbookBody(decode(link.replace(/^irealbook:\/\//i, '')));
  const body = decode(link.replace(/^irealb:\/\//i, ''));
  const parts = body.split('===').filter((p) => p.length > 0);
  let name: string | null = null;
  if (parts.length > 1 && !parts[parts.length - 1].includes('=')) name = parts.pop()!.trim() || null;

  const songs: SongChart[] = [];
  for (const part of parts) {
    const f = part.split('=');
    const title = (f[0] || '').trim();
    const raw = f[6] || '';
    if (!title || !raw) continue;
    const { sections, time } = parseMusic(unscrambleMusic(raw));
    if (!sections.length) continue;
    const bpm = parseInt(f[8] || '', 10);
    songs.push({
      v: 1,
      source: 'ireal',
      title,
      composer: f[1]?.trim() || undefined,
      style: f[3]?.trim() || undefined,
      key: f[4]?.trim() || undefined,
      bpm: bpm > 0 ? bpm : undefined,
      time,
      sections,
      link: `irealb://${encodeURIComponent(part)}`,
    });
  }
  if (!songs.length) throw new Error('empty');
  return { name, songs };
}

/** Keeps a stored value only if it looks like a SongChart, with every bar safe to read (wholeChart). */
export const asSongChart = (v: unknown): SongChart | null => {
  if (!v || typeof v !== 'object') return null;
  const c = v as SongChart;
  return Array.isArray(c.sections) && typeof c.title === 'string' ? wholeChart(c) : null;
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Each field of a chart, a section and a bar that is read without asking: what it has to be. */
const TEXT = (v: unknown) => typeof v === 'string';
const TIMES = (v: unknown) => isObject(v) && Object.values(v).every(TEXT);
const CHART_FIELDS = { key: TEXT, time: TEXT };
const SECTION_FIELDS = { cue: TEXT, times: TIMES };
const BAR_FIELDS = {
  text: TEXT, time: TEXT, cue: TEXT, times: TIMES, rhythm: TEXT,
  endings: (v: unknown) => Array.isArray(v) && v.every((n) => typeof n === 'number'),
  phrase: (v: unknown) => isObject(v) && TEXT(v.xml) && typeof v.bars === 'number' && v.bars > 0,
};
const mendedOf = new WeakMap<object, SongChart>();
const mended = new WeakSet<object>();

/**
 * A stored chart with every section a list of bars and every bar its chords:
 * real bands have charts saved with holes ({ bars: [{}] }), and everything
 * that draws, plays or edits one reads the bars as whole. A whole chart comes
 * back as it is, the same object; one with holes comes back filled in (an
 * empty bar where it had none, so each bar keeps its place), always the same
 * copy. What is stored doesn't change until someone edits the chart.
 */
export function wholeChart(c: SongChart): SongChart {
  const was = mendedOf.get(c);
  if (was) return was;
  let holes = false;
  const only = <T extends object>(o: T, fields: Record<string, (v: unknown) => boolean>): T => {
    const bad = Object.keys(fields).filter((k) => (o as Record<string, unknown>)[k] != null && !fields[k]((o as Record<string, unknown>)[k]));
    if (!bad.length) return o;
    holes = true;
    return Object.fromEntries(Object.entries(o).filter(([k]) => !bad.includes(k))) as T;
  };
  const fill = <T,>(ok: boolean, v: T, other: T): T => {
    if (ok) return v;
    holes = true;
    return other;
  };
  const bar = (raw: unknown): ChartBar => {
    const b = fill(isObject(raw), raw, {}) as ChartBar;
    const chords = fill(Array.isArray(b.chords), b.chords, []);
    const read = chords.filter((x) => typeof x === 'string');
    const clean = only(b, BAR_FIELDS);
    return chords === b.chords && read.length === chords.length ? clean : { ...clean, chords: fill(false, read, read) };
  };
  const sections = fill(Array.isArray(c.sections), c.sections, []).map((raw): ChartSection => {
    const s = only(fill(isObject(raw), raw, {} as ChartSection), SECTION_FIELDS);
    return { ...s, label: fill(s.label == null || TEXT(s.label), s.label ?? null, null), bars: fill(Array.isArray(s.bars), s.bars, []).map(bar) };
  });
  const top = only(c, CHART_FIELDS);
  const out = holes ? { ...top, sections } : c;
  mendedOf.set(c, out);
  if (holes) {
    mended.add(out);
    mendedOf.set(out, out);
  }
  return out;
}

/** `to` is `from` with something put on its bars: its holes go with it. */
export const keepHoles = (from: SongChart, to: SongChart): SongChart => {
  if (mended.has(from)) {
    mended.add(to);
    mendedOf.set(to, to);
  }
  return to;
};

/** Holes in it, filled or not: it is drawn as far as it goes, but its bars are not the song's to follow (the lyrics are). */
export const hasHoles = (c: SongChart): boolean => mended.has(wholeChart(c));

const heardFor = new WeakMap<object, string>();
/** Said once, when a file is brought in: nothing of it is kept with the song. */
export const setWrittenFor = (c: SongChart, instrument: string) => void heardFor.set(c, instrument);
/** The instrument a chart's file was written for, when it isn't in C ("Bb"): its key and chords were brought in as they sound. */
export const writtenFor = (c: SongChart | null | undefined): string | undefined => (c ? heardFor.get(c) : undefined);

// ── Display ──

const FLAT = '♭';
const SHARP = '♯';
const acc = (s: string) => s.replace(/b/g, FLAT).replace(/#/g, SHARP);

/** iReal chord token → readable label: "C^7" → "Cmaj7", "A-7" → "Am7", "Bh7" → "Bm7♭5", "Bb7/D" → "B♭7/D". */
export function chordLabel(token: string): string {
  // Repeats, no chord and slashes are symbols (src/lib/musicSymbols.ts), drawn by ChordToken.
  if (chordTokenSymbol(token)) return token;
  const m = token.match(/^([A-G][b#]?|W)(.*?)(?:\/([A-G][b#]?))?$/);
  if (!m) return token;
  const [, root, q0, bass] = m;
  let q = q0;
  q = q.replace(/^-\^7/, 'm(maj7)').replace(/^-\^/, 'm(maj7)');
  q = q.replace(/^\^(\d+)/, 'maj$1').replace(/^\^/, 'maj7');
  q = q.replace(/^o\^7?/, 'dim(maj7)');
  q = q.replace(/^h7?/, 'm7b5').replace(/^o/, 'dim').replace(/^-/, 'm');
  const r = root === 'W' ? '' : acc(root);
  return `${r}${acc(q)}${bass ? `/${acc(bass)}` : ''}`;
}

/** iReal key → the app's key text (as in the repertoire): "Eb" → "Eb", "F#-" → "F#m". */
export const keyLabel = (key?: string): string | undefined => {
  if (!key) return undefined;
  const minor = key.endsWith('-');
  const root = minor ? key.slice(0, -1) : key;
  return /^[A-G][b#]?$/.test(root) ? `${root}${minor ? 'm' : ''}` : key;
};

/** The key a song is in: its own, else its chart's. Header, score and Live all say this one. */
export const songKeyOf = (key: string | null | undefined, chart: { key?: string } | null | undefined): string | null => key || keyLabel(chart?.key) || null;

/** Note names with real accidentals, for show: "Ebm" → "E♭m", "F#" → "F♯". */
export const accidentals = (text: string): string => text.replace(/([A-G])b/g, '$1♭').replace(/([A-G])#/g, '$1♯');

/** A key to read on screen: keyLabel() with ♭/♯ ("Eb-" → "E♭m"). */
export const keyText = (key?: string): string | undefined => {
  const k = keyLabel(key);
  return k ? accidentals(k) : undefined;
};

export const chartBarCount = (c: SongChart) => c.sections.reduce((n, s) => n + s.bars.length, 0);
