import { splitChords, type LyricsSection } from '@/lib/lyrics';
import { parseSectionName } from '@/lib/songFormat';
import { stripVoiceMarkers } from '@/lib/voiceParts';

/** The words alone of a line, without chords and who sings them. */
const sung = (line: string) => {
  const plain = stripVoiceMarkers(line);
  return (splitChords(plain)?.map((s) => s.text).join('') ?? plain).replace(/\s+/g, ' ').trim();
};
const SOME = /[\p{L}\p{N}]/u;

/**
 * A section's name with nothing under it, when one of that name was written
 * before: "[Chorus]" again is played again (the chart and Live count its bars
 * already, playhead.ts), and on the words it was a name over nothing. For each
 * section, the first line of the one it repeats ('' when that one is chords
 * alone), or null. "Verse 2" with no words is not "Verse 1".
 */
export function repeatedSections(sections: readonly LyricsSection[]): (string | null)[] {
  const byName = new Map<string, string>();
  return sections.map((s) => {
    if (!s.name) return null;
    const { kind, number, raw } = parseSectionName(s.name);
    const name = kind ? `${kind} ${number ?? ''}` : raw.toLowerCase();
    if (s.lines.some((l) => l.trim())) {
      const first = s.lines.map(sung).find((l) => SOME.test(l)) ?? '';
      byName.set(name, first);
      // "Chorus" after "Chorus 1" is that one; a verse has its own words.
      if (kind && kind !== 'verse') byName.set(`${kind} `, first);
      return null;
    }
    return byName.get(name) ?? null;
  });
}
