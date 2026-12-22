/**
 * Dec 20 feedback #75, review B1: a cancelled gig that was made from a quote
 * still has quote_id set. It is the gig (cancelled), never a quote: the server
 * says so too (bw_event_quote_private is false for a cancelled row).
 */
import { describe, it, expect } from 'vitest';
import { mapEventStatus, isQuoteRow, isCancelledGig } from '../eventStatus';
import { eventKindOf } from '@/app/components/bw/EventMark';
import { toDatePickerEvents } from '@/app/components/ui/DatePicker';
import { monthStats } from '@/app/components/duo/modes/PlannerMode';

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

// Re-review M2: outside its card too, a cancelled gig is CANCELLED, never a draft or a quote.
describe('a cancelled gig outside its card', () => {
  it('isCancelledGig reads the app item and the events row; a rehearsal is not a gig', () => {
    expect(isCancelledGig({ status: 'DRAFT', cancelled: true })).toBe(true);
    expect(isCancelledGig({ status: 'cancelled', event_type: 'gig' })).toBe(true);
    expect(isCancelledGig({ status: 'DRAFT' })).toBe(false);
    expect(isCancelledGig({ status: 'REHEARSAL', cancelled: true })).toBe(false);
  });
  it('its mark is the neutral one, not the quote colour', () => {
    expect(eventKindOf({ status: 'DRAFT', cancelled: true } as never)).toBe('past');
    expect(eventKindOf({ status: 'cancelled', event_type: 'gig' })).toBe('past');
  });
  it('the date picker does not say the day has a gig, and the planner keeps the weekend free', () => {
    expect(toDatePickerEvents([{ date: '2026-12-12', status: 'DRAFT', band_id: 'b', cancelled: true } as never])).toEqual([]);
    const cancelled = [{ id: '1', title: 'x', date: '2026-12-12', kind: 'past' as const, cancelled: true }];
    expect(monthStats(cancelled, new Date(2026, 11, 1)).freeWeekends).toBe(monthStats([], new Date(2026, 11, 1)).freeWeekends);
  });
});
