/**
 * The song page that opens on the music (Repertoire 2.0) is behind the band
 * flag `song_page_v2` (flags.ts, OFF by default; docs/flags.md). A test
 * device can force it with localStorage `bw-song-page-v2` = 'on' | 'off',
 * whatever the band says.
 */
import { useBandFlag } from '@/lib/flags';

export const SONG_PAGE_V2_DEVICE_KEY = 'bw-song-page-v2';

const deviceChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(SONG_PAGE_V2_DEVICE_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
};

/** The device's forced choice if any, else the band's flag. */
export const songPageV2On = (bandFlag: boolean): boolean => deviceChoice() ?? bandFlag;

/** The new song page for this band on this device. */
export function useSongPageV2(bandId: string | null | undefined): boolean {
  return songPageV2On(useBandFlag(bandId, 'song_page_v2'));
}
