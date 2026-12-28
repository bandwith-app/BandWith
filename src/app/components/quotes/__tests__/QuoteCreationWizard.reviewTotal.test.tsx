import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Part U · U1.8: the Review step shows the quote total once (the breakdown
// ends on it; the "Total estimate" bar steps aside there).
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

describe('quote: the total is always in sight', () => {
  it('the bar stays under the page; how it is made is in Price and discount, with the same total', async () => {
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('Total estimate', undefined, { timeout: 10_000 });
    expect(screen.queryByTestId('quote-breakdown')).toBeNull();
    // On the page's own ground: black is for music.
    const foot = screen.getByTestId('quote-estimate');
    expect(foot.closest('.dark, .bg-sheet, .bg-surface-inverse')).toBeNull();
    expect(foot.querySelectorAll('circle[fill="var(--dot-off)"]')).toHaveLength(0);
    fireEvent.click(within(screen.getByTestId('quote-price')).getAllByRole('button')[0]);
    const total = (await screen.findByTestId('quote-breakdown')).lastElementChild!.lastElementChild!.textContent!;
    expect(total).toMatch(/^[$€][\d,.]+$/);
    await waitFor(() => expect(screen.getByLabelText(`Total estimate ${total.replace(/\.00$/, '')}`)).toBeTruthy());
  }, 20_000);

  it('F2: with cents, the rows and the total are read with cents, and add up', async () => {
    render(<QuoteCreationWizard initialData={{ ...quote, baseFee: 2450.55, discountType: 'percentage', discountValue: 10, vatExempt: true } as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    fireEvent.click(within(await screen.findByTestId('quote-price', undefined, { timeout: 10_000 })).getAllByRole('button')[0]);
    const amounts = [...(await screen.findByTestId('quote-breakdown')).textContent!.matchAll(/(−?)[$€]([\d,]+(?:\.\d+)?)/g)].map((m) => ({ said: m[2], n: Number(m[2].replace(/,/g, '')) * (m[1] ? -1 : 1) }));
    expect(amounts.every((x) => /\.\d\d$/.test(x.said))).toBe(true);
    const total = amounts.pop()!.n;
    expect(total).toBeGreaterThan(0);
    expect(Math.round(amounts.reduce((s, x) => s + x.n, 0) * 100)).toBe(Math.round(total * 100));
  }, 20_000);
});
