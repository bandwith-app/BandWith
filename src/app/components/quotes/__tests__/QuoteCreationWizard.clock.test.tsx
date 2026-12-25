import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

// Part U · U1.8, one clock per language: the summary of a saved
// quote's date and venue reads "7 PM–11:30 PM" in English.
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
  eventTimeEnd: '23:30',
  venueName: 'The Loft, Brooklyn',
  venueCity: 'Brooklyn',
};

describe('quote: the summary on the language clock', () => {
  it('English: 12-hour start and end', async () => {
    render(<QuoteCreationWizard initialData={{ ...quote, id: 'q1', quoteNumber: 'Q-2026-0012', status: 'DRAFT' } as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('Editing', undefined, { timeout: 10_000 });
    expect(document.body.textContent).toContain('7 PM–11:30 PM');
    expect(document.body.textContent).not.toMatch(/\b19:00\b|\b23:30\b/);
  }, 20_000);
});
