import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

// Urgent 12-20. #293: a notification opened quote B over the open editor of
// quote A, and its "Edit quote" handed the editor B: the form kept A's fields
// under B's number and id, and Save wrote them onto B. The editor now keeps
// the quote it was opened on. #295: a quote saved before the editor kept a
// production type ("sound included" with a $900 sound fee in its total) lost
// the fee on any save. #125: a save moved "valid until" to today + validity.
// Made-up clients (New York area).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';

afterEach(cleanup);

const gala = {
  id: 'q-gala',
  quoteNumber: 'Q-2026-0013',
  status: 'NEGOTIATING' as const,
  clientName: 'Northwind Conferences',
  clientEmail: 'ops@northwind.example',
  eventName: 'Year-end gala',
  eventType: 'corporate' as const,
  eventDate: '2027-01-07',
  eventTimeStart: '19:00',
  venueName: 'Liberty Hall',
  venueCity: 'Jersey City',
  currency: 'USD',
  vatRate: 0,
  vatExempt: true,
  baseFee: 3800,
  // Saved before the editor kept a production type: included, with a fee.
  soundIncluded: true,
  soundFee: 900,
  travelIncluded: true,
  travelFee: 0,
  validUntil: '2026-12-01',
  updatedAt: '2026-12-10T15:00:00.000Z',
};
const birthday = {
  ...gala,
  id: 'q-birthday',
  quoteNumber: 'Q-2026-0012',
  status: 'DRAFT' as const,
  clientName: 'Rachel Kim',
  clientEmail: 'rachel.kim@example.com',
  eventName: '40th birthday party',
  eventType: 'private' as const,
  baseFee: 1600,
  soundFee: 300,
};

const saveNow = async (onCreate: ReturnType<typeof vi.fn>) => {
  const buttons = screen.getAllByRole('button', { name: /^save$/i });
  fireEvent.click(buttons[buttons.length - 1]);
  await waitFor(() => expect(onCreate).toHaveBeenCalled());
  return onCreate.mock.calls[onCreate.mock.calls.length - 1][0] as Record<string, unknown>;
};

describe('the editor keeps the quote it was opened on (#293)', () => {
  it('handed another quote while open, Save never writes the open fields under the other id', async () => {
    const onCreate = vi.fn();
    const { rerender } = render(<QuoteCreationWizard initialData={gala as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await screen.findByDisplayValue('Year-end gala'), { target: { value: 'My edited title' } });

    rerender(<QuoteCreationWizard initialData={birthday as never} onClose={vi.fn()} onCreate={onCreate} />);
    // Still the gala, with its own number.
    expect(screen.getByText('Q-2026-0013')).toBeTruthy();
    expect(screen.queryByText('Q-2026-0012')).toBeNull();
    const saved = await saveNow(onCreate);
    expect(saved.id).toBe('q-gala');
    expect(saved.quoteNumber).toBe('Q-2026-0013');
    expect(saved.clientName).toBe('Northwind Conferences');
    expect(saved.eventName).toBe('My edited title');
  });
});

describe('a save that changes no price keeps the prices and the date (#295, #125)', () => {
  it('an older quote’s separate sound fee stays billed after a rename', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={gala as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await screen.findByDisplayValue('Year-end gala'), { target: { value: 'Year-end gala 2027' } });
    const saved = await saveNow(onCreate);
    expect(saved.soundFee).toBe(900);
    expect(saved.baseFee).toBe(3800);
    expect(saved.subtotal).toBe(4700);
    expect(saved.total).toBe(4700);
  });

  it('"valid until" stays the saved date, also when it has passed', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={gala as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await screen.findByDisplayValue('Year-end gala'), { target: { value: 'Year-end gala!' } });
    const saved = await saveNow(onCreate);
    expect(saved.validUntil).toBe('2026-12-01');
  });
});
