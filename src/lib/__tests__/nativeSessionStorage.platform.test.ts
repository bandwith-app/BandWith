import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Measured on the Android emulator (12-11): the secure-storage plugin writes
 * with SharedPreferences apply(), and 3 writes out of 9 made just before a
 * forced close were lost, like localStorage (9 out of 9). Android uses the
 * app's own BwSession (commit(), Keystore key); iOS the Keychain, which
 * writes at once.
 */
const platform = { value: 'android' };
const bw = { get: vi.fn(async () => ({ value: 'from-bw' })), set: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
const keychain = { get: vi.fn(async () => 'from-keychain'), set: vi.fn(async () => undefined), remove: vi.fn(async () => true) };

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => platform.value, isNativePlatform: () => true },
  registerPlugin: (name: string) => (name === 'BwSession' ? bw : {}),
}));
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: keychain,
  KeychainAccess: { afterFirstUnlockThisDeviceOnly: 3 },
}));

beforeEach(() => vi.clearAllMocks());

describe('where the session is kept on each platform', () => {
  it('Android: BwSession (written to disk before the call returns)', async () => {
    platform.value = 'android';
    const { capacitorSecureStore } = await import('../nativeSessionStorage');
    const s = capacitorSecureStore();
    await s.set('k', 'v');
    expect(bw.set).toHaveBeenCalledWith({ key: 'k', value: 'v' });
    expect(await s.get('k')).toBe('from-bw');
    expect(keychain.set).not.toHaveBeenCalled();
  });

  it('iOS: the Keychain, this device only, readable after the first unlock', async () => {
    platform.value = 'ios';
    const { capacitorSecureStore } = await import('../nativeSessionStorage');
    const s = capacitorSecureStore();
    await s.set('k', 'v');
    expect(keychain.set).toHaveBeenCalledWith('k', 'v', false, false, 3);
    expect(bw.set).not.toHaveBeenCalled();
  });
});
