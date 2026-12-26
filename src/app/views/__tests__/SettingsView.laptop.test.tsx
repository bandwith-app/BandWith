/**
 * Dec 26: on the iPhone Duo as a laptop the top half of Settings held only its title. The band's plan
 * rests there; the rows stay on the Deck, and nothing is shown twice.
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
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static', role: 'admin' }, bands: [], refreshBands: vi.fn(async () => {}) }),
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static', role: 'admin' }, bands: [], refreshBands: vi.fn(async () => {}) }),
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

vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => laptop.on }));
const laptop = vi.hoisted(() => ({ on: false }));

import { SettingsView } from '@/app/views/SettingsView';

afterEach(cleanup);

describe("Settings: the band's plan", () => {
  it.each([[true], [false]])('is there once; on the Display only as a laptop (%s)', (on) => {
    laptop.on = on;
    render(<SettingsView onClose={() => {}} initialSection="main" />);
    const heads = screen.getAllByRole('heading', { name: 'Your band' });
    expect(heads).toHaveLength(1);
    expect(!!heads[0].closest('.bw-hub-fold')).toBe(on);
    fireEvent.click(screen.getByRole('button', { name: /^Units/ }));
    expect(document.querySelector('.bw-hub-fold')).toBeNull();
  });
});
