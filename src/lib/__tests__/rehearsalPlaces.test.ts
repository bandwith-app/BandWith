import { describe, it, expect } from 'vitest';
import { recentRehearsalPlaces, isPlaceholderPlace } from '../rehearsalPlaces';

const reh = (date: string, venueName: string, venueAddress?: string) => ({
  date,
  status: 'REHEARSAL',
  eventType: 'rehearsal',
  location: venueName,
  venueName,
  venueAddress,
});

describe('recentRehearsalPlaces', () => {
  it('lists the band rehearsal places, latest first, one per place', () => {
    const places = recentRehearsalPlaces([
      reh('2026-12-01', 'Blackbox Studios', '48 Ingraham St'),
      reh('2026-12-10', 'Rivington Rehearsal', '9 Rivington St'),
      reh('2026-12-08', 'blackbox studios'),
    ]);
    expect(places).toEqual([
      { name: 'Rivington Rehearsal', address: '9 Rivington St' },
      { name: 'blackbox studios' },
    ]);
  });

  it('skips gigs, quotes and the old made-up chips', () => {
    const places = recentRehearsalPlaces([
      { date: '2026-12-12', status: 'CONFIRMED', eventType: 'gig', venueName: 'Aurora Rooftop' },
      reh('2026-12-11', 'Band HQ'),
      reh('2026-12-10', 'TBD'),
      reh('2026-12-09', 'Sede della band'),
      reh('2026-12-08', 'Band Practice Space'),
      reh('2026-12-07', 'Blackbox Studios'),
    ]);
    expect(places.map((p) => p.name)).toEqual(['Blackbox Studios']);
  });

  it('keeps at most four', () => {
    const many = ['A', 'B', 'C', 'D', 'E'].map((n, i) => reh(`2026-12-0${i + 1}`, `Studio ${n}${n}`));
    expect(recentRehearsalPlaces(many)).toHaveLength(4);
  });

  it('nothing for a band with no rehearsals yet', () => {
    expect(recentRehearsalPlaces(undefined)).toEqual([]);
  });
});

describe('isPlaceholderPlace', () => {
  it('knows TBD and the retired chips in every language, not real places', () => {
    expect(isPlaceholderPlace('')).toBe(true);
    expect(isPlaceholderPlace('Studio A')).toBe(true);
    expect(isPlaceholderPlace('Local de la banda')).toBe(true);
    expect(isPlaceholderPlace('Blackbox Studios')).toBe(false);
  });
});
