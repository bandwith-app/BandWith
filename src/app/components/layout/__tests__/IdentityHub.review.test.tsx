import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

/** "Leave a review" on the Band page: the store's own write-a-review page, on each platform. */
const state = vi.hoisted(() => ({
  userMode: 'solo' as string | null,
  bands: [] as { id: string; name: string }[],
  selectedBand: null as { id: string; name: string; members: unknown[]; member_count: number } | null,
  loading: false,
  isAdmin: false,
}));

const dev = vi.hoisted(() => ({ platform: 'web', open: vi.fn(async () => {}) }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, getPlatform: () => dev.platform, isNativePlatform: () => dev.platform !== 'web' } };
});
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: dev.open }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    signOut: vi.fn(),
    user: { id: 'user-1', email: 'leo@example.com' },
    // A sign-up's own default role; the demo account's old one must not matter either.
    profile: { id: 'user-1', full_name: 'Leo M.', role: 'admin', user_mode: state.userMode },
    userMode: state.userMode,
  }),
}));
vi.mock('@/lib/ThemeContext', () => ({
  useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }),
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    isAdmin: state.isAdmin,
    selectedBand: state.selectedBand,
    bands: state.bands,
    loading: state.loading,
    error: null,
    refreshBands: vi.fn(),
  }),
}));
vi.mock('@/lib/services/notificationPrefs', () => ({
  readLocalPref: () => true,
  loadNotificationPrefs: vi.fn(async () => ({})),
  saveNotificationPrefs: vi.fn(async () => {}),
}));
vi.mock('@/lib/services/pricing', () => ({
  uploadBandBrandingAsset: vi.fn(),
  getBandPricing: vi.fn(async () => null),
  saveBandPricing: vi.fn(),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
// The band's plan (owner 12-13: on the first level of the hub).
vi.mock('@/lib/usePlan', () => ({
  planAccount: () => null,
  usePlan: () => ({ enforced: true, plan: 'free', source: null, status: null, trialEndsAt: null, grantUntil: null, isPayer: false, isAdmin: state.isAdmin, limits: {}, usage: {}, checkout: true, notice: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { IdentityHub } from '../IdentityHub';
import type { Band } from '@/app/data/bands';

beforeEach(() => {
  state.userMode = 'solo';
  state.bands = [];
  state.selectedBand = null;
  state.loading = false;
  state.isAdmin = false;
});
afterEach(cleanup);

const IOS = 'https://apps.apple.com/app/id6833975020?action=write-review';
const PLAY = 'https://play.google.com/store/apps/details?id=fun.bandwith.app';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36';
const COMPUTER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36';
const as = (platform: string, ua: string) => {
  dev.platform = platform;
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
};
beforeEach(() => dev.open.mockClear());

const renderHub = () =>
  render(
    <IdentityHub
      {...({ onEditBand: vi.fn(), onEntityDetailClick: vi.fn(), onAddEntity: vi.fn(), onOpenPricing: vi.fn(), onOpenBandSettings: vi.fn(), onOpenSettings: vi.fn(), isOpen: true, onClose: vi.fn(), selectedBand: { id: 0, name: 'My calendar', role: 'MEMBER', initials: 'P', members: 1, genre: 'Solo', plan: 'Free' } } as unknown as React.ComponentProps<typeof IdentityHub>)}
    />,
  );
const row = () => screen.getByRole('button', { name: /Leave a review/ });

describe('Leave a review', () => {
  it.each([
    ['the iPhone app', 'ios', IPHONE, 'App Store', IOS],
    ['the Android app', 'android', ANDROID, 'Google Play', PLAY],
    ['an iPhone browser', 'web', IPHONE, 'App Store', IOS],
    ['an Android browser', 'web', ANDROID, 'Google Play', PLAY],
  ])('%s: the row opens that store', (_w, platform, ua, line, url) => {
    as(platform, ua);
    renderHub();
    expect(row().textContent).toContain(line);
    // The other platform is not named (the iPhone app especially: guideline 2.3.10).
    expect(row().textContent).not.toContain(line === 'App Store' ? 'Google Play' : 'App Store');
    fireEvent.click(row());
    expect(dev.open).toHaveBeenCalledWith(url);
  });

  it('a computer: the row offers both stores, and nothing opens until one is picked', () => {
    as('web', COMPUTER);
    renderHub();
    expect(row().textContent).toContain('App Store · Google Play');
    fireEvent.click(row());
    expect(dev.open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Google Play' }));
    expect(dev.open).toHaveBeenCalledWith(PLAY);
  });

  it('is found by "stars" in the page’s search', () => {
    as('ios', IPHONE);
    renderHub();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'stars' } });
    expect(row()).toBeTruthy();
  });
});
