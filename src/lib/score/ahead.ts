import { readRepertoire } from '@/lib/offline/repertoire';
import { keepScores } from './store';

/**
 * The scores of every setlist the apps keep by themselves (useRepertoirePrefetch): a song put in a
 * setlist after its gig was downloaded has its score at the venue too. True when they are all here.
 */
export async function keepRepertoireScores(userId: string, bandId: string, may: () => boolean): Promise<boolean> {
  const kept = await readRepertoire(userId, bandId);
  const songs = new Set((kept?.setlists ?? []).flatMap((s) => s.rows?.map((r) => r.song_id) ?? []));
  return !songs.size || keepScores(userId, bandId, [...songs], may);
}
