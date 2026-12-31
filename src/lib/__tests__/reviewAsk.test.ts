import { beforeEach, describe, expect, it } from 'vitest';
import { eventOn, reviewDue, type ReviewEvent, type ReviewInput } from '../reviewAsk';
import { REVIEW_MEMORY_KEY, noteAsk, noteSeen, noteTrouble, readReviewMemory, whoKey, type ReviewMemory } from '../reviewMemory';
import { clearStorageKeepingPrivacyChoices } from '../privacyChoices';

const ME = 'user-1';
/** Tuesday 17 November 2026, 11 in the morning, local time. */
const NOW = new Date(2026, 10, 17, 11, 0);
const DAY = 86_400_000;

const gig = (over: Partial<ReviewEvent> = {}): ReviewEvent => ({ status: 'CONFIRMED', date: '2026-11-16', time: '21:00', endTime: '23:30', myAnswer: 'in', band_id: 'b1', ...over });
const memory = (over: Partial<ReviewMemory> = {}): ReviewMemory => ({ first: { [whoKey(ME)]: '2026-10-01' }, asks: [], ...over });
const input = (over: Partial<ReviewInput> = {}): ReviewInput => ({
  now: NOW, userId: ME, accountCreatedAt: '2026-01-10T10:00:00Z', platform: 'ios', fromStore: true, version: '2.2.0', demo: false, online: true,
  events: [gig()], memory: memory(), ...over,
});
const due = (over: Partial<ReviewInput> = {}) => reviewDue(input(over));
const ask = (at: number, version = '2.0.0', who = whoKey(ME)) => ({ who, version, at });

describe('the day after', () => {
  it('a gig or a rehearsal they took part in', () => {
    expect(due()).toBe(true);
    expect(due({ events: [gig({ status: 'REHEARSAL' })] })).toBe(true);
    expect(due({ platform: 'android' })).toBe(true);
  });

  it('their own date with no band', () => {
    expect(due({ events: [gig({ band_id: undefined, createdBy: ME, myAnswer: undefined })] })).toBe(true);
  });

  it('never the same day, nor two days later', () => {
    expect(due({ events: [gig({ date: '2026-11-17', time: '08:00', endTime: '09:00' })] })).toBe(false);
    expect(due({ events: [gig({ date: '2026-11-15' })] })).toBe(false);
  });

  it('a gig that ends after midnight: the night is the day it began, asked once over and in the morning', () => {
    const late = [gig({ time: '22:00', endTime: '01:00' })];
    expect(due({ events: late, now: new Date(2026, 10, 17, 0, 30) })).toBe(false);
    expect(due({ events: late, now: new Date(2026, 10, 17, 3, 0) })).toBe(false);
    expect(due({ events: late })).toBe(true);
    // Still playing late in the morning.
    expect(due({ events: [gig({ time: '23:00', endTime: '12:00' })] })).toBe(false);
    // And not a second "day after" for the one that began the day before yesterday.
    expect(due({ events: [gig({ date: '2026-11-15', time: '22:00', endTime: '01:00' })] })).toBe(false);
  });

  it('no end time: four hours after the start at least', () => {
    const open = [gig({ time: '23:30', endTime: undefined })];
    expect(due({ events: open, now: new Date(2026, 10, 17, 6, 0) })).toBe(true);
    expect(due({ events: [gig({ time: '', endTime: undefined })] })).toBe(true);
  });

  it('a repeating rehearsal, on the date it had yesterday', () => {
    const weekly = gig({ status: 'REHEARSAL', date: '2026-11-02', is_recurring: true, recurrence_rule: { freq: 'weekly' } });
    expect(due({ events: [weekly] })).toBe(true);
    expect(eventOn(weekly, '2026-11-17')).toBeNull();
    expect(due({ events: [{ ...weekly, recurrence_rule: { freq: 'weekly', skip_dates: ['2026-11-16'] } }] })).toBe(false);
    expect(due({ events: [{ ...weekly, recurrence_rule: { freq: 'weekly', until: '2026-11-10' } }] })).toBe(false);
    expect(due({ events: [{ ...weekly, onNight: { '2026-11-16': { myAnswer: 'out', goingCount: 0, bookedUserIds: [] } } }] })).toBe(false);
  });
});

describe('never', () => {
  it.each<[string, Partial<ReviewEvent>]>([
    ['a cancelled night', { cancelled: true, status: 'DRAFT' }],
    ['a cancelled rehearsal', { cancelled: true, status: 'REHEARSAL' }],
    ['a declined night', { myAnswer: 'out' }],
    ['a night never answered', { myAnswer: 'ask' }],
    ['a night they were not on', { myAnswer: undefined }],
    ['a quote', { status: 'QUOTE' }],
    ['a draft', { status: 'DRAFT' }],
    ['a lesson', { eventType: 'other' }],
  ])('%s', (_w, over) => {
    expect(due({ events: [gig(over)] })).toBe(false);
  });

  const today = (over: Partial<ReviewEvent> = {}) => gig({ date: '2026-11-17', ...over });

  it.each<[string, Partial<ReviewEvent>]>([
    ['a gig tonight', {}],
    ['a rehearsal already over', { status: 'REHEARSAL', time: '08:00', endTime: '09:00' }],
    ['a quote', { status: 'QUOTE' }],
    ['a date still tentative', { status: 'TENTATIVE' }],
    ['a draft', { status: 'DRAFT' }],
    ['a night they never answered', { myAnswer: 'ask' }],
    ['a night of another of their bands they are not on', { band_id: 'b2', myAnswer: 'out' }],
  ])('on a day taken by %s', (_w, over) => {
    expect(due({ events: [gig(), today(over)] })).toBe(false);
  });

  it('today’s called off night, or a lesson, leaves the day free', () => {
    expect(due({ events: [gig(), today({ cancelled: true, status: 'DRAFT' })] })).toBe(true);
    expect(due({ events: [gig(), today({ eventType: 'other' })] })).toBe(true);
  });

  it('in the 6 hours before one that starts after midnight', () => {
    const after = [gig(), gig({ date: '2026-11-18', time: '00:30', endTime: '03:00' })];
    expect(due({ events: after, now: new Date(2026, 10, 17, 18, 0) })).toBe(true);
    expect(due({ events: after, now: new Date(2026, 10, 17, 19, 0) })).toBe(false);
    // One with no time tomorrow is not known to start after midnight.
    expect(due({ events: [gig(), gig({ date: '2026-11-18', time: '' })], now: new Date(2026, 10, 17, 23, 0) })).toBe(true);
  });

  it.each<[string, Partial<ReviewInput>]>([
    ['on the web', { platform: 'web' }],
    ['a copy not from the store', { platform: 'android', fromStore: false }],
    ['demo mode', { demo: true }],
    ['offline', { online: false }],
    ['with the version not read', { version: null }],
    ['signed out', { userId: null }],
    ['the first session on this device', { memory: memory({ first: {} }) }],
    ['the first day on this device (a reinstall too)', { memory: memory({ first: { [whoKey(ME)]: '2026-11-17' } }) }],
    ['the first days of an account', { accountCreatedAt: new Date(NOW.getTime() - 6 * DAY).toISOString() }],
    ['an account of unknown age', { accountCreatedAt: null }],
    ['the day of an error', { memory: memory({ trouble: '2026-11-17' }) }],
    ['twice for one version', { memory: memory({ asks: [ask(NOW.getTime() - 200 * DAY, '2.2.0')] }) }],
    ['a fourth time in a year', { memory: memory({ asks: [300, 200, 100].map((d, i) => ask(NOW.getTime() - d * DAY, `1.${i}`)) }) }],
    ['after the clock was put back', { memory: memory({ asks: [ask(NOW.getTime() + DAY)] }) }],
  ])('%s', (_w, over) => {
    expect(due(over)).toBe(false);
  });

  it('counts every account on the device together: the store counts the device’s', () => {
    expect(due({ memory: memory({ asks: [ask(NOW.getTime() - DAY, '2.2.0', 'someone')] }) })).toBe(false);
  });

  it('asks again once a year has gone by, or after yesterday’s error', () => {
    expect(due({ memory: memory({ trouble: '2026-11-16', asks: [400, 200, 100].map((d, i) => ask(NOW.getTime() - d * DAY, `1.${i}`)) }) })).toBe(true);
  });
});

describe('what the device remembers', () => {
  beforeEach(() => localStorage.clear());

  it('the first day is kept, and an ask can be taken back', () => {
    noteSeen(ME, new Date(2026, 9, 1));
    noteSeen(ME, NOW);
    noteTrouble(NOW);
    const takeBack = noteAsk(ME, '2.2.0', NOW)!;
    expect(readReviewMemory()).toEqual({ first: { [whoKey(ME)]: '2026-10-01' }, trouble: '2026-11-17', asks: [ask(NOW.getTime(), '2.2.0')] });
    takeBack();
    expect(readReviewMemory()!.asks).toEqual([]);
    expect(localStorage.getItem(REVIEW_MEMORY_KEY)).not.toContain(ME);
  });

  it('outlives a sign-out that clears the storage', () => {
    noteAsk(ME, '2.2.0', NOW);
    clearStorageKeepingPrivacyChoices();
    expect(readReviewMemory()!.asks).toHaveLength(1);
  });

  it('unreadable: nothing is known, so nothing is asked', () => {
    localStorage.setItem(REVIEW_MEMORY_KEY, '{oops');
    expect(readReviewMemory()).toBeNull();
  });
});
