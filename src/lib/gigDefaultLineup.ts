/**
 * A new gig's starting lineup: the band's usual one, not just you (owner,
 * Dec 15). Easy to change in the wizard; the residency form reuses it.
 *
 *   1. the lineup of the last gig you created for this band (this device),
 *      keeping only people still in the band;
 *   2. else the band's core lineup: its first `core_members_count` members
 *      (price list), you among them, as the lineup presets pick;
 *   3. else just you.
 */
import { lineupPresetMembers } from '@/lib/lineupPresets';

const key = (bandId: string) => `bw-last-gig-lineup:${bandId}`;

export interface DefaultLineupInput {
  /** The band's members, in the order the lineup presets use. */
  memberIds: readonly string[];
  currentUserMemberId?: string | null;
  /** The last gig's lineup (lastGigLineup), if any. */
  lastUsed?: readonly string[] | null;
  /** The band's core lineup size (band pricing core_members_count). */
  coreCount?: number | null;
}

export function defaultGigLineup({ memberIds, currentUserMemberId, lastUsed, coreCount }: DefaultLineupInput): string[] {
  const inBand = new Set(memberIds);
  const last = (lastUsed ?? []).filter((id, i, all) => inBand.has(id) && all.indexOf(id) === i);
  if (last.length > 0) return last;
  if (coreCount && coreCount > 0 && memberIds.length > 0) return lineupPresetMembers(coreCount, memberIds, currentUserMemberId);
  return currentUserMemberId ? [currentUserMemberId] : [];
}

/** The lineup of the last gig created for this band on this device. */
export function lastGigLineup(bandId: string | null | undefined): string[] | null {
  if (!bandId) return null;
  try {
    const raw = localStorage.getItem(key(bandId));
    const v = raw ? JSON.parse(raw) : null;
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : null;
  } catch {
    return null;
  }
}

/** Remembers a created gig's lineup (member ids) as the band's usual one. */
export function rememberGigLineup(bandId: string | null | undefined, memberIds: readonly string[]): void {
  if (!bandId || memberIds.length === 0) return;
  try {
    localStorage.setItem(key(bandId), JSON.stringify([...new Set(memberIds)]));
  } catch {
    /* storage full or off: the core lineup is the default then */
  }
}
