import { ownKeyOf, playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { useEffect, useState } from 'react';
import { getSetlist } from '@/lib/services/songs';
import { useT } from '@/lib/i18n';

/** A song of the rehearsal's setlist, as the rehearsal screens show it. */
export type RehearsalSetlistSong = {
  id: string;
  title: string;
  artist?: string;
  key?: string;
  /** The song's own, when this setlist plays it in another. */
  ownKey?: string;
  bpm?: number;
  duration?: string;
};

/**
 * The songs of a rehearsal's saved setlist, in set order ([] without one).
 * Dec 20 feedback 232: `failed` when the setlist could not be read (never
 * shown as "No setlist yet"), with `retry` to read it again.
 */
export const useRehearsalSetlist = (setlistId: string | undefined) => {
  const t = useT();
  const [setlist, setSetlist] = useState<RehearsalSetlistSong[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(!!setlistId);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
    if (!setlistId) {
      setSetlist([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let cancelled = false;
    getSetlist(setlistId).then(({ data, error }) => {
      if (cancelled) return;
      setLoading(false);
      if (error || !data) {
        setSetlist([]);
        setFailed(true);
        return;
      }
      setSetlist(
        (data.songs || []).map((row: any) => {
          const secs = row.song?.duration_seconds;
          return {
            id: row.id,
            title: row.song?.title || t('Untitled song'),
            artist: row.song?.artist || undefined,
            // This setlist's own key (330), else the song's.
            ...(row.song && setShift(row.key, ownKeyOf(row.song)) ? { key: playedKeyOf(row.key, ownKeyOf(row.song)!), ownKey: ownKeyOf(row.song)! } : { key: (row.song && ownKeyOf(row.song)) || undefined }),
            bpm: row.song?.bpm || undefined,
            duration: typeof secs === 'number' && secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : undefined,
          };
        }),
      );
    }, () => {
      if (!cancelled) {
        setLoading(false);
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [setlistId, t, attempt]);
  return { songs: setlist, failed, loading, retry: () => setAttempt((n) => n + 1) };
};
