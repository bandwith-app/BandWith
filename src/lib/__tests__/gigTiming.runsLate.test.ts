/**
 * A show can run late: once the gig counts as over, Live stays within reach for
 * three hours after its written end, and with no end written until 6 AM.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { runsLate } from '@/lib/gigTiming';

declare const process: { env: Record<string, string | undefined> };
const zone = process.env.TZ;
process.env.TZ = 'America/New_York';
afterAll(() => {
  process.env.TZ = zone;
});

const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min);

describe('runsLate', () => {
  it('not before the gig counts as over', () => {
    const gig = { date: '2026-11-21', start: '20:30', end: '23:30', band: null };
    expect(runsLate(gig, at(2026, 11, 21, 23, 45))).toBe(false);
  });

  it('three hours after an end written before midnight', () => {
    const gig = { date: '2026-11-21', start: '20:30', end: '23:30', band: null };
    expect(runsLate(gig, at(2026, 11, 22, 0, 0))).toBe(true);
    expect(runsLate(gig, at(2026, 11, 22, 2, 29))).toBe(true);
    expect(runsLate(gig, at(2026, 11, 22, 2, 30))).toBe(false);
  });

  it('three hours after an end written past midnight', () => {
    const gig = { date: '2026-11-21', start: '22:00', end: '01:00', band: null };
    expect(runsLate(gig, at(2026, 11, 22, 0, 30))).toBe(false);
    expect(runsLate(gig, at(2026, 11, 22, 3, 59))).toBe(true);
    expect(runsLate(gig, at(2026, 11, 22, 4, 0))).toBe(false);
  });

  it('an early end is long gone by midnight', () => {
    expect(runsLate({ date: '2026-11-21', start: '15:00', end: '18:00', band: null }, at(2026, 11, 22, 0, 0))).toBe(false);
  });

  it('with no end written, until 6 AM of the next day', () => {
    const gig = { date: '2026-11-21', start: '21:00', end: null, band: null };
    expect(runsLate(gig, at(2026, 11, 22, 5, 59))).toBe(true);
    expect(runsLate(gig, at(2026, 11, 22, 6, 0))).toBe(false);
  });

  it('the nights the clocks change', () => {
    // March 14, 2027: 2 AM does not exist, three hours are still three hours.
    const spring = { date: '2027-03-13', start: '20:00', end: '23:30', band: null };
    expect(runsLate(spring, at(2027, 3, 14, 3, 29))).toBe(true);
    expect(runsLate(spring, at(2027, 3, 14, 3, 30))).toBe(false);
    // Nov 1, 2026: with no end, 6 AM by the clock on the wall.
    const fall = { date: '2026-10-31', start: '21:00', end: null, band: null };
    expect(runsLate(fall, at(2026, 11, 1, 5, 59))).toBe(true);
    expect(runsLate(fall, at(2026, 11, 1, 6, 0))).toBe(false);
  });
});
