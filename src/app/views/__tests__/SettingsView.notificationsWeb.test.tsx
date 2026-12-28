/**
 * 12-20 #230: Settings › Notifications on the web read "Push and email on"
 * with a Push switch on, but push never reaches a browser. On the web the
 * page says only what works there ("Email on") and that push works in the
 * phone app, with no Push switch. The phone app is unchanged.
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
  saveNotificationPref: vi.fn(async () => ({ error: null })),
}));

import { SettingsView } from '@/app/views/SettingsView';
import { saveNotificationPref } from '@/lib/services/notificationPrefs';

afterEach(() => {
  cleanup();
  native.on = false;
});

describe('Settings › Notifications says what works here (#230)', () => {
  it('on the web: "Email on", a note that push is in the phone app, no Push switch', async () => {
    render(<SettingsView onClose={() => {}} initialSection="notifications" />);
    expect(await screen.findByText('Email on')).toBeTruthy();
    expect(screen.queryByText('Push and email on')).toBeNull();
    expect(screen.getByText('Push works in the phone app.')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Push notifications' })).toBeNull();
    expect(screen.getByRole('switch', { name: 'Email notifications' })).toBeTruthy();
  });

  it('in the phone app: push and email, with the Push switch, as before', async () => {
    native.on = true;
    render(<SettingsView onClose={() => {}} initialSection="notifications" />);
    expect(await screen.findByText('Push and email on')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Push notifications' })).toBeTruthy();
    expect(screen.queryByText('Push works in the phone app.')).toBeNull();
  });

  it('chat messages have a switch of their own, and one chat can be muted alone (walk C10)', async () => {
    native.on = true;
    render(<SettingsView onClose={() => {}} initialSection="notifications" />);
    const chat = await screen.findByRole('switch', { name: 'Chat messages' });
    expect(chat.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('To quiet only one chat, open its Options and tap Mute this chat.')).toBeTruthy();
    fireEvent.click(chat);
    expect(saveNotificationPref).toHaveBeenCalledWith('chat', false);
    expect(chat.getAttribute('aria-checked')).toBe('false');
    // Push off: nothing rings, and the chat switch says why it can't be touched.
    fireEvent.click(screen.getByRole('switch', { name: 'Push notifications' }));
    expect((chat as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Off while push notifications are off')).toBeTruthy();
  });

  it('on the web there is no chat switch either', async () => {
    render(<SettingsView onClose={() => {}} initialSection="notifications" />);
    await screen.findByText('Email on');
    expect(screen.queryByRole('switch', { name: 'Chat messages' })).toBeNull();
  });
});
