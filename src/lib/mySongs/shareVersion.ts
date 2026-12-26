/**
 * My answer after a Save: my version goes to a band. Sent at once, or kept on this device with no signal and
 * sent once after it (keptActionReplay.ts). Kept, it goes only if nothing moved since I answered: the band's song
 * is the one I was shown and mine is the one I said yes for. Else nobody's work is written over: it is asked again.
 */
import { getSongLinks, proposeSong } from '@/lib/services/mySongs';
import { getSong } from '@/lib/services/songs';
import { changedParts, changesFor, type SongFields } from './versions';

export interface KeptVersion {
  /** My song. */
  songId: string;
  /** The band's, as it was compared. */
  theirId: string;
  bandId: string;
  band: string;
  title: string;
  /** I decide there: it goes straight in. */
  admin: boolean;
  seen: SongFields;
  mine: SongFields;
  /** The last one of mine they had when I answered. */
  proposal?: string;
  /** Sent once already, with no answer: it may be there. */
  sent?: true;
}

/** Nothing of mine is missing there. */
const isThere = (error: unknown) => (error as { code?: string } | null)?.code === '22023';

/** Sends it now. 'changed': the band's song isn't the one that was compared, and nothing was written. */
export async function shareVersion(p: Pick<KeptVersion, 'songId' | 'bandId' | 'seen'>): Promise<'sent' | 'changed'> {
  let res = await proposeSong(p.songId, p.bandId, '', p.seen);
  if (res.data?.status === 'linked') {
    // The band had it by this name: tied now. It goes, if it is still the song that was looked at.
    const links = await getSongLinks(p.songId);
    if (links.error) throw links.error;
    const link = links.data?.find((l) => l.band_id === p.bandId);
    if (!link?.song || changedParts(p.seen, link.song).length) return 'changed';
    res = await proposeSong(p.songId, p.bandId, '', link.song);
  }
  if (isThere(res.error)) return 'sent';
  if (res.error) throw res.error;
  return res.data?.status === 'pending' || res.data?.status === 'added' ? 'sent' : 'changed';
}

/** The song as the server has it; null: gone. */
const songNow = async (id: string): Promise<SongFields | null> => {
  const { data, error } = await getSong(id);
  if (error && (error as { code?: string }).code !== 'PGRST116') throw error;
  return data;
};

/** Kept, and the signal is back: everything is compared again first. */
export async function shareKeptVersion(p: KeptVersion): Promise<'sent' | 'changed'> {
  const mine = await songNow(p.songId);
  // Changed again since, here or on another device: that isn't what I said yes for.
  if (!mine || changedParts(p.mine, mine).length) return 'changed';
  const { data, error } = await getSongLinks(p.songId);
  if (error) throw error;
  const link = data?.find((l) => l.band_id === p.bandId);
  if (!link) {
    const theirs = await songNow(p.theirId);
    return theirs && !changedParts(p.seen, theirs).length ? shareVersion({ ...p, seen: theirs }) : 'changed';
  }
  // An earlier send got there, its answer lost.
  if (link.member && link.song && !changesFor(link.base, mine, link.song).length) return 'sent';
  if (p.sent && link.proposal && link.proposal.id !== p.proposal) return 'sent';
  if (!link.member || !link.song || changedParts(p.seen, link.song).length) return 'changed';
  return shareVersion({ ...p, seen: link.song });
}
