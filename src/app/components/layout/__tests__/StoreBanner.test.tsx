// "Get the app" smart banner in the web app (app.bandwith.fun): only on a
// phone or tablet browser, only when the store's remote switch is on, never
// inside the native app or over Stage, and closed for 30 days with the X.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { STORE_BANNER_SNOOZE_KEY } from '@/lib/storeBanner';

const sb = vi.hoisted(() => ({
  native: false,
  answer: { data: { android: true, ios: true } as unknown, error: null as unknown },
  rpc: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => sb.native, getPlatform: () => (sb.native ? 'ios' : 'web') } }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (name: string) => {
      sb.rpc(name);
      return Promise.resolve(sb.answer);
    },
  },
}));

import { StoreBanner } from '../StoreBanner';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const PIXEL = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

const setUA = (ua: string, touch = 5) => {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
  Object.defineProperty(navigator, 'maxTouchPoints', { value: touch, configurable: true });
};

const banner = () => screen.queryByRole('region', { name: 'Get the BandWith app' });

beforeEach(() => {
  sb.native = false;
  sb.answer = { data: { android: true, ios: true }, error: null };
  sb.rpc.mockClear();
  localStorage.clear();
  setUA(IPHONE);
});
afterEach(() => {
  cleanup();
  document.querySelectorAll('.bw-stage').forEach((n) => n.remove());
});

describe('StoreBanner (web app)', () => {
  it('iPhone, iOS switch on → the banner with the official App Store badge as its link', async () => {
    render(<StoreBanner />);
    await waitFor(() => expect(banner()).not.toBeNull());
    expect(sb.rpc).toHaveBeenCalledWith('bw_store_banner');
    const link = screen.getByRole('link', { name: /App Store/ });
    expect(link.getAttribute('href')).toBe('https://apps.apple.com/app/id6833975020');
    expect(link.querySelector('img')?.getAttribute('alt')).toBe('Download on the App Store');
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('Android phone, Android switch on → Google Play listing', async () => {
    setUA(PIXEL);
    render(<StoreBanner />);
    await waitFor(() => expect(banner()).not.toBeNull());
    const link = screen.getByRole('link', { name: /Google Play/ });
    expect(link.getAttribute('href')).toContain('https://play.google.com/store/apps/details?id=fun.bandwith.app');
    expect(link.getAttribute('href')).toContain('utm_content%3Dapp');
  });

  it('both switches off → nothing', async () => {
    sb.answer = { data: { android: false, ios: false }, error: null };
    render(<StoreBanner />);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalled());
    await act(async () => {});
    expect(banner()).toBeNull();
  });

  it('no answer (error) → nothing: it fails closed', async () => {
    sb.answer = { data: null, error: { message: 'offline' } };
    render(<StoreBanner />);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalled());
    await act(async () => {});
    expect(banner()).toBeNull();
  });

  it('inside the native app → nothing, and the switches are not even asked', async () => {
    sb.native = true;
    render(<StoreBanner />);
    await act(async () => {});
    expect(banner()).toBeNull();
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it('on a computer → nothing, and the switches are not asked', async () => {
    setUA(MAC, 0);
    render(<StoreBanner />);
    await act(async () => {});
    expect(banner()).toBeNull();
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it('it never covers the page: its room goes to --store-banner-h (added to --safe-top) and is given back on close', async () => {
    const root = document.documentElement;
    render(<StoreBanner />);
    await waitFor(() => expect(banner()).not.toBeNull());
    // jsdom has no layout: the banner's 0px height plus the 8px gap above it.
    expect(root.style.getPropertyValue('--store-banner-h')).toBe('8px');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(banner()).toBeNull());
    expect(root.style.getPropertyValue('--store-banner-h')).toBe('');
  });

  it('theme.css adds the banner to --safe-top, on every platform rule', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
    const css = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/theme.css`, 'utf8');
    const rules = [...css.matchAll(/--safe-top:\s*([^;]+);/g)].map((m) => m[1]);
    expect(rules.length).toBeGreaterThan(1);
    for (const r of rules) expect(r).toContain('var(--store-banner-h, 0px)');
  });

  // Walk L7: a full page over the banner still kept the banner's room above its title.
  it('theme.css keeps no room for it on a full page drawn over it', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync: (p: string, e: 'utf8') => string };
    const css = readFileSync(`${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/src/styles/theme.css`, 'utf8');
    expect(css.match(/:is\(\.bw-pane-detail[^{]*\{([^}]*)\}/)?.[1]).toContain('--store-banner-h: 0px');
  });

  it('the X hides it and keeps it closed for 30 days', async () => {
    const { unmount } = render(<StoreBanner />);
    await waitFor(() => expect(banner()).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(banner()).toBeNull());
    const saved = Number(localStorage.getItem(STORE_BANNER_SNOOZE_KEY));
    expect(Math.abs(saved - Date.now())).toBeLessThan(5000);
    unmount();
    render(<StoreBanner />);
    await act(async () => {});
    expect(banner()).toBeNull();
  });

  it('closed 31 days ago → back', async () => {
    localStorage.setItem(STORE_BANNER_SNOOZE_KEY, String(Date.now() - 31 * 24 * 3600 * 1000));
    render(<StoreBanner />);
    await waitFor(() => expect(banner()).not.toBeNull());
  });

  it('never over Stage / Live mode', async () => {
    const stage = document.createElement('div');
    stage.className = 'bw-stage';
    document.body.appendChild(stage);
    render(<StoreBanner />);
    await waitFor(() => expect(sb.rpc).toHaveBeenCalled());
    await act(async () => {});
    expect(banner()).toBeNull();
  });
});
