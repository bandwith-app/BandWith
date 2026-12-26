/** Review of 2.0, point 2: a reminder kept as a draft asked for the old amount after a payment. */
import { describe, expect, it } from 'vitest';
import { refreshMessage } from '../draftFacts';

const was = { amount: '$1,200', date: 'October 3', gig: 'Harvest Fair', name: 'Al' };
const text = 'Hi Al, also: $1,200 is open for Harvest Fair on October 3. We said $1,200.50 once.';
const must = ['amount', 'date'];

describe('a message written from facts that changed', () => {
  it('nothing changed: as it was', () => {
    expect(refreshMessage({ text, facts: was }, was, must)).toEqual({ text, news: null });
  });
  it('the new amount and day go in, the person’s words stay', () => {
    expect(refreshMessage({ text, facts: was }, { ...was, amount: '$700', date: 'October 10', name: 'Alma' }, must)).toEqual({
      text: 'Hi Alma, also: $700 is open for Harvest Fair on October 10. We said $1,200.50 once.',
      news: 'updated',
    });
  });
  it('the amount written another way: kept, and it is to be checked', () => {
    const own = 'Hi, twelve hundred to go for October 3!';
    expect(refreshMessage({ text: own, facts: was }, { ...was, amount: '$700' }, must)).toEqual({ text: own, news: 'check' });
  });
  it('a draft of an earlier app, with no facts', () => {
    expect(refreshMessage({ text, facts: {} }, { ...was, amount: '$700' }, must)).toEqual({ text, news: 'check' });
    expect(refreshMessage({ text, facts: {} }, was, must).news).toBeNull();
  });
});
