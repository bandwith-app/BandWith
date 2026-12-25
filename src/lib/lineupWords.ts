import { t as tr } from '@/lib/i18n';

type T = typeof tr;

/**
 * One rule for who plays, on a new gig and on a new quote: Solo, Duo and Trio by the
 * number; "Full band" only when everybody in the band plays; otherwise just how many.
 */
export function lineupWords(t: T, count: number, bandSize: number): string {
  const people = count === 1 ? t('{count} musician', { count }) : t('{count} musicians', { count });
  const kind =
    count === 1 ? t('Solo') : count === 2 ? t('Duo') : count === 3 ? t('Trio') : count > 3 && count >= bandSize ? t('Full band') : null;
  return kind ? `${kind} · ${people}` : people;
}
