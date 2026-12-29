// Second walk C1: "I can't" on one date of a repeating rehearsal took me off all of them.
import { describe, expect, it } from 'vitest';
import { beforeUndo, cantThatNight, givenFor, itemOnNight, membersOn, nightAsked, nightGivenText, nightKey, nightsOf, ofNightKey, withMine, withNights, type NightRow, myNight } from '../oneNight';
import { myAnswerOf } from '@/app/components/calendar/DateRow';
import { markedText, saidYesOn } from '../dropOut';
import { daysBetween } from '../services/busyDays';
import { findEventConflicts } from '../eventConflicts';
import { myOtherDates, otherBandEvents } from '../otherBands';

const E = 'e1';
const row = (over: Partial<NightRow> = {}): NightRow => ({ event_id: E, user_id: 'leo', night: '2027-01-05', answer: 'declined', start_time: '19:00', ...over });
const lineup = { [E]: [{ userId: 'leo', name: 'Leo', status: 'confirmed' }, { userId: 'marta', name: 'Marta', status: 'confirmed' }] };
const weekly = { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };

describe('one night of a lineup', () => {
  const on = withNights(lineup, [row()], () => '19:00:00');
  it('is out that night only, in for the others', () => {
    expect(membersOn(on[E], '2027-01-05').map((m) => m.status)).toEqual(['declined', 'confirmed']);
    expect(membersOn(on[E], '2027-01-12').map((m) => m.status)).toEqual(['confirmed', 'confirmed']);
  });
  it('says nothing once the rehearsal is at another time, when taken back, or no longer repeats', () => {
    expect(withNights(lineup, [row()], () => '20:00')).toBe(lineup);
    expect(withNights(lineup, [row({ answer: 'confirmed' })], () => '19:00')).toBe(lineup);
    expect(withNights(lineup, [row()], () => undefined)).toBe(lineup);
  });
  it('a no that can still be undone leaves my dates as they were, only mine, only that one (walk H1)', () => {
    const two = withNights(lineup, [row(), row({ night: '2027-01-12' }), row({ user_id: 'marta' })], () => '19:00');
    const held = (state: 'waiting' | 'sending' | 'sent') => beforeUndo(two, { [nightKey(E, '2027-01-05')]: { answer: 'no', state, dueAt: 0, night: '2027-01-05' } }, 'leo')[E].map((m) => (m as { cantNights?: string[] }).cantNights);
    expect(held('waiting')).toEqual([['2027-01-12'], ['2027-01-05']]);
    expect(held('sending')).toEqual([['2027-01-12'], ['2027-01-05']]);
    expect(held('sent')).toEqual([['2027-01-05', '2027-01-12'], ['2027-01-05']]);
    expect(beforeUndo(two, {}, 'leo')).toBe(two);
  });
  it('what was just said here goes over what the server had', () => {
    expect(withNights(lineup, withMine([row()], [row({ answer: 'confirmed' })]), () => '19:00')).toBe(lineup);
    expect(withMine([], [row()])).toEqual([row()]);
  });
  it('the calendar counts who comes on that night, and shows my answer for it', () => {
    const item = { date: '2027-01-05', goingCount: 2, myAnswer: 'in' as const, bookedUserIds: ['leo', 'marta'], onNight: nightsOf(on[E], 'leo', myAnswerOf) };
    expect(itemOnNight(item)).toMatchObject({ goingCount: 1, myAnswer: 'out', bookedUserIds: ['marta'] });
    expect(itemOnNight(item, '2027-01-12')).toBe(item);
    expect(findEventConflicts([{ ...item, eventId: E, ...weekly }], { eventId: 'gig', date: '2027-01-05' })).toEqual([]);
    expect(findEventConflicts([{ ...item, eventId: E, ...weekly }], { eventId: 'gig', date: '2027-01-12' })).toHaveLength(1);
  });
  it('its page says who, and for how long; who said no to all of it stays as they were', () => {
    const page = [{ userId: 'leo', status: 'confirmed' }, { userId: 'marta', status: 'declined' }];
    expect(cantThatNight(['leo', 'marta'], '2027-01-05', page)).toEqual([{ userId: 'leo', status: 'declined', cantNight: '2027-01-05' }, page[1]]);
  });
  it('Home of the other band shows the next night I can make', () => {
    const [other] = otherBandEvents([{ id: E, band_id: 'b2', event_type: 'rehearsal', status: 'confirmed', event_date: '2026-12-29', ...weekly }], 'b1', { b2: 'Copper Line' }, '2027-01-02');
    expect(myOtherDates([other], on, 'leo', '2027-01-02')).toMatchObject([{ event_date: '2027-01-12' }]);
    expect(myOtherDates([other], on, 'marta', '2027-01-02')).toMatchObject([{ event_date: '2027-01-05' }]);
  });
});

describe('the night a no is asked about', () => {
  const ev = { date: '2026-12-29', ...weekly };
  it('the one on screen; one gone by, or off, the next', () => {
    expect(nightAsked(ev, '2027-01-12', '2027-01-02')).toBe('2027-01-12');
    expect(nightAsked(ev, '2026-12-29', '2027-01-02')).toBe('2027-01-05');
    expect(nightAsked({ ...ev, recurrence_rule: { ...weekly.recurrence_rule, skip_dates: ['2027-01-05'] } }, '2027-01-05', '2027-01-02')).toBe('2027-01-12');
  });
  it('nothing to ask when it doesn’t repeat, or one date is left', () => {
    expect(nightAsked({ date: '2027-01-05' }, '2027-01-05', '2027-01-02')).toBeNull();
    expect(nightAsked({ ...ev, recurrence_rule: { ...weekly.recurrence_rule, until: '2027-01-06' } }, '2027-01-05', '2027-01-02')).toBeNull();
  });
  it('its answer has its own id, found from the event', () => {
    expect(ofNightKey(nightKey(E, '2027-01-05'))).toEqual({ eventId: E, night: '2027-01-05' });
    expect(ofNightKey(E)).toBeNull();
    const g = { answer: 'no' as const, state: 'waiting' as const, dueAt: 1, night: '2027-01-05' };
    expect(givenFor({ [nightKey(E, '2027-01-05')]: g }, E)).toBe(g);
  });
  it('the words name the date', () => {
    expect(nightGivenText('no', '2027-01-05', { told: true })).toBe("You can't make Tue, Jan 5, only that date. The band's admins will be told.");
    expect(nightGivenText('yes', '2027-01-05', {})).toBe("You're in on Tue, Jan 5 too");
  });
});

describe('the date a rehearsal has for me', () => {
  const ev = { date: '2026-12-29', ...weekly, onNight: { '2027-01-05': { goingCount: 1, bookedUserIds: [], myAnswer: 'out' as const }, '2027-01-19': { goingCount: 1, bookedUserIds: [], myAnswer: 'in' as const } } };
  it('the one shown, or the next I can make when I can\'t make that one', () => {
    expect(myNight(ev, '2027-01-05')).toBe('2027-01-12');
    expect(myNight(ev, '2027-01-19')).toBe('2027-01-19');
    expect(myNight(undefined, '2027-01-05')).toBe('2027-01-05');
    expect(myNight({ ...ev, recurrence_rule: { ...weekly.recurrence_rule, until: '2027-01-05' } }, '2027-01-05')).toBeUndefined();
  });
});

describe('days away', () => {
  const ev = { eventId: E, title: 'Weekly rehearsal', date: '2026-12-29', time: '19:00', status: 'REHEARSAL', band_id: 'b1', band_name: 'Velvet Static', myAnswer: 'in' as const, ...weekly };
  it('each rehearsal inside them on its own, not the ones I already can’t make', () => {
    const days = daysBetween('2027-01-04', '2027-01-20');
    expect(saidYesOn(days, { events: [ev] })).toMatchObject([{ id: `${E}@2027-01-05`, date: '2027-01-05', night: true }, { id: `${E}@2027-01-12`, night: true }, { id: `${E}@2027-01-19`, night: true }]);
    const out = { ...ev, onNight: { '2027-01-05': { goingCount: 1, bookedUserIds: [], myAnswer: 'out' as const } } };
    expect(saidYesOn(days, { events: [out] }).map((r) => r.date)).toEqual(['2027-01-12', '2027-01-19']);
  });
  it('months away: once, for all its dates', () => {
    expect(saidYesOn(daysBetween('2027-01-04', '2027-04-20'), { events: [ev] })).toMatchObject([{ id: E, date: '2027-01-05', repeats: true }]);
  });
  it('what is said after names the night, not the rehearsal for good', () => {
    const rows = saidYesOn(['2027-01-05'], { events: [ev] });
    expect(markedText(['2027-01-05'], rows, new Set([rows[0].id]))).toBe('Marked busy. The admins of Velvet Static will be told you can’t make Weekly rehearsal on Tue, Jan 5.');
  });
});
