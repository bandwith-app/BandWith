import { describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ events: [] as object[], quotes: [] as object[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: 'events' | 'quotes') => {
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'neq', 'not', 'order']) q[k] = () => q;
      q.limit = async () => ({ data: db[table], error: null });
      return q;
    },
  },
}));

import { getRecentVenues, hqPlaceLabel, isPlaceholderVenue, pickRecentVenues, venueRouteQuery } from '../recentVenues';

describe('getRecentVenues', () => {
  it('a gig\u2019s "IT" is the table\u2019s own, never the place\u2019s country; a quote\u2019s country counts', async () => {
    db.events = [
      { venue_name: 'Dune House', venue_city: 'Montauk', venue_country: 'IT', event_date: '2026-10-28' },
      { venue_name: 'Liberty Hall', venue_city: 'Jersey City', venue_country: 'IT', event_date: '2027-01-07' },
    ];
    db.quotes = [{ venue_name: 'Liberty Hall', venue_city: 'Jersey City', venue_country: 'US', event_date: '2026-12-01' }];
    const venues = await getRecentVenues('band-1');
    expect(venues.map((v) => [v.name, v.country])).toEqual([['Liberty Hall', 'US'], ['Dune House', undefined]]);
    expect(venueRouteQuery(venues[1])).toBe('Dune House, Montauk');
  });
});

describe('pickRecentVenues', () => {
  it('latest first, deduplicated by name and city, at most five', () => {
    const rows = [
      { venue_name: 'Blue Lantern', venue_city: 'New York', at: '2026-11-30' },
      { venue_name: 'Liberty Hall', venue_city: 'Jersey City', at: '2027-01-07' },
      { venue_name: 'blue lantern ', venue_city: 'new york', at: '2026-12-01' },
      { venue_name: 'Glenwood Manor', venue_address: '14 Orchard Rd', venue_city: 'Rhinebeck', at: '2026-11-21' },
      { venue_name: 'Pier 17 Loft', venue_city: 'New York', at: '2026-12-13' },
      { venue_name: 'Dune House', venue_city: 'Montauk', at: '2026-10-28' },
      { venue_name: 'Riverside Bandshell', venue_city: 'Hoboken', at: '2026-11-10' },
    ];
    expect(pickRecentVenues(rows).map(v => v.name)).toEqual([
      'Liberty Hall',
      'Pier 17 Loft',
      'blue lantern',
      'Glenwood Manor',
      'Riverside Bandshell',
    ]);
  });

  it('the same name in another city is another venue', () => {
    const v = pickRecentVenues([
      { venue_name: 'The Loft', venue_city: 'Brooklyn', at: '2026-12-02' },
      { venue_name: 'The Loft', venue_city: 'Hoboken', at: '2026-12-01' },
    ]);
    expect(v.map(x => x.city)).toEqual(['Brooklyn', 'Hoboken']);
  });

  it('skips TBD, empty names and the retired shortcut chips', () => {
    const v = pickRecentVenues([
      { venue_name: 'TBD', at: '2027-01-01' },
      { venue_name: 'Main Stage', at: '2027-01-01' },
      { venue_name: 'Private Venue', at: '2027-01-01' },
      { venue_name: '  ', at: '2027-01-01' },
      { venue_name: null, at: '2027-01-01' },
      { venue_name: 'Greenpoint Loft', venue_city: 'Brooklyn', at: '2026-12-26' },
    ]);
    expect(v).toEqual([{ name: 'Greenpoint Loft', city: 'Brooklyn', address: undefined, country: undefined }]);
  });

  it('isPlaceholderVenue is case-insensitive', () => {
    expect(isPlaceholderVenue('tbd')).toBe(true);
    expect(isPlaceholderVenue('MAIN STAGE')).toBe(true);
    expect(isPlaceholderVenue('Brooklyn Bowl')).toBe(false);
  });
});

describe('venueRouteQuery', () => {
  it('asks for the street when there is one, else the name', () => {
    expect(venueRouteQuery({ name: 'Glenwood Manor', address: '14 Orchard Rd', city: 'Rhinebeck', country: 'USA' })).toBe(
      '14 Orchard Rd, Rhinebeck, USA',
    );
    expect(venueRouteQuery({ name: 'Pier 17 Loft', city: 'New York' })).toBe('Pier 17 Loft, New York');
  });
});

describe('hqPlaceLabel', () => {
  it.each([
    ['123 Atlantic Ave, Brooklyn, NY 11201, USA', 'Brooklyn, NY'],
    ['212 Water St, Brooklyn, NY 11201', 'Brooklyn, NY'],
    ['Hoboken, NJ, United States', 'Hoboken, NJ'],
    ['Brooklyn', 'Brooklyn'],
    ['Via Roma 12, 20121 Milano MI, Italia', 'Milano MI'],
    ['', ''],
  ])('%s → %s', (address, label) => {
    expect(hqPlaceLabel(address)).toBe(label);
  });
});
