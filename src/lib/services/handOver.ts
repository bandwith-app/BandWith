import { supabase } from '../supabase';
import { t } from '@/lib/i18n';
import { isDeletionHold } from '@/lib/bandMembership';

/**
 * Hand the band over (UX audit 12-15, E-1; migration 254): the caller, an
 * admin, makes an active member the admin and becomes a member, in one
 * transaction. On a plan with one admin (Free) the count never goes over, so
 * plans never block handing the band over, leaving it or deleting the account.
 */
export async function handOverAdmin(bandId: string, userId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('bw_hand_over_admin', { p_band_id: bandId, p_user_id: userId });
  if (!error) return { error: null };
  if (isDeletionHold(error)) return { error: t('A bandmate is deleting their account. Try again in a few minutes.') };
  return { error: t('Could not hand the band over. Check your connection and try again.') };
}

export interface HandOverCandidate {
  userId: string;
  name: string;
}

/** Who can take the band over: active members who are not admins, never the caller. */
export function handOverCandidates<M extends { user_id: string; role: string; is_active?: boolean | null }>(
  members: M[],
  me: string | null | undefined,
  nameOf: (m: M) => string,
): HandOverCandidate[] {
  return members
    .filter((m) => m.user_id && m.user_id !== me && m.role !== 'admin' && m.is_active !== false)
    .map((m) => ({ userId: m.user_id, name: nameOf(m) }));
}
