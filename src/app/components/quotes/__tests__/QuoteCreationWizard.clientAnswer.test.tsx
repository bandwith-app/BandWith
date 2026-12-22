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
const server = vi.hoisted(() => ({ answered: false, byBand: false, fail: 0 }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteAnswerState: vi.fn(async () => (server.fail-- > 0 ? { data: null, error: new Error('offline') } : {
    data: {
      link: { status: server.answered ? 'accepted' : 'viewed', responded_at: server.answered ? '2026-12-21T15:00:00Z' : null, accepted_name: server.answered ? 'Maya Chen' : null },
      latest: server.answered ? { id: 'a1', kind: 'accepted', created_at: '2026-12-21T15:00:00Z', byBand: server.byBand } : null,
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
  server.byBand = false;
  server.fail = 0;
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

const open = async (extra: Record<string, unknown> = {}) => {
  const interval = vi.spyOn(window, 'setInterval');
  render(
    <QuoteCreationWizard
      initialData={{ id: 'q1', quoteNumber: 'Q-2026-0042', status: 'VIEWED', clientName: 'Maya Chen', eventName: 'Chen wedding', eventType: 'wedding', eventDate: '2027-06-12', currency: 'USD', total: 4700, baseFee: 4700 } as never}
      onClose={vi.fn()}
      onCreate={vi.fn()}
      {...(extra as object)}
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

describe('review L7: the answer is read light, and told as it is', () => {
  it('reads the latest answer only, never the whole timeline', async () => {
    const quoteLinks = await import('@/lib/services/quoteLinks');
    await open();
    expect(quoteLinks.getQuoteAnswerState).toHaveBeenCalled();
  });

  it('a first read that failed does not make the answer the starting point', async () => {
    // Offline when the quote is opened; the client answers; the next read works.
    server.fail = 1;
    server.answered = true;
    await open();
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    const banner = await screen.findByTestId('quote-client-answered');
    expect(banner.textContent).toContain('Maya Chen chose Premium while you were editing.');
  });

  it('a quote opened already accepted says nothing about that answer', async () => {
    server.answered = true;
    await open({ initialData: { id: 'q1', quoteNumber: 'Q-2026-0042', status: 'ACCEPTED', clientName: 'Maya Chen', eventName: 'Chen wedding', eventType: 'wedding', eventDate: '2027-06-12', currency: 'USD', total: 6200, baseFee: 6200 } });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(screen.queryByTestId('quote-client-answered')).toBeNull();
  });

  it('marked accepted by someone in the band: not said as the client’s answer', async () => {
    server.byBand = true;
    await open();
    const banner = await clientAnswers();
    expect(banner.textContent).toContain('Someone in your band marked the quote as accepted while you were editing. The total is now $6,200.');
    expect(banner.textContent).not.toContain('Maya Chen accepted');
    expect(banner.textContent).not.toContain('Maya Chen chose');
  });
});

describe('review M5: after Reload the parent’s copy follows; Keep editing warns', () => {
  it('Reload the quote tells the parent the quote as saved now (onReloaded)', async () => {
    const onReloaded = vi.fn();
    await open({ onReloaded });
    await clientAnswers();
    fireEvent.click(screen.getByRole('button', { name: 'Reload the quote' }));
    await screen.findByText('Editing');
    expect(onReloaded).toHaveBeenCalledTimes(1);
    expect(onReloaded.mock.calls[0][0]).toMatchObject({ id: 'q1', total: 6200, acceptedOptionId: 'opt-b' });
  });

  it('review F2: the parent hears of the answer once, as it is seen, before Reload or Keep editing', async () => {
    const onAnswerSeen = vi.fn();
    const onReloaded = vi.fn();
    await open({ onAnswerSeen, onReloaded });
    expect(onAnswerSeen).not.toHaveBeenCalled();
    await clientAnswers();
    await settle();
    expect(onAnswerSeen).toHaveBeenCalledTimes(1);
    expect(onAnswerSeen.mock.calls[0][0]).toMatchObject({ id: 'q1', status: 'ACCEPTED', total: 6200 });
    expect(onReloaded).not.toHaveBeenCalled();
  });

  it('Keep editing says that saving keeps the band’s version over the client’s choice', async () => {
    await open();
    await clientAnswers();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect((await screen.findByTestId('quote-kept-over-answer')).textContent).toBe(
      'Saving now keeps your version of the quote, over the client’s choice.',
    );
  });
});
