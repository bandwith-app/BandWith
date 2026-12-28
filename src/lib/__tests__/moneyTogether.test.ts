import { describe, expect, it } from 'vitest';
import { moneyTogether } from '@/lib/moneyTogether';

const said = (...amounts: number[]) => amounts.map(moneyTogether(amounts, '$', 'en-US'));

describe('amounts written together', () => {
  it('one with cents: all with cents, and they add up as read', () => {
    expect(said(1999.49, 1300, 699.49)).toEqual(['$1,999.49', '$1,300.00', '$699.49']);
    expect(said(2450.55, -245.06, 2205.49)).toEqual(['$2,450.55', '−$245.06', '$2,205.49']);
  });
  it('none with cents: none written', () => expect(said(1800, 1300, 500, 0)).toEqual(['$1,800', '$1,300', '$500', '$0']));
  it('a sum that is whole only by floating point is whole', () => expect(said(0.1 + 0.2 + 0.7)).toEqual(['$1']));
  it('an amount outside the group keeps its own cents', () => expect(moneyTogether([1800], '$', 'en-US')(257.14)).toBe('$257.14'));
});
