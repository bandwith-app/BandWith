/**
 * "Open mail" on the sign-up code page opens the inbox, or isn't there: the mail apps this phone
 * really has (the app's own plugin says it), or the web page of a mail service we know for sure.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cap = vi.hoisted(() => ({
  native: false,
  plugin: true,
  apps: vi.fn(),
  open: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => cap.native, isPluginAvailable: (name: string) => cap.plugin && name === 'BwMail' },
  registerPlugin: () => ({ apps: cap.apps, open: cap.open }),
}));

import { mailFor, openMailApp, webmailFor } from '../openMail';

const raw = (glob: Record<string, unknown>) => Object.values(glob as Record<string, string>)[0];
const MANIFEST = raw(import.meta.glob('/android/app/src/main/AndroidManifest.xml', { query: '?raw', import: 'default', eager: true }));
const ANDROID = raw(import.meta.glob('/android/app/src/main/java/com/bandwith/app/MailPlugin.java', { query: '?raw', import: 'default', eager: true }));
const MAIN = raw(import.meta.glob('/android/app/src/main/java/com/bandwith/app/MainActivity.java', { query: '?raw', import: 'default', eager: true }));
const PLIST = raw(import.meta.glob('/ios/App/App/Info.plist', { query: '?raw', import: 'default', eager: true }));
const IOS = raw(import.meta.glob('/ios/App/App/BandWithBridgeViewController.swift', { query: '?raw', import: 'default', eager: true }));

beforeEach(() => {
  cap.native = false;
  cap.plugin = true;
  cap.apps.mockReset().mockResolvedValue({ apps: [] });
  cap.open.mockReset().mockResolvedValue({ opened: true });
});

describe('in a browser', () => {
  it.each([
    ['alex@gmail.com', 'https://mail.google.com/mail/'],
    ['Alex@GMAIL.com ', 'https://mail.google.com/mail/'],
    ['alex@outlook.com', 'https://outlook.live.com/mail/'],
    ['alex@hotmail.it', 'https://outlook.live.com/mail/'],
    ['alex@yahoo.com', 'https://mail.yahoo.com/'],
    ['alex@icloud.com', 'https://www.icloud.com/mail'],
    ['alex@me.com', 'https://www.icloud.com/mail'],
  ])('%s has its webmail', async (email, href) => {
    expect(webmailFor(email)).toBe(href);
    expect(await mailFor(email)).toEqual({ kind: 'web', href });
  });

  it.each(['alex@example.com', 'alex@notgmail.com', 'alex@gmail.com.example.com', 'alex@mail.yahoo.co.jp', 'alex', ''])(
    '%j: no button',
    async (email) => {
      expect(await mailFor(email)).toBeNull();
    },
  );

  it('the address is never in the link', () => {
    for (const domain of ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com']) {
      expect(webmailFor(`alex.rivera@${domain}`)).not.toMatch(/alex|rivera|@|%40|\?/);
    }
  });
});

describe('in the app', () => {
  beforeEach(() => {
    cap.native = true;
  });

  it('gives the mail apps this phone has, whatever the address', async () => {
    cap.apps.mockResolvedValue({ apps: [{ id: 'mail', name: 'Mail' }, { id: 'gmail', name: 'Gmail' }] });
    expect(await mailFor('alex@example.com')).toEqual({
      kind: 'apps',
      apps: [{ id: 'mail', name: 'Mail' }, { id: 'gmail', name: 'Gmail' }],
    });
  });

  it('no mail app, an install without the plugin, or no answer: no button, not even for Gmail addresses', async () => {
    expect(await mailFor('alex@gmail.com')).toBeNull();
    cap.apps.mockRejectedValue(new Error('no'));
    expect(await mailFor('alex@gmail.com')).toBeNull();
    cap.plugin = false;
    expect(await mailFor('alex@gmail.com')).toBeNull();
  });

  it('opens the one chosen and says whether it did', async () => {
    expect(await openMailApp('gmail')).toBe(true);
    expect(cap.open).toHaveBeenCalledWith({ id: 'gmail' });
    cap.open.mockResolvedValue({ opened: false });
    expect(await openMailApp('gmail')).toBe(false);
    cap.open.mockRejectedValue(new Error('no'));
    expect(await openMailApp('gmail')).toBe(false);
  });
});

describe('the phones’ side', () => {
  it('Android: looks only at apps that call themselves a mail app, with no permission for it', () => {
    const queries = MANIFEST.slice(MANIFEST.indexOf('<queries>'), MANIFEST.indexOf('</queries>'));
    expect(queries).toMatch(/<intent>\s*<action android:name="android.intent.action.MAIN" \/>\s*<category android:name="android.intent.category.APP_EMAIL" \/>\s*<\/intent>/);
    expect(MANIFEST).not.toContain('QUERY_ALL_PACKAGES');
    expect(ANDROID).toContain('CATEGORY_APP_EMAIL');
    expect(ANDROID).not.toMatch(/ACTION_SENDTO|mailto/);
    expect(MAIN).toContain('registerPlugin(MailPlugin.class)');
  });

  it('iPhone: every scheme it asks about is declared, or iOS answers no', () => {
    const declared = PLIST.match(/<key>LSApplicationQueriesSchemes<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? '';
    const asked = [...IOS.matchAll(/scheme: "([a-z-]+)"/g)].map((m) => m[1]);
    expect(asked).toEqual(['message', 'googlegmail', 'ms-outlook']);
    for (const scheme of asked) expect(declared).toContain(`<string>${scheme}</string>`);
    expect(IOS).toContain('registerPluginInstance(MailPlugin())');
    expect(IOS).not.toContain('mailto:');
  });
});
