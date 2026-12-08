import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Google Play (12-07): the store build (scripts/release-play.sh, VITE_ANDROID_STORE=play,
 * package fun.bandwith.app) must not update itself from GitHub, must not send admins to the
 * web to pay (Play payments policy), and is the only Android build that buys through Google
 * Play: the sideloaded APK (com.bandwith.app) has no Play product to buy, even if the key leaks
 * into its env.
 */
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('androidStore', () => {
  it('knows the Play build only from VITE_ANDROID_STORE=play', async () => {
    const { isPlayBuild, PLAY_LISTING_URL } = await import('../androidStore');
    expect(isPlayBuild({})).toBe(false);
    expect(isPlayBuild({ VITE_ANDROID_STORE: 'apk' })).toBe(false);
    expect(isPlayBuild({ VITE_ANDROID_STORE: 'play' })).toBe(true);
    expect(PLAY_LISTING_URL).toBe('https://play.google.com/store/apps/details?id=fun.bandwith.app');
  });

  it('the Google Play key counts only in the Play build', async () => {
    const { storeKey, storeHere } = await import('../storePurchase');
    const apk = { VITE_REVENUECAT_ANDROID_KEY: 'goog_x' };
    const play = { ...apk, VITE_ANDROID_STORE: 'play' };
    expect(storeKey('google', apk)).toBeNull();
    expect(storeHere('android', false, apk)).toBeNull();
    expect(storeKey('google', play)).toBe('goog_x');
    expect(storeHere('android', false, play)).toBe('google');
    // iOS is not touched by the Android channel.
    expect(storeKey('apple', { VITE_REVENUECAT_IOS_KEY: 'appl_x' })).toBe('appl_x');
  });

  it('the Play build never looks for an APK update on GitHub', async () => {
    vi.stubEnv('VITE_ANDROID_STORE', 'play');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.doMock('@capacitor/core', async (orig) => ({
      ...(await orig<typeof import('@capacitor/core')>()),
      Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
    }));
    vi.doMock('@capacitor/app', () => ({ App: { getInfo: async () => ({ version: '1.0.23', build: '41002300' }) } }));
    const { checkAndroidUpdate } = await import('../androidUpdate');
    expect(await checkAndroidUpdate(true)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the Play build type (android/app)', () => {
  const NODE_FS = 'node:fs';
  const read = async (path: string) => {
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    return readFileSync(`${process.cwd()}/${path}`, 'utf8');
  };

  it('is the package fun.bandwith.app, while the tester APK stays com.bandwith.app', async () => {
    const gradle = await read('android/app/build.gradle');
    expect(gradle).toContain('applicationId "com.bandwith.app"');
    expect(gradle).toMatch(/play \{\s*initWith release\s*matchingFallbacks = \['release'\]/);
    expect(gradle).toMatch(/withBuildType\('play'\)\) \{ variant ->\s*variant\.applicationId\.set\('fun\.bandwith\.app'\)/);
  });

  it('has no APK installer: no install permission, no self-update plugin', async () => {
    const manifest = await read('android/app/src/play/AndroidManifest.xml');
    expect(manifest).toMatch(/REQUEST_INSTALL_PACKAGES" tools:node="remove"/);
    const gradle = await read('android/app/build.gradle');
    expect(gradle).toMatch(/play \{[^}]*SELF_UPDATE", "false"/);
    const activity = await read('android/app/src/main/java/com/bandwith/app/MainActivity.java');
    expect(activity).toContain('if (BuildConfig.SELF_UPDATE) registerPlugin(ApkUpdatePlugin.class);');
  });

  it('release-play.sh checks the bundle without piping into grep -q (pipefail + SIGPIPE gives false results)', async () => {
    const script = await read('scripts/release-play.sh');
    expect(script).toContain('set -euo pipefail');
    expect(script).not.toMatch(/\|\s*grep -q/);
    expect(script).toMatch(/grep -q "\$PACKAGE" <<<"\$MANIFEST"/);
    expect(script).toMatch(/grep -q "REQUEST_INSTALL_PACKAGES" <<<"\$MANIFEST"/);
    expect(script).toMatch(/grep -q "debuggable" <<<"\$MANIFEST"/);
  });
});
