import { describe, it, expect } from 'vitest';
import { silentApns, silentFcmMessage, isSilentRequest } from '../../../supabase/functions/_shared/push-silent';

// The live pack's silent refresh (plan §3.2, §8): no alert, no sound, no
// badge, nothing in the notification list; the phone only wakes the app.
describe('silent push payloads', () => {
  const data = { type: 'live_pack_refresh', event_id: 'ev-1' };

  it('iOS: a background push, priority 5, content-available only', () => {
    const r = silentApns(data);
    expect(r.headers['apns-push-type']).toBe('background');
    expect(r.headers['apns-priority']).toBe('5');
    expect(r.payload.aps).toEqual({ 'content-available': 1 });
    expect(r.payload).toMatchObject(data);
    expect(JSON.stringify(r.payload)).not.toMatch(/alert|sound|badge/);
  });

  it('Android: data-only message, no notification block, strings only', () => {
    const m = silentFcmMessage('tok', { ...data, n: 3 });
    expect(m.token).toBe('tok');
    expect(m).not.toHaveProperty('notification');
    expect(m.android).toEqual({ priority: 'normal' });
    expect(m.data).toEqual({ type: 'live_pack_refresh', event_id: 'ev-1', n: '3', silent: '1' });
  });

  describe("the icon's number going down (309)", () => {
    const icon = { type: 'live_pack_refresh', kind: 'icon_number', icon_number: 2, gone: 'n1,n2', gone_chats: '' };

    it('iOS: the number and nothing else, never kept in place of a real notification', () => {
      const r = silentApns(icon);
      expect(r.payload).toEqual({ type: 'live_pack_refresh', kind: 'icon_number', aps: { badge: 2 } });
      expect(r.headers).toEqual({ 'apns-push-type': 'alert', 'apns-priority': '5', 'apns-expiration': '0', 'apns-collapse-id': 'bw-icon-number' });
      expect(silentApns({ ...icon, icon_number: 0 }).payload.aps).toEqual({ badge: 0 });
    });

    it('a number that is not one changes nothing on the icon', () => {
      for (const icon_number of [undefined, -1, 1.5, '2'])
        expect(silentApns({ ...icon, icon_number }).payload.aps).toEqual({ 'content-available': 1 });
    });

    it('Android: which notices leave the shade, with no banner', () => {
      const m = silentFcmMessage('tok', icon);
      expect(m).not.toHaveProperty('notification');
      expect(m.android).toEqual({ priority: 'normal', ttl: '3600s' });
      expect(m.data).toMatchObject({ kind: 'icon_number', icon_number: '2', gone: 'n1,n2', silent: '1' });
    });
  });

  it('only server calls may ask for a silent push', () => {
    expect(isSilentRequest({ silent: true }, 'service')).toBe(true);
    expect(isSilentRequest({ silent: true }, 'user')).toBe(false);
    expect(isSilentRequest({}, 'service')).toBe(false);
  });
});
