import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

// Case 145 (its wizard half): the client picks an option and accepts while the
// admin has the quote open to edit. The wizard says so and offers to reload it.
// Made-up New York client.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = { ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));

// The client's page: no answer when the quote is opened, then Maya picks Premium and accepts.
const server = vi.hoisted(() => ({ answered: false }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: vi.fn(async () => ({
    data: {
      link: { quote_id: 'q1', token: 't', lang: 'en', status: server.answered ? 'accepted' : 'viewed', version: 1, responded_at: server.answered ? '2026-12-21T15:00:00Z' : null, accepted_name: server.answered ? 'Maya Chen' : null },
      activity: server.answered ? [{ id: 'a1', kind: 'accepted', body: null, channel: null, version: 1, created_at: '2026-12-21T15:00:00Z' }] : [],
    },
    error: null,
  })),
}));
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  getQuote: vi.fn(async () => ({
    data: {
      id: 'q1', band_id: 'b1', quote_number: 'Q-2026-0042', status: 'accepted', client_name: 'Maya Chen', client_email: 'maya@example.com',
      event_name: 'Chen wedding', event_type: 'wedding', event_date: '2027-06-12', currency: 'USD', total: 6200, subtotal: 6200,
      vat_rate: 0, vat_exempt: true, base_fee: 6200,
      options: [
        { id: 'opt-a', name: 'Classic', label: 'Classic', grossFee: 4700 },
        { id: 'opt-b', name: 'Premium', label: 'Premium', grossFee: 6200 },
      ],
      presentation: { acceptedOptionId: 'opt-b', includeProposalSummary: true },
      musicians: [],
    },
    error: null,
  })),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { CLIENT_ANSWER_CHECK_MS } from '../useClientAnswerWatch';

afterEach(() => {
  cleanup();
  server.answered = false;
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

const open = async () => {
  const interval = vi.spyOn(window, 'setInterval');
  render(
    <QuoteCreationWizard
      initialData={{ id: 'q1', quoteNumber: 'Q-2026-0042', status: 'VIEWED', clientName: 'Maya Chen', eventName: 'Chen wedding', eventType: 'wedding', eventDate: '2027-06-12', currency: 'USD', total: 4700, baseFee: 4700 } as never}
      onClose={vi.fn()}
      onCreate={vi.fn()}
    />,
  );
  await screen.findByText('Editing');
  await settle();
  return interval;
};
const clientAnswers = async () => {
  server.answered = true;
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
  return screen.findByTestId('quote-client-answered');
};

describe('145: the client answers while the quote is open', () => {
  it('checks every 30 s and on focus; says what the client chose and the new total', async () => {
    const interval = await open();
    expect(CLIENT_ANSWER_CHECK_MS).toBe(30_000);
    expect(interval.mock.calls.some(([, ms]) => ms === 30_000)).toBe(true);
    expect(screen.queryByTestId('quote-client-answered')).toBeNull();
    const banner = await clientAnswers();
    expect(banner.textContent).toContain('Maya Chen chose Premium while you were editing. The total is now $6,200.');
  });

  it('Reload the quote opens it as saved now; Keep editing leaves the edit as it is', async () => {
    await open();
    await clientAnswers();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByTestId('quote-client-answered')).toBeNull();
    cleanup();

    server.answered = false;
    await open();
    await clientAnswers();
    fireEvent.click(screen.getByRole('button', { name: 'Reload the quote' }));
    await screen.findByText('Editing');
    expect(await screen.findByTestId('quote-accepted-client-note')).toBeTruthy();
    expect(screen.queryByTestId('quote-client-answered')).toBeNull();
  });
});
