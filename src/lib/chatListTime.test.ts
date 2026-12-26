import { describe, expect, it } from 'vitest';
import { chatListTime, daysSince } from './chatListTime';

const now = new Date(2026, 10, 16, 15, 0);
const at = (d: number, h: number, m = 0) => chatListTime(new Date(2026, 10, d, h, m), now);

describe('when a chat’s last message came', () => {
  it('last night is Yesterday, not a time that has not come yet today', () => {
    // 3:10 PM the day before, seen at 3 PM: "3:10 PM" read as today's.
    expect(at(15, 15, 10)).toBe('Yesterday');
    expect(at(15, 0, 5)).toBe('Yesterday');
  });
  it('today says the time, the last hour the minutes', () => {
    expect(at(16, 11)).toMatch(/^11:00\sAM$/);
    expect(at(16, 14, 48)).toBe('12 min');
    expect(at(16, 14, 59)).toBe('1 min');
    expect(at(16, 15)).toBe('now');
  });
  it('this week says the day, then the date', () => {
    expect(at(14, 23)).toBe('Sat');
    expect(at(10, 9)).toBe('Tue');
    // The same weekday as today is a date: "Mon" would read as today.
    expect(at(9, 16)).toBe('Nov 9');
  });
  it('days are the calendar’s', () => {
    expect(daysSince(new Date(2026, 10, 15, 23, 59), new Date(2026, 10, 16, 0, 1))).toBe(1);
    expect(daysSince(new Date(2026, 10, 16, 0, 1), new Date(2026, 10, 16, 23, 59))).toBe(0);
  });
});
