import { describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ has: false, ask: vi.fn() }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'ios', isNativePlatform: () => true, isPluginAvailable: () => native.has },
  registerPlugin: () => ({ ask: native.ask }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { askStoreForReview } from '../storeReview';

describe('asking the store', () => {
  it('an app from before the plugin, with the new web page: nothing, and no error', async () => {
    await expect(askStoreForReview()).resolves.toBe(false);
    expect(native.ask).not.toHaveBeenCalled();
  });

  it('a plugin that fails says nothing', async () => {
    native.has = true;
    native.ask.mockRejectedValueOnce(new Error('no scene'));
    await expect(askStoreForReview()).resolves.toBe(false);
    native.ask.mockResolvedValueOnce({ asked: true });
    await expect(askStoreForReview()).resolves.toBe(true);
  });
});
