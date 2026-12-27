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

/** Mine; '': I have none; null: not known here. */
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
/** The server says I have none: with no signal, nothing of mine is missing (keptMySpace is ''). One I have here is left alone. */
export const keepNoSpace = async (userId: string) => {
  if ((await keptMySpace(userId)) === null) await keep(userId, spaceKey(userId), '');
};
/** What the links before said of the recordings saved here is noted first: whose they are, and which one a band replaced. */
export const keepLinks = async (userId: string, space: string, links: SongLink[]) => {
  const { noteLent, clearLeftBands } = await import('../offline/leftBands');
  const replaced = await noteLent(userId, (await keptLinks(userId, space)) ?? [], links).catch(() => false);
  await keep(userId, linksKey(userId, space), links);
  if (replaced) void clearLeftBands(userId, []).catch(() => undefined);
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
      const { data: mine, error } = await getMySpace(false);
      const space = mine?.id;
      if (!space && !error && alive) await keepNoSpace(userId);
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
