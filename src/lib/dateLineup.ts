import type { ResolvedMember } from '@/app/components/event/parts';
import type { DateHoldAnswerRow } from '@/lib/dateHolds';
import { personInitials } from '@/lib/personName';

export type DateLineupRow = ResolvedMember & {
  /** Asked about the date, but not on this gig's lineup. */
  offLineup?: boolean;
  /** Their answer was not read (yet): no word is made up for them. */
  unread?: boolean;
};

const WORD = { free: 'confirmed', busy: 'declined' } as const;

/**
 * The lineup of a gig not confirmed yet: each person's word is their answer about the date
 * (event_hold_answers, 178). The lineup's own status is not one: answering never writes it, and a
 * gig turned back into a possible one keeps the old. Only admins, who are not asked, have it alone.
 * After the lineup, the people asked who are not on it: first who answered.
 */
export function dateLineup(lineup: readonly ResolvedMember[], answers: readonly DateHoldAnswerRow[] | null, me?: string): DateLineupRow[] {
  const of = new Map((answers ?? []).map((a) => [a.userId, a]));
  const rows = lineup.map((m): DateLineupRow => {
    if (m.leftBand || !m.userId) return m;
    const a = of.get(m.userId);
    if (a) return { ...m, status: a.answer ? WORD[a.answer] : 'pending' };
    return answers || m.userId === me ? m : { ...m, status: 'pending', unread: true };
  });
  const on = new Set(lineup.map((m) => m.userId));
  const others = (answers ?? [])
    .filter((a) => !on.has(a.userId))
    .sort((a, b) => Number(!a.answer) - Number(!b.answer) || a.name.localeCompare(b.name))
    .map((a): DateLineupRow => ({
      userId: a.userId, name: a.name, initials: personInitials({ full_name: a.name }), role: '', fee: 0,
      status: a.answer ? WORD[a.answer] : 'pending', offLineup: true,
    }));
  return [...rows, ...others];
}
