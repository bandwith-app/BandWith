import { describe, expect, it } from 'vitest';
import { shortValue } from '../PartValue';

describe('a part in a few characters', () => {
  it('a key is written as everywhere else', () => {
    expect(shortValue({ key: 'Ebm' } as never, 'key')).toBe('E♭m');
    expect(shortValue({ key: null } as never, 'key')).toBe('–');
  });
});
