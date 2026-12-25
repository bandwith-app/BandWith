/** The Band page's search (2.0): every setting is found by its name, wherever it went. */
import { describe, expect, it, vi } from 'vitest';
import { searchHub, type HubPlace } from '../hubSearch';

const places: HubPlace[] = [
  { id: 'calendar', title: 'Calendar sync', inside: ['Google Calendar', 'Apple Calendar'], open: vi.fn() },
  { id: 'privacy', title: 'Privacy & account', inside: ['App lock', 'Delete account', 'Informativa pública'], open: vi.fn() },
  { id: 'prices', title: 'Prices & quotes', inside: ['Bank account'], open: vi.fn(), locked: 'Ask Leo M.' },
];
const names = (q: string) => searchHub(places, q).map((m) => (m.where ? `${m.title} < ${m.where}` : m.title));

describe('searchHub', () => {
  it('pages first, then what is inside them, saying where', () => {
    expect(names('calendar')).toEqual(['Calendar sync', 'Google Calendar < Calendar sync', 'Apple Calendar < Calendar sync']);
    expect(names('account')).toEqual(['Privacy & account', 'Delete account < Privacy & account', 'Bank account < Prices & quotes']);
  });
  it('the start of each word is enough, in any order, with or without accents', () => {
    expect(names('acc del')).toEqual(['Delete account < Privacy & account']);
    expect(names('publica')).toEqual(['Informativa pública < Privacy & account']);
    expect(names('ccount')).toEqual([]);
  });
  it('nothing typed finds nothing; what is not theirs keeps who can', () => {
    expect(names('  ')).toEqual([]);
    expect(searchHub(places, 'prices')[0].place.locked).toBe('Ask Leo M.');
  });
});
