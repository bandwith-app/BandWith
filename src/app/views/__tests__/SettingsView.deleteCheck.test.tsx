import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// UX audit 12-15, E-1 + E-2: Delete account checks the bands BEFORE asking for DELETE.
const bands: any[] = [];
const plans: Record<string, any> = {};
const rpc = vi.fn(async (..._args: unknown[]) => ({ data: null, error: null }));
const openStoreManage = vi.fn(async (_s: string) => 'page');

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'me@example.com' }, signOut: vi.fn() }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({ selectedBand: bands[0] ?? null, bands, refreshBands: vi.fn(async () => {}) }),
  useBand: () => ({ selectedBand: bands[0] ?? null, bands, refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/usePlan', async (orig) => ({
  ...(await orig<typeof import('@/lib/usePlan')>()),
  usePlan: (id?: string | null) => (id ? plans[id] ?? null : null),
  fetchBandPlan: vi.fn(async (id: string) => plans[id] ?? null),
}));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/lib/storeManage', () => ({ openStoreManage: (s: string) => openStoreManage(s) }));
vi.mock('@/lib/supabase', async (orig) => {
  const real = await orig<typeof import('@/lib/supabase')>();
  return { ...real, supabase: new Proxy(real.supabase, { get: (t, k) => (k === 'rpc' ? rpc : (t as any)[k]) }) };
});

import { Capacitor } from '@capacitor/core';
import { SettingsView } from '@/app/views/SettingsView';

const member = (user_id: string, role: 'admin' | 'member', name: string) => ({
  id: `bm-${user_id}`, band_id: 'b1', user_id, role, is_active: true, joined_at: '2026-01-01', profile: { full_name: name },
});

const openDelete = async () => {
  render(<SettingsView onClose={() => {}} initialSection="privacy" isAdmin />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
  return screen.findByRole('dialog', { name: 'Delete account?' });
};

beforeEach(() => {
  bands.length = 0;
  for (const k of Object.keys(plans)) delete plans[k];
  rpc.mockClear();
  openStoreManage.mockClear();
});

describe('Delete account: the band check comes first (E-1, E-2)', () => {
  it('the only admin of a band with members hands it over, and is never asked to type DELETE', async () => {
    bands.push({ id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [member('me', 'admin', 'Mike Rivera'), member('alex', 'member', 'Alex Kim')] });
    const dialog = await openDelete();
    expect(dialog.textContent).toContain('You’re the only admin of Velvet Static. Hand it over before you delete your account.');
    expect(screen.queryByLabelText('Type DELETE to confirm')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hand over Velvet Static' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Make Alex Kim the admin' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('bw_hand_over_admin', { p_band_id: 'b1', p_user_id: 'alex' }));
  });

  it('an App Store payer is told it keeps renewing, gets Manage subscription, and learns the band goes back to Free', async () => {
    bands.push({ id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [member('me', 'admin', 'Mike'), member('sam', 'admin', 'Sam')] });
    bands.push({ id: 'b3', name: 'Solo Project', user_role: 'admin', members: [member('me', 'admin', 'Mike')] });
    plans.b1 = { isPayer: true, source: 'apple' };
    plans.b3 = { isPayer: false, source: null };
    const dialog = await openDelete();
    expect(dialog.textContent).toContain('You pay for Pro on Velvet Static through the App Store. Cancel it there first, or it keeps renewing. Velvet Static goes back to Free.');
    expect(dialog.textContent).toContain('Bands where you’re the only member are deleted too: Solo Project.');
    fireEvent.click(screen.getByRole('button', { name: 'Manage subscription' }));
    expect(openStoreManage).toHaveBeenCalledWith('apple');
    expect(screen.getByLabelText('Type DELETE to confirm')).toBeTruthy();
  });

  // App Review 2.3.10: an iPhone app names no other platform's store.
  it.each([
    ['ios', 'through another app store'],
    ['android', 'through Google Play'],
    ['web', 'through Google Play'],
  ])('a Google Play payer on %s reads "%s"', async (platform, words) => {
    const spy = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platform);
    try {
      bands.push({ id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [member('me', 'admin', 'Mike'), member('sam', 'admin', 'Sam')] });
      plans.b1 = { isPayer: true, source: 'google' };
      const dialog = await openDelete();
      expect(dialog.textContent).toContain(`You pay for Pro on Velvet Static ${words}. Cancel it there first, or it keeps renewing.`);
      fireEvent.click(screen.getByRole('button', { name: 'Manage subscription' }));
      expect(openStoreManage).toHaveBeenCalledWith('google');
    } finally {
      spy.mockRestore();
    }
  });
});

// UX audit 12-15, E-7: grouped by what each setting applies to; E-4/W-5: a member's plan is a plain line.
describe('Settings menu groups (E-7, E-4)', () => {
  const headers = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

  it('an admin: the plan card first under Your band, then Your account and This phone', async () => {
    bands.push({ id: 'b1', name: 'Velvet Static', user_role: 'admin', members: [member('me', 'admin', 'Mike')] });
    plans.b1 = { enforced: true, plan: 'free', isAdmin: true, isPayer: false, source: null, limits: {}, usage: {} };
    render(<SettingsView onClose={() => {}} initialSection="main" isAdmin />);
    await screen.findByTestId('plan-card');
    expect(headers()).toEqual(['Your band', 'Your account', 'This device']);
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const order = Array.from(nav.querySelectorAll('h2, button')).map((el) => el.textContent?.trim().split('\n')[0] ?? '');
    const at = (label: string) => order.findIndex((x) => x.startsWith(label));
    expect(at('Your account')).toBeLessThan(at('Notifications'));
    expect(at('This device')).toBeLessThan(at('Appearance'));
    expect(at('Notifications')).toBeLessThan(at('This device'));
  });

  it('a member: the plan is one line under This phone, not a button', async () => {
    bands.push({ id: 'b1', name: 'Velvet Static', user_role: 'member', members: [member('me', 'member', 'Mike'), member('lee', 'admin', 'Lee')] });
    plans.b1 = { enforced: true, plan: 'free', isAdmin: false, isPayer: false, source: null, limits: {}, usage: {} };
    render(<SettingsView onClose={() => {}} initialSection="main" />);
    const row = await screen.findByTestId('member-plan-row');
    expect(row).toHaveTextContent('Velvet Static is on Free');
    expect(screen.queryByTestId('plan-card')).toBeNull();
    expect(headers()).toEqual(['Your account', 'This device', 'Your band']);
  });
});
