import { describe, expect, it } from 'vitest';
import { rekeyRow } from '../GigSetlist';

// A key answered for one row of the gig's setlist. After a Save (before the reload, or queued with no signal) the
// row also carries `setKey`, which the next Save writes: left old, it would undo the change just made.
const row = { id: 'r1', title: 'Empire State', key: 'A', ownKey: 'G', setKey: 'A' };

describe('a key answered for a row of the gig setlist', () => {
  it('changes what is shown and what the next Save writes', () => {
    expect(rekeyRow(row, 'r1', 'B')).toMatchObject({ key: 'B', ownKey: 'G', setKey: 'B' });
    expect(rekeyRow(row, 'r1', null)).toMatchObject({ key: 'G', ownKey: undefined, setKey: null });
  });
  it('a row that sends no key still sends none; another row is untouched', () => {
    const plain = { id: 'r1', title: 'Empire State', key: 'G' };
    expect('setKey' in rekeyRow(plain, 'r1', 'B')).toBe(false);
    expect(rekeyRow(row, 'r2', 'B')).toBe(row);
  });
});
