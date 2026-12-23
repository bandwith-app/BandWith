/**
 * What Sign in with Apple means for names and addresses.
 *
 * Apple gives the name once, at the person's first sign-in, and the person can
 * leave it out. Its rules say not to ask again for what it provides, so an
 * Apple account goes on without a name and can add one later.
 */
import type { User } from '@supabase/supabase-js';

/** The person signed in with Apple (on any device: the account keeps it). */
export const isAppleAccount = (user: Pick<User, 'app_metadata'> | null | undefined): boolean => {
  const meta = user?.app_metadata;
  return meta?.provider === 'apple' || (Array.isArray(meta?.providers) && meta.providers.includes('apple'));
};

/** "Hide My Email": Apple forwards mail sent there. A random address, so it says nothing about who it is. */
export const isHiddenAppleEmail = (email: string | null | undefined): boolean =>
  /@privaterelay\.appleid\.com$/i.test((email ?? '').trim());
