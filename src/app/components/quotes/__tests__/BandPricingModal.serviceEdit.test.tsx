// 12-20 #137: Pricing › Sets & add-ons. A service's description was written once, in
// "Add extra", and could not be changed (tapping the service did nothing). Now tapping
// a service opens it whole: name, description, price, unit and category, and Save
// saves the prices.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ answers: [] as Record<string, unknown>[], unit: 'km' as 'km' | 'mi' }));
const saveBandPricingChanges = vi.hoisted(() => vi.fn());

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'band-1', name: 'Velvet Static' }, refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/services/bands', () => ({
  updateBand: vi.fn(async () => ({ data: null, error: null })),
  getBandBrandingDetails: vi.fn(async () => ({ data: { logo_url: null, home_base_address: null }, error: null })),
}));
vi.mock('@/lib/units', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/units')>()), useDistanceUnit: () => h.unit }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async (bandId: string) => ({ ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...(h.answers.shift() ?? {}) })),
    isFallbackPricing: () => false,
    isCachedPricing: () => false,
    isNeverSavedPricing: () => false,
    saveBandPricingChanges,
  };
});

import { BandPricingModal } from '../BandPricingModal';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';
import { setLocalePref } from '@/lib/i18n';

const COCKTAIL = { id: 'srv-cocktail', name: 'Cocktail set', description: '45 min, acoustic', category: 'performance', price: 300, unit: 'flat', is_active: true };
const PRICES = { currency: 'USD', country: 'US', custom_services: [COCKTAIL] };

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
afterEach(async () => {
  cleanup();
  saveBandPricingChanges.mockReset();
  h.unit = 'km';
  await setLocalePref('en');
});

const echo = (prices: Record<string, unknown>) =>
  saveBandPricingChanges.mockImplementation(async (bandId: string, changes: Record<string, unknown>) => ({
    ...DEFAULT_BAND_PRICING, ...prices, band_id: bandId, ...changes,
  }));
const openFirstService = async (prices: Record<string, unknown>, dialog = 'Edit service') => {
  h.answers.push(prices);
  render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="services" />);
  fireEvent.click(await screen.findByTestId('pricing-service-open'));
  return screen.findByRole('dialog', { name: dialog });
};

describe('Pricing › Sets & add-ons: a service opens whole (#137)', () => {
  it('tapping a service edits its description too, and Save saves it', async () => {
    saveBandPricingChanges.mockImplementation(async (bandId: string, changes: Record<string, unknown>) => ({
      ...DEFAULT_BAND_PRICING, ...PRICES, band_id: bandId, ...changes,
    }));
    h.answers.push(PRICES);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="services" />);
    const open = await screen.findByTestId('pricing-service-open');
    expect(open.textContent).toContain('Cocktail set');
    expect(open.textContent).toContain('45 min, acoustic');
    fireEvent.click(open);

    const sheet = await screen.findByRole('dialog', { name: 'Edit service' });
    const description = within(sheet).getByLabelText('Description') as HTMLInputElement;
    expect(description.value).toBe('45 min, acoustic');
    expect((within(sheet).getByLabelText('Service name') as HTMLInputElement).value).toBe('Cocktail set');
    fireEvent.change(description, { target: { value: '60 min, acoustic duo' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    const changes = saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof COCKTAIL[] };
    expect(changes.custom_services).toEqual([{ ...COCKTAIL, description: '60 min, acoustic duo' }]);
    await waitFor(() => expect(screen.getByTestId('pricing-service-open').textContent).toContain('60 min, acoustic duo'));
  });

  it('name, price, unit and category change in the same sheet', async () => {
    saveBandPricingChanges.mockImplementation(async (bandId: string, changes: Record<string, unknown>) => ({
      ...DEFAULT_BAND_PRICING, ...PRICES, band_id: bandId, ...changes,
    }));
    h.answers.push(PRICES);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="services" />);
    fireEvent.click(await screen.findByTestId('pricing-service-open'));
    const sheet = await screen.findByRole('dialog', { name: 'Edit service' });
    fireEvent.change(within(sheet).getByLabelText('Service name'), { target: { value: 'Cocktail hour set' } });
    fireEvent.change(within(sheet).getByLabelText('Price'), { target: { value: '350' } });
    fireEvent.change(within(sheet).getByLabelText('Unit'), { target: { value: 'per_hour' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    const changes = saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof COCKTAIL[] };
    expect(changes.custom_services[0]).toMatchObject({ name: 'Cocktail hour set', price: 350, unit: 'per_hour', description: '45 min, acoustic' });
  });
});

describe('review 12-20: what the sheet saves', () => {
  // M3: a built-in service shows in the app's language; a price-only edit must not freeze it.
  it('a price-only edit leaves a built-in service’s name and description as stored (M3)', async () => {
    await setLocalePref('it');
    const CEREMONY = {
      id: 'srv-ceremony', name: 'Ceremony Live Music', description: 'Entrance, ceremony highlights & exit (30-45 mins)',
      category: 'performance', price: 900, unit: 'flat', is_active: true,
    };
    const prices = { currency: 'USD', country: 'US', custom_services: [CEREMONY] };
    echo(prices);
    const sheet = await openFirstService(prices, 'Modifica servizio');
    // The sheet shows the Italian text...
    expect((within(sheet).getByLabelText('Nome servizio') as HTMLInputElement).value).toBe('Musica dal vivo per la cerimonia');
    fireEvent.change(within(sheet).getByLabelText('Prezzo'), { target: { value: '950' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    // ...the saved service keeps the original (English) built-in text.
    const saved = (saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof CEREMONY[] }).custom_services[0];
    expect(saved).toMatchObject({ name: 'Ceremony Live Music', description: CEREMONY.description, price: 950 });
  });

  it('a name the user did type is saved as typed (M3)', async () => {
    await setLocalePref('it');
    const CEREMONY = { id: 'srv-ceremony', name: 'Ceremony Live Music', category: 'performance', price: 900, unit: 'flat', is_active: true };
    const prices = { currency: 'USD', country: 'US', custom_services: [CEREMONY] };
    echo(prices);
    const sheet = await openFirstService(prices, 'Modifica servizio');
    fireEvent.change(within(sheet).getByLabelText('Nome servizio'), { target: { value: 'Garden ceremony' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect((saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof CEREMONY[] }).custom_services[0].name).toBe('Garden ceremony');
  });

  // M4: saving one service saved the whole screen, other typed-and-unsaved changes included.
  it('saving a service saves the services only; what else was typed stays unsaved, as typed (M4)', async () => {
    const prices = { currency: 'USD', country: 'US', pricing_mode: 'per_musician', base_musician_rate: 200, custom_services: [COCKTAIL] };
    echo(prices);
    h.answers.push(prices);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="rates" />);
    const fee = (await screen.findByLabelText(/^Default fee per musician/, { selector: 'input' })) as HTMLInputElement;
    fireEvent.change(fee, { target: { value: '260' } });
    fireEvent.click(screen.getByRole('button', { name: /^Sets & add-ons/ }));
    fireEvent.click(await screen.findByTestId('pricing-service-open'));
    const sheet = await screen.findByRole('dialog', { name: 'Edit service' });
    fireEvent.change(within(sheet).getByLabelText('Price'), { target: { value: '350' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(Object.keys(saveBandPricingChanges.mock.calls[0][1] as object)).toEqual(['custom_services']);
    // The fee typed on the other tab is still there, unsaved.
    fireEvent.click(screen.getByRole('button', { name: /^Lineup & rates/ }));
    expect(((await screen.findByLabelText(/^Default fee per musician/, { selector: 'input' })) as HTMLInputElement).value).toBe('260');
  });

  // L1: a price per mile is shown rounded; saving it back untouched moved the stored per-km rate.
  it('a per-km price that was not changed keeps its stored value (L1)', async () => {
    h.unit = 'mi';
    const TRAVEL = { id: 'srv-travel', name: 'Travel', category: 'logistics', price: 0.6, unit: 'per_km', is_active: true };
    const prices = { currency: 'USD', country: 'US', custom_services: [TRAVEL] };
    echo(prices);
    const sheet = await openFirstService(prices);
    expect((within(sheet).getByLabelText('Price') as HTMLInputElement).value).toBe('0.97');
    fireEvent.change(within(sheet).getByLabelText('Service name'), { target: { value: 'Travel to venue' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect((saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof TRAVEL[] }).custom_services[0]).toMatchObject({ name: 'Travel to venue', price: 0.6 });
  });
});
