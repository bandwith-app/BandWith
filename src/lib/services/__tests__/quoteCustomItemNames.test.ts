/**
 * 12-20 #122, #123: a line of "Sets & extras" keeps its name and its
 * description apart, through save and reopen.
 *
 * #122: a custom request renamed in the editor ("Fireworks cue track" →
 * "Confetti cannon") read "Quote updated", but the saved quote, its detail
 * and the client page kept the old name: the old name was still in
 * `description`, and the save stored `description || name`.
 * #123: a price-list service ("Ceremony Live Music", with its description)
 * came back from the database named after its description: only
 * `description` was stored, and it was read back as the name.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() }, getSafeUser: vi.fn() }));

import { appQuoteToDbRecord, dbQuoteToAppQuote, quoteUpdateRecord, type Quote as DbQuote } from '../quotes';
import { clientQuoteItems } from '../quoteLinks';
import type { Quote } from '@/app/data/quotes';

const BAND = '11111111-1111-4111-8111-111111111111';

const stored = (custom_items: DbQuote['custom_items'], extra: Partial<DbQuote> = {}): DbQuote => ({
  id: '22222222-2222-4222-8222-222222222222',
  band_id: BAND,
  quote_number: 'BW-2026-0031',
  status: 'draft',
  client_name: 'Emma Parker',
  event_name: 'Year-End Gala',
  currency: 'USD',
  base_fee: 3000,
  custom_items,
  created_at: '2026-12-01T15:00:00Z',
  updated_at: '2026-12-01T15:00:00Z',
  ...extra,
});

/** What a save writes, read back as the next screen gets it. */
const reopen = (q: Partial<Quote>) => dbQuoteToAppQuote(stored(appQuoteToDbRecord(q, BAND).custom_items));

describe('#123: a price-list service keeps its name, with its description under it', () => {
  const service = {
    id: 'srv-ceremony',
    name: 'Ceremony Live Music',
    description: 'Entrance, ceremony highlights & exit (30-45 mins)',
    price: 900,
    amount: 900,
    quantity: 1,
  };

  it('saved and reopened, the line is still named after the service', () => {
    const [line] = reopen({ customItems: [service], currency: 'USD' }).customItems;
    expect(line.name).toBe('Ceremony Live Music');
    expect(line.description).toBe('Entrance, ceremony highlights & exit (30-45 mins)');
  });

  it('the client page shows the name as the line and the description under it', () => {
    const reopened = reopen({ customItems: [service], currency: 'USD' });
    const line = clientQuoteItems(reopened, 'en').find((it) => it.amount === 900);
    expect(line?.label).toBe('CEREMONY LIVE MUSIC');
    expect(line?.detail).toBe('Entrance, ceremony highlights & exit (30-45 mins)');
  });

  it('an app before this one still reads the line by `description`', () => {
    const [row] = appQuoteToDbRecord({ customItems: [{ id: 'x', name: 'Confetti cannon', amount: 300, quantity: 1 }] }, BAND).custom_items!;
    expect(row).toMatchObject({ name: 'Confetti cannon', description: 'Confetti cannon' });
  });
});

describe('#122: a renamed extra reaches the saved quote, its detail and the client page', () => {
  it('a line saved before (description only) renamed in the editor saves the new name', () => {
    // As every quote saved before this fix: the name was stored in `description`.
    const opened = dbQuoteToAppQuote(stored([{ id: 'ci-1', description: 'Fireworks cue track', amount: 300, quantity: 1 }]));
    // The editor's name field changes `name` only.
    const edited = { ...opened, customItems: opened.customItems.map((it) => ({ ...it, name: 'Confetti cannon' })) };
    const update = quoteUpdateRecord(edited, BAND, opened);
    expect(update.custom_items?.[0]).toMatchObject({ name: 'Confetti cannon' });
    expect(update.custom_items?.[0].description).not.toBe('Fireworks cue track');

    const saved = dbQuoteToAppQuote(stored(update.custom_items));
    expect(saved.customItems[0].name).toBe('Confetti cannon');
    const line = clientQuoteItems(saved, 'en').find((it) => it.amount === 300);
    expect(line?.label).toBe('CONFETTI CANNON');
  });

  it('a price-list service renamed keeps its description', () => {
    const opened = reopen({ customItems: [{ id: 's', name: 'Aperitif set', description: '45 min, acoustic', price: 300, amount: 300, quantity: 1 }] });
    const edited = { ...opened, customItems: opened.customItems.map((it) => ({ ...it, name: 'Cocktail hour set' })) };
    const [line] = reopen(edited).customItems;
    expect(line).toMatchObject({ name: 'Cocktail hour set', description: '45 min, acoustic' });
  });
});

describe('review M2: a line saved before #123 gets its service’s name back', () => {
  const services = [
    { id: 'srv-ceremony', name: 'Ceremony Live Music', description: 'Entrance, ceremony highlights & exit (30-45 mins)' },
    { id: 'srv-dj', name: 'DJ Set', description: undefined },
  ];
  // As every quote saved before: only `description`, and it was the service's description.
  const old = (id: string, description: string) => stored([{ id, description, amount: 900, quantity: 1 }]);

  it('no name, the id of a service and its description: the service’s name, the description under it', () => {
    const [line] = dbQuoteToAppQuote(old('srv-ceremony', 'Entrance, ceremony highlights & exit (30-45 mins)'), services).customItems;
    expect(line.name).toBe('Ceremony Live Music');
    expect(line.description).toBe('Entrance, ceremony highlights & exit (30-45 mins)');
  });

  it('a different text (the line was changed in the quote), another id, or no list: read as before', () => {
    const asBefore = (q: DbQuote, list?: typeof services) => dbQuoteToAppQuote(q, list).customItems[0];
    expect(asBefore(old('srv-ceremony', 'Custom text'), services).name).toBe('Custom text');
    expect(asBefore(old('other', 'Entrance, ceremony highlights & exit (30-45 mins)'), services).name).toBe(
      'Entrance, ceremony highlights & exit (30-45 mins)',
    );
    expect(asBefore(old('srv-ceremony', 'Entrance, ceremony highlights & exit (30-45 mins)')).name).toBe(
      'Entrance, ceremony highlights & exit (30-45 mins)',
    );
  });

  it('a row with a name of its own is never renamed', () => {
    const q = stored([{ id: 'srv-ceremony', name: 'Garden ceremony', description: 'Entrance, ceremony highlights & exit (30-45 mins)', amount: 900, quantity: 1 }]);
    expect(dbQuoteToAppQuote(q, services).customItems[0].name).toBe('Garden ceremony');
  });
});
