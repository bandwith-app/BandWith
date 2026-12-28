import type { useT } from '@/lib/i18n';
import { listWords } from './listWords';

/**
 * Third walk P1: who left the band, or was removed, is not "can't be there", as if only away that night.
 * Decided and worded here, the same everywhere: Home's next date, its Lineup box, Your turn and What changed,
 * the gig's page and its lineup sheet, an invitation, who sings what. Somebody still in the band keeps the
 * words of each place.
 */
type T = ReturnType<typeof useT>;

/** `left`: Home's lineups and an invitation (lineupLeft, lineupSoFar). `leftBand`: the gig's page (useEventMembers). */
export const hasLeft = (m: { left?: boolean; leftBand?: boolean }): boolean => !!(m.left || m.leftBand);

/** Beside or under a name. */
export const leftWord = (t: T): string => t('No longer in the band');

/** With the names: "Marta is no longer in the band", "Marta and Jonah are no longer in the band". '' for nobody. */
export function leftLine(names: readonly string[], t: T): string {
  const known = names.filter(Boolean);
  if (known.length === 0) return names.length > 0 ? leftWord(t) : '';
  return known.length === 1 ? t('{name} is no longer in the band', { name: known[0] }) : t('{names} are no longer in the band', { names: listWords(known) });
}

/** Who left, then who can't, each in their own words. */
export const absentLine = (left: readonly string[], cannot: string, t: T): string => [leftLine(left, t), cannot].filter(Boolean).join(' · ');
