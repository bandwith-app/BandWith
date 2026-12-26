import { instrumentKeys } from '@/lib/instruments';
import { availableViews, type SongContent, type SongView } from '@/lib/songFormat';

/** The tabs of the song page: the words are one, with their chords or without. */
export type SongTab = 'lyrics' | 'structure' | 'score';
export const SONG_TABS: SongTab[] = ['lyrics', 'structure', 'score'];
export const isSongTab = (x: unknown): x is SongTab => SONG_TABS.includes(x as SongTab);
export const songTabOf = (v: SongView): SongTab => (v === 'chords' ? 'lyrics' : v);

/**
 * The tabs this song has. The chart is the band's own or, as everywhere in the app, the one
 * made from the chords on the words: no song loses a view. Nothing at all: no tabs.
 */
export function songTabs(song: SongContent): SongTab[] {
  const views = availableViews(song);
  return SONG_TABS.filter((x) => views.includes(x));
}

/** The tab asked for, or the nearest the song has: score, chart, lyrics; chart, lyrics. */
export function nearestTab(tabs: SongTab[], want: SongTab): SongTab | null {
  if (tabs.includes(want)) return want;
  const order: SongTab[] = want === 'score' ? ['structure', 'lyrics'] : want === 'structure' ? ['lyrics', 'score'] : ['structure', 'score'];
  return order.find((x) => tabs.includes(x)) ?? null;
}

export type Role = 'sings' | 'drums' | 'plays';
/** Who only sings reads the words; drums and percussion the chart; everyone else, or nobody knows, the words with their chords. */
export function roleOf(instrument: string | null | undefined): Role {
  const keys = instrumentKeys(instrument);
  if (keys.length && keys.every((k) => k === 'vocals')) return 'sings';
  if (keys.some((k) => k === 'drums' || k === 'percussion')) return 'drums';
  return 'plays';
}
export const ROLE_VIEW: Record<Role, { tab: SongTab; chords: boolean }> = {
  sings: { tab: 'lyrics', chords: false },
  drums: { tab: 'structure', chords: true },
  plays: { tab: 'lyrics', chords: true },
};
/** The same rule for the reader and Live, whose words with chords are a view of their own. */
export function roleSongView(instrument: string | null | undefined): SongView {
  const { tab, chords } = ROLE_VIEW[roleOf(instrument)];
  return tab === 'lyrics' ? (chords ? 'chords' : 'lyrics') : tab;
}
