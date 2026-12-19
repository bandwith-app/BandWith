import { describe, expect, it } from 'vitest';
import { residencyInviteAnswer, residencyOfflineRefusal } from '@/lib/residency';

describe('a residency invite answered from the inbox (Codex audit 12-17 #2)', () => {
  const invite = { residency: true, series_id: 's-1', event_id: 'n1', event_ids: ['n1', 'n2', 'n3'], requires_rsvp: true };
  it('Going answers every night of the invite through the series answer, not only the first', () => {
    expect(residencyInviteAnswer(invite, 'confirmed')).toEqual({ seriesId: 's-1', eventIds: ['n1', 'n2', 'n3'], cant: [] });
  });
  it("Can't make it is out for every night of that invite", () => {
    expect(residencyInviteAnswer(invite, 'declined')).toEqual({ seriesId: 's-1', eventIds: ['n1', 'n2', 'n3'], cant: ['n1', 'n2', 'n3'] });
  });
  it('the answer names the nights the invite covers, so other nights are left alone (Codex delta 12-17 H10)', () => {
    const more = { ...invite, event_id: 'n7', event_ids: ['n7', 'n8'], extended: true };
    expect(residencyInviteAnswer(more, 'declined')?.eventIds).toEqual(['n7', 'n8']);
    expect(residencyInviteAnswer({ residency: true, series_id: 's-1', event_id: 'n1' }, 'confirmed')?.eventIds).toEqual(['n1']);
  });
  it('a one-off gig invite is not a residency', () => {
    expect(residencyInviteAnswer({ event_id: 'e1' }, 'confirmed')).toBeNull();
    expect(residencyInviteAnswer(undefined, 'declined')).toBeNull();
  });
  it('the inbox sheet sends a residency through it', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const sheet = src.slice(src.indexOf('<EventRSVPSheet'), src.indexOf('</AnimatePresence>', src.indexOf('<EventRSVPSheet')));
    // Going and Can't make it; the third opens the residency's page after Going (Codex 12-18 F7).
    expect(sheet.match(/residencyInviteAnswer\(rsvpNotification\.data, '(confirmed|declined)'\)/g)?.length).toBe(3);
    // Codex round 4 (#701): with the notification, closed when nothing is left to answer.
    expect(sheet.match(/respondToOwnResidencyInvite\(series\.seriesId, series\.eventIds, series\.cant, todayLocal\(\), rsvpNotification\.id\)/g)?.length).toBe(2);
  });
  it('a residency invite is not kept on the phone without signal: the sheet says why (Codex delta 12-17 H11)', async () => {
    expect(residencyOfflineRefusal(invite)).toMatch(/back online/);
    expect(residencyOfflineRefusal({ event_id: 'e1' })).toBeNull();
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const fn = src.slice(src.indexOf('const answerInviteOffline'), src.indexOf('queueOwnInviteAnswer(', src.indexOf('const answerInviteOffline')));
    expect(fn).toMatch(/residencyOfflineRefusal\(n\.data\)[\s\S]*throw new InviteResponseError\(residencyRefusal\)/);
  });
});
