/** A band can have several admins: a suggestion is said to go to "the admins" everywhere (walk 12-30, C8). */
import { expect, it } from 'vitest';

const files = import.meta.glob(
  [
    '../SongPage.tsx', '../SuggestSongChangeSheet.tsx', '../QuickAddSong.tsx', '../editor/{useSongSuggest,SuggestDetails,EditorWords,ImportSheet}.tsx',
    '../../mysongs/{BandPicker,SongVersions}.tsx', '../../rehearsal/ReceivedChartSheet.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

it('no words about one admin', () => {
  expect(Object.keys(files)).toHaveLength(10);
  const one = Object.values(files).flatMap((s) => s.match(/t\('[^'\n]*\b(?:[Tt]he|[Aa]n) (?:band )?admin\b[^'\n]*'/g) ?? []);
  expect(one).toEqual([]);
});
