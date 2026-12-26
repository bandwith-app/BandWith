import { describe, expect, it } from 'vitest';
import { feeState } from '../feeSet';

describe('feeState: a fee nobody typed is not a gig played for free', () => {
  it.each([[0], ['0'], ['0.00'], [''], [null], [undefined], ['$0']])('%s: none', (fee) => expect(feeState(fee)).toBe('none'));
  it.each([[1800], ['1800'], ['1,800'], ['$1,800'], ['0.50'], [0.5], ['1.800,00']])('%s: set', (fee) => expect(feeState(fee)).toBe('set'));
  it('Fee TBD keeps its own words, whatever the amount', () => {
    expect(feeState(0, 'tbd')).toBe('tbd');
    expect(feeState(1800, 'tbd')).toBe('tbd');
    expect(feeState(0, 'paid')).toBe('none');
  });
});
