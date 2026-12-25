/** An answer given on a row with no invitation notice still names its band, whose admins are told (2.0). */
import { describe, expect, it } from 'vitest';
import appSource from '@/app/AuthenticatedApp.tsx?raw';
import type { EventItem } from '@/app/data/events';
import type { Notification } from '@/lib/services/notifications';
import { rowInviteOf } from '../rowInvite';

const gig = { eventId: 'e1', title: 'Harbor Lights', date: '2027-01-16', status: 'CONFIRMED', band_id: 'band-1' } as unknown as EventItem;
const notice = (over: object) => ({ id: 'n1', type: 'event_invite', read: false, band_id: 'band-1', data: { event_id: 'e1' }, ...over }) as unknown as Notification;

describe('the invitation an answer on a row is for', () => {
  it('no notice: the event, with its band', () => {
    expect(rowInviteOf('e1', [], [gig])).toMatchObject({ band_id: 'band-1', data: { event_id: 'e1', event_title: 'Harbor Lights', event_date: '2027-01-16' } });
  });
  it('a notice without its band takes the event’s', () => {
    expect(rowInviteOf('e1', [notice({ band_id: null })], [gig])).toMatchObject({ id: 'n1', band_id: 'band-1' });
  });
  it('the unread notice first', () => {
    expect(rowInviteOf('e1', [notice({ id: 'old', read: true }), notice({ id: 'new' })], [gig]).id).toBe('new');
  });
  it('the app hands it its events with their band', () => {
    expect(appSource).toMatch(/const inviteEvents = [^\n]*band_id: e\.band_id/);
    expect(appSource).toMatch(/rowInviteOf\(eventId, realNotifications, inviteEventsRef\.current\)/);
  });
});
