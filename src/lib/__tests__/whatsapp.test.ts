/**
 * Review of 2.0, point 5: "(201) 555-0123" on wa.me is a number of Egypt. The country's code goes in
 * front when the country is sure; else WhatsApp opens with no number and the person picks who.
 */
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ country: {} as Record<string, string> }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('@/lib/services/pricing', () => ({ cachedBandCountry: (id: string | null) => (id ? h.country[id] ?? null : null) }));

import { regionHere, whatsappNumber, whatsappUrl } from '../whatsapp';

describe('the number WhatsApp opens', () => {
  it.each([
    ['US', '(201) 555-0123', '12015550123'],
    ['US', '201.555.0123 ext. 12', '12015550123'],
    ['US', '1 201 555 0123', '12015550123'],
    ['US', '555-0123', null],
    ['CA', '416 555 0123', '14165550123'],
    // Italy keeps its leading 0.
    ['IT', '333 123 4567', '393331234567'],
    ['IT', '06 1234 5678', '390612345678'],
    ['IT', '39 333 123 4567', '393331234567'],
    ['IT', '391 234 5678', '393912345678'],
    ['ES', '612 34 56 78', '34612345678'],
    ['ES', '0612 34 56 78', null],
    ['FR', '06 12 34 56 78', '33612345678'],
    ['FR', '33 6 12 34 56 78', '33612345678'],
    ['FR', '612345678', null],
    ['DE', '0171 1234567', '491711234567'],
    ['DE', '030 123456', '4930123456'],
    ['DE', '1711234567', null],
    ['PT', '912 345 678', '351912345678'],
    ['GB', '07911 123456', '447911123456'],
    ['GB', '020 7946 0958', '442079460958'],
    ['BR', '(11) 91234-5678', '5511912345678'],
    ['BR', '011 91234-5678', '5511912345678'],
    ['BR', '91234-5678', null],
    // Typed with its country: kept, whatever the band's.
    ['US', '+39 333 123 4567', '393331234567'],
    ['US', '0039 06 1234 5678', '390612345678'],
    ['IT', '+1 (201) 555-0123', '12015550123'],
    ['US', '+44 (0)20 7946 0958', '442079460958'],
    ['US', '+39 (0)6 1234 5678', '390612345678'],
    // Not sure.
    [null, '(201) 555-0123', null],
    ['JP', '090 1234 5678', null],
    ['US', '', null],
    ['US', 'call the office', null],
  ])('%s, "%s" is %s', (country, typed, number) => {
    expect(whatsappNumber(typed, country)).toBe(number);
  });

  it('the phone’s region only where its clock agrees', () => {
    expect(regionHere('US', 'America/New_York')).toBe('US');
    expect(regionHere('BR', 'America/Sao_Paulo')).toBe('BR');
    expect(regionHere('IT', 'Europe/Rome')).toBe('IT');
    expect(regionHere('US', 'Europe/Rome')).toBeNull();
    expect(regionHere(null, 'America/New_York')).toBeNull();
    expect(regionHere('US', null)).toBeNull();
  });

  it('the band’s country comes first; not sure, the message goes with no number', () => {
    h.country = { nyc: 'US' };
    expect(whatsappUrl('(201) 555-0123', 'Hi & bye', 'nyc')).toBe('https://wa.me/12015550123?text=Hi%20%26%20bye');
    expect(whatsappUrl('555-0123', 'Hi', 'nyc')).toBe('https://wa.me/?text=Hi');
  });
});
