import type { SongView } from '@/lib/songFormat';

/** After this many different songs, a view chosen by hand becomes the one songs open on. */
export const ENOUGH = 3;
export interface Habit { /** Songs left on a view that isn't the usual one. */ songs: Partial<Record<SongView, string[]>>; /** Views the person said no to (Undo): never proposed again. */ no: SongView[]; /** The usual view came from here, not from My setup. */ learned?: boolean }
export const NONE: Habit = { songs: {}, no: [] };
/** A view chosen on a song. Songs count, not taps; going back to the usual view takes the song off, so a look at the score is only a look. */
export function chose(h: Habit, song: string, view: SongView, usual: SongView): { habit: Habit; learned?: SongView } {
  const songs: Habit['songs'] = {};
  for (const [v, l] of Object.entries(h.songs) as [SongView, string[]][]) { const rest = l.filter((x) => x !== song); if (rest.length) songs[v] = rest; }
  if (view === usual || h.no.includes(view)) return { habit: { ...h, songs } };
  const now = [...(songs[view] ?? []), song];
  if (now.length >= ENOUGH) return { habit: { ...h, songs: {}, learned: true }, learned: view };
  return { habit: { ...h, songs: { ...songs, [view]: now } } };
}
/** What was kept on the device, or nothing. */
export const readHabit = (s: string | null): Habit => { try { const x = JSON.parse(s ?? ''); return x && typeof x.songs === 'object' && Array.isArray(x.no) ? x : NONE; } catch { return NONE; } };
