import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';

// The tablet composer's Live PDF shows the tax line the client will get
// (quoteTax.ts): a New York band reads "Sales tax (exempt)", never "VAT 0%";
// a band with no tax at all gets no tax line. Made-up client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const pricing = vi.hoisted(() => ({ settings: {} as Record<string, unknown> }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({ ...(real.DEFAULT_BAND_PRICING as object), ...pricing.settings })),
  };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: true, landscape: true }),
}));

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

async function livePdfText() {
  render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
  const total = await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
  // Let the band pricing load settle (the rate comes from it).
  await new Promise((r) => setTimeout(r, 50));
  const pdf = total.closest('[class*="rounded"]')?.parentElement ?? document.body;
  return within(pdf as HTMLElement).queryAllByText(/./).map((n) => n.textContent).join(' | ') + ' || ' + (document.body.textContent || '');
}

describe('quote composer Live PDF: the tax line', () => {
  it('a New York band with no tax reads Sales tax (exempt), not VAT 0%', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    const text = await livePdfText();
    expect(text).toContain('Sales tax (exempt)');
    expect(text).not.toMatch(/VAT 0%/);
  }, 20_000);

  it('a band with no tax and no exemption gets no tax line', async () => {
    pricing.settings = { country: 'CA', currency: 'CAD', default_vat_rate: 0 };
    const text = await livePdfText();
    expect(text).not.toMatch(/VAT 0%/);
  }, 20_000);
});
