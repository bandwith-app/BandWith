import { useEffect, useRef } from 'react';
import { songHeard, type SongAudio } from './songAudio';
import { songFilesChanged } from './takenOffFiles';

type Row = { id: string; updated_at?: string | null };

/**
 * A time the server gave (…+00:00). One stamped by this phone (a song made with no signal, …Z) says nothing:
 * its clock may be ahead.
 */
const fromServer = (at: string | null | undefined): at is string => !!at && /\+00(:?00)?$/.test(at);
/** `a` was saved before `b`: an answer older than what is here. Unknown unless the server dated both. */
const savedBefore = (a: string | null | undefined, b: string | null | undefined) => fromServer(a) && fromServer(b) && Date.parse(a) < Date.parse(b);

/** Rows just read, except where the one shown was saved since: newer wins. A kept copy's row (`copy`) never does. */
export function keepNewer<T extends Row>(shown: readonly T[], got: T[], copy?: ReadonlySet<unknown>): T[] {
  const here = new Map(shown.filter((x) => !copy?.has(x)).map((x) => [x.id, x]));
  return got.map((x) => {
    const mine = here.get(x.id);
    return mine && savedBefore(x.updated_at, mine.updated_at) ? mine : x;
  });
}

type Seen = { refs: string[]; now: string | null; at?: string | null };

/**
 * The songs a page shows, as their files change: saved here, by a bandmate (read again from the
 * server), or the song deleted. `key` says whose list it is: another one is not a change (null: none yet),
 * and what it holds is there, whatever was said of it before. A row older than one seen says nothing.
 */
export function useFollowSongFiles(key: string | null | undefined, songs: readonly (SongAudio & Row)[] | null): void {
  const seen = useRef<{ key: string; files: Map<string, Seen> } | null>(null);
  useEffect(() => {
    if (!key || !songs) {
      seen.current = null;
      return;
    }
    const was = seen.current?.key === key ? seen.current.files : new Map<string, Seen>();
    const files = new Map<string, Seen>(
      songs.map((s) => {
        const before = was.get(s.id);
        if (before && savedBefore(s.updated_at, before.at)) return [s.id, before];
        return [s.id, { refs: [s.audio_url, s.other_audio_url].filter(Boolean) as string[], now: songHeard(s).audio_url || null, at: s.updated_at }];
      }),
    );
    seen.current = { key, files };
    new Set([...was.keys(), ...files.keys()]).forEach((id) => songFilesChanged(id, was.get(id)?.refs ?? [], files.get(id)?.refs ?? [], files.get(id)?.now));
  }, [key, songs]);
}
