import { hasSetlistChange, type SetlistChange, type SongField } from '@/lib/setlistChanges';
import { sendSetlistSaved, sendSongUpdated, tellBand, type BandNews } from '@/lib/tellBand';

/**
 * The one notification after a setlist or song is saved (migration 107):
 * the server writes "2 songs moved, 1 added" in each person's language and
 * pushes it. With an event: that gig's lineup; without: the whole band.
 * Never throws: the save already worked. Not sent, it is kept and goes later (tellBand.ts).
 */
export async function notifySetlistSaved(opts: {
  setlistId: string;
  eventId?: string | null;
  change: SetlistChange | null;
  renamed?: boolean;
}): Promise<void> {
  const { setlistId, eventId, change, renamed } = opts;
  if (!setlistId || (!hasSetlistChange(change) && !renamed)) return;
  const news = { what: 'setlist', setlistId, eventId, change, renamed } satisfies BandNews;
  const { error } = await tellBand(news, () => sendSetlistSaved(news));
  if (error) console.warn('Setlist notification not sent:', error);
}

/** "Song updated · Superstition — Ana changed: key, tempo." to the band. */
export async function notifySongUpdated(songId: string, fields: SongField[]): Promise<void> {
  if (!songId) return;
  const news = { what: 'song', songId, fields } satisfies BandNews;
  const { error } = await tellBand(news, () => sendSongUpdated(news));
  if (error) console.warn('Song notification not sent:', error);
}
