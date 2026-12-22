/**
 * Review 12-20 (2) M1: a line saved before #122/#123 (only its description, the service's) is
 * named ONCE in the data layer, where quote rows are read for the app: every screen and every
 * save then gets the named line (the linked-quote editor saved the description as the name).
 * Cached per band; a price list that cannot be read never fails the quote read.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: [] as any[],
  getBandPricing: vi.fn(),
}));
vi.mock('@/lib/supabase', () => {
  const make = () => {
    let one = false;
    const chain: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') return (res: (v: unknown) => void) => res({ data: one ? h.rows[0] ?? null : h.rows, error: null });
        if (prop === 'single' || prop === 'maybeSingle') return () => { one = true; return chain; };
        return () => chain;
      },
    });
    return chain;
  };
  return { supabase: { from: () => make(), rpc: vi.fn() }, getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: h.getBandPricing,
  // Markers as getBandPricing sets them on its answers (a test answer carries them as fields).
  isFallbackPricing: (p: any) => !!p?.__fallback,
  isCachedPricing: (p: any) => !!p?.__cached,
  isNeverSavedPricing: (p: any) => !!p?.__neverSaved,
}));

import {
  acceptQuote, appQuoteToDbRecord, clearQuoteLineNamesCache, dbQuoteToAppQuote, declineQuote, getQuote, getQuotes, nameOldCustomLines, sendQuote, updateQuote,
} from '../quotes';
import { saveBandPricing } from '../pricing';

const BAND = '11111111-1111-4111-8111-111111111111';
const DESC = 'Entrance, ceremony highlights & exit (30-45 mins)';
const SERVICES = [{ id: 'srv-ceremony', name: 'Ceremony Live Music', description: DESC }];
const old = (extra: Record<string, unknown> = {}) => ({
  id: '22222222-2222-4222-8222-222222222222', band_id: BAND, quote_number: 'Q-1', status: 'draft', client_name: 'Emma',
  custom_items: [{ id: 'srv-ceremony', description: DESC, amount: 900, quantity: 1 }], ...extra,
});

beforeEach(() => {
  clearQuoteLineNamesCache();
  h.getBandPricing.mockReset();
  h.getBandPricing.mockResolvedValue({ custom_services: SERVICES });
  h.rows = [old()];
});

describe('M1: old lines are named where quotes are read', () => {
  it('getQuotes, getQuote and updateQuote return the line with the service’s name', async () => {
    const list = await getQuotes(BAND);
    expect(list.data![0].custom_items![0]).toMatchObject({ name: 'Ceremony Live Music', description: DESC });
    expect((await getQuote(h.rows[0].id)).data!.custom_items![0]).toMatchObject({ name: 'Ceremony Live Music' });
    expect((await updateQuote(h.rows[0].id, {})).data!.custom_items![0]).toMatchObject({ name: 'Ceremony Live Music' });
  });

  it('every consumer gets the named line without its own price list', async () => {
    const [row] = (await getQuotes(BAND)).data!;
    expect(dbQuoteToAppQuote(row).customItems[0].name).toBe('Ceremony Live Music');
  });

  it('the linked-quote editor saves the service’s name, not its description', async () => {
    const [row] = await nameOldCustomLines([old() as any]);
    const opened = dbQuoteToAppQuote(row as any);
    const saved = appQuoteToDbRecord(opened, BAND).custom_items![0];
    expect(saved).toMatchObject({ name: 'Ceremony Live Music', description: DESC });
    // And the list after the save keeps it.
    expect(dbQuoteToAppQuote({ ...old(), custom_items: [saved] } as any).customItems[0].name).toBe('Ceremony Live Music');
  });

  it('the price list is read once per band, and only for rows with an old line', async () => {
    await getQuotes(BAND);
    await getQuotes(BAND);
    await getQuote(h.rows[0].id);
    expect(h.getBandPricing).toHaveBeenCalledTimes(1);
    clearQuoteLineNamesCache();
    h.getBandPricing.mockClear();
    h.rows = [old({ custom_items: [{ id: 'x', name: 'Confetti cannon', description: 'Confetti cannon', amount: 1, quantity: 1 }] })];
    await getQuotes(BAND);
    expect(h.getBandPricing).not.toHaveBeenCalled();
  });

  it('a price list that fails to load leaves the lines as they are, and the read still works', async () => {
    h.getBandPricing.mockRejectedValue(new Error('offline'));
    const r = await getQuotes(BAND);
    expect(r.error).toBeNull();
    expect(dbQuoteToAppQuote(r.data![0]).customItems[0].name).toBe(DESC);
    // A failure is not kept: the next read asks again.
    h.getBandPricing.mockResolvedValue({ custom_services: SERVICES });
    expect((await getQuotes(BAND)).data![0].custom_items![0]).toMatchObject({ name: 'Ceremony Live Music' });
  });

  it('the optional services argument still works', () => {
    expect(dbQuoteToAppQuote(old() as any, SERVICES).customItems[0].name).toBe('Ceremony Live Music');
  });
});

describe('review 3 M1: only an answer read from the database names lines and is kept', () => {
  it.each(['__fallback', '__cached', '__neverSaved'])('an answer marked %s leaves lines as they are and is not cached', async (marker) => {
    h.getBandPricing.mockResolvedValue({ custom_services: SERVICES, [marker]: true });
    const r = await getQuotes(BAND);
    expect(dbQuoteToAppQuote(r.data![0]).customItems[0].name).toBe(DESC);
    // Not kept: the next read asks again, and a real answer names the lines.
    h.getBandPricing.mockResolvedValue({ custom_services: SERVICES });
    expect((await getQuotes(BAND)).data![0].custom_items![0]).toMatchObject({ name: 'Ceremony Live Music' });
    expect(h.getBandPricing).toHaveBeenCalledTimes(2);
  });
});

describe('review 3 M2: the status actions return named rows', () => {
  it('Send, Accept and Decline keep the names', async () => {
    for (const act of [() => sendQuote(h.rows[0].id), () => acceptQuote(h.rows[0].id), () => declineQuote(h.rows[0].id, 'no')]) {
      const r = await act();
      expect(r.error).toBeNull();
      expect(r.data!.custom_items![0]).toMatchObject({ name: 'Ceremony Live Music', description: DESC });
    }
  });
});

describe('review 3 L4: a saved price list is read again', () => {
  const RENAMED = [{ id: 'srv-ceremony', name: 'Ceremony Set', description: DESC }];
  // (saveBandPricingChanges ends in saveBandPricing, so it clears the same way.)
  it('saveBandPricing clears the band’s cached names', async () => {
    const save = () => saveBandPricing({ band_id: BAND } as any);
    expect((await getQuotes(BAND)).data![0].custom_items![0]).toMatchObject({ name: 'Ceremony Live Music' });
    h.getBandPricing.mockResolvedValue({ custom_services: RENAMED });
    // Still the cached answer until the price list is saved.
    expect((await getQuotes(BAND)).data![0].custom_items![0]).toMatchObject({ name: 'Ceremony Live Music' });
    await save();
    expect((await getQuotes(BAND)).data![0].custom_items![0]).toMatchObject({ name: 'Ceremony Set' });
  });
});
