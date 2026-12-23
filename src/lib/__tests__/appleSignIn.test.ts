/**
 * App Review (Dec 9, 2026, iPad): "Sign in with Apple" opened a window that
 * stayed blank. iPhone and iPad now use the system sheet, and no sign-in page
 * opens in a popover any more (blank on iPad for Google too).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  sheet: vi.fn(),
  idToken: vi.fn(),
  updateUser: vi.fn(),
  profile: [] as unknown[][],
  platform: 'ios',
  plugin: true,
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => h.platform,
    isNativePlatform: () => h.platform !== 'web',
    isPluginAvailable: (n: string) => h.plugin && n === 'BwAppleSignIn',
  },
  registerPlugin: () => ({ signIn: h.sheet }),
}));
vi.mock('../supabase', () => {
  const q: Record<string, unknown> = {};
  for (const m of ['update', 'eq']) q[m] = (...a: unknown[]) => (h.profile.push([m, ...a]), q);
  q.is = async (...a: unknown[]) => (h.profile.push(['is', ...a]), { error: null });
  return { supabase: { auth: { signInWithIdToken: h.idToken, updateUser: h.updateUser }, from: () => q } };
});

import { hasNativeAppleSignIn, signInWithAppleSheet } from '../appleSignIn';

const answer = { cancelled: false, identityToken: 'tok', nonce: 'raw', givenName: 'Sam', familyName: 'Rivera' };
const account = (full_name?: string) => ({
  data: { user: { id: 'u1', email: 'sam@example.test', user_metadata: full_name ? { full_name } : {} } },
  error: null,
});

beforeEach(() => {
  h.sheet.mockReset().mockResolvedValue(answer);
  h.idToken.mockReset().mockResolvedValue(account());
  h.updateUser.mockReset().mockResolvedValue({ error: null });
  h.profile.length = 0;
  h.platform = 'ios';
  h.plugin = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Sign in with Apple on iPhone and iPad', () => {
  it('uses the system sheet only in the iOS app', () => {
    expect(hasNativeAppleSignIn()).toBe(true);
    h.platform = 'android';
    expect(hasNativeAppleSignIn()).toBe(false);
    h.platform = 'web';
    expect(hasNativeAppleSignIn()).toBe(false);
  });

  it('sends the token with its plain nonce', async () => {
    expect(await signInWithAppleSheet()).toEqual({ error: null });
    expect(h.idToken).toHaveBeenCalledWith({ provider: 'apple', token: 'tok', nonce: 'raw' });
  });

  it('closing the sheet signs nobody in and is not an error', async () => {
    h.sheet.mockResolvedValue({ cancelled: true });
    expect(await signInWithAppleSheet()).toEqual({ error: null });
    expect(h.idToken).not.toHaveBeenCalled();
  });

  it('a failed sheet or a refused token is an error', async () => {
    h.sheet.mockRejectedValueOnce(new Error('1000'));
    expect((await signInWithAppleSheet()).error).toBeTruthy();
    h.idToken.mockResolvedValue({ data: { user: null }, error: { message: 'bad audience' } });
    expect((await signInWithAppleSheet()).error).toEqual({ message: 'bad audience' });
    expect(h.updateUser).not.toHaveBeenCalled();
  });

  it('keeps the name Apple gives once, only where there is none', async () => {
    await signInWithAppleSheet();
    expect(h.profile).toEqual([['update', { full_name: 'Sam Rivera' }], ['eq', 'id', 'u1'], ['is', 'full_name', null]]);
    expect(h.updateUser).toHaveBeenCalledWith({ data: { full_name: 'Sam Rivera' } });
  });

  it('leaves an existing name alone, and a later sign-in without one', async () => {
    h.idToken.mockResolvedValue(account('Samantha R.'));
    await signInWithAppleSheet();
    h.idToken.mockResolvedValue(account());
    h.sheet.mockResolvedValue({ ...answer, givenName: '', familyName: '' });
    await signInWithAppleSheet();
    expect(h.profile).toEqual([]);
    expect(h.updateUser).not.toHaveBeenCalled();
  });

  it('a name that cannot be saved does not break the sign-in', async () => {
    h.updateUser.mockRejectedValue(new Error('offline'));
    expect(await signInWithAppleSheet()).toEqual({ error: null });
  });
});

describe('the app around it', () => {
  const NODE_FS = 'node:fs';
  const read = async (path: string) => {
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, e: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    return readFileSync(`${process.cwd()}/${path}`, 'utf8');
  };

  it('the sign-in button goes to the sheet first', async () => {
    expect(await read('src/lib/AuthContext.tsx')).toMatch(/if \(hasNativeAppleSignIn\(\)\) return signInWithAppleSheet\(\);/);
  });

  it('no sign-in page opens in a popover (blank on iPad)', async () => {
    expect(await read('src/lib/supabase.ts')).not.toMatch(/presentationStyle: 'popover'/);
  });

  it('the deletion sheet hands over the fresh code, only for the Apple Account of this account', async () => {
    const swift = await read('ios/App/App/AppleSignInPlugin.swift');
    expect(swift).toContain('CAPPluginMethod(name: "confirm", returnType: CAPPluginReturnPromise)');
    expect(swift).toMatch(/guard authorized else \{\s+call\.resolve\(\["status": "unavailable"\]\)[\s\S]*request\.user = user[\s\S]*getCredentialState\(forUserID: user\)[\s\S]*go\(state == \.authorized\)/);
    // The system never answers: never a deletion that hangs.
    expect(swift).toMatch(/asyncAfter\(deadline: \.now\(\) \+ 5\) \{ go\(false\) \}/);
    expect(swift).toMatch(/if confirming \{[\s\S]*credential\.authorizationCode[\s\S]*"authorizationCode": code/);
  });

  it('the iOS app registers the plugin and has the capability', async () => {
    expect(await read('ios/App/App/BandWithBridgeViewController.swift')).toContain('registerPluginInstance(AppleSignInPlugin())');
    expect(await read('ios/App/App.xcodeproj/project.pbxproj')).toContain('AppleSignInPlugin.swift in Sources');
    expect(await read('ios/App/App/App.entitlements')).toMatch(/com\.apple\.developer\.applesignin<\/key>\s*<array>\s*<string>Default<\/string>/);
  });
});
