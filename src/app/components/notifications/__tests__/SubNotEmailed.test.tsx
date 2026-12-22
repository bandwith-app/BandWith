/**
 * Security review of #736, M2: an email to a sub that was queued and never went
 * writes the admins a notice (292: 'system' + data.kind 'sub_not_emailed'). It
 * opens the message ready for that sub. Made-up band and people.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' }, profile: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { NotificationDetailModal } from '../NotificationDetailModal';
import { isSubNotEmailed } from '../SubNotEmailedActions';
import { isAdminOnlyNotice, pushTarget, readOnTap } from '@/lib/notificationRouting';

const notice = (email_kind: string, over: Record<string, unknown> = {}) => ({
  id: 'n1',
  type: 'system',
  title: 'We couldn’t email Sam Okafor',
  body: 'Rooftop Session: send them a message.',
  band_id: 'b1',
  created_at: new Date().toISOString(),
  read: false,
  data: {
    kind: 'sub_not_emailed', email_kind, request_id: 'r1', event_id: 'e1', band_id: 'b1', band_name: 'The Hudson Line',
    deputy_id: 'd1', deputy_name: 'Sam Okafor', email: 'sam@example.com', phone: null,
    event_title: 'Rooftop Session', event_date: '2027-01-24', venue: 'Westlight, Brooklyn', role: 'Bass', ...over,
  },
});
const send = (n: ReturnType<typeof notice>) => {
  render(<NotificationDetailModal isOpen onClose={() => {}} notification={n} notifications={[]} />);
  fireEvent.click(within(screen.getByRole('group', { name: 'Message Sam Okafor' })).getByRole('button', { name: 'Email' }));
  return decodeURIComponent(opened.urls[0]);
};

beforeEach(() => {
  opened.urls.length = 0;
});

describe('M2: "We couldn’t email Sam"', () => {
  it('is for the band’s admins only', () => {
    expect(isAdminOnlyNotice('system', { kind: 'sub_not_emailed' })).toBe(true);
  });

  it('L4: only the server’s own notice opens the message (a member can write an event_update)', () => {
    expect(isSubNotEmailed(notice('cancelled'))).toBe(true);
    expect(isSubNotEmailed({ ...notice('cancelled'), type: 'event_update' })).toBe(false);
  });

  it('L-b: its push leaves the notice unread until it is on screen', () => {
    expect(readOnTap('system', { kind: 'sub_not_emailed', notification_id: 'n1' })).toBe(false);
    expect(readOnTap('chat_message', { chat_id: 'c1', notification_id: 'n1' })).toBe(true);
  });

  it('a tap on its push opens the notice itself, where the message is', () => {
    expect(pushTarget('system', { kind: 'sub_not_emailed', notification_id: 'n1', event_id: 'e1' })).toEqual({ screen: 'notice', noticeId: 'n1' });
    expect(pushTarget('event_update', { kind: 'sub_not_emailed', notification_id: 'n1', event_id: 'e1' })).toEqual({ screen: 'event', eventId: 'e1' });
    expect(pushTarget('chat_message', { chat_id: 'c1', notification_id: 'n1' })).toEqual({ screen: 'chat', chatId: 'c1' });
  });

  it.each([
    ['cancelled', 'we no longer need a sub for "Rooftop Session"'],
    ['withdrawn', 'we no longer need a sub for "Rooftop Session"'],
    ['changed', '"Rooftop Session" has changed'],
    ['reminder', 'about "Rooftop Session"'],
  ])('%s: opens the ready message', (kind, words) => {
    const sent = send(notice(kind));
    expect(sent).toMatch(/^mailto:sam(@|%40)example\.com|^mailto:sam@example\.com/);
    expect(sent).toContain('it\'s The Hudson Line');
    expect(sent).toContain(words);
    expect(sent).toContain('Jan 24');
  });

  it('rehearsal: news about the rehearsals for the gig, never a wrong "reminder"', () => {
    const sent = send(notice('rehearsal'));
    expect(sent).toContain('there is news about our rehearsals for "Rooftop Session"');
    expect(sent).not.toContain('reminder');
  });

  it('several gigs: the message names each', () => {
    const sent = send(notice('cancelled', { gigs: [{ title: 'Rooftop Session', date: '2027-01-24' }, { title: 'Club night', date: '2027-02-01' }] }));
    expect(sent).toContain('"Rooftop Session" (');
    expect(sent).toContain('"Club night" (');
  });
});
