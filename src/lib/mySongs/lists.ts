import React from 'react';
import { withoutGone } from '../heldDeletes';
import { readRepertoire, type KeptSetlist } from '../offline/repertoire';
import { getSetlists, getSongs, type Song } from '../services/songs';

/** One place's songs and setlists, to list and search beside another's. */
export interface PlaceLists {
  songs: Song[];
  setlists: KeptSetlist[];
  /** When the server gave them (ms); 0: the copy kept on this device. */
  at: number;
}
export type Lists = Record<string, PlaceLists | 'failed' | undefined>;

/** Read again only when older than this: going back and forth asks for nothing. */
export const LISTS_AGE_MS = 60_000;

/**
 * The lists of several bands at once (the Repertoire's "All my bands", its
 * search, the songs' count in the list of bands). The copy kept on this device
 * shows first, and stays with no signal. The server is asked for titles, keys
 * and tempos only: words and chords come when a song is opened, for its band.
 * `full`: the place whose songs are compared with others' (mine), read whole.
 */
export function usePlaceLists(ids: string[], userId: string | null | undefined, full?: string | null) {
  const [lists, setLists] = React.useState<Lists>({});
  const now = React.useRef<Lists>({});
  const busy = React.useRef(new Set<string>());
  const owner = React.useRef(userId);
  if (owner.current !== userId) {
    owner.current = userId;
    now.current = {};
  }
  const key = ids.join(',');
  const read = React.useCallback(
    async (again = false) => {
      const put = (id: string, v: PlaceLists | 'failed') => {
        if (owner.current !== userId) return;
        // Deleted with no signal, and waiting to be: not listed, also after the app opens again.
        now.current = { ...now.current, [id]: typeof v === 'object' ? { ...v, songs: withoutGone('song', v.songs), setlists: withoutGone('setlist', v.setlists) } : v };
        setLists(now.current);
      };
      const have = (id: string) => {
        const v = now.current[id];
        return typeof v === 'object' ? v : null;
      };
      await Promise.all(
        (key ? key.split(',') : []).map(async (id) => {
          if (busy.current.has(id)) return;
          const had = have(id);
          if (had && !again && Date.now() - had.at < LISTS_AGE_MS) return;
          busy.current.add(id);
          try {
            const asked = Promise.all([getSongs(id, id === full ? undefined : { columns: 'list' }), getSetlists(id, { withRows: true })]);
            if (!had) {
              const kept = await readRepertoire(userId, id).catch(() => null);
              if (kept) put(id, { songs: kept.songs.filter((s) => s.status !== 'archived'), setlists: kept.setlists, at: 0 });
            }
            const [songs, setlists] = await asked;
            if (songs.data && setlists.data) put(id, { songs: songs.data, setlists: setlists.data, at: Date.now() });
            else if (!have(id)) put(id, 'failed');
          } finally {
            busy.current.delete(id);
          }
        }),
      );
    },
    [key, userId, full],
  );
  React.useEffect(() => void read(), [read]);
  return { lists, read };
}

export const listOf = (lists: Lists, id: string | null | undefined): PlaceLists | null => {
  const v = id ? lists[id] : null;
  return v && typeof v === 'object' ? v : null;
};

/** The setlists without the songs deleted here: also the ones a save still waiting on this device holds. */
export const withoutSongs = <L extends { rows?: { song_id: string }[] | null }>(setlists: L[], gone: ReadonlySet<string>): L[] =>
  gone.size ? setlists.map((s) => (s.rows?.some((r) => gone.has(r.song_id)) ? { ...s, rows: s.rows.filter((r) => !gone.has(r.song_id)) } : s)) : setlists;

/** The lists without what was deleted here: the songs, the setlists, and a deleted song's rows in every setlist. */
export function withoutThese(lists: Lists, gone: ReadonlySet<string>): Lists {
  if (!gone.size) return lists;
  return Object.fromEntries(
    Object.entries(lists).map(([id, v]) => [
      id,
      v && typeof v === 'object'
        ? {
            ...v,
            songs: v.songs.filter((s) => !gone.has(s.id)),
            setlists: withoutSongs(v.setlists.filter((s) => !gone.has(s.id)), gone),
          }
        : v,
    ]),
  );
}
