import React from 'react';
import { BandScope, useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { isRealBand } from '@/lib/bandFeatures';
import { useMySongsOn } from '@/lib/mySongs/flag';
import { getSongs, type Song } from '@/lib/services/songs';
import { getMySpace, getSongLinks, MY_SONGS_CHANGED, type SongLink } from '@/lib/services/mySongs';
import type { BandWithMembers } from '@/lib/services/bands';

/** The Repertoire's two places: the open band's songs, and mine. */
export type Place = 'band' | 'mine';
export interface RepertoirePlace {
  place: Place;
  /** null: no band, there is only My songs. */
  bandName: string | null;
  /** Show a place, on one of its songs when given. */
  go: (place: Place, songId?: string) => void;
  /** The song to open there. */
  open: { id: string; n: number } | null;
  links: SongLink[];
  /** The other place's songs, for a search in both. */
  others: Song[];
  failed: boolean;
  retry: () => void;
}
const Ctx = React.createContext<RepertoirePlace | null>(null);
export const useRepertoirePlace = () => React.useContext(Ctx);

/**
 * My songs beside the band's in the Repertoire (flag `my_songs`): the same
 * screen, working on my own space. Off: the Repertoire as it is.
 */
export const RepertoirePlaces: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { selectedBand } = useBand();
  const { user } = useAuth();
  const on = useMySongsOn(selectedBand?.id);
  const hasBand = !!selectedBand && isRealBand(selectedBand);
  const [picked, setPicked] = React.useState<Place>('band');
  const [open, setOpen] = React.useState<RepertoirePlace['open']>(null);
  const [space, setSpace] = React.useState<BandWithMembers | null>(null);
  const [links, setLinks] = React.useState<SongLink[]>([]);
  const [others, setOthers] = React.useState<Song[]>([]);
  const [failed, setFailed] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const place: Place = hasBand ? picked : 'mine';
  const userId = user?.id;

  const create = place === 'mine';
  const has = !!space;
  React.useEffect(() => {
    if (!on || !userId || has) return;
    let alive = true;
    setFailed(false);
    void getMySpace(create).then(({ data, error }) => {
      if (!alive) return;
      if (data) setSpace({ ...data, members: [], member_count: 1, user_role: 'admin' });
      else if (error) setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [on, userId, create, has, tries]);

  const otherId = place === 'mine' ? (hasBand ? selectedBand.id : null) : (space?.id ?? null);
  const read = React.useCallback(async () => {
    if (!on) return;
    const [l, o] = await Promise.all([getSongLinks(), otherId ? getSongs(otherId) : null]);
    if (l.data) setLinks(l.data);
    setOthers(o?.data ?? []);
  }, [on, otherId]);
  React.useEffect(() => {
    void read();
    const again = () => void read();
    window.addEventListener(MY_SONGS_CHANGED, again);
    return () => window.removeEventListener(MY_SONGS_CHANGED, again);
  }, [read]);

  const go = React.useCallback((to: Place, songId?: string) => {
    setPicked(to);
    setOpen((o) => (songId ? { id: songId, n: (o?.n ?? 0) + 1 } : null));
  }, []);
  const value = React.useMemo<RepertoirePlace | null>(
    () => (on ? { place, bandName: hasBand ? selectedBand.name : null, go, open, links, others, failed, retry: () => setTries((n) => n + 1) } : null),
    [on, place, hasBand, selectedBand, go, open, links, others, failed],
  );
  return (
    <Ctx.Provider value={value}>
      <BandScope on={on && place === 'mine'} band={space}>
        {children}
      </BandScope>
    </Ctx.Provider>
  );
};
