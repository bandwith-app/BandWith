/** Dec 28: on two columns "Delete account" put the Privacy page on the left too, beside itself. The list stays the list. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => ({ rail: false, twoPane: true, wide: true, railEdge: 'right', navDock: 'left' }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me', email: 'me@example.com' }, signOut: vi.fn() }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/BandContext', () => ({
  useOptionalBand: () => ({ selectedBand: null, bands: [], refreshBands: vi.fn(async () => {}) }),
  useBand: () => ({ selectedBand: null, bands: [], refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/usePlan', async (orig) => ({ ...(await orig<typeof import('@/lib/usePlan')>()), usePlan: () => null, fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));

import { SettingsView } from '@/app/views/SettingsView';

afterEach(cleanup);

it('asking to delete the account leaves the list on the left and one Privacy page', async () => {
  render(<SettingsView onClose={() => {}} initialSection="privacy" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete account' }));
  await screen.findByRole('dialog', { name: 'Delete account?' });
  expect(screen.getAllByRole('button', { name: 'Delete account', hidden: true }).filter((b) => !b.closest('[role="dialog"]'))).toHaveLength(1);
  expect(screen.getByRole('navigation', { name: 'Settings sections', hidden: true })).toBeTruthy();
});
