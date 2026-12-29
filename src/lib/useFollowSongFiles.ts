import { useEffect, useRef } from 'react';
import { songHeard, type SongAudio } from './songAudio';
import { songFilesChanged } from './takenOffFiles';

/**
 * The songs a page shows, as their files change: saved here, by a bandmate (read again from the
 * server), or the song deleted. `key` says whose list it is: another one is not a change (null: none yet).
 */
export function useFollowSongFiles(key: string | null | undefined, songs: readonly (SongAudio & { id: string })[] | null): void {
  const seen = useRef<{ key: string; files: Map<string, { refs: string[]; now: string | null }> } | null>(null);
  useEffect(() => {
    if (!key || !songs) {
      seen.current = null;
      return;
    }
    const files = new Map(songs.map((s) => [s.id, { refs: [s.audio_url, s.other_audio_url].filter(Boolean) as string[], now: songHeard(s).audio_url || null }]));
    const was = seen.current;
    seen.current = { key, files };
    if (was?.key !== key) return;
    new Set([...was.files.keys(), ...files.keys()]).forEach((id) => songFilesChanged(id, was.files.get(id)?.refs ?? [], files.get(id)?.refs ?? [], files.get(id)?.now));
  }, [key, songs]);
}
