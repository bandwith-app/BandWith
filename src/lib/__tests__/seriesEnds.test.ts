import { describe, it, expect } from 'vitest';
import { defaultSeriesEnd, extendedSeriesEnd, readSeriesEnd, seriesEndingSoon, seriesSpan, withSeriesEnd } from '../seriesEnds';

/** Owner request Dec 15: "Ends: never / on a date / after N times". */
const weekly = { frequency: 'weekly', interval: 1 };

describe('series ends', () => {
  it('a new series ends after 3 months: 13 Tuesdays, Dec 22 – Mar 16', () => {
    const end = defaultSeriesEnd('2026-12-22');
    expect(end).toEqual({ mode: 'on', until: '2027-03-22' });
    const rule = withSeriesEnd(weekly, end, '2026-12-22');
    expect(seriesSpan('2026-12-22', rule)).toEqual({ count: 13, first: '2026-12-22', last: '2027-03-16' });
  });

  it('after N times writes count (repeats after the first) and the last day', () => {
    const rule = withSeriesEnd(weekly, { mode: 'after', times: 10 }, '2026-12-22');
    expect(rule).toMatchObject({ count: 9, until: '2027-02-23' });
    expect(readSeriesEnd(rule)).toEqual({ mode: 'after', times: 10 });
    expect(seriesSpan('2026-12-22', rule)?.count).toBe(10);
  });

  it('never takes the end out and keeps deleted dates', () => {
    const rule = withSeriesEnd({ ...weekly, until: '2027-01-01', count: 3, skip_dates: ['2026-12-29'] }, { mode: 'never' }, '2026-12-22');
    expect(rule).toEqual({ ...weekly, skip_dates: ['2026-12-29'], until: null, count: null });
    expect(readSeriesEnd(rule)).toEqual({ mode: 'never' });
    expect(seriesSpan('2026-12-22', rule)).toBeNull();
  });

  it('a series saved without an end stays without one', () => {
    expect(readSeriesEnd(weekly)).toEqual({ mode: 'never' });
  });

  it('a deleted date is not counted in the summary', () => {
    const rule = { ...withSeriesEnd(weekly, { mode: 'on', until: '2027-01-12' }, '2026-12-22'), skip_dates: ['2026-12-29'] };
    expect(seriesSpan('2026-12-22', rule)).toEqual({ count: 3, first: '2026-12-22', last: '2027-01-12' });
  });

  it('ends in 2 weeks: its last date; later or over: nothing', () => {
    const rule = withSeriesEnd(weekly, { mode: 'on', until: '2027-01-12' }, '2026-12-22');
    expect(seriesEndingSoon('2026-12-22', rule, '2026-12-30')).toBe('2027-01-12');
    expect(seriesEndingSoon('2026-12-22', rule, '2026-12-20')).toBeNull();
    expect(seriesEndingSoon('2026-12-22', rule, '2027-01-13')).toBeNull();
    expect(seriesEndingSoon('2026-12-22', weekly, '2026-12-30')).toBeNull();
  });

  it('extend: 3 more months past the last date, same kind of end', () => {
    const on = withSeriesEnd(weekly, { mode: 'on', until: '2027-01-12' }, '2026-12-22');
    expect(extendedSeriesEnd('2026-12-22', on)).toEqual({ mode: 'on', until: '2027-04-12' });
    const after = withSeriesEnd(weekly, { mode: 'after', times: 4 }, '2026-12-22');
    expect(extendedSeriesEnd('2026-12-22', after)).toEqual({ mode: 'after', times: 16 }) // Dec 22 … Apr 6;
  });

  it('a new series ends on its last date, not on the day three months are up', () => {
    // Wednesday Nov 18: three months are up on Thursday Feb 18; the last rehearsal is Wednesday Feb 17.
    expect(defaultSeriesEnd('2026-11-18', { frequency: 'weekly', interval: 1 })).toEqual({ mode: 'on', until: '2027-02-17' });
    expect(defaultSeriesEnd('2026-11-18', { frequency: 'weekly', interval: 2 })).toEqual({ mode: 'on', until: '2027-02-10' });
    expect(defaultSeriesEnd('2026-11-18', { frequency: 'monthly', interval: 1 })).toEqual({ mode: 'on', until: '2027-02-18' });
  });
});
