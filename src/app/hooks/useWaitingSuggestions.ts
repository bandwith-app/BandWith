import React from 'react';
import type { Song } from '@/lib/services/songs';
import { listSongSuggestions, SUGGESTIONS_CHANGED } from '@/lib/services/songSuggestions';

const NONE: string[] = [];

/** What I suggested for a band's song and no admin has answered: their ids, newest first. Null song: none. Not read (no signal): what was read before. */
export function useWaitingSuggestions(song: Pick<Song, 'id' | 'band_id'> | null, userId: string | null | undefined): string[] {
  const id = song?.id;
  const bandId = song?.band_id;
  const [read, setRead] = React.useState<{ of: string; ids: string[] } | null>(null);
  React.useEffect(() => {
    if (!id || !bandId || !userId) return;
    let live = true;
    let asked = 0;
    const look = () => {
      const mine = ++asked;
      void listSongSuggestions(bandId, { status: 'pending', createdBy: userId, songId: id }).then(({ data }) => {
        if (live && mine === asked && data) setRead({ of: id, ids: data.map((s) => s.id) });
      });
    };
    look();
    // Sent, taken back; answered by an admin while the app was away.
    const back = () => document.visibilityState === 'visible' && look();
    window.addEventListener(SUGGESTIONS_CHANGED, look);
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      window.removeEventListener(SUGGESTIONS_CHANGED, look);
      document.removeEventListener('visibilitychange', back);
    };
  }, [id, bandId, userId]);
  return read && read.of === id ? read.ids : NONE;
}
