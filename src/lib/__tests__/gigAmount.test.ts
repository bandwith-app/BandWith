import { describe, expect, it } from 'vitest';
import { agreedFromQuote, differsFromAgreed, extraToMatch, feeNoteOf, withFeeNote } from '../gigAmount';

describe('one amount per gig (plan F1, decision D5)', () => {
  it('only an accepted quote with a total is the agreed amount', () => {
    expect(agreedFromQuote({ status: 'ACCEPTED', total: 3600, currency: 'USD', quoteNumber: 'BW-2026-0042' })).toEqual({
      total: 3600,
      currency: 'USD',
      ref: 'BW-2026-0042',
    });
    expect(agreedFromQuote({ status: 'SENT', total: 3600 })).toBeNull();
    expect(agreedFromQuote({ status: 'DECLINED', total: 3600 })).toBeNull();
    expect(agreedFromQuote({ status: 'ACCEPTED', total: 0 })).toBeNull();
    expect(agreedFromQuote(null)).toBeNull();
  });

  it('a cent of rounding is not a difference', () => {
    const agreed = { total: 3600 };
    expect(differsFromAgreed(3600, agreed)).toBe(false);
    expect(differsFromAgreed(3600.004, agreed)).toBe(false);
    expect(differsFromAgreed(3200, agreed)).toBe(true);
    expect(differsFromAgreed(3200, null)).toBe(false);
  });

  it('"Match the quote" puts what the musicians do not take into the extra band fee', () => {
    expect(extraToMatch([800, 800, 600], 3600)).toBe(1400);
    expect(extraToMatch([1800, 1800], 3600)).toBe(0);
    // The musicians already cost more than the client pays: the fees change, not the extra.
    expect(extraToMatch([2000, 2000], 3600)).toBeNull();
  });

  it('keeps one reason in the internal notes, after what was there', () => {
    const notes = 'Client prefers Venmo.';
    const once = withFeeNote(notes, 'Cash discount agreed on the phone');
    expect(once).toBe('Client prefers Venmo.\nFee vs quote: Cash discount agreed on the phone');
    expect(feeNoteOf(once)).toBe('Cash discount agreed on the phone');
    // A new reason replaces the old one; the other notes stay.
    const twice = withFeeNote(once, '  Agency takes 10%  ');
    expect(twice).toBe('Client prefers Venmo.\nFee vs quote: Agency takes 10%');
    // Back to the quote total: the reason goes.
    expect(withFeeNote(twice, null)).toBe('Client prefers Venmo.');
    expect(withFeeNote(undefined, 'Deal')).toBe('Fee vs quote: Deal');
    expect(feeNoteOf('nothing here')).toBeNull();
    expect(feeNoteOf(undefined)).toBeNull();
  });
});
