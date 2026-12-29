// Eighth walk A2: an empty time opened on 8 PM whatever the gig's times, and one tap saved it.
import { describe, expect, it } from 'vitest';
import { suggestTime } from '../timeSuggest';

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
