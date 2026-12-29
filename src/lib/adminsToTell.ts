/**
 * Tenth walk I3: what a member asks or answers goes to the band's admins but themselves. So the only admin
 * tells nobody, and one of several tells the others.
 */
export type AdminsTold = 'nobody' | 'others' | 'admins';

type BandLike = { id: string; members?: readonly { user_id?: string | null; role?: string | null; is_active?: boolean | null }[] | null };

/** A band not read says "the admins", as before. */
export function adminsToTell(bands: readonly BandLike[] | null | undefined, bandId: string | null | undefined, userId: string | null | undefined): AdminsTold {
  const admins = (bands?.find((b) => b.id === bandId)?.members ?? []).filter((m) => m.role === 'admin' && m.is_active !== false && !!m.user_id);
  if (!admins.some((m) => m.user_id === userId)) return 'admins';
  return admins.some((m) => m.user_id !== userId) ? 'others' : 'nobody';
}

/** "Done. …": `nobody` is what to say when there was no one to tell. */
export const adminsToldText = (t: (key: string) => string, who: AdminsTold, nobody: string): string =>
  who === 'nobody' ? nobody : who === 'others' ? t('Done. The other admins were told.') : t('Done. The band’s admins were told.');
