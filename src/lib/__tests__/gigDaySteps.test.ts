import { describe, expect, it } from 'vitest';
import { dayMoment, daySteps, withVenueTimes } from '../gigDaySteps';

// The gig on its day (2.0): the next step first, big.
const at = (h: number, m = 0, day = 28) => new Date(2026, 10, day, h, m);
const steps = daySteps('2026-11-28', { loadIn: '17:00', soundcheck: '18:30', show: '21:00', end: '00:30' });

describe('the next step of the day of the gig', () => {
  it('in order; an end past midnight is the day after', () => {
    expect(steps.map((s) => s.key)).toEqual(['loadIn', 'soundcheck', 'show', 'end']);
    expect(steps[3].at).toEqual(at(0, 30, 29));
  });
  it('a time nobody set is left out, never made up', () => {
    expect(daySteps('2026-11-28', { loadIn: '17:00', show: '21:00' }).map((s) => s.key)).toEqual(['loadIn', 'show']);
    expect(dayMoment(daySteps('2026-11-28', {}))).toBeNull();
  });
  it('load-in in 2 hours, then the soundcheck, then the show', () => {
    expect(dayMoment(steps, at(15))).toMatchObject({ kind: 'next', step: { key: 'loadIn' }, minutes: 120 });
    expect(dayMoment(steps, at(17))).toMatchObject({ kind: 'next', step: { key: 'soundcheck' }, minutes: 90 });
    expect(dayMoment(steps, at(20, 59))).toMatchObject({ kind: 'next', step: { key: 'show' }, minutes: 1 });
  });
  it('on stage until the end, also past midnight; then over', () => {
    expect(dayMoment(steps, at(23))).toMatchObject({ kind: 'on', until: { key: 'end' } });
    expect(dayMoment(steps, at(0, 10, 29))).toMatchObject({ kind: 'on' });
    expect(dayMoment(steps, at(0, 30, 29))).toMatchObject({ kind: 'over' });
  });
  it('no end set: on stage, with no "until"', () => {
    expect(dayMoment(daySteps('2026-11-28', { show: '21:00' }), at(22))).toEqual({ kind: 'on', until: null });
  });
});

describe('withVenueTimes', () => {
  const keys = (venue: { doors?: string; curfew?: string }, s = steps) => withVenueTimes('2026-11-28', s, venue).map((x) => x.key);
  it('puts the doors before the show and the curfew after the end, past midnight too', () => {
    expect(keys({ doors: '20:00', curfew: '01:00' })).toEqual(['loadIn', 'soundcheck', 'doors', 'show', 'end', 'curfew']);
    expect(keys({ doors: '18:00', curfew: '23:30' })).toEqual(['loadIn', 'doors', 'soundcheck', 'show', 'curfew', 'end']);
  });
  it('adds nothing nobody wrote', () => expect(keys({})).toEqual(['loadIn', 'soundcheck', 'show', 'end']));
});
