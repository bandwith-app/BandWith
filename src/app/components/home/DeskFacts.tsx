import React from 'react';
import { useT } from '@/lib/i18n';
import { money } from '@/lib/currency';
import { lineupPlaces } from '@/lib/readiness';
import { withCovers } from '@/lib/covers';
import { useGigReadinessState, type ReadinessGig } from '@/app/hooks/useGigReadiness';
import { lineupNo, readinessItemLabel } from '@/app/components/event/ReadinessSection';
import type { DayPerson } from './HomeDay';

/**
 * The Duo standing like a laptop: under the next date, on its upright half, what Home open as a book
 * says beside it. For who runs it, how many are in and what is still missing; for a member, their
 * answer and their fee; on a gig as a sub, whose band it is. To read, not to touch.
 */
export const DeskFacts: React.FC<{
  /** The gig's checks, for its admins; a rehearsal has none. */
  gig: ReadinessGig | null;
  lineup?: DayPerson[];
  runs: boolean;
  answer?: string;
  fee?: number;
  feeCurrency?: string | null;
  /** As a sub: whose gig it is. */
  band?: string;
}> = ({ gig, lineup, runs, answer, fee, feeCurrency, band }) => {
  const t = useT();
  const { readiness, covers } = useGigReadinessState(runs ? gig : null, lineup, runs, runs && !!gig);
  const people = lineup && (covers ? withCovers(lineup, covers) : lineup);
  const said = (answer || '').toLowerCase();
  const lines: string[] = [];
  if (band) lines.push(band);
  if (runs) {
    const item = readiness?.items.find((i) => i.key === 'lineup');
    if (people?.length) lines.push([t('{done} of {total} in', item?.count ?? lineupPlaces(people)), item ? lineupNo(item, t) : ''].filter(Boolean).join(' · '));
    else if (people && gig) lines.push(t('No musicians on the lineup yet'));
    const todo = readiness?.items.filter((i) => !i.done && i.key !== 'lineup') ?? [];
    if (todo.length > 0) lines.push(`${t('Still missing')}: ${todo.map((i) => readinessItemLabel(i, t)).join(' · ')}`);
    else if (readiness) lines.push(t('Nothing else is missing'));
  } else {
    const mine = said === 'confirmed' ? t('You\'re in') : said === 'declined' ? t('Can\'t make it') : said === 'maybe' ? t('Maybe') : answer !== undefined ? t('No answer yet') : '';
    const pay = fee ? t('Your fee {amount}', { amount: money(fee, 'auto', feeCurrency) }) : '';
    if (mine || pay) lines.push([mine, pay].filter(Boolean).join(' · '));
  }
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col gap-1" data-testid="desk-facts">
      {lines.map((line) => <p key={line} className="bw-body-lg [overflow-wrap:anywhere]">{line}</p>)}
    </div>
  );
};
