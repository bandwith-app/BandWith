import { describe, it, expect } from 'vitest';
import { settingsTourRole } from '../tourRole';

/**
 * Settings › Help & support › "Show the tour again" (plan live-v2 A5, owner
 * via the hub 11-29): the tour of the account's role. No band: a deputy
 * (linked to a band as one) gets the deputy tour; a pure solo account the
 * solo guided tour (Part N, plan live-v2 §6e).
 */
describe('settingsTourRole', () => {
  it('in a band: the admin or member tour', () => {
    expect(settingsTourRole({ isSolo: false, isAdmin: true, deputyBands: 0 })).toBe('admin');
    expect(settingsTourRole({ isSolo: false, isAdmin: false, deputyBands: 2 })).toBe('member');
  });
  it('no band, deputy for a band: the deputy tour', () => {
    expect(settingsTourRole({ isSolo: true, isAdmin: false, deputyBands: 1 })).toBe('deputy');
  });
  it('no band, no deputy link: the solo tour (Part N)', () => {
    expect(settingsTourRole({ isSolo: true, isAdmin: false, deputyBands: 0 })).toBe('solo');
  });
  it('no band, deputy links not loaded yet: no row until they are', () => {
    expect(settingsTourRole({ isSolo: true, isAdmin: true, deputyBands: null })).toBeNull();
  });
});
