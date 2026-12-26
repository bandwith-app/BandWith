/** The Band page's search (2.0): every setting is found by its name, wherever it went. */
import { describe, expect, it, vi } from 'vitest';
import { searchHub, type HubPlace } from '../hubSearch';
import { hubWords } from '../hubWords';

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
  it('the words people use find it too, after the names', () => {
    const w = hubWords((k) => k);
    const all: HubPlace[] = [
      { id: 'members', title: 'Members', inside: [{ title: 'Leave band', words: w.leaveBand }], open: vi.fn() },
      { id: 'money', title: 'My money', words: w.money, open: vi.fn() },
      { id: 'privacy', title: 'Privacy & account', inside: [{ title: 'Password', words: w.password }, { title: 'Delete account', words: w.deleteAccount }], open: vi.fn() },
      { id: 'appearance', title: 'Appearance', words: w.appearance, inside: ['Dark'], open: vi.fn() },
      { id: 'language', title: 'Language', words: w.language, open: vi.fn() },
    ];
    const first = (q: string) => searchHub(all, q)[0]?.title;
    expect(['password', 'language', 'pay', 'leave the band', 'delete my account'].map(first)).toEqual(['Password', 'Language', 'My money', 'Leave band', 'Delete account']);
    expect(searchHub(all, 'dark').map((m) => m.place.id)).toEqual(['appearance', 'appearance']);
    expect(first('how do I change my password')).toBe('Password');
    expect(first('zebra')).toBeUndefined();
  });
  it('what they can open comes before what is an admin’s', () => {
    const two: HubPlace[] = [
      { id: 'prices', title: 'Prices & quotes', words: 'pay', open: vi.fn(), locked: 'Ask Marta C.' },
      { id: 'money', title: 'My money', words: 'pay', open: vi.fn() },
    ];
    expect(searchHub(two, 'pay').map((m) => m.title)).toEqual(['My money', 'Prices & quotes']);
  });
});
