import { describe, expect, it } from 'vitest';
import { keptFee, quoteValidUntil } from '../quoteEditOpen';

// Urgent 12-20 #295 and #125: how a saved quote opens in the editor.

describe('keptFee (#295, review #5): a charge the user did not change stays as stored', () => {
  it('a saved quote keeps the stored fee of a charge left alone, "included" or not', () => {
    expect(keptFee({ saved: true, unchanged: true, stored: 900, computed: 0 })).toBe(900);
    expect(keptFee({ saved: true, unchanged: true, stored: '150', computed: 0 })).toBe(150);
    expect(keptFee({ saved: true, unchanged: true, stored: null, computed: 0 })).toBe(0);
  });
  it('a charge changed, or a new quote: the editor’s fee', () => {
    expect(keptFee({ saved: true, unchanged: false, stored: 900, computed: 0 })).toBe(0);
    expect(keptFee({ saved: false, unchanged: true, stored: 900, computed: 300 })).toBe(300);
  });
});

describe('quoteValidUntil (#125)', () => {
  const today = new Date(2026, 11, 20, 12);
  it('a saved date stays until a validity is picked, also when it has passed', () => {
    expect(quoteValidUntil({ saved: '2026-12-01', validityChanged: false, validityDays: 30, today })).toBe('2026-12-01');
    expect(quoteValidUntil({ saved: '2027-01-03', validityChanged: false, validityDays: 30, today })).toBe('2027-01-03');
  });
  it('a validity picked, or no saved date: today + its days', () => {
    expect(quoteValidUntil({ saved: '2026-12-01', validityChanged: true, validityDays: 60, today })).toBe('2027-02-18');
    expect(quoteValidUntil({ saved: '', validityChanged: false, validityDays: 30, today })).toBe('2027-01-19');
    expect(quoteValidUntil({ saved: null, validityChanged: false, validityDays: 7, today })).toBe('2026-12-27');
  });
});
