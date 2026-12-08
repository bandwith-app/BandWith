/**
 * Which app a person opens (migration 228): the platform (ios, android, web)
 * and the installed version, sent once a session (and again after six hours)
 * so the owner's widget can count people per app and spot old builds.
 *
 * Only the platform and the version go out; the server keys them to the
 * signed-in account and shows the owner counts only. Never throws: before 228
 * is live, or offline, the call fails quietly and is tried again next time.
 */
import { supabase } from '@/lib/supabase';
import { currentPlatform, installedVersion } from '@/lib/minVersion';

export const PRESENCE_EVERY_MS = 6 * 3_600_000;

let last: { userId: string; at: number } | null = null;

export async function reportAppPresence(userId: string | null | undefined, now: number = Date.now()): Promise<void> {
  if (!userId) return;
  if (last && last.userId === userId && now - last.at < PRESENCE_EVERY_MS) return;
  try {
    const platform = currentPlatform();
    const version = await installedVersion(platform);
    const { error } = await supabase.rpc('bw_app_seen', { p_platform: platform, p_version: version });
    if (!error) last = { userId, at: now };
  } catch {
    // offline or not deployed yet: next session tries again
  }
}

/** Tests only: forget the last report. */
export function resetAppPresenceForTests(): void {
  last = null;
}
