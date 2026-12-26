import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * APK → Google Play (docs/plans/apk-to-play.md): the last sideloaded APK
 * (com.bandwith.app, scripts/release-android.sh with VITE_APK_FAREWELL=1)
 * sends its people to Google Play, sees the new app arrive, and offers to
 * remove itself only once nothing made on this phone is still waiting.
 */
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.doUnmock('@capacitor/core');
  vi.doUnmock('@capacitor/app');
});

describe('the farewell build', () => {
  it('is only the sideloaded Android APK built with VITE_APK_FAREWELL=1', async () => {
    const { isApkFarewellBuild } = await import('../apkFarewell');
    expect(isApkFarewellBuild({ VITE_APK_FAREWELL: '1' }, 'android')).toBe(true);
    // Never the Play build, iOS or the web, even with the flag.
    expect(isApkFarewellBuild({ VITE_APK_FAREWELL: '1', VITE_ANDROID_STORE: 'play' }, 'android')).toBe(false);
    expect(isApkFarewellBuild({ VITE_APK_FAREWELL: '1' }, 'ios')).toBe(false);
    expect(isApkFarewellBuild({ VITE_APK_FAREWELL: '1' }, 'web')).toBe(false);
    // Without the flag an APK is an ordinary one.
    expect(isApkFarewellBuild({}, 'android')).toBe(false);
    expect(isApkFarewellBuild({ VITE_APK_FAREWELL: '0' }, 'android')).toBe(false);
  });

  it('looks for no more APK updates on GitHub', async () => {
    vi.stubEnv('VITE_APK_FAREWELL', '1');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.doMock('@capacitor/core', async (orig) => ({
      ...(await orig<typeof import('@capacitor/core')>()),
      Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
    }));
    vi.doMock('@capacitor/app', () => ({ App: { getInfo: async () => ({ version: '1.0.26', build: '41002600' }) } }));
    const { checkAndroidUpdate } = await import('../androidUpdate');
    expect(await checkAndroidUpdate(true)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('farewellStep', () => {
  it('get → pending → remove', async () => {
    const { farewellStep } = await import('../apkFarewell');
    expect(farewellStep({ playInstalled: false, pending: 0 })).toBe('get');
    expect(farewellStep({ playInstalled: false, pending: 3 })).toBe('get');
    expect(farewellStep({ playInstalled: true, pending: null })).toBe('checking');
    expect(farewellStep({ playInstalled: true, pending: 2 })).toBe('pending');
    expect(farewellStep({ playInstalled: true, pending: 0 })).toBe('remove');
  });
});

describe('what is still waiting on this phone', () => {
  const sources = (over: Partial<import('../apkFarewell').PendingSources> = {}) => ({
    changes: vi.fn(() => 2),
    messages: vi.fn(async () => 1),
    edits: vi.fn(async () => 3),
    drafts: vi.fn(() => 1),
    ...over,
  });

  it('counts Stage/rehearsal changes, chat messages, offline edits and unsynced drafts', async () => {
    const { countPending, pendingTotal } = await import('../apkFarewell');
    const s = sources();
    const counts = await countPending('u1', s);
    expect(counts).toEqual({ changes: 2, messages: 1, edits: 3, drafts: 1 });
    expect(pendingTotal(counts)).toBe(7);
    expect(s.changes).toHaveBeenCalledWith('u1');
    expect(s.messages).toHaveBeenCalledWith('u1');
    expect(s.drafts).toHaveBeenCalledWith('u1');
  });

  it('a source that fails counts as waiting (never offers removal on a guess)', async () => {
    const { countPending, pendingTotal } = await import('../apkFarewell');
    const counts = await countPending('u1', sources({ changes: () => 0, messages: async () => { throw new Error('idb'); }, edits: async () => 0, drafts: () => 0 }));
    expect(pendingTotal(counts)).toBeGreaterThan(0);
  });

  it('signed out: only the offline edits queue is read', async () => {
    const { countPending } = await import('../apkFarewell');
    const s = sources({ edits: vi.fn(async () => 0) });
    expect(await countPending(null, s)).toEqual({ changes: 0, messages: 0, edits: 0, drafts: 0 });
    expect(s.changes).not.toHaveBeenCalled();
  });

  it('the default chat count leaves out messages the server refused', async () => {
    vi.doMock('@/lib/offline/storage', async (orig) => ({
      ...(await orig<typeof import('@/lib/offline/storage')>()),
      readChatOutboxAll: async () => [
        { clientId: 'a', chatId: 'c', body: 'hi', createdAt: '1' },
        { clientId: 'b', chatId: 'c', body: 'no', createdAt: '2', refused: 'gone' },
      ],
    }));
    const { defaultPendingSources } = await import('../apkFarewell');
    expect(await defaultPendingSources.messages('u1')).toBe(1);
    vi.doUnmock('@/lib/offline/storage');
  });

  it('the default draft count is the unsynced drafts of this account', async () => {
    localStorage.setItem(
      'bw-event-drafts-v1',
      JSON.stringify([
        { id: 'd1', userId: 'u1', bandId: null, title: 'A', savedAt: '2026-12-01', state: {}, synced: true },
        { id: 'd2', userId: 'u1', bandId: null, title: 'B', savedAt: '2026-12-02', state: {} },
        { id: 'd3', userId: 'u2', bandId: null, title: 'C', savedAt: '2026-12-03', state: {} },
      ]),
    );
    const { defaultPendingSources } = await import('../apkFarewell');
    expect(defaultPendingSources.drafts('u1')).toBe(1);
    localStorage.removeItem('bw-event-drafts-v1');
  });

  it('sendPending sends everything, then counts again', async () => {
    const { sendPending } = await import('../apkFarewell');
    const send = { changes: vi.fn(async () => {}), messages: vi.fn(async () => {}), edits: vi.fn(async () => {}), drafts: vi.fn(async () => {}) };
    let left = 4;
    const s = sources({ changes: () => left, messages: async () => 0, edits: async () => 0, drafts: () => 0 });
    send.changes.mockImplementation(async () => {
      left = 0;
    });
    const counts = await sendPending('u1', send, s);
    expect(send.changes).toHaveBeenCalledWith('u1');
    expect(send.messages).toHaveBeenCalledWith('u1');
    expect(send.edits).toHaveBeenCalled();
    expect(send.drafts).toHaveBeenCalledWith('u1');
    expect(counts.changes).toBe(0);
  });

  it('one sender failing does not stop the others', async () => {
    const { sendPending } = await import('../apkFarewell');
    const send = { changes: vi.fn(async () => { throw new Error('offline'); }), messages: vi.fn(async () => {}), edits: vi.fn(async () => {}), drafts: vi.fn(async () => {}) };
    await sendPending('u1', send, sources());
    expect(send.messages).toHaveBeenCalled();
    expect(send.edits).toHaveBeenCalled();
    expect(send.drafts).toHaveBeenCalled();
  });
});

describe('the native steps', () => {
  const plugin = () => ({
    isInstalled: vi.fn(async () => ({ installed: true })),
    launch: vi.fn(async () => {}),
    uninstallSelf: vi.fn(async () => {}),
    openStore: vi.fn(async () => {}),
  });

  it('opens Google Play on the app (market://), falling back to the listing page', async () => {
    const { openPlayListing } = await import('../apkFarewell');
    const p = plugin();
    const browser = vi.fn(async () => {});
    await openPlayListing({ plugin: () => p, openBrowser: browser });
    expect(p.openStore).toHaveBeenCalledWith({ packageName: 'fun.bandwith.app' });
    expect(browser).not.toHaveBeenCalled();

    p.openStore.mockRejectedValueOnce(new Error('no Play Store'));
    await openPlayListing({ plugin: () => p, openBrowser: browser });
    expect(browser).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=fun.bandwith.app');

    browser.mockClear();
    await openPlayListing({ plugin: () => null, openBrowser: browser });
    expect(browser).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=fun.bandwith.app');
  });

  it('asks only about the Play package', async () => {
    const { playAppInstalled, openPlayApp, removeThisApp } = await import('../apkFarewell');
    const p = plugin();
    expect(await playAppInstalled({ plugin: () => p })).toBe(true);
    expect(p.isInstalled).toHaveBeenCalledWith({ packageName: 'fun.bandwith.app' });
    p.isInstalled.mockRejectedValueOnce(new Error('x'));
    expect(await playAppInstalled({ plugin: () => p })).toBe(false);
    expect(await playAppInstalled({ plugin: () => null })).toBe(false);
    expect(await openPlayApp({ plugin: () => p })).toBe(true);
    expect(p.launch).toHaveBeenCalledWith({ packageName: 'fun.bandwith.app' });
    expect(await removeThisApp({ plugin: () => p })).toBe(true);
    expect(p.uninstallSelf).toHaveBeenCalled();
    p.uninstallSelf.mockRejectedValueOnce(new Error('x'));
    expect(await removeThisApp({ plugin: () => p })).toBe(false);
  });
});

describe('the Android pieces (android/app)', () => {
  const NODE_FS = 'node:fs';
  const read = async (path: string) => {
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    return readFileSync(`${process.cwd()}/${path}`, 'utf8');
  };

  it('the APK may see the Play app and ask to remove itself; the Play build may not', async () => {
    const main = await read('android/app/src/main/AndroidManifest.xml');
    expect(main).toMatch(/<queries>\s*<package android:name="fun\.bandwith\.app"\s*\/>[\s\S]*?<\/queries>/);
    expect(main).toContain('android.permission.REQUEST_DELETE_PACKAGES');
    const play = await read('android/app/src/play/AndroidManifest.xml');
    expect(play).toMatch(/REQUEST_DELETE_PACKAGES" tools:node="remove"/);
  });

  it('the plugin checks, launches and uninstalls through Android, for the Play package only', async () => {
    const java = await read('android/app/src/main/java/com/bandwith/app/ApkUpdatePlugin.java');
    expect(java).toMatch(/public void isInstalled\(PluginCall call\)/);
    expect(java).toMatch(/public void launch\(PluginCall call\)/);
    expect(java).toMatch(/public void uninstallSelf\(PluginCall call\)/);
    expect(java).toMatch(/public void openStore\(PluginCall call\)/);
    expect(java).toContain('Intent.ACTION_DELETE');
    expect(java).toContain('"package:" + ');
    expect(java).toContain('market://details?id=');
    expect(java).toContain('PLAY_PACKAGE = "fun.bandwith.app"');
  });

  it('the GitHub release notes say goodbye and point to Google Play', async () => {
    const notes = await read('scripts/android-release-notes.md');
    expect(notes).toContain('https://play.google.com/store/apps/details?id=fun.bandwith.app');
    expect(notes).toMatch(/last version/i);
    expect(notes).not.toMatch(/Install anyway|Allow from this source/);
  });

  it('only release-android.sh builds the farewell bundle', async () => {
    const apk = await read('scripts/release-android.sh');
    expect(apk).toMatch(/VITE_APK_FAREWELL=1 npx vite build/);
    const play = await read('scripts/release-play.sh');
    expect(play).not.toContain('VITE_APK_FAREWELL');
  });
});

describe('the handbook PDF (docs/handbook) says Google Play', () => {
  const NODE_FS = 'node:fs';
  const read = async (path: string) => {
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    return readFileSync(`${process.cwd()}/${path}`, 'utf8');
  };
  for (const lang of ['en', 'it']) {
    for (const ch of ['ch-intro', 'ch-devices', 'ch-tech']) {
      it(`${lang}/${ch}: no APK, Google Play`, async () => {
        const html = await read(`docs/handbook/${lang}/${ch}.html`);
        expect(html).not.toMatch(/\bAPK\b/);
        expect(html).toContain('Google Play');
      });
    }
  }
});
