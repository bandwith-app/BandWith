// A newer version is on the store (app_versions.latest_version) but this one
// still works: a branded sheet offers the update once per version, never on
// the web (it reloads by itself), never over Stage / Live mode, never in the
// farewell APK. "Later" remembers that version.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';

const st = vi.hoisted(() => ({
  status: 'soft' as 'ok' | 'soft' | 'blocked',
  platform: 'ios' as 'ios' | 'android' | 'web',
  latest: '202612200900',
  storeUrl: 'https://apps.apple.com/app/id6833975020' as string | null,
  live: false,
  farewell: false,
  open: vi.fn(async (_url: string) => {}),
}));

vi.mock('@/lib/minVersion', () => ({
  useMinVersion: () => ({ status: st.status, platform: st.platform, info: { minVersion: '202612010000', latestVersion: st.latest, storeUrl: st.storeUrl } }),
}));
vi.mock('@/lib/liveMode', () => ({ inLiveMode: () => st.live }));
vi.mock('@/lib/apkFarewell', () => ({ isApkFarewellBuild: () => st.farewell }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: (url: string) => st.open(url) }));
vi.mock('@/lib/androidStore', () => ({ PLAY_LISTING_URL: 'https://play.google.com/store/apps/details?id=fun.bandwith.app', isPlayBuild: () => true }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, signOut: vi.fn() }) }));

import { UpdateRequired, softUpdateKey } from '../UpdateRequired';

beforeEach(() => {
  st.status = 'soft';
  st.platform = 'ios';
  st.storeUrl = 'https://apps.apple.com/app/id6833975020';
  st.latest = '202612200900';
  st.live = false;
  st.farewell = false;
  st.open.mockClear();
  localStorage.clear();
});
afterEach(cleanup);

describe('A new version is out (soft update)', () => {
  it('offers the store update with a branded sheet, not the blocking screen', () => {
    render(<UpdateRequired />);
    expect(screen.getByTestId('soft-update')).toBeTruthy();
    expect(screen.getByText('A new version of BandWith is out')).toBeTruthy();
    expect(screen.queryByTestId('update-required')).toBeNull();
  });

  it('Update opens the App Store page on iOS', async () => {
    render(<UpdateRequired />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    });
    expect(st.open).toHaveBeenCalledWith('https://apps.apple.com/app/id6833975020');
  });

  // App Review 2.3.10: an iPhone build says "Update", never "Open TestFlight".
  it.each([null, 'itms-beta://'])('too old on iOS, with the store page %j: Update, to the App Store', async (url) => {
    st.status = 'blocked';
    st.storeUrl = url;
    render(<UpdateRequired />);
    expect(document.body.textContent).not.toMatch(/TestFlight/);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    });
    expect(st.open).toHaveBeenCalledWith('https://apps.apple.com/app/id6833975020');
  });

  it('Update opens Google Play on Android', async () => {
    st.platform = 'android';
    render(<UpdateRequired />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    });
    expect(st.open).toHaveBeenCalledWith('https://play.google.com/store/apps/details?id=fun.bandwith.app');
  });

  it('Later hides it for this version only', () => {
    const { unmount } = render(<UpdateRequired />);
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByTestId('soft-update')).toBeNull();
    expect(localStorage.getItem(softUpdateKey('ios', '202612200900'))).toBe('1');
    unmount();
    render(<UpdateRequired />);
    expect(screen.queryByTestId('soft-update')).toBeNull();
    cleanup();
    st.latest = '202612280900';
    render(<UpdateRequired />);
    expect(screen.getByTestId('soft-update')).toBeTruthy();
  });

  it('never on the web, over Live mode, in the farewell APK, or when up to date', () => {
    for (const setup of [
      () => { st.platform = 'web'; },
      () => { st.live = true; },
      () => { st.farewell = true; },
      () => { st.status = 'ok'; },
    ]) {
      st.platform = 'ios'; st.live = false; st.farewell = false; st.status = 'soft';
      setup();
      render(<UpdateRequired />);
      expect(screen.queryByTestId('soft-update')).toBeNull();
      cleanup();
    }
  });
});
