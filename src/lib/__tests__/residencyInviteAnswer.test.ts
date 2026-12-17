import { describe, expect, it } from 'vitest';
import { residencyInviteAnswer } from '@/lib/residency';

describe('a residency invite answered from the inbox (Codex audit 12-17 #2)', () => {
  const invite = { residency: true, series_id: 's-1', event_id: 'n1', event_ids: ['n1', 'n2', 'n3'], requires_rsvp: true };
  it('Going answers every night through the series answer (250), not only the first', () => {
    expect(residencyInviteAnswer(invite, 'confirmed')).toEqual({ seriesId: 's-1', cant: [] });
  });
  it("Can't make it is out for every night of that invite", () => {
    expect(residencyInviteAnswer(invite, 'declined')).toEqual({ seriesId: 's-1', cant: ['n1', 'n2', 'n3'] });
  });
  it('a one-off gig invite is not a residency', () => {
    expect(residencyInviteAnswer({ event_id: 'e1' }, 'confirmed')).toBeNull();
    expect(residencyInviteAnswer(undefined, 'declined')).toBeNull();
  });
  it('the inbox sheet sends a residency through it', async () => {
    const src = (await import('@/app/AuthenticatedApp.tsx?raw')).default;
    const sheet = src.slice(src.indexOf('<EventRSVPSheet'), src.indexOf('</AnimatePresence>', src.indexOf('<EventRSVPSheet')));
    expect(sheet.match(/residencyInviteAnswer\(rsvpNotification\.data, '(confirmed|declined)'\)/g)?.length).toBe(2);
    expect(sheet.match(/respondToOwnResidencyInvite\(series\.seriesId, series\.cant, todayLocal\(\)\)/g)?.length).toBe(2);
  });
});
