// Walk C2: "I can't make this day" said the band had been told, and I stayed on for the gig of that day.
import { describe, expect, it } from 'vitest';
import { markedText, saidYesOn } from '../dropOut';
import { daysBetween, stretches } from '../services/busyDays';
import type { DateHold } from '../dateHolds';
import type { DeputyGig } from '../services/deputies';

const D = '2099-01-02';
const gig = (id: string, over: Record<string, unknown> = {}) => ({ eventId: id, title: `Gig ${id}`, date: D, time: '20:00', status: 'CONFIRMED', band_id: 'b1', band_name: 'Velvet Static', myAnswer: 'in' as const, ...over });
const hold = (over: Partial<DateHold> = {}): DateHold => ({ eventId: 'h', bandId: 'b2', bandName: 'Copper Line', date: D, startTime: '21:00:00', endTime: null, venueName: null, venueCity: null, myAnswer: 'free', answeredAt: null, ...over });
const sub = (over: Partial<DeputyGig> = {}) => ({ id: 's', token: 't', status: 'available', band_name: 'The Late Shift', event_title: 'Jazz Brunch', event_type: 'gig', event_date: D, start_time: '12:00:00', end_time: null, closed: false, event_cancelled: false, changes: [], ...over }) as unknown as DeputyGig;

describe('what I said yes to on the days I mark', () => {
  it('gigs and rehearsals of every band, possible dates, gigs as a sub, in the order of the day', () => {
    expect(saidYesOn([D], { events: [gig('a')], holds: [hold()], subs: [sub()] }).map((r) => [r.id, r.kind, r.bandName])).toEqual([
      ['sub-s', 'sub', 'The Late Shift'], ['a', 'event', 'Velvet Static'], ['h', 'possible', 'Copper Line'],
    ]);
  });
  it('not what I haven’t answered, declined, runs without me, was canceled, or is mine alone', () => {
    const no = [gig('ask', { myAnswer: 'ask' }), gig('out', { myAnswer: 'out' }), gig('run', { myAnswer: undefined }), gig('off', { status: 'CANCELLED' }), gig('own', { band_id: null }), gig('other', { date: '2099-01-03' })];
    expect(saidYesOn([D], { events: no, holds: [hold({ myAnswer: null }), hold({ myAnswer: 'busy' })], subs: [sub({ status: 'pending' })] })).toEqual([]);
  });
  it('a weekly rehearsal: each of its nights on its own; its last, or months of it, once and for every date', () => {
    const rule = { frequency: 'weekly', interval: 1 };
    const weekly = gig('w', { date: '2098-12-05', is_recurring: true, recurrence_rule: rule });
    expect(saidYesOn(daysBetween(D, '2099-01-15'), { events: [weekly] })).toMatchObject([{ id: `w@${D}`, date: D, night: true }, { id: 'w@2099-01-09', night: true }]);
    expect(saidYesOn(daysBetween(D, '2099-05-15'), { events: [weekly] })).toMatchObject([{ id: 'w', date: D, repeats: true }]);
    expect(saidYesOn([D], { events: [gig('w', { date: '2098-12-05', is_recurring: true, recurrence_rule: { ...rule, until: D } })] })).toMatchObject([{ id: 'w', date: D, repeats: true }]);
  });
});

describe('what is said after', () => {
  const rows = saidYesOn([D], { events: [gig('a', { title: 'Hudson Valley Wedding' }), gig('b', { title: 'Winter Ball', time: '22:00', band_name: 'Copper Line' })] });
  it('with nothing accepted: no one is notified', () => expect(markedText([D], [], new Set())).toBe('Marked busy. No one is notified: your bands see it in “Who’s free”.'));
  it('dropped out of one: whose admins hear what, and what I’m still on for', () => {
    expect(markedText([D], rows, new Set(['a']))).toBe('Marked busy. The admins of Velvet Static will be told you can’t make Hudson Valley Wedding. You’re still on for Winter Ball.');
  });
  it('dropped out of none: still on for both, and nobody knows', () => {
    expect(markedText([D], rows, new Set())).toBe('Marked busy. You’re still on for Hudson Valley Wedding and Winter Ball. No one was notified.');
  });
  it('the only admin has nobody to tell', () => {
    expect(markedText([D], rows.slice(0, 1), new Set(['a']), () => false)).toBe('Marked busy. You can’t make Hudson Valley Wedding. No one was notified.');
  });
});

describe('days away', () => {
  it('from the first to the last, over a change of hour, never the wrong way round or without end', () => {
    expect(daysBetween('2027-03-13', '2027-03-15')).toEqual(['2027-03-13', '2027-03-14', '2027-03-15']);
    expect([daysBetween(D, D), daysBetween('2099-01-03', D), daysBetween('2099-01-01', '2101-01-01')]).toEqual([[D], [], []]);
  });
  it('are read back as stretches', () => {
    expect(stretches(['2099-01-04', '2099-01-01', '2099-01-02', '2099-01-02'])).toEqual([{ from: '2099-01-01', to: '2099-01-02' }, { from: '2099-01-04', to: '2099-01-04' }]);
  });
});
