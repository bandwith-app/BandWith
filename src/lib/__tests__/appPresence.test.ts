import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: null, error: null })),
  platform: 'ios' as 'ios' | 'android' | 'web',
  version: '202612071643' as string | null,
}));

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: h.rpc } }));
vi.mock('@/lib/minVersion', () => ({
  currentPlatform: () => h.platform,
  installedVersion: async () => h.version,
}));

import { reportAppPresence, PRESENCE_EVERY_MS, resetAppPresenceForTests } from '../appPresence';

describe('app presence: which app a person opens (228, owner widget)', () => {
  beforeEach(() => {
    h.rpc.mockClear();
    h.platform = 'ios';
    h.version = '202612071643';
    resetAppPresenceForTests();
  });

  it('tells the server the platform and the installed version', async () => {
    await reportAppPresence('u1', 1_000);
    expect(h.rpc).toHaveBeenCalledWith('bw_app_seen', { p_platform: 'ios', p_version: '202612071643' });
  });

  it('once per person per window: a second sign-in event in the same session sends nothing', async () => {
    await reportAppPresence('u1', 1_000);
    await reportAppPresence('u1', 2_000);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    await reportAppPresence('u1', 1_000 + PRESENCE_EVERY_MS);
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('another account on the same device is reported at once', async () => {
    await reportAppPresence('u1', 1_000);
    await reportAppPresence('u2', 1_500);
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('web without a build stamp still reports the platform', async () => {
    h.platform = 'web';
    h.version = null;
    await reportAppPresence('u1', 1_000);
    expect(h.rpc).toHaveBeenCalledWith('bw_app_seen', { p_platform: 'web', p_version: null });
  });

  it('no user: nothing sent', async () => {
    await reportAppPresence(null, 1_000);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('never throws: a server error or a missing function (before 228 is live) is ignored and retried next time', async () => {
    h.rpc.mockImplementationOnce(async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) as never);
    await expect(reportAppPresence('u1', 1_000)).resolves.toBeUndefined();
    h.rpc.mockImplementationOnce(async () => { throw new Error('offline'); });
    await expect(reportAppPresence('u1', 2_000)).resolves.toBeUndefined();
    await reportAppPresence('u1', 3_000);
    expect(h.rpc).toHaveBeenCalledTimes(3);
  });
});
