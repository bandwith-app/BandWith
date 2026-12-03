/**
 * A chord row as Live plays it (docs/plans/live-ready-songs.md §3): the
 * section's progression, one loop of bars.
 *
 * "♪ [Am] [F] [C] [G]" over the sung lines after it is a 4-bar loop played
 * under them; "♪ [E] [A] | [B] | [E]" is 3 bars (bar lines, or the wide gap
 * between bars; with neither, one bar a chord). "x2", "2x", "(x3)" and
 * "repeat" say how many times a row with nothing sung after it is played.
 * Road-map words ("to top", "D.C.", "D.S. al coda", "to chorus") are shown,
 * not played (decision D2): the row is still a row, played once. A line the
 * import marked as chords only ("♪") keeps any note after its last chord
 * ("2nd time: G instead of D", "hold") as words, also shown, not played.
 *
 * The row as drawn and as hashed for the line timing is lyrics.chordRow():
 * nothing here changes it (a row ending in "to top" is still drawn as words).
 *
 * Pure.
 */
import { chordRow, splitChords } from './lyrics';
import { parseSectionName } from './songFormat';
import { stripVoiceMarkers } from './voiceParts';

export interface RowLoop {
  /** The loop's bars, each with its chords in order (k counts across bars: data-chord). */
  bars: string[][];
  /** How many times it is played when nothing is sung after it (1…8). */
  times: number;
  /** A road-map word sits on the row ("to top", "D.C."): shown, not played. */
  roadMap: boolean;
}

const MAX_TIMES = 8;
/** Road-map words at the end of a row: shown, not played (v1, D2). */
const ROAD_MAP = /\s*\(?\s*(?:(?:back\s+|go\s+)?to\s+(?:the\s+)?(?:top|verse|chorus|pre-?chorus|bridge|intro|outro|solo|coda|refrain|instrumental)(?:\s+\d)?|from\s+the\s+top|d\.?\s?c\.?|d\.?\s?s\.?|da\s+capo|dal\s+segno|to\s+coda|coda|fine)(?:\s+al\s+(?:coda|fine))?\s*\)?\s*$/i;
/** "repeat" (or "rep.") at the end: played twice. */
const REPEAT_WORD = /\s*\(?\s*(?:repeat|rep\.)\s*\)?\s*$/i;

/** A line → its loop when it is a row of chords (null: a line with words to sing). */
export function rowLoop(line: string): RowLoop | null {
  let body = stripVoiceMarkers(line);
  let roadMap = false;
  let repeatWord = false;
  // Road-map and "repeat" words at the end, in any order ("repeat to top" too).
  for (let n = 0; n < 3; n++) {
    if (ROAD_MAP.test(body) && chordRow(body.replace(ROAD_MAP, ''))) {
      body = body.replace(ROAD_MAP, '');
      roadMap = true;
    } else if (REPEAT_WORD.test(body) && chordRow(body.replace(REPEAT_WORD, ''))) {
      body = body.replace(REPEAT_WORD, '');
      repeatWord = true;
    } else break;
  }
  let row = chordRow(body);
  let tail = '';
  if (!row && /^\s*♪/.test(body)) {
    // An imported row with a note after its last chord: the note is shown, not played.
    const end = Math.max(body.lastIndexOf(']'), body.lastIndexOf('|'));
    row = end > 0 ? chordRow(body.slice(0, end + 1)) : null;
    tail = body.slice(end + 1);
    if (row) roadMap = true;
  }
  if (!row) return null;
  const marked = row.some((p) => p.kind === 'bar' || p.kind === 'gap');
  const bars: string[][] = [[]];
  let times = repeatWord ? 2 : 1;
  for (const p of row) {
    if (p.kind === 'chord') {
      if (!marked && bars[bars.length - 1].length) bars.push([]);
      bars[bars.length - 1].push(p.chord);
    } else if ((p.kind === 'bar' || p.kind === 'gap') && bars[bars.length - 1].length) bars.push([]);
    else if (p.kind === 'note') {
      const d = Number(p.text.replace(/\D/g, ''));
      if (d >= 1) times = Math.max(times, Math.min(MAX_TIMES, d));
    }
  }
  const inTail = tail.match(/(?:^|[\s(,])[x×]\s?(\d{1,2})\b|\b(\d{1,2})\s?[x×](?=[\s),]|$)/i);
  if (inTail) times = Math.max(times, Math.min(MAX_TIMES, Number(inTail[1] || inTail[2])));
  return { bars: bars.filter((b) => b.length), times, roadMap };
}

/**
 * For each lyric section with nothing to play written in it (no row, no
 * chords) but sung lines: the row it plays, the first row of the last
 * section of the same kind before it that has one ("Verse 2" after "Verse 1"
 * with its row on top). Null for every other section.
 */
export function borrowedRows(sections: { name: string | null; lines: string[] }[]): ({ section: number; line: number; loop: RowLoop } | null)[] {
  const byKind = new Map<string, { section: number; line: number; loop: RowLoop }>();
  return sections.map((sec, si) => {
    const kind = sec.name ? parseSectionName(sec.name).kind ?? sec.name.trim().toLowerCase() : null;
    const lines = sec.lines.map((raw, li) => ({ raw, li })).filter((l) => l.raw.trim());
    const first = lines.find((l) => rowLoop(l.raw));
    if (first) {
      if (kind) byKind.set(kind, { section: si, line: first.li, loop: rowLoop(first.raw)! });
      return null;
    }
    if (!kind || !lines.length || lines.some((l) => splitChords(l.raw))) return null;
    return byKind.get(kind) ?? null;
  });
}
