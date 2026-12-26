import React from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { memberInstrument } from '@/lib/bandMembership';

type OpenBand = NonNullable<ReturnType<typeof useOptionalBand>>;
/** A song's band, as its page needs it: who plays in it, and whether this person runs it. */
export interface SongBand {
  selectedBand: OpenBand['selectedBand'];
  isAdmin: boolean;
  /** Nobody's band: a musician's private song (My songs). */
  mine?: boolean;
}

const Context = React.createContext<SongBand | undefined>(undefined);

/**
 * The band of the song on screen. A song can be open while another band is (My songs): the
 * members, the instrument and the role are its own band's, never the open one's.
 * Outside a song's page: the open band.
 */
export function useSongBand(): SongBand | undefined {
  const open = useOptionalBand();
  return React.useContext(Context) ?? open;
}

/**
 * What I play in the song on screen: my instrument in its band, or my profile's where the band has none
 * (the one my page there shows). A song of mine alone is nobody's band: my profile's, else the open band's.
 */
export function useMyInstrument(): string | null {
  const auth = useOptionalAuth();
  const open = useOptionalBand();
  const band = useSongBand();
  const uid = auth?.user?.id;
  const as = (b: SongBand | undefined) => {
    const me = b?.selectedBand?.members?.find((m) => m.user_id === uid);
    return me ? memberInstrument(me) : null;
  };
  return as(band) || auth?.profile?.instrument?.trim() || (band?.mine ? as(open) : null) || null;
}

/**
 * What to give `SongBandScope` for a song: nothing when its band is the open one (or it says
 * none). One this person has no membership in has no members here, and `isAdmin` is the caller's.
 * `mine`: a private song, all theirs, with nobody else in it whichever band is open.
 */
export function useBandOf(bandId: string | null | undefined, isAdmin: boolean, mine = false): SongBand | undefined {
  const ctx = useOptionalBand();
  const openId = ctx?.selectedBand?.id;
  const bands = ctx?.bands;
  return React.useMemo(() => {
    if (mine) return { selectedBand: null, isAdmin: true, mine };
    if (!bandId || !openId || bandId === openId) return undefined;
    const band = bands?.find((b) => b.id === bandId) ?? null;
    return { selectedBand: band, isAdmin: band ? band.user_role === 'admin' : isAdmin };
  }, [bandId, openId, bands, isAdmin, mine]);
}

/** Always there, also around a song of the open band: that one can change under an open editor, which keeps its work. */
export const SongBandScope: React.FC<{ band: SongBand | undefined; children: React.ReactNode }> = ({ band, children }) => <Context.Provider value={band}>{children}</Context.Provider>;

/** A private song (My songs): nothing here says "the band". */
export const useOnlyMine = (): boolean => !!React.useContext(Context)?.mine;
