/**
 * The song page that opens on the music (Repertoire 2.0): on for everybody.
 * The server can turn it off for everyone (app_flags `song_page_v2`,
 * docs/flags.md). A test device can force it with localStorage
 * `bw-song-page-v2` = 'on' | 'off'.
 */
import { useFlag } from '@/lib/appFlags';

export const SONG_PAGE_V2_DEVICE_KEY = 'bw-song-page-v2';

const deviceChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(SONG_PAGE_V2_DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
};

/** The device's forced choice if any, else the server's switch. */
export const songPageV2On = (server: boolean): boolean => deviceChoice() ?? server;

/** The new song page on this device. */
export function useSongPageV2(): boolean {
  return songPageV2On(useFlag('song_page_v2'));
}
