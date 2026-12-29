// Eighth walk A2: an empty time opened on 8 PM whatever the gig's times, and one tap saved it.
import { describe, expect, it } from 'vitest';
import { likelyTime, suggestTime } from '../timeSuggest';

const gig = { show: '20:00', end: '23:30' };

describe('suggestTime', () => {
  it('curfew opens on the end, or on the show and its length', () => {
    expect(suggestTime('curfew', gig)).toBe('23:30');
    expect(suggestTime('curfew', { show: '22:00', minutes: 90 })).toBe('23:30');
    expect(suggestTime('curfew', { show: '22:00' })).toBe('01:00');
  });
  it('doors an hour before the show', () => expect(suggestTime('doors', gig)).toBe('19:00'));
  it('load-in and soundcheck before the show, in order', () => {
    expect(suggestTime('loadIn', gig)).toBe('17:00');
    expect(suggestTime('loadIn', { ...gig, soundcheck: '16:00' })).toBe('15:00');
    expect(suggestTime('soundcheck', gig)).toBe('18:00');
    expect(suggestTime('soundcheck', { ...gig, loadIn: '19:00' })).toBe('19:30');
  });
  it('the end after the show', () => expect(suggestTime('end', { show: '23:00' })).toBe('02:00'));
  it('no show time: nothing to go by', () => {
    expect(suggestTime('curfew', {})).toBeUndefined();
    expect(suggestTime('doors', { end: '23:00' })).toBeUndefined();
  });
});

// Walk 8, after A2: the quick buttons under a curfew still said 6 PM to 8:30 PM, show times.
describe('likelyTime: the four quick buttons', () => {
  const quick = (f: Parameters<typeof likelyTime>[0], k: Parameters<typeof likelyTime>[1] = gig) => likelyTime(f, k).quickTimes;
  it('around the time the wheel opens on, past midnight going round', () => {
    expect(likelyTime('curfew', gig)).toEqual({ opensOn: '23:30', quickTimes: ['23:00', '23:30', '00:00', '01:00'] });
    expect(quick('end')).toEqual(['22:30', '23:00', '23:30', '00:00']);
  });
  it('before the show for what comes before it', () => {
    expect(quick('doors')).toEqual(['18:00', '18:30', '19:00', '19:30']);
    expect(quick('loadIn')).toEqual(['16:00', '16:30', '17:00', '18:00']);
    expect(quick('soundcheck')).toEqual(['17:00', '17:30', '18:00', '18:30']);
  });
  it('no show time: the picker keeps its own', () => expect(likelyTime('curfew', {})).toEqual({}));
});
