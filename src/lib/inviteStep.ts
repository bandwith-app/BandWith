import { useCallback, useState } from 'react';

/**
 * "Invite the band" on Home, for a band of one with dates: the leader can put it away. It comes back
 * once, a week later; put away again, it is over (Members always has Invite member).
 * Not under `bw:`: a sign-out would bring it back.
 */
const KEY = (userId: string, bandId: string) => `bw-invite-step:${userId}:${bandId}`;
const WEEK_MS = 7 * 86_400_000;

interface PutAway { at: number; times: number }

function read(key: string): PutAway | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<PutAway> | null;
    return v && typeof v.at === 'number' && typeof v.times === 'number' ? { at: v.at, times: v.times } : null;
  } catch {
    return null;
  }
}

export function inviteStepAway(userId: string, bandId: string, now = Date.now()): boolean {
  const v = read(KEY(userId, bandId));
  return !!v && (v.times > 1 || Math.abs(now - v.at) < WEEK_MS);
}

export function putInviteStepAway(userId: string, bandId: string, now = Date.now()): void {
  const key = KEY(userId, bandId);
  try {
    localStorage.setItem(key, JSON.stringify({ at: now, times: (read(key)?.times ?? 0) + 1 }));
  } catch {
    /* storage blocked: away until the app is opened again */
  }
}

export function useInviteStepAway(userId: string | null | undefined, bandId: string | null | undefined): [boolean, () => void] {
  // Put away in this run: also where nothing can be kept.
  const [now, setNow] = useState<string | null>(null);
  const away = !!userId && !!bandId && (now === `${userId}:${bandId}` || inviteStepAway(userId, bandId));
  const put = useCallback(() => {
    if (!userId || !bandId) return;
    putInviteStepAway(userId, bandId);
    setNow(`${userId}:${bandId}`);
  }, [userId, bandId]);
  return [away, put];
}
