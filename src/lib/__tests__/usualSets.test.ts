/**
 * F6 (the walk, Dec 27): a new quote said "2 sets of 120 min", four hours of music for a night of 8:00 to 11:30 PM,
 * and the client read it. Nobody had chosen it.
 */
import { describe, expect, it, vi } from 'vitest';
import { pickUsualSets, SET_MINUTES, setsThatFit, shorterSets, startingSets } from '@/lib/usualSets';
import { windowMinutes } from '@/lib/gigDuration';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('the sets a quote starts with', () => {
  it('are three sets of 45 when the night has room for them and their two breaks', () => {
    expect(setsThatFit(windowMinutes('20:00', '23:30'))).toEqual({ count: 3, minutes: 45 });
    expect(setsThatFit(165)).toEqual({ count: 3, minutes: 45 });
    expect(setsThatFit(null)).toEqual({ count: 3, minutes: 45 });
    // An hour and a half: never 2 h 15 of music.
    expect(setsThatFit(150)).toEqual({ count: 2, minutes: 60 });
    expect(setsThatFit(90)).toEqual({ count: 1, minutes: 90 });
  });
  it('fit the hours with a break between them, whatever the hours', () => {
    expect(setsThatFit(120)).toEqual({ count: 2, minutes: 45 });
    expect(setsThatFit(60)).toEqual({ count: 1, minutes: 60 });
    expect(setsThatFit(windowMinutes('22:00', '02:00'))).toEqual({ count: 3, minutes: 45 });
    for (let night = 30; night <= 720; night += 15) {
      const s = setsThatFit(night);
      expect(s.count * s.minutes + (s.count - 1) * 15, String(night)).toBeLessThanOrEqual(night);
    }
  });
  it('are the band’s own from its latest quote, never the old four hours in three and a half', () => {
    const old = { number_of_sets: 2, set_duration_minutes: 120, event_time_start: '20:00:00', event_time_end: '23:30:00' };
    const own = { number_of_sets: 3, set_duration_minutes: 45, event_time_start: '20:00:00', event_time_end: '23:30:00' };
    expect(pickUsualSets([old, { number_of_sets: null }, own])).toEqual({ count: 3, minutes: 45 });
    expect(pickUsualSets([old])).toBeNull();
    expect(startingSets({ count: 3, minutes: 45 }, 210)).toEqual({ count: 3, minutes: 45 });
    // Two hours: the usual three sets don't fit.
    expect(startingSets({ count: 3, minutes: 45 }, 120)).toEqual({ count: 2, minutes: 45 });
  });
  it('shorten with the night, keeping how many', () => {
    expect(shorterSets({ count: 3, minutes: 60 }, 210)).toEqual({ count: 3, minutes: 60 });
    expect(shorterSets({ count: 3, minutes: 60 }, 150)).toEqual({ count: 3, minutes: 30 });
    expect(shorterSets({ count: 8, minutes: 60 }, 60)).toEqual({ count: 2, minutes: 15 });
    expect(shorterSets({ count: 2, minutes: 120 }, null)).toEqual({ count: 2, minutes: 120 });
    expect(SET_MINUTES).toContain(shorterSets({ count: 1, minutes: 240 }, 10).minutes);
  });
});
