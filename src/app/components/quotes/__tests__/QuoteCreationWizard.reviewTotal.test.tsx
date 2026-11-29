import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Part U · U1.8: the Review step shows the quote total once (the breakdown
// ends on it; the black "Total estimate" bar steps aside there).
// Made-up client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const pricing = vi.hoisted(() => ({ load: null as null | (() => Promise<unknown>) }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, getBandPricing: vi.fn(async () => (pricing.load ? pricing.load() : real.DEFAULT_BAND_PRICING)) };
});
// The time wheel: its value settles from scrolling, with no input event.
const picker = vi.hoisted(() => ({ props: [] as Array<{ value: string; onChange: (v: string) => void }> }));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: (p: { value: string; onChange: (v: string) => void }) => {
    picker.props.push(p);
    return null;
  },
}));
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
  venueName: 'The Loft, Brooklyn',
  venueCity: 'Brooklyn',
};

describe('quote Review: the total once', () => {
  it('earlier steps keep the Total estimate bar; Review drops it for the breakdown total', async () => {
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('Total estimate', undefined, { timeout: 10_000 });
    for (let i = 0; i < 2; i++) {
      const next = screen.getAllByRole('button').find((b) => /^(Next|Continue)/i.test(b.textContent?.trim() || ''));
      expect(next, 'a Next button').toBeTruthy();
      fireEvent.click(next!);
    }
    await screen.findByText('Breakdown');
    await waitFor(() => expect(screen.queryByText('Total estimate')).toBeNull());
    expect(screen.getAllByText(/^Total/).length).toBe(1);
  }, 20_000);
});
