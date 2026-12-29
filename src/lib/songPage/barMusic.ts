/** What the bar's Rhythm and Phrase panels work out: the staff a phrase gets, what a take from a file gives, the room a chart has left. */
import type { SongChart } from '@/lib/ireal';
import { cutBars, fifthsOf, fold, soundOf, staffOf, type Clef, type Staff } from '@/lib/phrase';
import { partXml, scoreParts } from '@/lib/score/parts';

/** Who plays a phrase, and the clef they read. The name is kept in the chart in English. */
export const PLAYERS: [string, Clef][] = [['Guitar', 'G'], ['Keys', 'G'], ['Bass', 'F'], ['Voice', 'G'], ['Sax', 'G'], ['Trumpet', 'G'], ['Violin', 'G'], ['Drums', 'drums'], ['Rhythm', 'drums']];
export const clefOf = (name: string): Clef => PLAYERS.find(([x]) => x === name)?.[1] ?? 'G';
/** A player of the list, in the reader's language; a part's own name from a file, as it is. */
export const playerName = (name: string, t: (s: string, vars?: { context: string }) => string) => (PLAYERS.some(([x]) => x === name) ? t(name, { context: 'player' }) : name);
/** Guitar and bass are written an octave above what they sound. */
export const soundsLow = (name: string) => /guitar|bass/i.test(name);

/** The staff a phrase gets on this bar: the chart's key, and the time it is in there. */
export function staffAt(chart: SongChart, s: number, j: number, bars: number, clef: Clef): Staff {
  let time = chart.time ?? '4/4';
  chart.sections.slice(0, s + 1).forEach((x, i) => x.bars.slice(0, i === s ? j + 1 : undefined).forEach((b) => { if (b.time) time = b.time; }));
  const [beats, type] = time.split('/').map(Number);
  return { bars, beats: beats || 4, type: type || 4, fifths: fifthsOf(chart.key), clef };
}

/** A part's bars cut from a file, and whether they can go under this bar. */
export function takeFrom(xml: string, partId: string, from: number, bars: number, want: Staff, moved?: number) {
  const part = scoreParts(xml).find((p) => p.id === partId);
  const own = part && partXml(xml, part.id);
  if (!part || !own) return null;
  const cut = cutBars(own, Math.min(from, part.bars - 1), bars);
  const was = staffOf(cut);
  // Two sharps on a trumpet's page is the song's C: the key it sounds in is the one to match.
  // The song's own score moves as far as the band plays it (move.ts), as its page draws it: never by the key labels alone.
  const up = was && was.clef !== 'drums' ? (moved ?? fold((want.fifths - was.fifths) * 7 - (was.tr ?? 0))) : 0;
  return { name: part.name, cut, up, time: was && (was.beats !== want.beats || was.type !== want.type) ? `${was.beats}/${was.type}` : null, silent: !soundOf({ xml: cut }).length };
}

/** A saved chart may take 262,144 bytes (migration 091); kept a little under, as the database counts its own way. */
export const CHART_ROOM = 240_000;
export const chartFits = (chart: SongChart) => new TextEncoder().encode(JSON.stringify(chart)).length <= CHART_ROOM;
