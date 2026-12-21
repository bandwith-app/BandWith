/**
 * Dec 20 feedback #75, review B1: a cancelled gig that was made from a quote
 * still has quote_id set. It is the gig (cancelled), never a quote: the server
 * says so too (bw_event_quote_private is false for a cancelled row).
 */
import { describe, it, expect } from 'vitest';
import { mapEventStatus, isQuoteRow } from '../eventStatus';

const row = (over: Record<string, unknown>) => ({ event_type: 'gig', status: 'confirmed', quote_id: null, ...over }) as never;

describe('mapEventStatus', () => {
  it('a cancelled gig with quote_id is DRAFT (cancelled), not QUOTE', () => {
    expect(mapEventStatus(row({ status: 'cancelled', quote_id: 'q-1' }))).toBe('DRAFT');
    expect(mapEventStatus(row({ status: 'Cancelled', quote_id: 'q-1' }))).toBe('DRAFT');
  });
  it('a cancelled row of event_type quote is cancelled too', () => {
    expect(mapEventStatus(row({ status: 'cancelled', event_type: 'quote' }))).toBe('DRAFT');
  });
  it('real quotes are still quotes', () => {
    expect(mapEventStatus(row({ status: 'tentative', quote_id: 'q-1' }))).toBe('QUOTE');
    expect(mapEventStatus(row({ status: 'draft', quote_id: 'q-1' }))).toBe('QUOTE');
    expect(mapEventStatus(row({ status: 'quoted' }))).toBe('QUOTE');
  });
  it('a confirmed gig from a quote is CONFIRMED', () => {
    expect(mapEventStatus(row({ status: 'confirmed', quote_id: 'q-1' }))).toBe('CONFIRMED');
  });
});

describe('isQuoteRow (the push screen and Delete use it)', () => {
  it('a cancelled gig with quote_id is not a quote', () => {
    expect(isQuoteRow({ status: 'cancelled', quote_id: 'q-1' })).toBe(false);
    expect(isQuoteRow({ status: 'canceled', quote_id: 'q-1', event_type: 'quote' })).toBe(false);
  });
  it('confirmed and completed gigs are not quotes', () => {
    expect(isQuoteRow({ status: 'confirmed', quote_id: 'q-1' })).toBe(false);
    expect(isQuoteRow({ status: 'completed', quote_id: 'q-1' })).toBe(false);
  });
  it('a quote date is', () => {
    expect(isQuoteRow({ status: 'tentative', quote_id: 'q-1' })).toBe(true);
    expect(isQuoteRow({ status: 'draft', quote_id: 'q-1' })).toBe(true);
    expect(isQuoteRow({ status: 'draft', event_type: 'quote' })).toBe(true);
  });
});
