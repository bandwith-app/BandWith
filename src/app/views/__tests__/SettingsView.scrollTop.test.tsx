/**
 * Dec 25: a row low in the Settings list (Offline & sync) opened its section
 * halfway down, because the list and the section share one scrolling layer.
 * A section starts at its top, and Back finds the list where it was.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const native = vi.hoisted(() => ({ on: false }));

vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => native.on, getPlatform: () => (native.on ? 'ios' : 'web') } };
});
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(async () => ({ remove: vi.fn() })) } }));
vi.mock('@/lib/services/pushNotifications', () => ({
  checkPushPermissions: vi.fn(async () => 'granted'),
  openNotificationSettings: vi.fn(async () => {}),
  subscribeToPush: vi.fn(async () => {}),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'me@example.com' }, signOut: vi.fn() }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({ selectedBand: null, bands: [], refreshBands: vi.fn(async () => {}) }),
  useBand: () => ({ selectedBand: null, bands: [], refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/usePlan', async (orig) => ({
  ...(await orig<typeof import('@/lib/usePlan')>()),
  usePlan: () => null,
  fetchBandPlan: vi.fn(async () => null),
}));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/lib/services/notificationPrefs', () => ({
  readLocalPref: () => true,
  loadNotificationPrefs: vi.fn(async () => ({})),
  saveNotificationPref: vi.fn(async () => {}),
}));

import { SettingsView } from '@/app/views/SettingsView';

afterEach(() => {
  cleanup();
  native.on = false;
});

describe('Settings: a section opens at its top', () => {
  it('from a scrolled list, and Back returns to the same place', async () => {
    render(<SettingsView onClose={() => {}} initialSection="main" />);
    const layer = screen.getByRole('navigation', { name: 'Settings sections' }).closest<HTMLElement>('.overflow-y-auto')!;
    layer.scrollTop = 370;
    fireEvent.scroll(layer);
    fireEvent.click(screen.getByRole('button', { name: /^Units/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Units' })).toBeTruthy();
    expect(layer.scrollTop).toBe(0);
    // The section's own scrolling is not the list's.
    layer.scrollTop = 90;
    fireEvent.scroll(layer);
    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(await screen.findByRole('navigation', { name: 'Settings sections' })).toBeTruthy();
    expect(layer.scrollTop).toBe(370);
  });
});

describe('Settings over another page', () => {
  it('Back says in words where it goes: "Back to the quote", not a bare arrow', () => {
    render(<SettingsView onClose={() => {}} initialSection="main" backLabel="Back to the quote" />);
    expect(screen.getByRole('button', { name: 'Back to the quote' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });
});
