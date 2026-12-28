/** “Tell me when to leave” on Android: it needs “Alarms & reminders”, and says so. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ exact: 'denied', change: vi.fn(async () => ({})) }));
vi.mock('@capacitor/core', async (real) => ({ ...(await real<object>()), Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', isPluginAvailable: () => false } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { requestPermissions: async () => ({ display: 'granted' }), checkPermissions: async () => ({ display: 'granted' }), checkExactNotificationSetting: async () => ({ exact_alarm: h.exact }), changeExactNotificationSetting: h.change } }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));

import { setDeviceAccount } from '@/lib/deviceAccount';
import { setLeaveNotice } from '@/lib/leaveNotice';
import { GettingThereSheet, type Trip } from '../MemberGig';

const WHY = 'To tell you on time, BandWith needs “Alarms & reminders” allowed in Settings.';
const trip: Trip = { to: 'Harbor Bar', start: { label: '9 Elm St' }, signedIn: true, travel: { km: 40, minutes: 45 }, spare: 15, steps: [], leave: null };
const sheet = () => render(<GettingThereSheet trip={trip} today={false} open onClose={vi.fn()} />);
const toggle = () => screen.getByRole('switch', { name: 'Tell me when to leave' });

beforeEach(() => {
  localStorage.clear();
  setDeviceAccount('me');
  h.exact = 'denied';
  h.change.mockClear();
});
afterEach(cleanup);

describe('the switch on Android', () => {
  it('turned on without it: stays off, says why, and opens the system’s screen', async () => {
    sheet();
    expect(screen.queryByText(WHY)).toBeNull();
    fireEvent.click(toggle());
    expect(await screen.findByText(WHY)).toBeTruthy();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(h.change).toHaveBeenCalled();
  });

  it('taken away later: the sheet says so and the switch is off', async () => {
    h.exact = 'granted';
    await setLeaveNotice(true);
    h.exact = 'denied';
    sheet();
    expect(await screen.findByText(WHY)).toBeTruthy();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });

  it('allowed: on, with nothing else to say', async () => {
    h.exact = 'granted';
    sheet();
    fireEvent.click(toggle());
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
    expect(screen.queryByText(WHY)).toBeNull();
  });
});
