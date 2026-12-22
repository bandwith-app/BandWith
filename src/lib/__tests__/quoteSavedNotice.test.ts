import { describe, it, expect } from 'vitest';
import { quoteSavedNotice } from '../quoteSavedNotice';

// Block 7 review M3: a quote started from a to-do list and saved with no date has no gig
// to put the tasks on. It says so, instead of "saved" and a list that never appears.
describe('quoteSavedNotice', () => {
  it('no date and a to-do list: says the list was not added', () => {
    expect(quoteSavedNotice('Q-2027-0007', { tasks: 4, hasEvent: false })).toEqual({
      message: 'Quote Q-2027-0007 saved. The to-do list was not added, because the quote has no date yet.',
      type: 'error',
    });
  });
  it('a date (the gig holds the tasks), or no list: the plain message', () => {
    expect(quoteSavedNotice('Q-2027-0007', { tasks: 4, hasEvent: true })).toEqual({ message: 'Quote Q-2027-0007 saved', type: 'success' });
    expect(quoteSavedNotice('Q-2027-0007', { tasks: 0, hasEvent: false })).toEqual({ message: 'Quote Q-2027-0007 saved', type: 'success' });
  });
});
