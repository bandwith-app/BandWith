import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { calc } = vi.hoisted(() => ({ calc: vi.fn() }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: calc }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: {} }));
import { placeToReach } from '@/lib/placeToReach';
import { clearOfflineCache } from '@/lib/offline/storage';
import { setTravelStart, travelStart, travelTo, travelWords } from '@/lib/travel';
import { t } from '@/lib/i18n';

// Review of 2.0, point 19: how far a gig is, where somebody is asked if they can play it.
const HOME = { label: '118 Kent Ave, Brooklyn', lat: 40.72, lng: -73.96 };

beforeEach(() => {
  localStorage.clear();
  calc.mockReset();
  calc.mockResolvedValue({ distanceKm: 38.2, durationMinutes: 45, provider: 'google' });
  setTravelStart(HOME, 'me');
});
afterEach(() => vi.useRealTimers());

describe('the place to ask a route for', () => {
  it('is the venue with its address or city, each said once', () => {
    expect(placeToReach({ venue: 'Harbor Hall', address: '12 Dock St, Beacon', city: 'Beacon' })).toBe('Harbor Hall, 12 Dock St, Beacon');
    expect(placeToReach({ venue: null, address: null, city: 'Beacon' })).toBe('Beacon');
  });
  it('is nothing for a name alone or a place to be decided', () => {
    expect(placeToReach({ venue: 'The Blue Room' })).toBe('');
    expect(placeToReach({ venue: 'TBD', address: 'TBA', city: ' ' })).toBe('');
  });
});

describe('the travel', () => {
  it('asks once per place and keeps the answer on the device', async () => {
    const [a, b] = await Promise.all([travelTo('Harbor Hall, Beacon', 'me'), travelTo('Harbor Hall, Beacon', 'me')]);
    expect(a).toEqual({ km: 38.2, minutes: 45 });
    expect(b).toEqual(a);
    await travelTo('Harbor Hall, Beacon', 'me');
    expect(calc).toHaveBeenCalledTimes(1);
    expect(calc).toHaveBeenCalledWith({ address: HOME.label, latitude: HOME.lat, longitude: HOME.lng }, { address: 'Harbor Hall, Beacon' });
  });
  it('without a route says only about how far, never a time', async () => {
    calc.mockResolvedValue({ distanceKm: 6, durationMinutes: 5, provider: 'haversine' });
    const x = await travelTo('Harbor Hall, Beacon', 'me');
    expect(x).toEqual({ km: 6 });
    expect(travelWords(x!, 'km', t)).toBe('About 6 km away');
  });
  it('with nothing to say, says nothing and asks again the next time', async () => {
    calc.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline'));
    expect(await travelTo('Nowhere, X', 'me')).toBeNull();
    expect(await travelTo('Nowhere, X', 'me')).toBeNull();
    expect(await travelTo('Nowhere, X', 'me')).toEqual({ km: 38.2, minutes: 45 });
  });
  it('another start, another route', async () => {
    await travelTo('Harbor Hall, Beacon', 'me');
    setTravelStart({ label: 'Yonkers' }, 'me');
    await travelTo('Harbor Hall, Beacon', 'me');
    expect(calc).toHaveBeenCalledTimes(2);
  });
  it('is each account’s own, and goes away whole', async () => {
    expect(travelStart('somebody-else')).toBeNull();
    expect(await travelTo('Harbor Hall, Beacon', 'somebody-else')).toBeNull();
    await travelTo('Harbor Hall, Beacon', 'me');
    setTravelStart(null, 'me');
    expect(Object.keys(localStorage).filter((k) => k.startsWith('bw:travel'))).toEqual([]);
    expect(await travelTo('Harbor Hall, Beacon', 'me')).toBeNull();
  });
  it('goes with a sign-out: the start and the routes', async () => {
    await travelTo('Harbor Hall, Beacon', 'me');
    await clearOfflineCache();
    expect(travelStart('me')).toBeNull();
    expect(Object.keys(localStorage).filter((k) => k.includes('travel'))).toEqual([]);
  });
  it('signed out while the route was on its way: nothing is written back', async () => {
    let done: (v: unknown) => void = () => {};
    calc.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const p = travelTo('Harbor Hall, Beacon', 'me');
    setTravelStart(null, 'me');
    done({ distanceKm: 1, durationMinutes: 2, provider: 'google' });
    await p;
    expect(Object.keys(localStorage).filter((k) => k.startsWith('bw:travel'))).toEqual([]);
  });
  it('reads in kilometres or miles, and never "0"', () => {
    expect(travelWords({ km: 38.2, minutes: 45 }, 'km', t)).toBe('45 min by car · 38 km');
    expect(travelWords({ km: 38.2, minutes: 95 }, 'mi', t)).toBe('1 h 35 min by car · 24 mi');
    expect(travelWords({ km: 0.3, minutes: 1 }, 'mi', t)).toBe('1 min by car · 1 mi');
  });
});
