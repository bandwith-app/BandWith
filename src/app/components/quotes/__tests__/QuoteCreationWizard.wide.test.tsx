import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

// 2.0, all sections equal: on a tablet and a computer New quote is the phone's page, in columns:
// the same rows, the same folded tools, the client's page beside them. Made-up band and client.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = { ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', default_deposit_rate: 50, default_validity_days: 21 };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [],
}));
const layout = vi.hoisted(() => ({ landscape: true }));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: true, landscape: layout.landscape }),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
const open = async (landscape: boolean) => {
  layout.landscape = landscape;
  render(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
  await screen.findByRole('heading', { name: 'New quote' });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
};

describe.each([
  ['a computer, or a tablet on its side', true],
  ['a tablet held upright', false],
])('New quote on %s', (_name, landscape) => {
  it('is the phone’s rows and folded tools, with no numbered boxes', async () => {
    await open(landscape);
    const page = screen.getByRole('dialog', { name: 'New quote' });
    expect(within(page).getByTestId('quote-row-date')).toBeTruthy();
    expect(within(page).getByTestId('quote-row-place')).toBeTruthy();
    expect(within(page).getByTestId('quote-lineup')).toBeTruthy();
    const tools = within(page).getByTestId('quote-extras');
    for (const fold of within(tools).getAllByRole('button')) expect(fold.getAttribute('aria-expanded')).toBe('false');
    for (const old of ['Client & event', 'Lineup & rate', 'Date & venue', 'Production & travel', 'Billing & terms']) expect(within(page).queryByText(old)).toBeNull();
    expect(within(page).queryByText(/ of 5 ready/)).toBeNull();
    // Held sideways the preview is taller than the page: its button stays at the bottom of the screen.
    if (landscape) expect(screen.getByRole('button', { name: 'Preview & send' }).closest('.sticky.bottom-0')).toBeTruthy();
  });

  it('what is typed in a row is on the client’s page at once, and stays when a tool is opened and closed', async () => {
    await open(landscape);
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'Maya Chen' } });
    expect(screen.getByRole('article', { name: 'Quote preview' }).textContent).toContain('Maya Chen');
    const event = within(screen.getByTestId('quote-event')).getAllByRole('button')[0];
    fireEvent.click(event);
    fireEvent.change(screen.getByLabelText('Client phone'), { target: { value: '+1 718 555 0142' } });
    fireEvent.click(event);
    expect((screen.getByLabelText('Client') as HTMLInputElement).value).toBe('Maya Chen');
    expect(screen.getByTestId('quote-event').textContent).toContain('+1 718 555 0142');
  });
});
