import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react';

// The tablet composer's Live PDF shows the tax line the client will get
// (quoteTax.ts): "Sales tax (exempt)" only when marked exempt, never "VAT 0%";
// a band with no tax at all gets no tax line. Made-up client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const pricing = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, pending: false }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    getBandPricing: vi.fn(() =>
      pricing.pending ? new Promise(() => {}) : Promise.resolve({ ...(real.DEFAULT_BAND_PRICING as object), ...pricing.settings })),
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

/** Every folded row of the page opened (the lineup and "More tools"), as a person who looks at them all. */
const unfold = () => {
  for (const id of ['quote-lineup', 'quote-price', 'quote-tax', 'quote-deposit', 'quote-travel-sound', 'quote-event', 'quote-terms']) {
    const head = document.querySelector<HTMLElement>(`[data-testid="${id}"] > h3 > button[aria-expanded="false"]`);
    if (head) fireEvent.click(head);
  }
};

afterEach(() => {
  cleanup();
  pricing.pending = false;
  localStorage.clear();
});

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
  unfold();
  // Let the band pricing load settle (the rate comes from it).
  await new Promise((r) => setTimeout(r, 50));
  const pdf = total.closest('[class*="rounded"]')?.parentElement ?? document.body;
  return within(pdf as HTMLElement).queryAllByText(/./).map((n) => n.textContent).join(' | ') + ' || ' + (document.body.textContent || '');
}

describe('quote composer Live PDF: the tax line', () => {
  it('a New York band at 0%, not marked exempt: no tax line, and no VAT 0%', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    const text = await livePdfText();
    expect(text).not.toContain('Sales tax (exempt)');
    expect(text).not.toMatch(/VAT 0%/);
  }, 20_000);

  it('a band with no tax and no exemption gets no tax line', async () => {
    pricing.settings = { country: 'CA', currency: 'CAD', default_vat_rate: 0 };
    const text = await livePdfText();
    expect(text).not.toMatch(/VAT 0%/);
  }, 20_000);
});

/** The composer with its billing sheet open (the fields a band edits). */
async function openBilling() {
  await livePdfText();
  unfold();
}

describe('quote composer fields: the tax word (follow-up 12-14)', () => {
  it('a New York band edits a Sales tax rate and a Sales tax exemption, never VAT', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    await openBilling();
    expect(screen.getAllByText('Sales tax').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sales tax exempt').length).toBeGreaterThan(0);
    expect(screen.getByText('Quote at 0% sales tax')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/VAT/);
    expect(screen.queryAllByLabelText(/VAT/)).toEqual([]);
  }, 20_000);

  it('a band with no country, invoicing in dollars: Sales tax too (the same rule as the PDF)', async () => {
    pricing.settings = { country: null, currency: 'USD', default_vat_rate: 0 };
    await openBilling();
    expect(screen.getAllByText('Sales tax exempt').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/VAT/);
  }, 20_000);

  it('a band in Italy keeps VAT', async () => {
    pricing.settings = { country: 'IT', currency: 'EUR', default_vat_rate: 22 };
    await openBilling();
    expect(screen.getAllByText('VAT rate').length).toBeGreaterThan(0);
    expect(screen.getAllByText('VAT exempt').length).toBeGreaterThan(0);
  }, 20_000);

  it('while the pricing loads, a New York band still reads Sales tax (the country it had last time), never VAT 21%', async () => {
    pricing.pending = true;
    localStorage.setItem('bandwith_pricing_settings_b1', JSON.stringify({ country: 'US', currency: 'USD' }));
    await openBilling();
    expect(screen.getAllByText('Sales tax exempt').length + screen.getAllByText('Sales tax').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/VAT/);
  }, 20_000);
});

// Codex r10 #9: the composer shows the rates its arithmetic uses (quoteMath rounds tax to 3 decimals and a
// percentage discount to 2): 8.3125% reads 8.313%, 12.345% reads 12.35%, as the saved quote and the PDF.
describe('quote composer: the rates shown are the rates used', () => {
  it('a band rate of 8.3125% and a 12.345% discount show as 8.313% and 12.35%', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 8.3125 };
    render(
      <QuoteCreationWizard
        initialData={{ ...quote, discountType: 'percentage', discountValue: 12.345 } as never}
        onClose={vi.fn()}
        onCreate={vi.fn()}
        holdsDate={false}
      />,
    );
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    unfold();
    await new Promise((r) => setTimeout(r, 50));
    const text = document.body.textContent || '';
    expect(text).not.toMatch(/8\.3125/);
    expect(text).toMatch(/8\.313/);
    expect(text).not.toMatch(/12\.345/);
    expect(text).toMatch(/12\.35%/);
  }, 20_000);
});

// Hub, 12-23: the first digit turned the box into "4 mi one way", and the rest of the number was lost.
describe('quote travel pill: a distance typed by hand', () => {
  it('the same box stays while typing; left, the pill says the whole number', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    unfold();
    const box = (await screen.findAllByLabelText('One-way travel distance in miles')).find((n) => n.tagName === 'INPUT') as HTMLInputElement;
    box.focus();
    fireEvent.change(box, { target: { value: '4' } });
    expect(box.isConnected).toBe(true);
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: '45' } });
    expect(box.value).toBe('45');
    fireEvent.blur(box);
    expect(screen.getByTestId('quote-travel-pill').textContent).toContain('45 mi one way');
  }, 20_000);

  it('decimals: the box shows what is typed, not the whole miles in the middle of it', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    unfold();
    const box = (await screen.findAllByLabelText('One-way travel distance in miles')).find((n) => n.tagName === 'INPUT') as HTMLInputElement;
    box.focus();
    // Each key goes after what the box shows, as on a phone.
    for (const key of ['1', '2', '.2', '5']) fireEvent.change(box, { target: { value: box.value + key } });
    expect(box.value).toBe('12.25');
    fireEvent.blur(box);
    expect(screen.getByTestId('quote-travel-pill').textContent).toContain('12 mi one way');
  }, 20_000);
});

// Dec 26: "TRAVEL [mi]" was a bare box inside the Place row.
describe('Travel is a row of the card, as the others', () => {
  const open = async (extra: object) => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    render(<QuoteCreationWizard initialData={{ ...quote, ...extra } as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
  };

  it('no distance yet: its own row after Place, with its label and what to type', async () => {
    await open({});
    const row = screen.getByTestId('quote-row-travel');
    expect(screen.getByTestId('quote-row-place').contains(row)).toBe(false);
    expect(within(row).getByText('Travel')).toBeTruthy();
    const box = within(row).getByRole('spinbutton') as HTMLInputElement;
    expect(box.placeholder).toBe('Miles one way');
    expect(box.className).not.toMatch(/bg-field|rounded-full/);
    expect(box.className).toMatch(/text-\[19px\]/);
  }, 20_000);

  it('a distance: the value in the row\'s big type, and how it is charged', async () => {
    await open({});
    const row = screen.getByTestId('quote-row-travel');
    const box = within(row).getByRole('spinbutton');
    fireEvent.change(box, { target: { value: '9' } });
    fireEvent.blur(box);
    const value = screen.getByTestId('quote-travel-pill');
    expect(value.textContent).toBe('9 mi one way · included');
    expect(value.innerHTML).toMatch(/text-\[19px\]/);
  }, 20_000);

  it('no place, no row', async () => {
    await open({ venueName: '', venueCity: '' });
    expect(screen.queryByTestId('quote-row-travel')).toBeNull();
  }, 20_000);
});

describe('tablet and computer: what is missing is said beside the button that waits for it', () => {
  it('no date: Preview & send says what it waits for, and sends nothing', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    render(<QuoteCreationWizard initialData={{ ...quote, eventDate: undefined } as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    unfold();
    expect(screen.getByTestId('quote-date-needed').textContent).toBe('Pick the date to send it. You can save it as a draft without one.');
    // As on the phone: pressed with no date, it says so and sends nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Preview & send' }));
    expect(screen.getByTestId('quote-date-needed').getAttribute('role')).toBe('alert');
    expect(screen.queryByTestId('send-preview')).toBeNull();
  }, 20_000);
});
