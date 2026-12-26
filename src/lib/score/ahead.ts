import { readRepertoire, REPERTOIRE_MAX_AGE_MS } from '@/lib/offline/repertoire';
import { hasStaff, keepEngraver } from './engraver';
import { keepScores, scoresKeptSince } from './store';

/** Person:band → the songs whose scores were all here, in which copy of the repertoire, and when. */
const looked = new Map<string, { songs: string; copy: number; at: number; kept: () => boolean }>();

/**
 * The scores of every setlist the apps keep by themselves (useRepertoirePrefetch): a song put in a
 * setlist after its gig was downloaded has its score at the venue too. True when they are all here.
 * Looked at again every 3 hours, and at once when the repertoire was read again (after a sign-out or
 * a change of role nothing is left here), one was missing, or they
 * were deleted ("Delete all", or the band left and joined again).
 */
export async function keepRepertoireScores(userId: string, bandId: string, may: () => boolean): Promise<boolean> {
  const kept = await readRepertoire(userId, bandId);
  const songs = [...new Set((kept?.setlists ?? []).flatMap((s) => s.rows?.map((r) => r.song_id) ?? []))].sort();
  if (!songs.length) return true;
  const key = `${userId}:${bandId}`;
  const last = looked.get(key);
  if (last && last.songs === songs.join() && last.copy === kept!.savedAt && last.kept() && Date.now() - last.at < REPERTOIRE_MAX_AGE_MS) return true;
  const since = scoresKeptSince(userId, bandId);
  const all = await keepScores(userId, bandId, songs, may);
  if (all) looked.set(key, { songs: songs.join(), copy: kept!.savedAt, at: Date.now(), kept: since });
  else looked.delete(key);
  return all;
}

/** A phrase is part of its song's chart, kept with the songs: in a browser, what draws it is kept with them. */
export async function keepRepertoireStaff(userId: string, bandId: string): Promise<boolean> {
  const kept = await readRepertoire(userId, bandId);
  return !hasStaff([...(kept?.songs ?? []), ...(kept?.archived ?? [])].map((s) => s.chord_chart)) || keepEngraver();
}

/** "Delete all" stops what was asked for before it, in every band. */
export { scoresKeptSince };
