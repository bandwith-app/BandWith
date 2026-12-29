import { describe, expect, it } from 'vitest';
import { daySteps } from '@/lib/gigDaySteps';
import { dayButton, leaveFor, rehearsingNow, stillToArrive, stillToGetIn } from '@/lib/leaveBy';

const DAY = '2026-11-21';
const at = (h: number, m = 0, d = 21) => new Date(2026, 10, d, h, m);
const all = daySteps(DAY, { loadIn: '15:00', soundcheck: '16:30', show: '20:30', end: '00:30' });
const can = { directions: true, live: true };

describe('when to leave', () => {
  it('is for the first time of the day, with the time to spare, down to five minutes', () => {
    expect(leaveFor(all, 120, 15)?.at).toEqual(at(12, 45));
    expect(leaveFor(all, 121, 15)?.at).toEqual(at(12, 40));
    expect(leaveFor(all, 120, 0)?.at).toEqual(at(13));
    expect(leaveFor(daySteps(DAY, { show: '20:30' }), 60, 30)).toMatchObject({ at: at(19), step: { key: 'show' } });
  });
  it('is the day before for a long way', () => {
    expect(leaveFor(daySteps(DAY, { loadIn: '07:00' }), 600, 0)?.at).toEqual(at(21, 0, 20));
  });
  it('is not made up without a route or a time', () => {
    expect(leaveFor(all, null, 15)).toBeNull();
    expect(leaveFor(all, undefined, 15)).toBeNull();
    expect(leaveFor([], 60, 15)).toBeNull();
    expect(leaveFor(daySteps(DAY, { end: '23:00' }), 60, 15)).toBeNull();
  });
});

describe('the large button of the day', () => {
  it('the way there, none at the venue, Live from half an hour before the soundcheck to the end', () => {
    expect(dayButton(all, at(9), can)).toBe('directions');
    expect(dayButton(all, at(14, 59), can)).toBe('directions');
    expect(dayButton(all, at(15), can)).toBeNull();
    expect(dayButton(all, at(15, 59), can)).toBeNull();
    expect(dayButton(all, at(16), can)).toBe('live');
    expect(dayButton(all, at(0, 29, 22), can)).toBe('live');
    expect(dayButton(all, at(0, 30, 22), can)).toBeNull();
  });
  it('never Live before the load-in', () => {
    const close = daySteps(DAY, { loadIn: '16:15', soundcheck: '16:30', show: '20:30' });
    expect(dayButton(close, at(16, 10), can)).toBe('directions');
    expect(dayButton(close, at(16, 15), can)).toBe('live');
  });
  it('no soundcheck: half an hour before what there is; no times: Live all day', () => {
    const show = daySteps(DAY, { show: '20:30' });
    expect(dayButton(show, at(19, 59), can)).toBe('directions');
    expect(dayButton(show, at(20), can)).toBe('live');
    expect(dayButton([], at(9), can)).toBe('live');
  });
  it('only what this person can do', () => {
    expect(dayButton(all, at(9), { directions: false, live: true })).toBeNull();
    expect(dayButton(all, at(17), { directions: true, live: false })).toBeNull();
  });
  it('knows who is still on the way', () => {
    expect(stillToArrive(all, at(14))).toBe(true);
    expect(stillToArrive(all, at(15))).toBe(false);
    expect(stillToArrive([], at(9))).toBe(false);
  });

  it('how to get in stays until the show: who comes after the load-in needs it', () => {
    const show = all.find((x) => x.key === 'show')!.at.getTime();
    expect(stillToGetIn(all, at(15))).toBe(true);
    expect(stillToGetIn(all, new Date(show - 60_000))).toBe(true);
    expect(stillToGetIn(all, new Date(show))).toBe(false);
    expect(stillToGetIn([], at(9))).toBe(false);
  });
});

describe('the band at its rehearsal', () => {
  it('is together from half an hour before to an hour after, all day with no hour', () => {
    const r = daySteps(DAY, { show: '19:00', end: '22:00' });
    expect(rehearsingNow(r, at(10))).toBe(false);
    expect(rehearsingNow(r, at(18, 29))).toBe(false);
    expect(rehearsingNow(r, at(18, 30))).toBe(true);
    expect(rehearsingNow(r, at(22, 59))).toBe(true);
    expect(rehearsingNow(r, at(23))).toBe(false);
    expect(rehearsingNow(daySteps(DAY, { show: '19:00' }), at(23, 30))).toBe(true);
    expect(rehearsingNow([], at(8))).toBe(true);
  });
});
