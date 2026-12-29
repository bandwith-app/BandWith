// Eighth walk A3: "Leave 7 PM" for doors at 7 PM and a show at 8: there after the audience.
import { describe, expect, it } from 'vitest';
import { daySteps } from '../gigDaySteps';
import { leaveFor } from '../leaveBy';

const day = '2099-06-12';
const at = (l: ReturnType<typeof leaveFor>) => l && `${l.step.key} ${l.step.time} leave ${l.at.getDate()} ${l.at.getHours()}:${String(l.at.getMinutes()).padStart(2, '0')}`;

describe('leave for the doors', () => {
  const showOnly = daySteps(day, { show: '20:00' });
  it('no load-in, no soundcheck: there for the doors', () => expect(at(leaveFor(showOnly, 45, 15, '19:00'))).toBe('doors 19:00 leave 12 18:00'));
  it('doors before midnight, show after it: the doors of the evening before', () =>
    expect(at(leaveFor(daySteps(day, { show: '00:30' }), 45, 15, '23:30'))).toBe('doors 23:30 leave 11 22:30'));
  it('with a load-in or a soundcheck nothing changes', () => {
    expect(at(leaveFor(daySteps(day, { loadIn: '17:00', show: '20:00' }), 45, 15, '19:00'))).toBe('loadIn 17:00 leave 12 16:00');
    expect(at(leaveFor(daySteps(day, { soundcheck: '19:30', show: '20:00' }), 45, 15, '19:00'))).toBe('soundcheck 19:30 leave 12 18:30');
  });
  it('no doors, or no show: as before', () => {
    expect(at(leaveFor(showOnly, 45, 15))).toBe('show 20:00 leave 12 19:00');
    expect(leaveFor([], 45, 15, '19:00')).toBeNull();
  });
});
