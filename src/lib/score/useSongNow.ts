import React from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import type { SongChart } from '@/lib/ireal';
import { currentLyricsDoc, openLyrics } from '@/lib/lyrics';
import { keptSong } from '@/lib/practiceOpen';
import { songFullColumns } from '@/lib/services/songs';
import { SONG_SAVED } from '@/lib/songEdit';
import { openMarks } from '@/lib/songPage/bandMarks';
import { supabase } from '@/lib/supabase';
import type { SongNow } from './move';

interface Opened {
  songId?: string;
  bandId?: string;
  songKey?: string | null;
  chart?: SongChart | null;
  lyrics?: string;
  loading?: boolean;
  failed?: string | null;
}

type Row = { key?: string | null; chord_chart?: unknown; band_marks?: unknown; lyrics?: string | null };

/** The song as it is: from the server, else the copy kept on this device; null when neither has it. */
async function readSong(songId: string, userId: string | undefined, bandId: string | undefined): Promise<Row | null> {
  try {
    const { data, error } = await supabase.from('songs').select(songFullColumns()).eq('id', songId).maybeSingle();
    if (!error && data) return data as Row;
  } catch {
    /* no signal: the kept copy */
  }
  return bandId ? await keptSong(userId, bandId, songId) : null;
}

/** The song read goes into the reader's own copy: its header, chart, words and notes move together. */
function intoReader(songId: string, row: Row): void {
  const doc = currentLyricsDoc();
  if (doc?.songId !== songId || doc.loading) return;
  const next = { ...doc, songKey: row.key ?? null, ...openMarks(row), lyrics: row.lyrics ?? '' };
  if (JSON.stringify(next) !== JSON.stringify(doc)) openLyrics(next);
}

/**
 * The song as the reader measures its digital score against (move.ts): the key, chart and words of the reader's own
 * copy, never of another. Opened without its key or chart (the mini player), or saved since, the song is read into
 * that copy. Null while those facts aren't there: the score then waits, rather than be drawn from fewer of them.
 * `scored`: the song has a digital score.
 */
export function useSongNow(doc: Opened | null | undefined, scored: boolean, bandId = doc?.bandId): SongNow | null {
  const userId = useOptionalAuth()?.user?.id;
  const songId = scored && !doc?.loading && !doc?.failed ? doc?.songId : undefined;
  const complete = !!doc && doc.chart !== undefined && doc.songKey !== undefined;
  /** The song was saved, or the network came back: read again. */
  const [again, setAgain] = React.useState(0);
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
  React.useEffect(() => {
    if (!ask) return;
    let live = true;
    void readSong(ask, userId, bandId).then((row) => {
      if (live && row) intoReader(ask, row);
    });
    return () => {
      live = false;
    };
  }, [ask, again, userId, bandId]);
  if (songId && !complete) return null;
  return { key: doc?.songKey, chart: doc?.chart, lyrics: doc?.lyrics };
}
