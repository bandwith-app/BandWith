import React from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { asSongChart, type SongChart } from '@/lib/ireal';
import { keptSong } from '@/lib/practiceOpen';
import { SONG_SAVED } from '@/lib/songEdit';
import { supabase } from '@/lib/supabase';
import type { SongNow } from './move';

interface Opened {
  songId?: string;
  bandId?: string;
  songKey?: string | null;
  chart?: SongChart | null;
  lyrics?: string;
}

type Row = { key?: string | null; chord_chart?: unknown; lyrics?: string | null };
const songNow = (row: Row): SongNow => ({ key: row.key, chart: asSongChart(row.chord_chart), lyrics: row.lyrics });

/** The song as it is: from the server, else the copy kept on this device; null when neither has it. */
async function readSong(songId: string, userId: string | undefined, bandId: string | undefined): Promise<SongNow | null> {
  try {
    const { data, error } = await supabase.from('songs').select('key, chord_chart, lyrics').eq('id', songId).maybeSingle();
    if (!error && data) return songNow(data as Row);
  } catch {
    /* no signal: the kept copy */
  }
  const copy = bandId ? await keptSong(userId, bandId, songId) : null;
  return copy && songNow(copy);
}

/**
 * The song as the reader measures its digital score against (move.ts): the same facts as the song's page, its key,
 * chart and words. Opened without its key or chart (the mini player), or saved since, the song is read. Null while
 * those facts aren't here: the score then waits, rather than be drawn from fewer of them. `scored`: the song has a
 * digital score.
 */
export function useSongNow(doc: Opened | null | undefined, scored: boolean, bandId = doc?.bandId): SongNow | null {
  const userId = useOptionalAuth()?.user?.id;
  const songId = scored ? doc?.songId : undefined;
  const complete = !!doc && doc.chart !== undefined && doc.songKey !== undefined;
  /** The song was saved, or the network came back: read again. */
  const [again, setAgain] = React.useState(0);
  const [read, setRead] = React.useState<{ songId: string; song: SongNow } | null>(null);
  React.useEffect(() => {
    if (!songId) return;
    const next = () => setAgain((n) => n + 1);
    const saved = (e: Event) => {
      if ((e as CustomEvent<{ id?: string }>).detail?.id === songId) next();
    };
    window.addEventListener(SONG_SAVED, saved);
    window.addEventListener('online', next);
    return () => {
      window.removeEventListener(SONG_SAVED, saved);
      window.removeEventListener('online', next);
    };
  }, [songId]);
  const ask = songId && (!complete || again) ? songId : undefined;
  // Words changed in the reader (a save there) come with a new doc: read with them.
  const lyrics = doc?.lyrics;
  React.useEffect(() => {
    if (!ask) return;
    let live = true;
    void readSong(ask, userId, bandId).then((song) => {
      if (live && song) setRead({ songId: ask, song });
    });
    return () => {
      live = false;
    };
  }, [ask, again, lyrics, userId, bandId]);
  if (ask && read?.songId === ask) return read.song;
  if (scored && songId && !complete) return null;
  return { key: doc?.songKey, chart: doc?.chart, lyrics: doc?.lyrics };
}
