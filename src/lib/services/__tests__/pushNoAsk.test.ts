/** Walk L5: signing in asked the system for notifications. Only "Turn on" and Settings may. */
import { describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ request: vi.fn(async () => ({ receive: 'denied' })), local: vi.fn(async () => ({})) }));
function handle() { return Promise.resolve({ remove: async () => {} }); }

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => ({}),
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    addListener: handle,
    checkPermissions: async () => ({ receive: 'prompt' }),
    requestPermissions: h.request,
  },
}));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: { requestPermissions: h.local, addListener: handle, schedule: async () => {} },
}));
vi.mock('../../supabase', () => ({ supabase: {}, getSessionOfflineSafe: async () => ({ session: { user: { id: 'u1' } } }) }));

import { setupNativePushListeners, subscribeToPush } from '../pushNotifications';

describe('the system permission', () => {
  it('is not asked by signing in', async () => {
    setupNativePushListeners(vi.fn(), vi.fn())();
    await subscribeToPush('u1');
    expect(h.request).not.toHaveBeenCalled();
    expect(h.local).not.toHaveBeenCalled();
  });

  it('is asked when the person says so', async () => {
    await subscribeToPush('u1', { ask: true });
    expect(h.request).toHaveBeenCalled();
  });
});
