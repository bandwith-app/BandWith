import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';
import type { SongChart } from './ireal';
import type { BandMarks } from './songPage/bandMarks';
import { lyricHeading } from './lyricHeading';
import type { PracticeSong } from './practiceFollow';

/**
 * Song lyrics (`songs.lyrics`): plain text, light Markdown or JSON, shown in
 * the in-app reader (LyricsViewer) instead of an external PDF.
 *
 * Markdown: `# Verse` / `[Chorus]` start a section, **bold**, *italic*,
 * blank lines separate stanzas. Inline chords in ChordPro style,
 * `[Am]Words [G7]here`, show above the words that follow them.
 * JSON: ["line", …], { "lines": [...] }, { "lyrics": "…" },
 * { "sections": [{ "name": "Verse", "lines": [...] | "text": "…" }] }
 * or [{ "name": "Verse", "lines": [...] }].
 */

export interface LyricsSection {
  name: string | null;
  lines: string[];
}

const asLines = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map((x) => String(x ?? ''));
  if (typeof v === 'string') return v.split(/\r?\n/);
  return [];
};

/** A section name as text: JSON can hold anything there (an object would break the reader). */
const asName = (v: unknown): string | null => {
  if (v == null || v === '') return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
};

const fromJson = (data: unknown): LyricsSection[] | null => {
  if (Array.isArray(data)) {
    if (data.every((x) => typeof x === 'string')) return [{ name: null, lines: data as string[] }];
    if (data.every((x) => x && typeof x === 'object')) {
      return data.map((s: any) => ({
        name: asName(s.name ?? s.title ?? s.section),
        lines: asLines(s.lines ?? s.text ?? s.lyrics),
      }));
    }
    return null;
  }
  if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    if (Array.isArray(o.sections)) return fromJson(o.sections);
    if (o.lines) return [{ name: null, lines: asLines(o.lines) }];
    if (typeof o.lyrics === 'string') return parseLyrics(o.lyrics);
    if (typeof o.text === 'string') return parseLyrics(o.text);
  }
  return null;
};

/**
 * JSON lyrics (one of the shapes above) → sections; null when the text is
 * not JSON lyrics (plain text, Markdown, "[Chorus]"…).
 */
export function parseJsonLyrics(raw: string | null | undefined): LyricsSection[] | null {
  const text = (raw || '').trim();
  if (!text || (text[0] !== '{' && text[0] !== '[')) return null;
  try {
    const parsed = fromJson(JSON.parse(text));
    return parsed ? parsed.filter((s) => s.name || s.lines.some((l) => l.trim())) : null;
  } catch {
    return null;
  }
}

/** Lyrics text (Markdown or JSON) → sections of lines. */
export function parseLyrics(raw: string | null | undefined): LyricsSection[] {
  const text = (raw || '').trim();
  if (!text) return [];
  if (text[0] === '{' || text[0] === '[') {
    try {
      const parsed = fromJson(JSON.parse(text));
      if (parsed) return parsed.filter((s) => s.name || s.lines.some((l) => l.trim()));
    } catch {
      /* not JSON: "[Chorus]" etc. is read as Markdown below */
    }
  }
  const sections: LyricsSection[] = [];
  let cur: LyricsSection = { name: null, lines: [] };
  const push = () => {
    while (cur.lines.length && !cur.lines[cur.lines.length - 1].trim()) cur.lines.pop();
    if (cur.name || cur.lines.length) sections.push(cur);
  };
  for (const line of text.split(/\r?\n/)) {
    const h = lyricHeading(line) || line.match(/^\s*\[([^\]]{1,40})\]\s*$/);
    if (h) {
      push();
      cur = { name: h[1].trim(), lines: [] };
    } else if (line.trim() || cur.lines.length) {
      cur.lines.push(line.trimEnd());
    }
  }
  push();
  return sections;
}

/**
 * A chord in brackets: "Am", "F#m7b5", "Bbmaj7/D", "Gsus4", "C(add9)", and
 * iReal spellings ("Eb^7", "A-7", "Bh7") from MusicXML, "C6/9" and "Cmaj7/9/E". "[Chorus]",
 * "[x2]" or "[sic]" are not chords.
 */
const CHORD_RE = /^(?:[A-G][b#♭♯]?)(?:maj|min|dim|aug|sus|add|alt|M|m|o|h|ø|°|\+|-|\^|\d|[b#♭♯]|\(|\)|,|\/(?:9|11|13)(?!\d))*(?:\/[A-G][b#♭♯]?)?$/;
export const isChordToken = (s: string) => s === 'N.C.' || CHORD_RE.test(s);
/** "Ah ah", "Eh": also iReal's half-diminished A and E, but a line of nothing else is sung. */
export const sungVowels = (tokens: string[]) => tokens.length > 0 && tokens.every((x) => /^\(?[AE]h[),]*$/.test(x));

export type ChordSegment = { chord: string | null; text: string };

/** "[Am]Hello [G]world" → chord + the text it sits over; null when the line has no chords. */
export function splitChords(line: string): ChordSegment[] | null {
  const re = /\[([^\]\s]{1,16})\]/g;
  const out: ChordSegment[] = [];
  let last = 0;
  let chord: string | null = null;
  let found = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (!isChordToken(m[1])) continue;
    found = true;
    if (m.index > last || chord) out.push({ chord, text: line.slice(last, m.index) });
    chord = m[1];
    last = m.index + m[0].length;
  }
  if (!found) return null;
  out.push({ chord, text: line.slice(last) });
  return out.filter((s) => s.chord || s.text);
}

/**
 * A part of a line of chords only: a chord, a bar line ("|"), the wider gap
 * between bars (two or more spaces, as the Mirage cleanup of 11-30 stored
 * them), or a repeat note ("x2", "(x4)").
 */
export type ChordRowPart = { kind: 'chord'; chord: string } | { kind: 'bar' } | { kind: 'gap' } | { kind: 'note'; text: string };

/** "x2", "2x", "×4", "(x4)": how many times the row is played. */
const REPEAT_NOTE = /^\(?(?:[x×]\s?\d{1,2}|\d{1,2}\s?[x×])\)?$/i;

/**
 * What a sheet writes among its chords that is neither a chord nor a bar: how
 * many times ("x2", "(2x)", "(bis)"), "same again" ("%", "./."), beats ("/"),
 * repeat bars ("|:", ":|") and dashes. Never a word, never put among the words.
 */
export const ROW_MARK = /^(?:\(?(?:[x×]\s?\d{1,2}|\d{1,2}\s?[x×])\)?|\(bis\)|%|\.\/\.|\/{1,4}|\|+:|:\|+|[-–—]+)$/i;

/**
 * A line of chords only, with nothing to sing: "♪ [A] [E/A]  [D] | [E]  x2"
 * (songImport.ts writes the "♪"; it is a marker, never drawn). Every reader
 * of a lyric line goes through this one parse: the reader draws it as one
 * compact row (LyricsViewer), Live times its chords bar by bar (chordSync),
 * the line timing hash and "lyrics only" ignore its bar lines. Null when the
 * line has words to sing (or no chords at all).
 */
export function chordRow(line: string): ChordRowPart[] | null {
  const body = line.replace(/^\s*♪/, '');
  const re = /\[([^\]\s]{1,16})\]|(\|+:|:\|+)|\||(\s+)|((?:(?!:\|)[^\s[|])+|\[)/g;
  const out: ChordRowPart[] = [];
  let chords = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m[1] !== undefined && REPEAT_NOTE.test(m[1])) {
      // "[x2]": a repeat note in brackets.
      if (out[out.length - 1]?.kind === 'gap') out.pop();
      out.push({ kind: 'note', text: m[1] });
    } else if (m[1] !== undefined) {
      if (!isChordToken(m[1])) return null;
      out.push({ kind: 'chord', chord: m[1] });
      chords++;
    } else if (m[0] === '|') {
      // One bar line, however it was spaced ("[A] | [D]", "[A]|[D]").
      if (out[out.length - 1]?.kind === 'gap') out.pop();
      if (out[out.length - 1]?.kind !== 'bar') out.push({ kind: 'bar' });
    } else if (m[2] !== undefined) {
      if (out[out.length - 1]?.kind === 'gap') out.pop();
      out.push({ kind: 'note', text: m[2] });
    } else if (m[3] !== undefined) {
      // Two spaces between chords: the next bar. Single spaces just separate.
      const prev = out[out.length - 1];
      if (m[3].length >= 2 && prev && prev.kind !== 'bar' && prev.kind !== 'gap') out.push({ kind: 'gap' });
    } else if (ROW_MARK.test(m[0])) {
      if (out[out.length - 1]?.kind === 'gap') out.pop();
      out.push({ kind: 'note', text: m[0] });
    } else {
      return null;
    }
  }
  if (!chords) return null;
  // Spaces at the end are not a bar.
  while (out[out.length - 1]?.kind === 'gap') out.pop();
  return out;
}

/**
 * Parts of a line of chords only → the stored line, as songImport.ts writes
 * it: "♪ [A] [E/A]  [D] | [E]  x2" (a gap is two spaces, a repeat note sits
 * two spaces after its chord). Empty bars and gaps left by a removed chord
 * fold away; '' when no chord is left (never a lone "♪").
 */
export function chordRowText(parts: ChordRowPart[]): string {
  const out: ChordRowPart[] = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (p.kind === 'gap' && (!prev || prev.kind === 'gap' || prev.kind === 'bar')) continue;
    if (p.kind === 'bar' && prev?.kind === 'gap') out.pop();
    if (p.kind === 'bar' && out[out.length - 1]?.kind === 'bar') continue;
    if (p.kind === 'note' && prev?.kind === 'gap') out.pop();
    out.push(p);
  }
  while (out[out.length - 1]?.kind === 'gap') out.pop();
  if (!out.some((p) => p.kind === 'chord')) return '';
  const pieces: string[] = [];
  out.forEach((p, i) => {
    if (p.kind === 'chord') pieces.push(`[${p.chord}]`);
    else if (p.kind === 'bar') pieces.push('|');
    else if (p.kind === 'gap') pieces.push('');
    else pieces.push(...(out[i - 1]?.kind === 'chord' ? [''] : []), p.text);
  });
  return `♪ ${pieces.join(' ')}`;
}

/**
 * A line of chords only with its chords replaced by `chords`, in order: the
 * bars, gaps and repeat note stay; extra chords go at the end (before the
 * repeat note), missing ones drop from the end.
 */
export function withRowChords(parts: ChordRowPart[], chords: string[]): string {
  const out: ChordRowPart[] = [];
  let k = 0;
  for (const p of parts) {
    if (p.kind !== 'chord') out.push(p);
    else if (k < chords.length) out.push({ kind: 'chord', chord: chords[k++] });
  }
  let at = out.length;
  while (at > 0 && out[at - 1].kind === 'note') at--;
  out.splice(at, 0, ...chords.slice(k).map((chord): ChordRowPart => ({ kind: 'chord', chord })));
  return chordRowText(out);
}

/** A section name typed without brackets: "Verse 1", "Chorus:", "Ritornello x2". */
const BARE_SECTION =
  /^\s*(?:pre[- ]?|post[- ]?)?(?:verse|chorus|bridge|intro|outro|refrain|hook|solo|interlude|instrumental|strofa|ritornello|ponte|finale|estrofa|verso|estribillo|coro|puente|couplet|pont|strophe|refrão)\s*\d*\s*(?:\(?x\s?\d+\)?)?\s*:?\s*$/i;

/** For a song's lyrics in one line: its first sung line and how many there are (no section names, no rows of chords only). */
export function lyricsSummary(raw: string | null | undefined): { first: string; lines: number } {
  const sections = parseLyrics(raw);
  const sung = sections
    .flatMap((s) => s.lines)
    .filter((l) => l.trim() && !chordRow(l) && !BARE_SECTION.test(l))
    .map((l) => (splitChords(l)?.map((p) => p.text).join('') ?? l).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return { first: sung[0] ?? sections[0]?.name ?? '', lines: sung.length };
}

export type InlinePart = { text: string; bold?: boolean; italic?: boolean };

/** `**bold**`, `*italic*` / `_italic_` → parts (no HTML is ever produced). */
export function parseInline(line: string): InlinePart[] {
  const out: InlinePart[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ text: line.slice(last, m.index) });
    const t = m[0];
    if (t.startsWith('**') || t.startsWith('__')) out.push({ text: t.slice(2, -2), bold: true });
    else out.push({ text: t.slice(1, -1), italic: true });
    last = m.index + t.length;
  }
  if (last < line.length) out.push({ text: line.slice(last) });
  return out;
}

// ── Open the reader from anywhere (song menu, mini player) ──
export interface LyricsDoc {
  songId?: string;
  /** The song's band (my notes, suggestions); default: the selected band. */
  bandId?: string;
  title: string;
  artist?: string | null;
  lyrics: string;
  /** songs.chord_chart: the reader can switch between lyrics and chords. */
  chart?: SongChart | null;
  /** songs.band_marks: the band's signs and styles (songPage/bandMarks.ts). */
  marks?: BandMarks | null;
  /** Which view to open on (default: the person's own, see useSongViewPreference). */
  view?: 'lyrics' | 'chords' | 'structure' | 'score';
  /** songs.key: the reader's Transpose control shows the moved key. */
  songKey?: string | null;
  /** The key the setlist being practiced plays it in, when it has its own (330). */
  setKey?: string | null;
  /** The song as practiced, for the player: its key there. */
  played?: { song: import('./track/playedSong').PlayedSong; setKey?: string | null };
  /** songs.notes: the band's notes on the song (accepted "Note for the band" suggestions), read-only. */
  notes?: string | null;
  /**
   * Practice (SongPage): what the reader follows the song with, its recording
   * or its BPM (practiceFollow.ts). Absent: the reader as it was, no follow.
   */
  practice?: PracticeSong | null;
  /** songs.chart_url: the score uploaded to the song, a view of its own (case 46). */
  score?: string | null;
  /** songs.youtube_url: played as a small visible video next to the lyrics (case 49). */
  video?: string | null;
  /** A Spotify track (songs.spotify_id or a link): its own player, no lyrics follow (case 50). */
  spotify?: string | null;
  /** Practising a setlist (cases 51, 52): where this song is in it. */
  queue?: { index: number; total: number; name: string; next?: string | null; /** A spare: not a place in the setlist (366). */ spare?: boolean } | null;
  /** Opened by the setlist's next song coming in by itself: start it at once (case 52). */
  autoStart?: boolean;
  /** The copy saved on this device, opened with no signal (case 57). */
  offline?: boolean;
  /** Opening from "To practice": the song is being read (case 57). */
  loading?: boolean;
  /** …and couldn't be: why, said in the reader (never closed silently), with Try again. */
  failed?: string | null;
  retry?: () => void;
}

let current: LyricsDoc | null = null;
/** The reader's song now (null: closed), outside React. */
export const currentLyricsDoc = (): LyricsDoc | null => current;
const listeners = new Set<() => void>();
export const openLyrics = (doc: LyricsDoc) => {
  current = doc;
  listeners.forEach((l) => l());
};
export const closeLyrics = () => {
  current = null;
  listeners.forEach((l) => l());
};
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(closeLyrics);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** The reader opens, changes song or closes, for code outside React. */
export const onLyricsChange = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useLyricsDoc = () => useSyncExternalStore(subscribe, () => current, () => current);
