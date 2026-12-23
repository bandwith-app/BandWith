import { describe, it, expect } from 'vitest';
import { iconNumbersTaken, iconNumberTokens, silentApns, silentFcmMessage, isSilentRequest } from '../../../supabase/functions/_shared/push-silent';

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
      const r = silentApns(icon, 2);
      expect(r.payload).toEqual({ type: 'live_pack_refresh', kind: 'icon_number', aps: { badge: 2 } });
      expect(r.headers).toEqual({ 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': '0', 'apns-collapse-id': 'bw-icon-number' });
      expect(silentApns(icon, 0).payload.aps).toEqual({ badge: 0 });
    });

    it('a number that is not one changes nothing on the icon', () => {
      for (const n of [undefined, -1, 1.5])
        expect(silentApns(icon, n).payload.aps).toEqual({ 'content-available': 1 });
    });

    it('goes to the iPhones still too high, and to the Androids when a notice is gone', () => {
      const phones = [{ id: 'high', platform: 'ios' }, { id: 'right', platform: 'ios' }, { id: 'droid', platform: 'android' }];
      const due = [{ token_id: 'high', n: 1, at: 't' }];
      expect(iconNumberTokens(phones, due, icon).map((p) => p.id)).toEqual(['high', 'droid']);
      expect(iconNumberTokens(phones, [], icon).map((p) => p.id)).toEqual(['droid']);
      expect(iconNumberTokens(phones, due, { ...icon, gone: '' }).map((p) => p.id)).toEqual(['high']);
    });

    it('only what Apple took is written down as on the icon', () => {
      const phones = [{ id: 'a', user_id: 'u', platform: 'ios' }, { id: 'b', user_id: 'u', platform: 'ios' }, { id: 'c', user_id: 'u', platform: 'android' }];
      expect(iconNumbersTaken(phones, [true, false, true], () => ({ n: 2, at: 't' }))).toEqual([{ token_id: 'a', n: 2, at: 't' }]);
      expect(iconNumbersTaken(phones, [true, true, true], () => undefined)).toEqual([]);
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
