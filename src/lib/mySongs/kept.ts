/**
 * My songs with no signal: which place is mine and where my songs stand, kept on this device. The
 * songs themselves are kept as a band's are (offline/repertoire.ts), by the same round
 * (useRepertoirePrefetch). None of it depends on a role in a band: a change of role keeps it
 * (offline/storage.ts), a sign-out takes it.
 */
import React from 'react';
import { getMySpace, getSongLinks, MY_SONGS_CHANGED, mySongsChanged, type SongLink } from '../services/mySongs';
import { getCacheKey, getOfflineItem, MY_SPACE_KEY, setOfflineItem } from '../offline/storage';
import { sessionUserId } from '../sessionUser';

const spaceKey = (userId: string) => getCacheKey(userId, 'global', MY_SPACE_KEY);
const linksKey = (userId: string, space: string) => getCacheKey(userId, space, 'song_links');

export const keptMySpace = (userId: string): Promise<string | null> => getOfflineItem<string>(spaceKey(userId)).catch(() => null);
export const keptLinks = (userId: string, space: string): Promise<SongLink[] | null> => getOfflineItem<SongLink[]>(linksKey(userId, space)).catch(() => null);

/** Signed out (or someone else) by now: nothing is left behind. */
const keep = async (userId: string, key: string, value: unknown) => {
  if ((await sessionUserId()) === userId) await setOfflineItem(key, value).catch(() => undefined);
};
export const keepMySpace = async (userId: string, id: string) => {
  if ((await keptMySpace(userId)) === id) return;
  await keep(userId, spaceKey(userId), id);
  // Just made: the round that keeps repertoires hears of it.
  mySongsChanged();
};

/** The recordings bands lend my songs that they lent before and no longer do (I left, or theirs is another): off this device, as the band's other files. */
const takeOffLent = async (before: SongLink[] | null, links: SongLink[]) => {
  const lent = new Set(links.map((l) => l.files?.audio_url));
  const now = new Set(links.map((l) => l.id));
  // A link that isn't there: I deleted my song. The recording may still be the band's to play.
  const gone = new Set((before ?? []).filter((l) => now.has(l.id)).map((l) => l.files?.audio_url).filter((ref): ref is string => !!ref && !lent.has(ref)));
  if (!gone.size) return;
  const { removeSavedAudio } = await import('../regiaAudio');
  for (const ref of gone) await removeSavedAudio(ref);
};
export const keepLinks = async (userId: string, space: string, links: SongLink[]) => {
  if ((await sessionUserId()) !== userId) return;
  await takeOffLent(await keptLinks(userId, space), links).catch(() => undefined);
  await keep(userId, linksKey(userId, space), links);
};

/**
 * My place's id for the round that keeps repertoires (never made here); null while there is none.
 * With it go the links, so the list says where each song stands with no signal too.
 */
export function useMySpaceId(userId: string | null | undefined, on: boolean): string | null {
  const [id, setId] = React.useState<{ userId: string; id: string } | null>(null);
  React.useEffect(() => {
    if (!on || !userId) return;
    let alive = true;
    const put = (v: string | null) => alive && v && setId((was) => (was?.id === v && was.userId === userId ? was : { userId, id: v }));
    const read = async () => {
      const space = (await getMySpace(false)).data?.id;
      if (!space || !alive) return;
      put(space);
      await keepMySpace(userId, space);
      const { data } = await getSongLinks();
      if (data && alive) await keepLinks(userId, space, data);
    };
    void keptMySpace(userId).then(put);
    void read();
    const again = () => void read();
    window.addEventListener('online', again);
    window.addEventListener(MY_SONGS_CHANGED, again);
    return () => {
      alive = false;
      window.removeEventListener('online', again);
      window.removeEventListener(MY_SONGS_CHANGED, again);
    };
  }, [userId, on]);
  return on && id && id.userId === userId ? id.id : null;
}
