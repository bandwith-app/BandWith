/**
 * Lyrics (and chords) the musician brings in for the band's private use:
 * pasted text, ChordPro files (.cho / .chordpro / .pro / .crd), plain text
 * (.txt), words with a time on each line (.lrc, see lrc.ts) and MusicXML scores with lyrics (see musicxml.ts).
 *
 * Everything becomes the text stored in `songs.lyrics` (src/lib/lyrics.ts):
 * `# Section` headers, blank lines between stanzas and ChordPro-style inline
 * chords (`[Am]words`). Nothing is ever looked up on a site or an API.
 */
import { MAX_BPM, MIN_BPM } from './tempo';
import { keyLabel, type SongChart } from './ireal';
import { isChordToken, sungVowels, ROW_MARK } from './lyrics';
import { readChordNotation } from './chordNotation';
import { unchat } from './chatMarks';
import { cleanPastedLyrics, nameSections, notEndless } from './lyricsClean';
import { parseSectionName } from './songFormat';
import { parseMusicXmlSong } from './musicxml';
import { decodeText, looksBinary, looksLikeLrc, parseLrc, type LineTimes } from './lrc';

export interface ImportedSong {
  /** Lyrics in the app's format, or undefined when the source has none. */
  lyrics?: string;
  /** Bar-by-bar chord chart (MusicXML only). */
  chart?: SongChart;
  title?: string;
  artist?: string;
  key?: string;
  bpm?: number;
  /** Lines the page left around pasted lyrics, not brought in (lyricsClean.ts): the preview says them. */
  leftOut?: string[];
  /** A chat's dates, names and marks were taken off (chatMarks.ts): the preview says it. */
  chat?: true;
  /** When each line starts (.lrc): the lines Live lights, without anyone tapping them. */
  times?: LineTimes;
  /** Chords written another way, read into the app's (chordNotation.ts): the preview says how, and can undo it. */
  chordsRead?: { from: string; to: string }[];
  /** …and the lyrics without that reading (otherChordReading swaps them). */
  asWritten?: string;
  keptAsWritten?: boolean;
  /** Lines that look like chords and stayed words: the preview says so. */
  chordsUnread?: string[];
  /** A .lrc whose times can't be matched with its lines: only the words come in. */
  timesLost?: true;
}

export type SongFileError = 'unsupported' | 'empty' | 'not-musicxml' | 'no-chords' | 'too-large';

// No length limit here: an import is never cut. The song form says when the
// lyrics are over the limit a song keeps (MAX_LYRICS_LENGTH, songPayload.ts)
// and keeps the whole text while they are shortened (audit 09 #7).

/** Section names used when a format names none ("Verse", "Chorus"…), in the user's language. */
export interface SectionNames {
  verse: string;
  chorus: string;
  bridge: string;
}

const clean = (s: string) => s.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');

/** Tidy the result: no runs of blank lines. */
const finish = (lines: string[]) =>
  lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// ── Chords over lyrics (plain text, as pasted from songbooks) ──

const words = (line: string) => line.trim().split(/\s+/).filter(Boolean);

/** "x 2", "(2 x)" closed up, the columns after it kept. */
const closeRepeats = (line: string) =>
  line.replace(/(^|[\s|(])([x×]) (\d{1,2})(\))?(?=$|[\s|])|(^|[\s|(])(\d{1,2}) ([x×])(\))?(?=$|[\s|])/gi, (_all, a, x, n, c, b, m, y, d) =>
    x ? `${a}${x}${n}${c ?? ''} ` : `${b}${m}${y}${d ?? ''} `,
  );

/** A chord line's pieces with their columns; a single bar line only separates. */
const pieces = (line: string) => [...closeRepeats(line).matchAll(/\|+:|:\|+|\|{2,}|\||(?:(?!:\|)[^\s|])+/g)].map((m) => ({ text: m[0], col: m.index! })).filter((p) => !/^\|+$/.test(p.text));

/** "Am   G/B  C" or "| Am | G |": a line of chords only. */
const isChordLine = (line: string) => {
  // Repeats and bar marks ("x2", "%", "|:") go with their chords.
  const chords = pieces(line).map((p) => p.text).filter((x) => !ROW_MARK.test(x));
  // "Do", "Go Go Go", "Dom": sung, though each also reads as a chord nobody writes that way.
  return chords.length > 0 && !sungVowels(chords) && !chords.every((x) => /^(?:Do|Go|Bo|Dom)$/.test(x)) && chords.every((x) => isChordToken(x));
};

/**
 * "♪ [Am] | [G]": a line of chords with no words under it (a lone "[Am]" would
 * read as a section). Bar lines stay: the reader draws them as thin bars
 * (chordRow, lyrics.ts); "||" is one bar, spaces only align and collapse.
 */
const chordOnlyLine = (tokens: string[]) =>
  `♪ ${tokens
    .filter((t, i) => t !== '|' || tokens[i - 1] !== '|')
    .map((t) => (t === '|' || ROW_MARK.test(t) ? t : `[${t}]`))
    .join(' ')}`;
const chordOnly = (line: string) => chordOnlyLine(closeRepeats(line).match(/\|+:|:\|+|\||(?:(?!:\|)[^\s|])+/g) ?? []);

/** A mark worth keeping beside sung words: how many times. Bars and "%" belong to the bar grid, like "|". */
const TIMES_MARK = /\d|bis/i;

/**
 * Put the chords of `chordLine` into `lyric` at their columns: "[Am]Hello
 * [G]world". Only chords go among the words: how many times it is played stays
 * at the end of the line, and "N.C." never cuts a word.
 */
const mergeChords = (chordLine: string, lyric: string) => {
  const all = pieces(chordLine);
  const inWord = (col: number) => /\S/.test(lyric[col - 1] ?? '') && /\S/.test(lyric[col] ?? '');
  const marks = all.filter((p) => !ROW_MARK.test(p.text) && !(p.text === 'N.C.' && inWord(p.col)));
  const tail = all.filter((p) => (ROW_MARK.test(p.text) ? TIMES_MARK.test(p.text) : p.text === 'N.C.' && inWord(p.col)));
  let out = '';
  let pos = 0;
  const padded = lyric.padEnd(Math.max(0, ...marks.map((x) => x.col)), ' ');
  for (const { col, text } of marks) {
    out += padded.slice(pos, col) + `[${text}]`;
    pos = col;
  }
  out = (out + padded.slice(pos)).replace(/\s+$/, '');
  return tail.reduce((line, p) => `${line}  ${p.text === 'N.C.' ? '[N.C.]' : p.text}`, out);
};

const HEADER_WORD = /^((?:intro|verse|chorus|pre-?chorus|bridge|outro|solo|interlude|refrain|strofa|ritornello|rit|coro|estribillo|couplet|refrain|strophe|vers|ponte)\b[^\]:]{0,24})$/i;

/**
 * "[Chorus]", "Chorus:", "Verse 2", "Ritornello x2" → the section's name. On a
 * line of its own with nothing around it, only a name and its number or
 * repeat: "Solo con te" and "Bridge over the bay" are sung.
 */
function headerName(line: string): string | null {
  const s = line.trim();
  if (s.length > 40) return null;
  const marked = s.match(/^\[\s*([^\]]+?)\s*\]\s*:?$/) ?? s.match(/^([^:]+?)\s*:$/);
  const name = (marked ? marked[1] : s).match(HEADER_WORD)?.[1].trim();
  return name && (marked || parseSectionName(name).kind) ? name : null;
}

/** Plain text → the app's lyrics: chords-above-words lines become inline chords, "Chorus:" becomes a section. */
export function textToLyrics(text: string): string {
  const lines = clean(text).split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+$/, '');
    const header = headerName(line);
    if (header && !isChordLine(line)) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      out.push(`# ${header}`);
      continue;
    }
    if (line && isChordLine(line)) {
      const next = (lines[i + 1] ?? '').replace(/\s+$/, '');
      if (next.trim() && !isChordLine(next) && !headerName(next)) {
        out.push(mergeChords(line, next));
        i++;
      } else out.push(chordOnly(line));
      continue;
    }
    out.push(line);
  }
  return finish(out);
}

// ── ChordPro ──

const DIRECTIVE_RE = /^\s*\{\s*([a-z_]+)\s*(?::\s*([\s\S]*?))?\s*\}\s*$/i;

/** A ChordPro file → lyrics with inline chords, plus title, artist and key. */
export function parseChordPro(text: string, names: SectionNames): ImportedSong {
  const out: string[] = [];
  const song: ImportedSong = {};
  let verses = 0;
  let inTab = false;
  const section = (name: string) => {
    if (out.length && out[out.length - 1] !== '') out.push('');
    out.push(`# ${name}`);
  };
  for (const raw of clean(text).split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const d = line.match(DIRECTIVE_RE);
    if (d) {
      const name = d[1].toLowerCase();
      const arg = (d[2] || '').trim();
      switch (name) {
        case 'title':
        case 't':
          song.title = song.title || arg || undefined;
          break;
        case 'artist':
        case 'subtitle':
        case 'st':
        case 'composer':
          song.artist = song.artist || arg || undefined;
          break;
        case 'key':
          song.key = song.key || arg || undefined;
          break;
        case 'tempo': {
          const n = parseInt(arg, 10);
          if (n > 0) song.bpm = song.bpm || n;
          break;
        }
        case 'start_of_chorus':
        case 'soc':
          section(arg || names.chorus);
          break;
        case 'start_of_verse':
        case 'sov':
          verses++;
          section(arg || `${names.verse} ${verses}`);
          break;
        case 'start_of_bridge':
        case 'sob':
          section(arg || names.bridge);
          break;
        case 'start_of_tab':
        case 'sot':
          inTab = true;
          break;
        case 'end_of_tab':
        case 'eot':
          inTab = false;
          break;
        case 'chorus':
          // "Repeat the chorus".
          section(arg || names.chorus);
          out.push(`*(${names.chorus})*`);
          break;
        case 'comment':
        case 'c':
        case 'comment_italic':
        case 'ci':
        case 'highlight':
          if (arg) out.push(`*${arg}*`);
          break;
        case 'end_of_chorus':
        case 'eoc':
        case 'end_of_verse':
        case 'eov':
        case 'end_of_bridge':
        case 'eob':
          if (out.length && out[out.length - 1] !== '') out.push('');
          break;
        // Other directives (capo, columns, fonts, images…) are layout only.
      }
      continue;
    }
    if (inTab) continue;
    // ChordPro comment lines; a "#" line would otherwise read as a section.
    if (/^\s*#/.test(line)) continue;
    const trimmed = line.trim();
    // A line of chords only, e.g. an intro: "[Am] [G]", with its bar lines: "[Am] | [G] |".
    if (trimmed && /^(?:(?:\[[^\]]+\]|\|)\s*)+$/.test(trimmed)) {
      const tokens = [...trimmed.matchAll(/\[([^\]]+)\]|\|/g)].map((x) => (x[1] === undefined ? '|' : x[1].trim()));
      const chords = tokens.filter((t) => t !== '|');
      if (chords.length && chords.every(isChordToken)) {
        out.push(chordOnlyLine(tokens));
        continue;
      }
    }
    out.push(line);
  }
  const lyrics = finish(out);
  return { ...song, ...(lyrics ? { lyrics } : {}) };
}

const looksLikeChordPro = (text: string) => /^\s*\{\s*(title|t|soc|start_of_chorus|sov|start_of_verse|artist|key)\b/im.test(text);

// ── Files ──

/** Android knows no type for .lrc (nor for some ChordPro names) and would grey them out: octet-stream is what it calls them. */
export const SONG_FILE_ACCEPT = '.lrc,application/octet-stream,.musicxml,.mxl,.xml,.cho,.chordpro,.chopro,.pro,.crd,.txt,text/plain,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml';

const ext = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

/**
 * Checked before a picked file is read into memory: scores up to 20 MB
 * (as musicxml.ts allows), ChordPro and text up to 1 MB.
 */
export function songFileTooLarge(fileName: string, size: number): boolean {
  const e = ext(fileName);
  return size > (['musicxml', 'mxl', 'xml'].includes(e) ? 20 : 1) * 1024 * 1024;
}

/** [ti:…], [ar:…]: a .lrc's own lines about the song. */
const LRC_TAGS = /^\s*\[(?:ti|ar|al|au|by|re|ve|length|offset)\s*:[^\]]*\]\s*$/gim;

/** A sheet's own lines above the words: "Title: …", "Key: G". Each only with a value of its kind. */
const SHEET_HEADER: { field: 'title' | 'artist' | 'key' | 'bpm' | null; re: RegExp }[] = [
  { field: 'title', re: /^(?:title|song)\s*:\s*(\S.{0,80})$/i },
  { field: 'artist', re: /^artist\s*:\s*(\S.{0,80})$/i },
  { field: 'key', re: /^key\s*:\s*([A-G][#b♯♭]?\s?(?:m|min|minor|maj|major)?)$/i },
  { field: 'bpm', re: /^(?:tempo|bpm)\s*:\s*(\d{2,3})(?:\s*bpm)?$/i },
  { field: null, re: /^capo\s*:\s*\d{1,2}$/i },
  { field: null, re: /^time(?: signature)?\s*:\s*\d{1,2}\/\d{1,2}$/i },
];

/** A name, not a sung phrase: it starts big (or in a script with no capitals), is short and ends with no stop. */
const likeAName = (value: string) => /^["'“‘(¿¡]?[\p{Lu}\p{Lt}\p{Lo}\p{N}]/u.test(value) && value.split(/\s+/).length <= 8 && !/[.,;:!…]$/.test(value);

/** "am" is Am, "Bb minor" is Bbm, "C major" is C. An M is major, but not on a line all in capitals ("KEY: AM"). */
const keyAsWritten = (value: string, capitals: boolean): string => {
  const [, note, sign, mode] = value.match(/^([a-g])([#b♯♭]?)\s?(\S*)$/i)!;
  return `${note.toUpperCase()}${sign === 'B' ? 'b' : sign}${(mode === 'M' && !capitals) || /^maj/i.test(mode) ? '' : mode && 'm'}`;
};

/**
 * The header at the very top, taken for what it says and left out of the words. Two lines or more, or
 * one with a blank line under it: a single line run into the words may well be sung. A title or an artist
 * only when it can't be anything else, else every line stays: words are never lost to a guess.
 */
function sheetHeader(text: string): { rest: string; says: Pick<ImportedSong, 'title' | 'artist' | 'key' | 'bpm'>; lines: string[] } {
  const all = text.split(/\r\n?|\n/);
  let from = 0;
  while (from < all.length && !all[from].trim()) from++;
  const says: Record<string, string | number> = {};
  const lines: string[] = [];
  const names: string[] = [];
  let at = from;
  for (; at < all.length; at++) {
    const line = all[at].trim();
    const found = SHEET_HEADER.find((h) => h.re.test(line));
    if (!found) break;
    const value = line.match(found.re)![1]?.trim();
    if (found.field === 'title' || found.field === 'artist') {
      names.push(value);
      says[found.field] = value;
    } else if (found.field === 'key') says.key = keyAsWritten(value, line === line.toUpperCase());
    else if (found.field === 'bpm' && Number(value) >= MIN_BPM && Number(value) <= MAX_BPM) says.bpm = Number(value);
    lines.push(line);
  }
  const apart = !all[at]?.trim();
  // "Title:" is only ever a label; "Song:" or "Artist:" by itself may be how a verse begins.
  const unsure = names.length > 0 && (!apart || !names.every(likeAName) || (lines.length === 1 && !/^title/i.test(lines[0])));
  if (!lines.length || unsure || (lines.length === 1 && !apart)) return { rest: text, says: {}, lines: [] };
  while (at < all.length && !all[at].trim()) at++;
  return { rest: all.slice(at).join('\n'), says, lines };
}

/** Plain words with chords, in any writing → the app's lyrics, what was read, and the words as they were. */
function plainText(raw: string): ImportedSong {
  const { text: whole, found: chat } = unchat(raw);
  const { rest: text, says, lines } = sheetHeader(whole);
  const found = readChordNotation(text);
  return {
    ...says,
    ...(lines.length ? { leftOut: lines } : {}),
    ...(chat ? { chat: true as const } : {}),
    lyrics: textToLyrics(found.text),
    ...(found.read.length ? { chordsRead: found.read, asWritten: textToLyrics(text) } : {}),
    ...(found.unread.length ? { chordsUnread: found.unread } : {}),
  };
}

/** The same import with the other reading of its chords: as written, or read again. */
export const otherChordReading = (song: ImportedSong): ImportedSong =>
  song.asWritten == null ? song : { ...song, lyrics: song.asWritten, asWritten: song.lyrics, keptAsWritten: !song.keptAsWritten };

/** An import as the song takes it: nothing of what only the preview says. */
export const taken = ({ leftOut: _l, timesLost: _t, chordsRead: _r, chordsUnread: _u, chat: _c, asWritten: _w, keptAsWritten: _k, ...song }: ImportedSong) => song;

/** A picked file → lyrics and/or a chord chart. Throws a SongFileError code. */
export async function readSongFile(bytes: Uint8Array, fileName: string, names: SectionNames): Promise<ImportedSong> {
  const e = ext(fileName);
  if (['musicxml', 'mxl', 'xml'].includes(e)) {
    const { chart, lyrics, title, composer } = await parseMusicXmlSong(bytes, fileName, names);
    return {
      ...(chart ? { chart, key: keyLabel(chart.key), bpm: chart.bpm } : {}),
      ...(lyrics ? { lyrics } : {}),
      ...(title ? { title } : {}),
      ...(composer ? { artist: composer } : {}),
    };
  }
  if (!['cho', 'chordpro', 'chopro', 'pro', 'crd', 'txt', 'text', 'lrc', ''].includes(e)) throw new Error('unsupported');
  if (bytes.length > 1024 * 1024) throw new Error('too-large');
  const text = decodeText(bytes).replace(/\x00+$/, '');
  if (looksBinary(text)) throw new Error('unsupported');
  if (!text.trim()) throw new Error('empty');
  if (e === 'lrc' || looksLikeLrc(text)) {
    // A .lrc with no times in it is plain words.
    const tag = (name: string) => text.match(new RegExp(`^\\s*\\[${name}\\s*:\\s*([^\\]]*?)\\s*\\]`, 'im'))?.[1] || undefined;
    const song = parseLrc(text) ?? { title: tag('ti'), artist: tag('ar'), ...pastedLyrics(text.replace(LRC_TAGS, ''), names) };
    if (!song.lyrics) throw new Error('empty');
    return song;
  }
  const song = e === 'txt' || e === 'text' ? (looksLikeChordPro(text) ? parseChordPro(text, names) : plainText(text)) : parseChordPro(text, names);
  if (!song.lyrics) throw new Error('empty');
  return song;
}

/**
 * Pasted text: ChordPro when it looks like it, otherwise plain lyrics: what the
 * page left around them goes, chords above words become inline, and stanzas
 * with no names become verses and choruses. `song`: its title and artist, to
 * know the page's own title above the words.
 */
export function pastedLyrics(raw: string, names: SectionNames, song?: { title?: string | null; artist?: string | null }): ImportedSong {
  const text = notEndless(raw);
  if (looksLikeChordPro(text)) return parseChordPro(text, names);
  // Words copied with their times.
  const timed = parseLrc(text);
  if (timed) return timed;
  // The chat's additions go first: the page's leftovers and the chords are under them.
  const said = unchat(text);
  const cleaned = cleanPastedLyrics(said.text, song);
  const read: ImportedSong = { ...plainText(cleaned.text), ...(said.found ? { chat: true as const } : {}) };
  const lyrics = nameSections(read.lyrics ?? '');
  const leftOut = [...cleaned.removed, ...(read.leftOut ?? [])];
  return lyrics ? { ...read, lyrics, ...(read.asWritten != null ? { asWritten: nameSections(read.asWritten) } : {}), ...(leftOut.length ? { leftOut } : {}) } : {};
}
