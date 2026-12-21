import type { QuoteMusician } from '@/app/data/quotes';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 12-20 #294: the same person in two lineup entries. A saved quote's musician
 * comes back with their profile id as `id` (dbQuoteToAppQuote), the band's
 * roster has the membership row's id: the profile (`userId`) says who it is.
 */
export const sameQuoteMusician = (
  a: Pick<QuoteMusician, 'id' | 'userId'>,
  b: Pick<QuoteMusician, 'id' | 'userId'>,
): boolean =>
  (!!a.id && a.id === b.id) ||
  (typeof a.userId === 'string' && typeof b.userId === 'string' && UUID_RE.test(a.userId) && a.userId.toLowerCase() === b.userId.toLowerCase());

/** 12-20 #294: a lineup with nobody twice (the first entry of a person stays). */
export const uniqueQuoteMusicians = <T extends Pick<QuoteMusician, 'id' | 'userId'>>(list: T[]): T[] =>
  list.filter((m, i) => list.findIndex((o) => sameQuoteMusician(o, m)) === i);
