/**
 * 12-20 #294: a reopened quote's lineup. Tapping a musician already in the
 * quote added them a second time (+$250), and the save stored them twice.
 * Nobody is saved twice; the lineup the editor opened with is sent as stored
 * (the server compares it with its rows).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() }, getSafeUser: vi.fn() }));

import * as quotes from '../quotes';
import { changedQuoteLineup } from '../quotes';

const MARTA = '10000002-0000-4000-8000-000000000002';
const LEO = '10000001-0000-4000-8000-000000000001';
// As a saved quote comes back (dbQuoteToAppQuote: id = the profile id).
const saved = [
  { id: LEO, userId: LEO, name: 'Leo M.', instrument: 'Vocals', fee: 300 },
  { id: MARTA, userId: MARTA, name: 'Marta C.', instrument: 'Drums', fee: 250 },
];
// As the band's roster has them (id = the membership row's id).
const martaInRoster = { id: '100000ca-0000-4000-8000-000000000202', userId: MARTA, name: 'Marta C.', instrument: 'Drums', fee: 250 };

describe('12-20 #294: nobody twice in a quote’s lineup', () => {
  it('the lineup saved has Marta once, even when the screen holds her twice', () => {
    const edit = changedQuoteLineup([...saved, martaInRoster] as any, saved as any);
    expect(edit).not.toBeNull();
    expect(edit!.musicians.filter((m) => m.user_id === MARTA)).toHaveLength(1);
    expect(edit!.musicians.map((m) => m.name)).toEqual(['Leo M.', 'Marta C.']);
  });

  it('a quote stored with Marta twice is saved with her once, its base as stored', () => {
    const stored = [...saved, { ...saved[1] }];
    const edit = changedQuoteLineup(stored as any, stored as any);
    expect(edit).not.toBeNull();
    expect(edit!.musicians.map((m) => m.name)).toEqual(['Leo M.', 'Marta C.']);
    // The server checks the base against its rows: both of Marta's.
    expect(edit!.base!.map((m) => m.name)).toEqual(['Leo M.', 'Marta C.', 'Marta C.']);
  });

  it('an unchanged lineup is still not saved', () => {
    expect(changedQuoteLineup(saved as any, saved as any)).toBeNull();
  });

  it('two people without a profile and the same name stay two (externals)', () => {
    const ext = [
      { id: 'x1', name: 'Ava Kim', instrument: 'Sax', fee: 200, isExternal: true },
      { id: 'x2', name: 'Ava Kim', instrument: 'Sax', fee: 200, isExternal: true },
    ];
    expect(changedQuoteLineup(ext as any, [] as any)!.musicians).toHaveLength(2);
  });

  it('the roster entry and the saved entry of one person are the same musician', () => {
    const same = (quotes as unknown as { sameQuoteMusician: (a: unknown, b: unknown) => boolean }).sameQuoteMusician;
    expect(typeof same).toBe('function');
    expect(same(martaInRoster, saved[1])).toBe(true);
    expect(same(martaInRoster, saved[0])).toBe(false);
    expect(same({ id: 'x1' }, { id: 'x2' })).toBe(false);
  });
});
