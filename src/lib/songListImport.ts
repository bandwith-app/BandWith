/**
 * Parse a song list from a CSV / TSV / TXT file (Numbers, Excel "Save as CSV",
 * Google Sheets "Download → CSV", or a plain list typed in Notes).
 *
 * Supported shapes:
 *   - Header row with any of: title/song/name, artist/band, key, bpm/tempo,
 *     duration/length/time (m:ss or seconds), genre
 *   - No header: "Title - Artist", "Title – Artist", "Title, Artist", or just "Title"
 *   - Numbered lines ("1. Superstition - Stevie Wonder"), bullets ("• Valerie")
 *     and blank lines are fine
 *
 * One title per real line: never split on spaces. Lines that can't be a
 * title ("a", "-", "12", "Set 1:", "Encore") are skipped and listed, songs
 * already in the library are left out, and the import screen shows what
 * will be added before anything is made (analyzeSongList). Partner 12-02: a
 * .txt list made ~120 songs named "a", "b"… with no preview and no way back.
 */
import { songIdentity } from './songPayload';
import { unchat, unchatLine } from './chatMarks';

export interface ParsedSong {
  title: string;
  artist?: string;
  key?: string;
  bpm?: number;
  duration?: number; // seconds
  genre?: string;
}

export const SONG_LIST_ACCEPT = '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values';
export const SONG_LIST_MAX_ROWS = 2000;

const HEADER_ALIASES: Record<keyof ParsedSong, string[]> = {
  title: ['title', 'song', 'song title', 'name', 'track', 'titolo', 'brano'],
  artist: ['artist', 'band', 'original artist', 'performer', 'artista'],
  key: ['key', 'tonality', 'tonalità', 'tonalita'],
  bpm: ['bpm', 'tempo'],
  duration: ['duration', 'length', 'time', 'durata'],
  genre: ['genre', 'style', 'genere'],
};

/** Split one delimited line, honouring double quotes ("a, b" stays one cell). */
const splitLine = (line: string, delim: string): string[] => {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delim) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
};

const isAlias = (field: keyof ParsedSong, value?: string) =>
  !!value && HEADER_ALIASES[field].includes(value.trim().toLowerCase());

const isAnyAlias = (value?: string) =>
  !!value && (Object.keys(HEADER_ALIASES) as (keyof ParsedSong)[]).some((f) => isAlias(f, value));

/** True when one of the cells names the title column. */
const looksLikeHeader = (cells: string[]): boolean =>
  cells.some((c) => isAlias('title', c));

const detectDelimiter = (lines: string[]): string | null => {
  const sample = lines.slice(0, 10);
  // A header row ("Title,Artist") fixes the delimiter even when some rows
  // have fewer cells (e.g. a song with no artist).
  for (const d of ['\t', ';', ',']) {
    const head = splitLine(lines[0], d);
    if (head.length > 1 && looksLikeHeader(head)) return d;
  }
  for (const d of ['\t', ';', ',']) {
    const counts = sample.map((l) => splitLine(l, d).length);
    if (counts.length && counts.every((c) => c > 1) && counts.every((c) => c === counts[0])) return d;
  }
  return null;
};

export const parseDuration = (raw?: string): number | undefined => {
  const v = (raw || '').trim();
  if (!v) return undefined;
  const mmss = v.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (mmss) {
    const [, a, b, c] = mmss;
    return c ? Number(a) * 3600 + Number(b) * 60 + Number(c) : Number(a) * 60 + Number(b);
  }
  const n = Number(v.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n < 20 ? Math.round(n * 60) : Math.round(n); // "4.5" minutes vs "270" seconds
};

const parseBpm = (raw?: string): number | undefined => {
  const n = parseInt((raw || '').replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) && n >= 30 && n <= 300 ? n : undefined;
};

const clean = (v?: string) => {
  const t = (v || '').replace(/\s+/g, ' ').trim();
  return t || undefined;
};

/** List marks in front of a title: "1. ", "02) ", "• ", "- ", "* ", "► ". */
const BULLET = /^\s*(?:[•·▪▫◦●○■□►▶➤→✓✔☐☑]\s*|[*+>\-–—]\s+)/;
const stripNumber = (line: string) => unchatLine(line.replace(BULLET, '').replace(/^\s*\d{1,4}[.)\-:]\s+/, '').trim()).line.trim();

/** Section lines of a setlist, not songs. */
const SECTION = /^(?:set ?list|setlist|scaletta|repertoire|repertorio|songs?|set\s*\d+|part\s*\d+|parte\s*\d+|encore|bis)\s*:?$/i;

/** A line that is only a number ("12", "12.", "#12"). */
const LONE_NUMBER = /^#?\s*\d{1,3}\s*[.:)\-]?$/;

/**
 * A line that can't be a song title: too short, a section name, or, in a list
 * that numbers its songs on lines of their own (`numbered`), a lone number.
 * Elsewhere "22" and "17" are songs.
 */
const isJunkTitle = (title: string, numbered = false) => {
  const alnum = title.replace(/[^\p{L}\p{N}]/gu, '');
  if (alnum.length < 2) return true;
  if (numbered && LONE_NUMBER.test(title.trim())) return true;
  return SECTION.test(title.trim());
};

/** `"Hello, Goodbye"` → `Hello, Goodbye` (only when the whole text is quoted). */
const unquote = (text: string) =>
  text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1).replace(/""/g, '"').trim() : text;

const DASH_SPLIT = /\s+[-–—]\s+/;

/** "1. Title - Artist" → { title, artist }; with `commaSplit`, "Title, Artist" too. */
const parseFreeLine = (line: string, commaSplit = false): ParsedSong | null => {
  const text = stripNumber(line);
  if (!text) return null;
  const dash = text.split(DASH_SPLIT);
  if (dash.length >= 2) return { title: unquote(dash[0].trim()), artist: clean(dash.slice(1).join(' - ')) };
  if (commaSplit) {
    const cells = splitLine(text, ',');
    if (cells.length >= 2 && cells[0]) {
      return { title: cells[0], artist: clean(cells.slice(1).filter(Boolean).join(', ')) };
    }
  }
  return { title: unquote(text) };
};

/** A first line like "Title", "Song" or "Title - Artist" is a header, not a song. */
const isFreeHeader = (line: string): boolean => {
  const text = unquote(stripNumber(line));
  const dash = text.split(DASH_SPLIT);
  const parts = dash.length >= 2 ? dash : splitLine(text, ',');
  return isAlias('title', parts[0]) && parts.slice(1).every((p) => !p || isAnyAlias(p));
};

export interface AnalyzedSongList {
  /** Songs to add: new to the library, once each, in file order. */
  songs: ParsedSong[];
  /** Titles already in the library (left out). */
  duplicates: string[];
  /** Lines that are not a song (too short, a number, a section name). */
  skipped: string[];
  /** Nearly every line is one word: text broken across lines, not a list. */
  oneWordPerLine: boolean;
  /** A chat's dates, names and marks were taken off (chatMarks.ts). */
  chat?: boolean;
}

type Known = { title: string; artist?: string | null };

/** "Don’t Stop Me Now" and "dont stop me now - QUEEN" are the same song. */
export const listIdentity = (title: string, artist?: string | null) =>
  songIdentity(title.replace(/['’‘`´]/g, ''), (artist || '').replace(/['’‘`´]/g, ''));

/** Read a list for the import preview; `existing`: the band's library. */
export const analyzeSongList = (input: string, existing: Known[] = []): AnalyzedSongList => {
  const said = unchat(input.replace(/^\uFEFF/, ''));
  const lines = said.text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const result: AnalyzedSongList = { songs: [], duplicates: [], skipped: [], oneWordPerLine: false, ...(said.found ? { chat: true } : {}) };
  if (lines.length === 0) return result;

  // Numbers on lines of their own, more than a song or two: list marks.
  const numbered = lines.filter((l) => LONE_NUMBER.test(l)).length >= 3;
  const known = new Set(existing.map((s) => listIdentity(s.title, s.artist)));
  // A line with no artist is the library's song of that title, whoever plays it.
  const knownTitles = new Set(existing.map((s) => listIdentity(s.title)));
  const seen = new Set<string>();
  const seenTitles = new Set<string>();
  const out = result.songs;
  const push = (song: ParsedSong | null, line: string) => {
    if (!song) return;
    const title = clean(song.title);
    if (!title || title.length > 200 || isJunkTitle(title, numbered)) {
      result.skipped.push(line);
      return;
    }
    const id = listIdentity(title, song.artist);
    // Once in the list: a line with no artist is the song of that title already there.
    if (seen.has(id) || (!clean(song.artist) && seenTitles.has(listIdentity(title)))) return;
    seen.add(id);
    seenTitles.add(listIdentity(title));
    if (known.has(id) || (!clean(song.artist) && knownTitles.has(listIdentity(title)))) {
      result.duplicates.push(title);
      return;
    }
    out.push({ ...song, title });
  };

  const delim = detectDelimiter(lines);
  if (delim) {
    const header = splitLine(lines[0], delim).map((h) => h.toLowerCase());
    const col: Partial<Record<keyof ParsedSong, number>> = {};
    (Object.keys(HEADER_ALIASES) as (keyof ParsedSong)[]).forEach((field) => {
      const idx = header.findIndex((h) => HEADER_ALIASES[field].includes(h));
      if (idx >= 0) col[field] = idx;
    });
    const hasHeader = col.title !== undefined;
    const rows = hasHeader ? lines.slice(1) : lines;
    for (const line of rows) {
      if (out.length >= SONG_LIST_MAX_ROWS) break;
      const cells = splitLine(line, delim);
      if (hasHeader) {
        const at = (f: keyof ParsedSong) => (col[f] !== undefined ? cells[col[f]!] : undefined);
        push(
          {
            title: stripNumber(at('title') || ''),
            artist: clean(at('artist')),
            key: clean(at('key')),
            bpm: parseBpm(at('bpm')),
            duration: parseDuration(at('duration')),
            genre: clean(at('genre')),
          },
          line,
        );
      } else {
        // No header: first column title, second artist.
        push({ title: stripNumber(cells[0] || ''), artist: clean(cells[1]) }, line);
      }
    }
    return result;
  }

  const body = isFreeHeader(lines[0]) ? lines.slice(1) : lines;
  // Mixed "Title, Artist" lists where some lines have no artist: split on the
  // comma when most lines are written that way (a lone "Hello, Goodbye" in a
  // plain list of titles stays whole).
  const commaLines = body.filter((l) => {
    const text = stripNumber(l);
    return text.split(DASH_SPLIT).length < 2 && splitLine(text, ',').length >= 2;
  }).length;
  const commaSplit = commaLines > 0 && commaLines * 2 > body.length;
  for (const line of body) {
    if (out.length >= SONG_LIST_MAX_ROWS) break;
    const song = parseFreeLine(line, commaSplit);
    if (song) push(song, line);
    else result.skipped.push(line);
  }
  // Text broken one word a line (a lyric or a paragraph pasted from a PDF):
  // nearly all one-word lines, many of them tiny words.
  const words = body.map(stripNumber).filter(Boolean);
  const single = words.filter((w) => !/\s/.test(w)).length;
  const tiny = words.filter((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length <= 3).length;
  result.oneWordPerLine = words.length >= 10 && single / words.length >= 0.85 && tiny / words.length >= 0.2;
  return result;
};

/** The songs of a list (no library check): see analyzeSongList for the preview. */
export const parseSongList = (input: string): ParsedSong[] => analyzeSongList(input).songs;

/* ── Reading the file ──────────────────────────────────────────────────────
 * file.text() reads UTF-8 only. Windows Notepad's "Unicode" and some phone
 * exports are UTF-16 (every other byte a NUL); TextEdit saves rich text
 * (RTF) unless told otherwise, and a renamed .rtf reads as codes.
 * ───────────────────────────────────────────────────────────────────────── */

/** A list file's text, whatever its encoding (UTF-8, UTF-16, Windows-1252) or RTF. */
export const decodeSongListBytes = (buf: ArrayBuffer): string => {
  const b = new Uint8Array(buf);
  let text: string;
  if (b[0] === 0xff && b[1] === 0xfe) text = new TextDecoder('utf-16le').decode(b.subarray(2));
  else if (b[0] === 0xfe && b[1] === 0xff) text = new TextDecoder('utf-16be').decode(b.subarray(2));
  else {
    // No BOM: UTF-16 still shows as NULs on every other byte.
    const head = b.subarray(0, Math.min(b.length, 400));
    let oddNul = 0;
    let evenNul = 0;
    head.forEach((x, i) => {
      if (x === 0) (i % 2 ? oddNul++ : evenNul++);
    });
    if (oddNul > head.length / 4) text = new TextDecoder('utf-16le').decode(b);
    else if (evenNul > head.length / 4) text = new TextDecoder('utf-16be').decode(b);
    else {
      text = new TextDecoder('utf-8').decode(b);
      // Not UTF-8 (an old Windows file): its own code page.
      if ((text.match(/\uFFFD/g) || []).length > 2) text = new TextDecoder('windows-1252').decode(b);
    }
  }
  text = text.replace(/^\uFEFF/, '').replace(/\u0000/g, '');
  return /^\s*\{\\rtf/.test(text) ? rtfToText(text) : text;
};

/** Groups that hold no text (fonts, colors, document info…). */
const RTF_SKIP = new Set(['fonttbl', 'colortbl', 'expandedcolortbl', 'stylesheet', 'info', 'listtable', 'listoverridetable', 'pict', 'header', 'footer', 'generator']);

/** Plain lines out of RTF: paragraphs become lines, codes are dropped. */
export const rtfToText = (rtf: string): string => {
  let out = '';
  let depth = 0;
  let skipFrom = 0; // the depth a skipped group started at (0: none)
  let ucSkip = 1; // \ucN: fallback characters after each \uN (RTF default 1)
  const cp1252 = new TextDecoder('windows-1252');
  for (let i = 0; i < rtf.length; i++) {
    const ch = rtf[i];
    if (ch === '{') {
      depth++;
      // {\*\destination …}: an optional group, never text.
      if (!skipFrom && rtf.startsWith('\\*', i + 1)) skipFrom = depth;
      continue;
    }
    if (ch === '}') {
      if (skipFrom && depth === skipFrom) skipFrom = 0;
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (ch === '\r' || ch === '\n') continue;
    if (ch === '\\') {
      const next = rtf[i + 1];
      if (next === '\n' || next === '\r') {
        if (!skipFrom) out += '\n';
        i++;
        continue;
      }
      if (next === '\\' || next === '{' || next === '}') {
        if (!skipFrom) out += next;
        i++;
        continue;
      }
      if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4);
        if (!skipFrom) out += cp1252.decode(new Uint8Array([parseInt(hex, 16) || 0x3f]));
        i += 3;
        continue;
      }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i + 1));
      if (!m) {
        i++;
        continue;
      }
      i += m[0].length;
      const word = m[1];
      if (RTF_SKIP.has(word) && !skipFrom) skipFrom = depth;
      if (skipFrom) continue;
      if (word === 'par' || word === 'line' || word === 'row') out += '\n';
      else if (word === 'tab' || word === 'cell') out += '\t';
      else if (word === 'uc') ucSkip = Number(m[2] ?? 1);
      else if (word === 'u' && m[2]) {
        const n = Number(m[2]);
        out += String.fromCharCode(n < 0 ? n + 65536 : n);
        // Skip exactly ucSkip fallback characters; \'hh is one of them.
        for (let k = ucSkip; k > 0 && i + 1 < rtf.length; k--) {
          const c = rtf[i + 1];
          if (c === '{' || c === '}') break;
          if (c === '\\') {
            if (rtf[i + 2] !== "'") break;
            i += 4;
          } else i += 1;
        }
      }
      continue;
    }
    if (!skipFrom) out += ch;
  }
  return out;
};
