import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

// Owner, Dec 15 (item 9): under "Extra sets & add-ons", a "+ Custom request" for
// something the band's catalog doesn't have, typed into the quote being
// prepared: name, price, quantity. It is a custom item like the others, so it
// reaches the total, the PDF and the client's page. Made-up client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: Record<string, unknown> };
  // The band's own list (not the app's defaults): no catalog add-ons, US dollars.
  return { ...real, getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, id: 'p1', band_id: 'b1', country: 'US', currency: 'USD', custom_services: [] })) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
// The last step's Preview & send draws the client's PDF (canvas): a blank page stands in for it.
vi.mock('@/lib/services/quotePdf', () => ({ generateQuotePdf: () => Promise.resolve({ pageDataUrls: ['data:image/jpeg;base64,AA=='] }) }));
vi.mock('@/lib/usePlan', async (orig) => ({ ...(await orig<typeof import('@/lib/usePlan')>()), fetchBandPlan: () => Promise.resolve(null) }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';

afterEach(cleanup);

const quote = {
  clientName: 'Maya Chen',
  clientEmail: 'maya@example.com',
  eventName: 'Chen wedding',
  eventType: 'wedding' as const,
  eventDate: '2027-06-12',
  eventTimeStart: '19:00',
  venueName: 'The Loft',
  venueCity: 'Brooklyn',
};

// Preview & send › Other ways (saves without emailing).
const saveDraft = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Preview & send' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Other ways' }, { timeout: 10_000 }));
};
/** 2.0: the add-ons are in the lineup's row, which opens on a tap. */
const openLineup = async () => fireEvent.click(within(await screen.findByTestId('quote-lineup', undefined, { timeout: 10_000 })).getAllByRole('button')[0]);

describe('quote: + Custom request', () => {
  it('adds a named line with its price and quantity, saved as a custom item', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await openLineup();
    fireEvent.click(await screen.findByRole('button', { name: /Custom request/ }, { timeout: 10_000 }));

    const form = screen.getByRole('group', { name: 'New custom request' });
    const add = within(form).getByRole('button', { name: 'Add' });
    expect(add).toHaveProperty('disabled', true); // a name first
    fireEvent.change(within(form).getByLabelText('Request name'), { target: { value: 'Ceremony string duo' } });
    fireEvent.change(within(form).getByLabelText('Price'), { target: { value: '450' } });
    fireEvent.change(within(form).getByLabelText('Quantity'), { target: { value: '2' } });
    expect(within(form).getByText(/2 × \$450 = \$900/)).toBeTruthy();
    fireEvent.click(add);

    // Shown with the add-ons, the form closed.
    expect(screen.queryByRole('group', { name: 'New custom request' })).toBeNull();
    expect(screen.getByRole('button', { name: /Ceremony string duo\s*×2 · \$900/ })).toBeTruthy();

    await saveDraft();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const items = onCreate.mock.calls[0][0].customItems;
    expect(items).toEqual([expect.objectContaining({ name: 'Ceremony string duo', price: 450, amount: 450, quantity: 2 })]);
  }, 20_000);

  it('tapping the line edits it; Remove takes it off the quote', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await openLineup();
    fireEvent.click(await screen.findByRole('button', { name: /Custom request/ }, { timeout: 10_000 }));
    let form = screen.getByRole('group', { name: 'New custom request' });
    fireEvent.change(within(form).getByLabelText('Request name'), { target: { value: 'Extra hour' } });
    fireEvent.change(within(form).getByLabelText('Price'), { target: { value: '300' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add' }));

    fireEvent.click(screen.getByRole('button', { name: /Extra hour\s*· \$300/ }));
    form = screen.getByRole('group', { name: 'Edit custom request' });
    fireEvent.change(within(form).getByLabelText('Price'), { target: { value: '350' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('button', { name: /Extra hour\s*· \$350/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Extra hour\s*· \$350/ }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Edit custom request' })).getByRole('button', { name: 'Remove' }));
    expect(screen.queryByRole('button', { name: /Extra hour/ })).toBeNull();

    await saveDraft();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].customItems).toEqual([]);
  }, 20_000);
});
