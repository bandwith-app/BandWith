// @vitest-environment jsdom
/**
 * UX audit 12-15 · B-15: the pop-up for an invite says which band asks, the
 * date in words, "Urgent" only within a week, and "Answer" (it opens the
 * sheet, it doesn't answer).
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UrgentNotificationPopup, isUrgentDate } from '../UrgentNotificationPopup';
import type { Notification } from '@/lib/services/notifications';

const ymd = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const invite = (date: string) => ({
  id: 'n1', type: 'event_invite', title: 'Gig invitation',
  data: { event_title: 'Spring Gala', venue: 'Brooklyn Bowl', event_date: date },
}) as unknown as Notification;

describe('the invite pop-up (B-15)', () => {
  it('a gig months away: no Urgent tag, the band, the date in words, Answer', () => {
    render(<UrgentNotificationPopup notification={invite('2027-03-14')} bandName="Velvet Static" onOpen={() => {}} onDismiss={() => {}} />);
    expect(screen.queryByText('Urgent')).toBeNull();
    expect(screen.getByText('Velvet Static invites you')).toBeTruthy();
    expect(screen.getByText('Sun, Mar 14 · Brooklyn Bowl')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Answer/ })).toBeTruthy();
    expect(screen.queryByText(/2027-03-14/)).toBeNull();
  });

  it('a gig this week keeps Urgent', () => {
    render(<UrgentNotificationPopup notification={invite(ymd(3))} onOpen={() => {}} onDismiss={() => {}} />);
    expect(screen.getByText('Urgent')).toBeTruthy();
  });

  it('urgent means today to 7 days ahead', () => {
    expect(isUrgentDate(ymd(0))).toBe(true);
    expect(isUrgentDate(ymd(7))).toBe(true);
    expect(isUrgentDate(ymd(8))).toBe(false);
    expect(isUrgentDate(ymd(-1))).toBe(false);
    expect(isUrgentDate(undefined)).toBe(false);
  });
});
