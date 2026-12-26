import { describe, it, expect } from 'vitest';
import { rankDeputies, deputyRequestText, type Deputy } from '../deputies';

const dep = (name: string, instrument: string | null): Deputy => ({
  id: name, band_id: 'b', name, instrument, phone: null, email: null, notes: null, default_fee: null,
});

describe('deputies', () => {
  it('puts the same instrument first', () => {
    const list = [dep('A', 'Drums'), dep('B', null), dep('C', 'Bass')];
    expect(rankDeputies(list, 'Bass · Backing vocals').map((d) => d.name)).toEqual(['C', 'A', 'B']);
    expect(rankDeputies(list, '').map((d) => d.name)).toEqual(['A', 'B', 'C']);
  });

  it('matches spellings, keeps double bass apart and prefers the main instrument', () => {
    const list = [dep('Upright', 'Double bass'), dep('Vox', 'Vocals'), dep('Both', 'Guitar / Bass'), dep('Basso', 'Basso elettrico'), dep('None', null)];
    expect(rankDeputies(list, 'Bass guitar · Band leader').map((d) => d.name)).toEqual(['Basso', 'Both', 'Upright', 'Vox', 'None']);
    expect(rankDeputies(list, 'Member').map((d) => d.name)).toEqual(list.map((d) => d.name));
  });

  it('writes the request', () => {
    const t = deputyRequestText({ deputyName: 'Marco Rossi', bandName: 'Velvet', eventTitle: 'Wedding', dateLabel: 'Sat 12 Dec', venue: 'Villa', role: 'Bass' });
    expect(t).toContain('Hi Marco');
    expect(t).toContain('play bass');
  });
});
