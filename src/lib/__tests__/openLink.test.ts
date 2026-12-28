/**
 * Feedback 12-20, case 56: a song's links (YouTube, Ultimate Guitar, Dropbox,
 * any https page) open inside the app with Close, like the big "Open in
 * Spotify" button already did (the in-app browser). Maps, WhatsApp, the
 * phone, mail and payment links keep their own app. On the web a link opens
 * a new tab, as before.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  native: true,
  browserOpen: vi.fn(async (_o: { url: string }) => {}),
  external: vi.fn(async (_url: string) => {}),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => calls.native, getPlatform: () => (calls.native ? 'ios' : 'web') },
  registerPlugin: () => ({}),
}));
vi.mock('@capacitor/browser', () => ({ Browser: { open: calls.browserOpen } }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: calls.external }));

import { keepsOwnApp, openLinkInApp } from '@/lib/openLink';

describe('openLinkInApp (case 56)', () => {
  beforeEach(() => {
    calls.native = true;
    calls.browserOpen.mockClear();
    calls.external.mockClear();
  });

  it.each([
    'https://www.youtube.com/watch?v=abc123',
    'https://youtu.be/abc123',
    'https://tabs.ultimate-guitar.com/tab/stevie-wonder/superstition-chords-123',
    'https://www.dropbox.com/scl/fo/abc/ferry-lights',
    'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
    'https://drive.google.com/file/d/abc/view',
  ])('phone: %s opens inside the app, with Close', async (url) => {
    await openLinkInApp(url);
    expect(calls.browserOpen).toHaveBeenCalledWith({ url });
    expect(calls.external).not.toHaveBeenCalled();
  });

  it.each([
    'https://maps.google.com/?q=Brooklyn+Bowl',
    'https://www.google.com/maps/place/Brooklyn+Bowl',
    'https://maps.app.goo.gl/abc',
    'https://maps.apple.com/?q=Brooklyn',
    'https://www.waze.com/ul?ll=40.7,-73.9',
    'https://wa.me/15551234567',
    'https://api.whatsapp.com/send?phone=15551234567',
    'tel:+15551234567',
    'sms:+15551234567',
    'mailto:booking@example.com',
    'https://venmo.com/u/velvet-static',
    'https://www.paypal.me/velvetstatic/50',
    'https://cash.app/$velvetstatic',
    'https://buy.stripe.com/test_abc',
  ])('phone: %s keeps its own app', async (url) => {
    expect(keepsOwnApp(url)).toBe(true);
    await openLinkInApp(url);
    expect(calls.external).toHaveBeenCalledWith(url);
    expect(calls.browserOpen).not.toHaveBeenCalled();
  });

  it('web: a new tab, as before', async () => {
    calls.native = false;
    await openLinkInApp('https://www.youtube.com/watch?v=abc123');
    expect(calls.external).toHaveBeenCalledWith('https://www.youtube.com/watch?v=abc123');
    expect(calls.browserOpen).not.toHaveBeenCalled();
  });

  it('never opens a script or an address of the app itself', async () => {
    await openLinkInApp('javascript:alert(1)');
    await openLinkInApp('https://localhost/_capacitor_file_/data/x');
    expect(calls.browserOpen).not.toHaveBeenCalled();
    expect(calls.external).not.toHaveBeenCalled();
  });

  it('the in-app browser failing still opens the link', async () => {
    calls.browserOpen.mockRejectedValueOnce(new Error('no browser'));
    await openLinkInApp('https://www.youtube.com/watch?v=abc123');
    expect(calls.external).toHaveBeenCalledWith('https://www.youtube.com/watch?v=abc123');
  });
});

// Fourth walk U3: on a phone our own invite link in a chat opened the website in the in-app browser, signed out.
describe('our own invite link', () => {
  const token = '11111111-2222-4333-8444-555555555555';
  const heard: string[] = [];
  const hear = (e: Event) => heard.push((e as CustomEvent<string>).detail);
  beforeEach(() => {
    heard.length = 0;
    calls.native = true;
    calls.browserOpen.mockClear();
    calls.external.mockClear();
    window.addEventListener('bw:open-invite', hear);
    return () => window.removeEventListener('bw:open-invite', hear);
  });

  it.each([`https://app.bandwith.fun/invite?invite=${token}`, `https://app.bandwith.fun/?invite=${token}`])('phone: %s opens the invite in the app', async (url) => {
    await openLinkInApp(url);
    expect(heard).toEqual([token]);
    expect(calls.browserOpen).not.toHaveBeenCalled();
    expect(calls.external).not.toHaveBeenCalled();
  });

  it.each([`https://elsewhere.example/?invite=${token}`, 'https://bandwith.fun/get/', 'https://app.bandwith.fun/quote.html?t=abc'])('phone: %s stays a web page', async (url) => {
    await openLinkInApp(url);
    expect(heard).toEqual([]);
    expect(calls.browserOpen).toHaveBeenCalledWith({ url });
  });

  it('on the web it opens as before', async () => {
    calls.native = false;
    await openLinkInApp(`https://app.bandwith.fun/invite?invite=${token}`);
    expect(heard).toEqual([]);
    expect(calls.external).toHaveBeenCalled();
  });
});
