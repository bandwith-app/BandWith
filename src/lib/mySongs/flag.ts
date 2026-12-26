/**
 * My songs (Repertoire 2.0): each musician's own songs beside the bands', on
 * for everybody, with a band or without. The server can turn it off for
 * everyone (app_flags `my_songs`, docs/flags.md). A test device can force it
 * with localStorage `bw-my-songs` = 'on' | 'off'.
 */
import { useFlag } from '@/lib/appFlags';

export const MY_SONGS_DEVICE_KEY = 'bw-my-songs';

const deviceChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(MY_SONGS_DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
};

export const mySongsOn = (server: boolean): boolean => deviceChoice() ?? server;

export function useMySongsOn(): boolean {
  return mySongsOn(useFlag('my_songs'));
}
