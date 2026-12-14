import { describe, it, expect } from 'vitest';
import { glueLabelToNumber } from '../glueLabelToNumber';

const NB = '\u00a0';

describe('glueLabelToNumber', () => {
  it('keeps a label with its first number', () => {
    expect(glueLabelToNumber('Sales tax 8.875%')).toBe(`Sales tax${NB}8.875%`);
    expect(glueLabelToNumber('Deposit $400')).toBe(`Deposit${NB}$400`);
  });

  it('lets two numbers in a row wrap between them', () => {
    expect(glueLabelToNumber('Impuesto sobre las ventas 8.875% $888,75')).toBe(`Impuesto sobre las ventas${NB}8.875% $888,75`);
  });

  it('leaves words without numbers alone', () => {
    expect(glueLabelToNumber('Sales tax exempt')).toBe('Sales tax exempt');
  });
});
