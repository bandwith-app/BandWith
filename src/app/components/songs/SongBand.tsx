import React from 'react';
import BandContext, { useOptionalBand } from '@/lib/BandContext';
import { useOptionalAuth } from '@/lib/AuthContext';

const OnlyMine = React.createContext(false);
/** A musician's private song (My songs): nothing here says "the band". */
export const useOnlyMine = (): boolean => React.useContext(OnlyMine);

/**
 * Whose song this is. Everything inside that asks for "the band" (members'
 * names, their instruments, who is an admin) gets the song's own, never the one
 * open in the app: they differ for a private song, and for a song of another of
 * my bands. A private song's band has no members and is all mine.
 */
export const SongBand: React.FC<{ bandId: string; mine?: boolean; children: React.ReactNode }> = ({ bandId, mine = false, children }) => {
  const ctx = useOptionalBand();
  const me = useOptionalAuth()?.user?.id;
  const value = React.useMemo(() => {
    if (!ctx || (!mine && ctx.selectedBand?.id === bandId)) return ctx;
    const own = (!mine && ctx.bands?.find((b) => b.id === bandId)) || null;
    const role = mine ? ('admin' as const) : ((own?.members.find((m) => m.user_id === me && m.is_active !== false)?.role as 'admin' | 'member' | undefined) ?? null);
    return {
      ...ctx,
      selectedBand: own ?? ({ id: bandId, name: '', members: [] } as unknown as NonNullable<typeof ctx.selectedBand>),
      isAdmin: role === 'admin',
      currentMemberRole: role,
    };
  }, [ctx, bandId, mine, me]);
  // Always the same wrapper: the band open in the app can change under an open editor, which keeps its work.
  return (
    <OnlyMine.Provider value={mine}>
      <BandContext.Provider value={value}>{children}</BandContext.Provider>
    </OnlyMine.Provider>
  );
};
