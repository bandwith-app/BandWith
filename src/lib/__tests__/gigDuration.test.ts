import { describe, it, expect } from 'vitest';
import { durationLabel, longerThanWindow, performanceMinutes, windowMinutes } from '@/lib/gigDuration';

const t = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));

describe('gig performance duration (247)', () => {
  it('defaults to the time from start to end, across midnight', () => {
    expect(windowMinutes('20:00', '23:30')).toBe(210);
    expect(windowMinutes('22:00', '01:30')).toBe(210);
    expect(windowMinutes('20:00:00', '23:00:00')).toBe(180);
    expect(windowMinutes('20:00', '20:00')).toBeNull();
    expect(windowMinutes('', '23:00')).toBeNull();
    expect(performanceMinutes(undefined, '20:00', '23:30')).toBe(210);
    expect(performanceMinutes(null, '', '')).toBe(120);
  });

  it('a duration set by hand wins, even 0', () => {
    expect(performanceMinutes(90, '20:00', '23:30')).toBe(90);
    expect(performanceMinutes(0, '20:00', '23:30')).toBe(0);
  });

  it('knows when the duration is longer than the time window', () => {
    expect(longerThanWindow(240, '20:00', '23:30')).toBe(true);
    expect(longerThanWindow(210, '20:00', '23:30')).toBe(false);
    expect(longerThanWindow(600, '', '')).toBe(false);
  });

  it('reads as hours and minutes', () => {
    expect(durationLabel(210, t)).toBe('3 h 30 min');
    expect(durationLabel(120, t)).toBe('2 h');
    expect(durationLabel(45, t)).toBe('45 min');
    expect(durationLabel(65, t)).toBe('1 h 5 min');
  });
});
