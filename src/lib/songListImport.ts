/**
 * Parse a song list from a CSV / TSV / TXT file (Numbers, Excel "Save as CSV",
 * Google Sheets "Download → CSV", or a plain list typed in Notes).
 *
 * Supported shapes:
 *   - Columns separated by semicolons (Excel in Europe) or tabs, with or without a header row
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
import { decodeText, looksBinary } from './lrc';
import { songIdentity } from './songPayload';
import { unchat, unchatLine } from './chatMarks';
import { GREETING, isBareNote, isDecorated, isGermanAboutKeys, KEY_WORD, readKey, onlyPictures, sectionKind, SET_APART_GREETING, undecorated, usualNumbers, writesLatinKeys } from './songListWords';

export interface ParsedSong {
  title: string;
  artist?: string;
  key?: string;
  bpm?: number;
  duration?: number; // seconds
  genre?: string;
  /** Maybe not a song (a greeting around a pasted message): the preview has it unticked. */
  doubt?: boolean;
}

export const SONG_LIST_ACCEPT = '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values';
export const SONG_LIST_MAX_ROWS = 2000;

type Field = Exclude<keyof ParsedSong, 'doubt'>;

const HEADER_ALIASES: Record<Field, string[]> = {
  title: ['title', 'song', 'song title', 'name', 'track', 'titolo', 'brano', 'título', 'titulo', 'canción', 'cancion', 'titre', 'chanson', 'titel', 'lied', 'música', 'musica'],
  artist: ['artist', 'band', 'original artist', 'performer', 'artista', 'interprete', 'intérprete', 'artiste', 'interprète', 'interpret', 'künstler'],
  key: ['key', 'tonality', 'tonalità', 'tonalita', 'tono', 'tonalidad', 'tonalité', 'tonart', 'tom', 'tonalidade'],
  bpm: ['bpm', 'tempo'],
  duration: ['duration', 'length', 'time', 'durata', 'duración', 'duracion', 'durée', 'duree', 'dauer', 'länge', 'duração', 'duracao'],
  genre: ['genre', 'style', 'genere', 'género', 'genero', 'genre musical', 'stil', 'gênero'],
};

/** What may stand before the quote that opens a cell: spaces, or the line's number. */
const BEFORE_QUOTE = /^\s*(?:\d{1,4}[.)]\s*|[•*\-]\s+)?$/;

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
    } else if (ch === '"' && (delim === ',' || BEFORE_QUOTE.test(cur))) {
      // In columns a quote inside a cell is the cell's own (The 12" Mix).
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

const isAlias = (field: Field, value?: string) =>
  !!value && HEADER_ALIASES[field].includes(value.trim().toLowerCase());

const isAnyAlias = (value?: string) =>
  !!value && (Object.keys(HEADER_ALIASES) as Field[]).some((f) => isAlias(f, value));

/** True when one of the cells names the title column. */
const looksLikeHeader = (cells: string[]): boolean =>
  cells.some((c) => isAlias('title', c));

/**
 * The separator of a list in columns: a header row's, else tabs or semicolons
 * on half the lines or more. Commas without a header are the line's own
 * business (parseFreeLine): titles have them.
 */
const detectDelimiter = (lines: string[]): string | null => {
  // A header row ("Title,Artist") fixes the delimiter even when some rows
  // have fewer cells (e.g. a song with no artist).
  for (const d of ['\t', ';', ',']) {
    const head = splitLine(lines[0], d);
    if (head.length > 1 && looksLikeHeader(head)) return d;
  }
  for (const d of ['\t', ';']) {
    // "(Am; 120)" after a title is not a column.
    const rows = lines.map((l) => splitLine(bracketHints(l).line, d));
    // "Wait;" alone is a title: some line needs two cells with something in them.
    if (rows.filter((c) => c.length > 1).length * 2 >= lines.length && rows.some((c) => c.filter(Boolean).length > 1)) return d;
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
  // "110", "110 BPM", "109,6" (a European spreadsheet's decimal).
  const n = Math.round(parseFloat((raw || '').replace(',', '.').replace(/[^\d.]/g, '')));
  return Number.isFinite(n) && n >= 30 && n <= 300 ? n : undefined;
};

const clean = (v?: string) => {
  const t = (v || '').replace(/\s+/g, ' ').trim();
  return t || undefined;
};

/** List marks in front of a title: "1. ", "02) ", "• ", "- ", "* ", "► ". */
const BULLET = /^\s*(?:[•·▪▫◦●○■□►▶➤→✓✔☐☑]\s*|[*+>\-–—]\s+)/;
const stripNumber = (line: string) => unchatLine(line.replace(BULLET, '').replace(/^\s*\d{1,4}[.)\-:]\s+/, '').replace(BULLET, '').trim()).line.trim();

/** Two spaces say "a column"; a run of thousands says no more, and is slow to search. */
const shortGaps = (text: string) => text.replace(/[^\S\t\n\r\u2028\u2029]{3,}/g, '  ');

/** "Bis: …", "3. Encore: …": the set's word in front of a song is not part of its title. */
const unencored = (line: string) => line.replace(/^(\s*(?:\d{1,3}[.)]\s*)?)(?:encores?|bis|bises|zugaben?|rappels?|propinas?)(?:\s*\d)?\s*:\s*(?=\S)/i, '$1');

/** A list number written another way: "1 - ", "02 – ", "#1 ", "(7) ". */
const OTHER_NUMBER = /^[^\S\t]*(?:(\d{1,3})[^\S\t]*[-–—.):]|#(\d{1,3})[^\S\t]*[-–—.):]?|[([](\d{1,3})[)\]])[^\S\t]+(?=\S)/;
/** A keycap digit is nothing but a list's number. */
const KEYCAPS = /^([^\S\t]*)((?:[0-9]\uFE0F?\u20E3)+|\u{1F51F})[^\S\t]*/u;

/**
 * Those become "1. Title" when the lines around count up, or the list is
 * numbered anyway: alone, "99 - Toto" and "#1 Crush" are songs.
 */
function otherNumbers(lines: string[]): string[] {
  const out = lines.map((l) => l.replace(KEYCAPS, (_, space: string, keys: string) => `${space}${keys === '\u{1F51F}' ? 10 : keys.replace(/\D/g, '')}. `));
  const found = out.flatMap((l, at) => {
    const text = unchatLine(l).line;
    // "1. Block" between songs 4 and 5 is a set's name, not part of the count.
    const m = sectionKind(l) ? null : text.match(OTHER_NUMBER);
    return m ? [{ at, text, mark: m[0], n: Number(m[1] ?? m[2] ?? m[3]), bare: m[1] === undefined }] : [];
  });
  found.forEach((x, i) => {
    const counts = found[i - 1]?.n === x.n - 1 || found[i + 1]?.n === x.n + 1;
    if (counts || (x.bare && found.length > 2)) out[x.at] = `${x.n}. ${x.text.slice(x.mark.length)}`;
  });
  return out;
}

/** A line with a list's mark: "1. ", "• ", "- ". */
const MARKED = (line: string) => BULLET.test(line) || /^\s*\d{1,4}[.)\-:]\s/.test(line);

/** A line that is only a number ("12", "12.", "#12"). */
const LONE_NUMBER = /^#?\s*\d{1,3}\s*[.:)\-]?$/;

/**
 * A line that can't be a song title: too short, or, in a list
 * that numbers its songs on lines of their own (`numbered`), a lone number.
 * Elsewhere "22" and "17" are songs.
 */
const isJunkTitle = (title: string, numbered = false) => {
  const alnum = title.replace(/[^\p{L}\p{N}]/gu, '');
  if (alnum.length < 2) return !onlyPictures(title);
  return numbered && LONE_NUMBER.test(title.trim());
};

/** `"Hello, Goodbye"` → `Hello, Goodbye` (only when the whole text is quoted). */
const unquote = (text: string) =>
  text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1).replace(/""/g, '"').trim() : text;

const DASH_SPLIT = /\s+[-–—]\s+/;

// ── What a line says besides the title ──

type Hints = Pick<ParsedSong, 'key' | 'bpm' | 'duration'>;

const TIME = /^\d{1,2}:\d{2}(?::\d{2})?$/;
/** Whether the list being read is German about its keys (set by analyzeSongList, which is synchronous). */
let german = false;
/** The same, for "(Si)": whether the list writes its keys with Do, Re, Mi. */
let latinNotes = false;

/** "tom: G", "key of D", "Tonart d-Moll": the key, said with its word. */
const SAID_CELL = /^(?:key(?:\s+of|\s*[:=])|(?:tom|tono|ton)\s*[:=]|(?:tonalità|tonalita|tonalidad|tonalité|tonalidade|tonart)(?![\p{L}])\s*[:=]?)\s*(\S.{0,20})$/iu;

/** One cell that is a key, a tempo or a time; null: it is something else. */
function hint(cell: string): Hints | null {
  const said = cell.trim().match(SAID_CELL);
  const saidKey = said && readKey(said[1], { german, latin: true });
  if (saidKey) return { key: saidKey };
  const c = cell.trim().replace(/^(?:key|bpm|tempo)\s*[:=]\s*/i, '').replace(/^(?:bpm|tempo)\s+(?=\d)/i, '');
  const key = readKey(c, { german, latin: false });
  if (key) return { key };
  if (TIME.test(c)) return { duration: parseDuration(c) };
  const bpm = c.match(/^(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:bpm)?$/i);
  const n = bpm ? Math.round(Number(bpm[1].replace(',', '.'))) : 0;
  return n >= 40 && n <= 250 ? { bpm: n } : null;
}

/** "(Am)", "[A]", "(Am, 120)", "(3:45)" at the end of a line: taken off only when all of it says that. */
function bracketHints(line: string): { line: string; hints: Hints } {
  let out = line;
  let hints: Hints = {};
  for (;;) {
    const m = out.match(/^(.*?\S)\s*(?:\(([^()]*)\)|\[([^[\]]*)\])$/);
    if (!m) break;
    // "(key: Bb)", "(in Sib)", "(Tonart: d-Moll)", "(C major, bpm: 90)".
    const said = (m[2] ?? m[3]).replace(/(\d)\s*bpm\b/gi, '$1bpm').replace(/\b(?:bpm|tempo)\s*[:=]?\s*(\d{2,3}(?:[.,]\d{1,2})?)(?:bpm)?/gi, '$1bpm');
    // "[110]", and "(110)" beside the key or the length, is a tempo; "Route (66)" is a title.
    const number = /^\s*\d{2,3}\s*$/.test(said) ? Number(said) : 0;
    const alone = number >= 60 && number <= 220 && (m[3] !== undefined || /[\])]$/.test(m[1]));
    const parts: string[] = [];
    const each = said.split(/[,;·|/]/).map((p) => p.trim()).filter(Boolean).flatMap((p) => {
      const named = p.replace(new RegExp(`^(?:${KEY_WORD})(?![\\p{L}])\\s*:?\\s*`, 'iu'), '');
      // "Dimmelo (Si)": a word of the title unless a key word or the list says otherwise.
      const key = named === p && isBareNote(p) && !latinNotes ? null : readKey(named, { german, latin: true });
      const words = key ? [p] : p.split(/\s+/);
      parts.push(...words);
      return key ? [{ key } as Hints] : words.map(hint);
    });
    // A bare number in brackets is no tempo ("Route (66)").
    if (!each.length || each.some((h) => !h) || (parts.length === 1 && /^\d+$/.test(parts[0]) && !alone)) break;
    hints = Object.assign({}, ...(each as Hints[]), hints);
    out = m[1];
  }
  return { line: out, hints };
}

const ONE_KEY = '([A-G][#b♯♭]?(?:m|min|maj| minor| major)?|[A-Ha-h](?:is|es|s)?-(?:[Dd]ur|[Mm]oll)|Hm?)';
/** "… key of Dm", "…, tonalità Re minore", "…, Tonart: d-Moll" at the end. */
const SAID_KEY = /^(.*?[^\s,;|–—-])[\s,;|–—-]+(?:key\s*(?::|of\s)|(?:tom|tono|ton)\s*:|(?:tonalità|tonalita|tonalidad|tonalité|tonalidade|tonart)(?![\p{L}])\s*:?)\s*(\S.{0,20})$/iu;
/** A key set apart by two spaces or a tab, after the title or the artist (not after a dash: that is the artist). */
const APART_KEY = new RegExp(`^(.*[^\\s,;|–—-])(?:[^\\S\\n]{2,}|\\t)\\s*${ONE_KEY}$`);

/** The keys written after a line without brackets. `column`: the list has others so, one plain letter is a key. */
function looseHints(line: string, column: boolean): { line: string; hints: Hints } {
  const said = line.match(SAID_KEY);
  const key = said && readKey(said[2], { german, latin: true });
  // "The Key of A" is a title.
  if (key && !/\b(?:the|a|my|your)$/i.test(said![1])) return { line: said![1], hints: { key } };
  const apart = line.match(APART_KEY);
  const set = apart && hint(apart[2]);
  // "Plan  B" may be two spaces typed by mistake.
  if (set && (apart![2].length > 1 || column || DASH_SPLIT.test(apart![1]) || /[|,]/.test(apart![1]))) return { line: apart![1], hints: set };
  return { line, hints: {} };
}

/** "…, 96 bpm", "… - bpm 96": a tempo said as one is never part of a name. */
const END_BPM = /^(.*?[^\s,;|–—-])(?:\s*[,;|]|\s+[-–—]|\s)\s*(?:bpm\s*:?\s*(\d{2,3})|(\d{2,3}(?:[.,]\d{1,2})?)\s*bpm)$/i;
/** A length after a bracket or a tempo: "(Dm) 3:40", "96 bpm 3:40". */
const END_TIME = /^(.*(?:[)\]]|\dbpm|\d bpm))\s*[,;|–—-]?\s*(\d{1,2}:\d{2})$/;

/** Takes tempos and lengths off the end, so what stands before them is read. */
function endNumbers(line: string): { line: string; hints: Hints } {
  let out = line;
  const hints: Hints = {};
  for (;;) {
    // Looked at only when the end can be one: a very long line is not searched for nothing.
    const bpm = /bpm/i.test(out.slice(-14)) ? out.match(END_BPM) : null;
    let time = !bpm && /\d:\d\d$/.test(out) ? out.match(END_TIME) : null;
    // …or after a key said with its word ("- tom: G 4:12").
    if (!bpm && !time) {
      const after = out.match(/^(.*\S)\s+(\d{1,2}:\d{2})$/);
      if (after && SAID_KEY.test(after[1])) time = after;
    }
    if (bpm) hints.bpm ??= parseBpm(bpm[2] ?? bpm[3]);
    else if (time) hints.duration ??= parseDuration(time[2]);
    else return { line: out, hints };
    out = (bpm ?? time)![1].replace(/\s+[-–—]$|\s*[,;|]$/, '');
  }
}

/** Everything after the title that says key, tempo or time: brackets first, then what stands loose. */
function endHints(line: string, column: boolean): { line: string; hints: Hints } {
  const numbers = endNumbers(line);
  const outer = bracketHints(numbers.line);
  outer.hints = { ...outer.hints, ...numbers.hints };
  // "(Dm) 3:40" may now end with its bracket's neighbor: read once more.
  const again = endNumbers(outer.line);
  const rest = bracketHints(again.line);
  outer.line = rest.line;
  outer.hints = { ...rest.hints, ...again.hints, ...outer.hints };
  const loose = looseHints(outer.line, column);
  const inner = bracketHints(loose.line);
  return { line: inner.line, hints: { ...inner.hints, ...loose.hints, ...outer.hints } };
}

/** Stars, underscores or tildes a chat puts around a title or an artist. */
const unmark = (text: string) => {
  let out = text.trim();
  for (let m = out.match(/^([*_~]{1,2})(?![\s*_~])(.*[^\s*_~])\1$/); m; m = out.match(/^([*_~]{1,2})(?![\s*_~])(.*[^\s*_~])\1$/)) out = m[2];
  return out;
};
const named = (text: string) => unmark(unquote(text.trim()));

/** Cells after the title: keys, tempos and times apart from the names. */
function sortCells(cells: string[]): { names: string[]; hints: Hints } {
  const names: string[] = [];
  let hints: Hints = {};
  for (const c of cells.filter(Boolean)) {
    const h = hint(c);
    if (h) hints = { ...hints, ...h };
    else names.push(c);
  }
  return { names, hints };
}

/** "Title, Artist, Am, 120": the hints at the end of a line with commas, only when they can be nothing else. */
function commaHints(cells: string[]): { cells: string[]; hints: Hints } {
  let at = cells.length;
  while (at > 1 && hint(cells[at - 1])) at--;
  const tail = cells.slice(at);
  // One letter or one number alone after a comma may be the title's own ("Plan, B").
  const sure = tail.length > 1 || tail.some((c) => TIME.test(c) || /bpm/i.test(c) || (!!hint(c)?.key && c.length > 1));
  return sure ? { cells: cells.slice(0, at), hints: sortCells(tail).hints } : { cells, hints: {} };
}

/** Which column is what, in columns with no header row (-1: none). */
function columnRoles(rows: string[][]): { numbers: number; title: number; artist: number } {
  const width = Math.max(...rows.map((r) => r.length));
  const values = (i: number) => rows.map((r) => r[i] ?? '').filter(Boolean);
  // A first column counting 1, 2, 3… is the list's numbering.
  const numbers = rows.length > 1 && rows.every((r, n) => (r[0] ?? '').replace(/[.)]$/, '') === String(n + 1)) ? 0 : -1;
  const used = [...Array(width).keys()].filter((i) => i !== numbers && values(i).length > 0);
  const names = used.filter((i) => !values(i).every((v) => hint(v)));
  // Keys or tempos in front are skipped only when a title and an artist follow ("99;Toto" is a title).
  const title = names.length >= 2 ? names[0] : (used[0] ?? 0);
  // The artist is the next column that doesn't hold keys and tempos; left empty, it stays nobody's.
  let artist = -1;
  for (let i = title + 1; i < width && artist < 0; i++) if (!values(i).length || !values(i).every((v) => hint(v))) artist = i;
  return { numbers, title, artist };
}

/** What the list itself says about its shape. */
interface Shape {
  comma: boolean;
  by: boolean;
  times: boolean;
  /** Keys set apart at the end of more than one line. */
  keyColumn: boolean;
  /** Artists of the library and of the list's clear lines, lower case. */
  artists: Set<string>;
}

const BY = /^(.*\S)\s+by\s+(\S.*)$/i;
const CLOCK = /(?:^|\s)(?:at|till?|until|alle|a las|à|às|um|ab|vor|nach)$/i;

/** One line → a song. When it isn't certain where the artist starts, the whole line is the title. */
const parseFreeLine = (line: string, shape: Shape): ParsedSong | null => {
  const bracket = endHints(stripNumber(line), shape.keyColumn);
  let text = bracket.line;
  let hints = bracket.hints;
  if (!text) return null;
  // Two spaces typed inside a name are one.
  const song = (title: string, artist?: string): ParsedSong => ({ title: named(title).replace(/\s+/g, ' '), ...(artist && clean(named(artist)) ? { artist: clean(named(artist)) } : {}), ...hints });
  const separated = DASH_SPLIT.test(text) || text.includes('|') || text.includes(',');
  const time = text.match(/^(.*\S)\s+(\d{1,2}:\d{2})$/);
  // Minutes under ten are a song's length, unless the words say it is the clock ("Meet Me at 4:00").
  if (time && time[1].length > 1 && (separated || shape.times || (/^[1-9]:/.test(time[2]) && !CLOCK.test(time[1])))) {
    text = time[1].replace(/\s*[,|–—-]$/, '');
    // "… - tom: G 4:12": with the length gone, the key is at the end.
    const before = endHints(text, shape.keyColumn);
    text = before.line;
    hints = { ...before.hints, duration: parseDuration(time[2]), ...hints };
  }
  if (text.includes('|')) {
    const [title, ...rest] = text.split('|').map((c) => c.trim()).filter(Boolean);
    if (!title) return null;
    const sorted = sortCells(rest);
    hints = { ...sorted.hints, ...hints };
    return song(title, sorted.names.join(', '));
  }
  const dash = text.split(DASH_SPLIT);
  if (dash.length >= 2) {
    const rest = dash.slice(1);
    // "Title - Artist - Am": what is only a key, a tempo or a time is no name ("Song - A" stays).
    while (rest.length && (rest.length > 1 ? hint(rest[rest.length - 1]) : hint(rest[0]) && rest[0].trim().length > 1)) hints = { ...hint(rest.pop()!)!, ...hints };
    return song(dash[0], rest.join(' - '));
  }
  if (text.includes(',') && !text.startsWith('"')) {
    const all = splitLine(text, ',');
    const tail = commaHints(all);
    const [title, ...rest] = tail.cells;
    const artist = rest.filter(Boolean).join(', ');
    // The key or the tempo at the end says the line is cells: then one name after the title is its artist.
    const sure = title && (shape.comma || shape.artists.has(artist.toLowerCase()) || (Object.keys(tail.hints).length > 0 && rest.length <= 1));
    if (sure) {
      hints = { ...tail.hints, ...hints };
      return song(title, artist);
    }
  }
  const by = text.match(BY);
  if (by && (shape.by || shape.artists.has(named(by[2]).toLowerCase()))) return song(by[1], by[2]);
  if (text.startsWith('"') && text.includes(',')) {
    const cells = splitLine(text, ',');
    if (shape.comma && cells.length >= 2) return song(cells[0], cells.slice(1).filter(Boolean).join(', '));
  }
  return song(text);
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
  const said = unchat(shortGaps(input.replace(/^\uFEFF/, '')));
  // A tab at either end is an empty column, not space.
  const raw: string[] = [];
  /** The line has a blank one before it. */
  const gap: boolean[] = [];
  let blank = false;
  for (const l of otherNumbers(said.text.split(/\r\n|\r|\n/)).map(undecorated).map(unencored).map(usualNumbers).map((x) => x.replace(/^[^\S\t]+|[^\S\t]+$/g, ''))) {
    if (!l.trim()) blank = raw.length > 0;
    else {
      raw.push(l);
      gap.push(blank);
      blank = false;
    }
  }
  german = isGermanAboutKeys(said.text);
  latinNotes = writesLatinKeys(raw);
  let lines = raw.map((l) => l.trim());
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
  // "Friday set, please learn:" with songs after it introduces them.
  const introduces = (line: string) => /[^\s]\s*:[*_~\s]*$/.test(line) && line !== lines[lines.length - 1];
  const kinds = raw.map((l) => sectionKind(l));
  /** A line that names a set, not a song: a break's word only where it is clearly a heading. */
  const heading = (at: number) =>
    kinds[at] === 'set' || (kinds[at] === 'break' && (kinds.includes('set') || isDecorated(raw[at]) || (gap[at] && (at === raw.length - 1 || gap[at + 1]))));
  /** The line each song of the preview came from. */
  const from: number[] = [];
  const push = (song: ParsedSong | null, line: string, at: number) => {
    if (!song) return;
    if (introduces(line) || heading(at)) {
      result.skipped.push(line);
      return;
    }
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
    from.push(at);
  };

  /** Lines at the top or the foot that don't look like the others are left unticked, never dropped. */
  const doubt = () => {
    const full = out.map((s) => !!(s.artist || s.key || s.bpm || s.duration));
    // Most lines say more than a title: one that doesn't is a message's own. Counted from the first
    // such line to the last: a long sign-off doesn't change what the list is.
    const core = full.slice(full.indexOf(true), full.lastIndexOf(true) + 1);
    const detailed = core.filter(Boolean).length >= 2 && core.filter(Boolean).length * 2 > core.length;
    // In a numbered or bulleted list, a line with its mark is one of the list's.
    const marks = from.map((at) => MARKED(raw[at]));
    const numbering = marks.filter((m, n) => m && full[n]).length * 2 > full.filter(Boolean).length;
    const blocks: number[] = [];
    raw.forEach((_, i) => blocks.push(i === 0 ? 0 : blocks[i - 1] + (gap[i] ? 1 : 0)));
    const lastBlock = blocks[blocks.length - 1] ?? 0;
    /** A greeting's block, set apart: "Thanks" and the name under it. */
    const apart = (at: number) => {
      const block = blocks[at];
      const its = raw.map((l, i) => ({ l, i })).filter(({ i }) => blocks[i] === block);
      return lastBlock > 0 && (block === 0 || block === lastBlock) && its.length <= 3 && !its.some(({ i }) => heading(i)) && its.some(({ l }) => SET_APART_GREETING.test(stripNumber(l)));
    };
    // In a chat whose titles start with a capital, "ok final order" and "love it" are someone talking.
    const small = (t: string) => /^\p{Ll}[^\s]*\s+\S/u.test(t);
    const capitals = !!said.found && out.filter((s) => /^\p{Lu}/u.test(s.title)).length * 2 > out.length;
    const odd = (n: number) => {
      const at = from[n];
      const s = out[n];
      if (capitals && !full[n] && small(s.title)) return true;
      if (!s.artist && !s.key && GREETING.test(stripNumber(raw[at])) && (n < 2 || n >= out.length - 2)) return true;
      // Under a set's name it is a song.
      if (full[n] || (at > 0 && heading(at - 1)) || (numbering && marks[n])) return false;
      return detailed || apart(at);
    };
    const marked = new Set<number>();
    for (let n = 0; n < out.length && odd(n); n++) marked.add(n);
    for (let n = out.length - 1; n >= 0 && odd(n); n--) marked.add(n);
    if (marked.size < out.length) marked.forEach((n) => (out[n] = { ...out[n], doubt: true }));
  };

  // Columns: a header row, tabs or semicolons. Otherwise read line by line.
  const delim = detectDelimiter(raw);
  if (delim) lines = raw;
  if (lines.some((l) => /(^|[\s|,–—-])([*_~])(?![\s*_~])[^*_~]*[^\s*_~]\2(?=$|[\s|,(\[])/.test(stripNumber(l)))) result.chat = true;
  if (delim) {
    const header = splitLine(lines[0], delim).map((h) => h.toLowerCase());
    const col: Partial<Record<Field, number>> = {};
    (Object.keys(HEADER_ALIASES) as Field[]).forEach((field) => {
      const idx = header.findIndex((h) => HEADER_ALIASES[field].includes(h));
      if (idx >= 0) col[field] = idx;
    });
    const hasHeader = col.title !== undefined;
    const rows = hasHeader ? lines.slice(1) : lines;
    const roles = hasHeader ? null : columnRoles(rows.map((l) => splitLine(l, delim)));
    // Keys written Do, Re, Mi in a column of their own: one that can't be a word says what the column is.
    const latinColumns = new Set<number>();
    if (roles) {
      const table = rows.map((l) => splitLine(l, delim));
      for (let i = roles.title + 1; i < Math.max(...table.map((r) => r.length)); i++) {
        const values = table.map((r) => r[i] ?? '').filter((v) => v && !hint(v));
        if (i !== roles.artist && values.length && values.every((v) => readKey(v, { german, latin: true })) && values.some((v) => !isBareNote(v))) latinColumns.add(i);
      }
    }
    for (const [n, line] of rows.entries()) {
      if (out.length >= SONG_LIST_MAX_ROWS) break;
      const at = lines.length - rows.length + n;
      const cells = splitLine(line, delim);
      if (hasHeader) {
        const field = (f: Field) => (col[f] !== undefined ? cells[col[f]!] : undefined);
        push(
          {
            title: unmark(stripNumber(field('title') || '')),
            artist: clean(field('artist')),
            key: readKey(field('key') ?? '', { german, latin: true }) ?? clean(field('key')),
            bpm: parseBpm(field('bpm')),
            duration: parseDuration(field('duration')),
            genre: clean(field('genre')),
          },
          line,
          at,
        );
      } else {
        // No header: title and artist by their columns, key, tempo and time from any other.
        const { numbers, title, artist } = roles!;
        const name = cells[artist] ?? '';
        const sorted = sortCells(cells.filter((c, i) => i !== title && i !== numbers && (!latinColumns.has(i) || !!hint(c)) && (i !== artist || !!hint(c))));
        for (const i of latinColumns) if (cells[i] && !hint(cells[i])) sorted.hints.key = readKey(cells[i], { german, latin: true })!;
        const own = stripNumber(cells[title] || '');
        // No column for the artist: the title's cell may say it itself ("Title - Artist<tab>Dm").
        const read = artist < 0 ? parseFreeLine(own, { comma: false, by: false, times: false, keyColumn: false, artists: new Set() }) : null;
        push(read ? { ...read, ...sorted.hints } : { title: unmark(own), artist: hint(name) ? undefined : clean(named(name)), ...sorted.hints }, line, at);
      }
    }
    doubt();
    return result;
  }

  const body = isFreeHeader(lines[0]) ? lines.slice(1) : lines;
  // The shape most lines share is the list's rule: commas, "by", times at the end.
  const skip = lines.length - body.length;
  const songLines = body.filter((_, n) => !heading(skip + n));
  const keyColumn = songLines.filter((l) => APART_KEY.test(bracketHints(stripNumber(l)).line)).length > 1;
  const bare = songLines.map((l) => endHints(stripNumber(l), keyColumn).line);
  const most = (n: number) => n > 0 && n * 2 > songLines.length;
  const plain = bare.filter((l) => !DASH_SPLIT.test(l) && !l.includes('|'));
  const commas = plain.filter((l) => commaHints(splitLine(l, ',')).cells.length >= 2);
  const shape: Shape = {
    keyColumn,
    comma: most(commas.length),
    by: most(plain.filter((l) => BY.test(l)).length) && plain.filter((l) => BY.test(l)).length > 1,
    times: most(bare.filter((l) => /\S\s+\d{1,2}:\d{2}$/.test(l)).length),
    artists: new Set(existing.map((s) => (s.artist || '').trim().toLowerCase()).filter(Boolean)),
  };
  // Artists named where there is no doubt help with the lines where there is.
  for (const l of body) {
    const clear = parseFreeLine(l, { ...shape, by: false, artists: new Set() });
    if (clear?.artist) shape.artists.add(clear.artist.toLowerCase());
  }
  for (const [n, line] of body.entries()) {
    if (out.length >= SONG_LIST_MAX_ROWS) break;
    const song = parseFreeLine(line, shape);
    if (song) push(song, line, skip + n);
    else result.skipped.push(line);
  }
  doubt();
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

/** The file isn't text: nothing to read a song list from. */
export class NotTextError extends Error {}

/** A list file's text, whatever its encoding (UTF-8, UTF-16, Windows-1252) or RTF. */
export const decodeSongListBytes = (buf: ArrayBuffer): string => {
  const b = new Uint8Array(buf);
  let text: string;
  if (b[0] === 0xff && b[1] === 0xfe) text = new TextDecoder('utf-16le').decode(b.subarray(2));
  else if (b[0] === 0xfe && b[1] === 0xff) text = new TextDecoder('utf-16be').decode(b.subarray(2));
  else {
    // No BOM: UTF-16 still shows as NULs on every other byte. Zeros padding the end say nothing about that.
    let end = b.length;
    while (end && !b[end - 1]) end--;
    const head = b.subarray(0, Math.min(end, 400));
    let oddNul = 0;
    let evenNul = 0;
    head.forEach((x, i) => {
      if (x === 0) (i % 2 ? oddNul++ : evenNul++);
    });
    if (oddNul > head.length / 4) text = new TextDecoder('utf-16le').decode(b);
    else if (evenNul > head.length / 4) text = new TextDecoder('utf-16be').decode(b);
    // Not UTF-8 (an old Windows file, also with only one or two accents): its own code page.
    else text = decodeText(b);
  }
  text = text.replace(/^\uFEFF/, '');
  if (looksBinary(text)) throw new NotTextError();
  text = text.replace(/\u0000/g, '');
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
