import { textSymbols } from '@/lib/musicSymbols';
import { chordLabel, parseIrealLink, type SongChart } from '@/lib/ireal';
import { musicXmlText } from '@/lib/musicxml';
import { scoreParts, type ScorePart } from '@/lib/score/parts';
import { pastedLyrics, readSongFile, type SectionNames } from '@/lib/songImport';

export { toToken } from './chordToken';
export const barText = (chords: string[]) => chords.map(chordLabel).join(' ');
/** What one file, or one iReal link, brings. `parts` and `xml`: it has a score. */
export interface Found { name: string; words?: string; chart?: SongChart; parts?: ScorePart[]; xml?: string }
export async function readFile(bytes: Uint8Array, name: string, names: SectionNames): Promise<Found> {
  if (!/\.(musicxml|mxl|xml)$/i.test(name)) return { name, words: (await readSongFile(bytes, name, names)).lyrics };
  let parts: ScorePart[] | undefined, xml: string | undefined, s: Awaited<ReturnType<typeof readSongFile>> = {};
  try { const text = await musicXmlText(bytes), p = scoreParts(text); if (p.length) { xml = text; parts = p; } } catch { /* the reader below says why */ }
  // A score with no chord symbols is still a score.
  try { s = await readSongFile(bytes, name, names); } catch (e) { if (!parts) throw e; }
  return { name, words: s.lyrics, chart: s.chart, parts, xml };
}
/** What was copied from a page: an iReal Pro link, or chords over the words (`name` empty). */
export const readPasted = (text: string, song: { title: string }, names: SectionNames): Found => { const link = text.match(/irealb(?:ook)?:\/\/[^\s"<]+/); return link ? readLink(link[0]) : { name: '', words: pastedLyrics(text, names, song).lyrics }; };
export const readLink = (text: string): Found => { const c = parseIrealLink(text).songs[0]; return { name: c.title, chart: c }; };

/** Signs over a bar, and words for a whole section. Hold is the chart's own fermata. */
export const BAR_SIGNS = ['Stop', 'Hold', 'Build', 'Soft'], SECTION_SIGNS = ['Drums out', 'Bass only', 'Build', 'Soft'];
export const hasSigns = (c?: SongChart | null) => !!c?.sections.some((s) => s.cue || s.times || s.bars.some((b) => b.cue || b.times));
export const hasPhrases = (c?: SongChart | null) => !!c?.sections.some((s) => s.bars.some((b) => b.phrase || b.rhythm));
export const withoutPhrases = (c: SongChart): SongChart => ({ ...c, sections: c.sections.map((s) => ({ ...s, bars: s.bars.map(({ phrase, rhythm, ...b }) => b) })) });
export const withoutSigns = (c: SongChart): SongChart => ({ ...c, sections: c.sections.map((s) => ({ ...s, cue: undefined, times: undefined, bars: s.bars.map((b) => ({ ...b, cue: undefined, times: undefined })) })) });
/** For the words: a fermata is the chart's own mark, over them it reads as the band's "Hold". */
export const withoutHolds = (c: SongChart): SongChart => ({ ...c, sections: c.sections.map((s) => ({ ...s, bars: s.bars.map((b) => ({ ...b, fermata: undefined })) })) });
/** Words that change the order played ("3x", "D.S. al Coda"): never a sign. */
export const isRoadMap = (t: string) => textSymbols(t).some((m) => !['comment', 'break', 'on-cue'].includes(m.id));
