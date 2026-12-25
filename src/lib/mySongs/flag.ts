/**
 * My songs (Repertoire 2.0): each musician's own songs beside the band's.
 * Band flag `my_songs` (flags.ts, OFF by default; docs/flags.md). A test
 * device can force it with localStorage `bw-my-songs` = 'on' | 'off'.
 */
import { useBandFlag } from '@/lib/flags';

export const MY_SONGS_DEVICE_KEY = 'bw-my-songs';

const deviceChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(MY_SONGS_DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
};

export const mySongsOn = (bandFlag: boolean): boolean => deviceChoice() ?? bandFlag;

export function useMySongsOn(bandId: string | null | undefined): boolean {
  return mySongsOn(useBandFlag(bandId, 'my_songs'));
}
