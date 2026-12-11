import { getSessionOfflineSafe } from './supabase';

/** The person signed in on this device, without the network (the saved session). */
export async function sessionUserId(): Promise<string | null> {
  try {
    return (await getSessionOfflineSafe()).session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export const newLocalId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16));
