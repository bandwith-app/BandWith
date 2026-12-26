import { describe, it, expect, vi } from 'vitest';
import appSrc from '@/app/AuthenticatedApp.tsx?raw';
import quotesSrc from '@/lib/services/quotes.ts?raw';

// Hub fix: a quote saved with no venue writes no "TBD" to the database (the
// quote, its date-on-hold event, the gig). Where it is shown with no venue
// (client page, PDF) it says "TBD" in the client's language.

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));

import { appQuoteToDbRecord } from '../quotes';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { pdfVenueFact } from '../quotePdf';

describe('no venue: nothing written as "TBD"', () => {
  it('the quote row: an empty venue is null (an edit clears it); not given, untouched', () => {
    expect(appQuoteToDbRecord({ clientName: 'Maya Chen', venueName: '' }, 'b1').venue_name).toBeNull();
    expect(appQuoteToDbRecord({ clientName: 'Maya Chen' }, 'b1').venue_name).toBeUndefined();
    expect(appQuoteToDbRecord({ clientName: 'Maya Chen', venueName: 'Liberty Hall' }, 'b1').venue_name).toBe('Liberty Hall');
  });
  // The table writes 'IT' for a quote sent with no country: the draft of a band with none came back as Italy.
  it('no country picked: null, so the draft doesn\u2019t come back as Italy; not given, untouched', () => {
    expect(appQuoteToDbRecord({ clientName: 'Maya Chen', venueCountry: '' }, 'b1').venue_country).toBeNull();
    expect(appQuoteToDbRecord({ clientName: 'Maya Chen' }, 'b1').venue_country).toBeUndefined();
    expect(appQuoteToDbRecord({ clientName: 'Maya Chen', venueCountry: 'US' }, 'b1').venue_country).toBe('US');
  });
  it('the date-on-hold event (new quote and its later saves) never gets the word', () => {
    expect(appSrc).not.toMatch(/venueName \|\| 'TBD'/);
    expect(quotesSrc).not.toMatch(/venueName \|\| 'TBD'/);
  });
});

describe('no venue: shown as "TBD" in the client\u2019s language', () => {
  it('client page: "da definire" in Italian, also for an older quote saved as "TBD"', () => {
    expect(buildClientQuoteSnapshot({ clientName: 'Maya Chen', venueName: '' }, 'it').venue).toBe('da definire');
    expect(buildClientQuoteSnapshot({ clientName: 'Maya Chen', venueName: 'TBD' }, 'it').venue).toBe('da definire');
    expect(buildClientQuoteSnapshot({ clientName: 'Maya Chen', venueName: '' }, 'en').venue).toBe('TBD');
  });
  it('client page: with a city and no venue, the city alone', () => {
    const snap = buildClientQuoteSnapshot({ clientName: 'Maya Chen', venueName: '', venueCity: 'Brooklyn' }, 'it');
    expect(snap.venue).toBeNull();
    expect(snap.city).toBe('Brooklyn');
  });
  it('PDF: "Locale: da definire" in Italian; the city alone when there is one; the venue when set', () => {
    expect(pdfVenueFact({ venueName: '' }, 'it')).toEqual(['Locale', 'da definire']);
    expect(pdfVenueFact({ venueName: 'TBD' }, 'it')).toEqual(['Locale', 'da definire']);
    expect(pdfVenueFact({ venueName: '', venueCity: 'Brooklyn' }, 'it')).toEqual(['Città', 'Brooklyn']);
    expect(pdfVenueFact({ venueName: 'Liberty Hall', venueCity: 'Jersey City' }, 'en')).toEqual(['Venue', 'Liberty Hall', 'Jersey City']);
  });
});
