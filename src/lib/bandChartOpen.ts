import { lockGate } from '@/lib/liveLock';
import { openSongResource } from './services/songFiles';
import { getIsNetworkOnline } from './offline/networkState';
import { bandChartFromPacks } from './livePackStore';
import { bandChartFile } from './livePack';
import { openPackFile, packFilesAvailable } from './livePackFiles';
import { openFile } from './nativeFiles';
import { keptScore } from './pages/store';

/** opened · offline and no copy on this device · it didn't open (link gone, viewer error). */
export type BandChartOpen = 'opened' | 'offline-missing' | 'failed';

/**
 * "Open chart" on a song (audit 12-15 D-21). Online: the band's chart as
 * before (the web tab opens first, inside the tap). No signal, or it didn't
 * open: the copy the gig's live pack keeps on this device. Neither: offline
 * says so ("offline-missing"), so the screen doesn't ask to try again.
 */
export async function openBandChart(userId: string | null | undefined, song: { id: string; chart_url?: string | null }): Promise<BandChartOpen> {
  // Locked in Live: a file opens in another app, which is the way out (the copy on the device too).
  if (lockGate()) return 'opened';
  const online = getIsNetworkOnline();
  if (online && (await openSongResource(song.chart_url))) return 'opened';
  if (userId && packFilesAvailable()) {
    // Only the copy of this chart (its stored file): one replaced since is not it (H13).
    const kept = await bandChartFromPacks(userId, song.id, song.chart_url).catch(() => null);
    if (kept && (await openPackFile(kept))) return 'opened';
  }
  // One from the band's files, or any score in a browser: kept beside the pack.
  const copy = song.chart_url ? await keptScore(userId, song.chart_url).catch(() => null) : null;
  if (copy && (await openFile(copy, bandChartFile(song.id, song.chart_url!).name).then(() => true, () => false))) return 'opened';
  return online && getIsNetworkOnline() ? 'failed' : 'offline-missing';
}

/** The words for an offline chart that isn't on this device. */
export const CHART_OFFLINE_MISSING = 'You’re offline and this score isn’t on this device. Download the gig’s files with signal before the show.';
