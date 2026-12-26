import { describe, expect, it } from 'vitest';
import { initialQuote, viewQuote, sendMessage, acceptQuote, declineQuote, createGig, whereItStands, statusLabel } from '../src/ui/demos/quotes-contracts';
import APP_IT from '../../src/lib/i18n/locales/it';
import { markup } from '../src/content/demos/quotes-contracts';

describe('quotes demo: the quote on Leo’s phone', () => {
  it('moves Sent → Viewed → Discussing → Accepted, and says where it stands', () => {
    let s = initialQuote();
    expect(statusLabel(s)).toBe('Sent');
    s = viewQuote(s);
    expect(statusLabel(s)).toBe('Viewed');
    s = sendMessage(s, 'One more set?');
    expect(statusLabel(s)).toBe('Discussing');
    s = acceptQuote(s, 'Anna Rossi');
    expect(statusLabel(s)).toBe('Accepted');
    expect(whereItStands(s)).toBe('Accepted, no gig yet');
    expect(s.history[0].text).toBe('Accepted by Anna Rossi');
  });

  it('says where the quote stands in the app’s words', () => {
    const viewed = viewQuote(initialQuote());
    const all = [initialQuote(), viewed, sendMessage(viewed, 'One more set?'), acceptQuote(viewed, 'Anna Rossi'), declineQuote(viewed, '')].map(whereItStands);
    expect(all).toEqual(['Sent, not opened yet', 'Opened, no answer yet', 'Asked you a question', 'Accepted, no gig yet', 'Declined']);
    for (const l of [...all, 'What happened', 'Create gig from quote', 'Opened by the client']) expect(APP_IT, l).toHaveProperty([l]);
  });

  it('lets a declined quote still be accepted, but not the other way round', () => {
    let s = declineQuote(viewQuote(initialQuote()), 'Another date');
    expect(statusLabel(s)).toBe('Declined');
    s = acceptQuote(s, 'Anna Rossi');
    expect(statusLabel(s)).toBe('Accepted');
    expect(declineQuote(s, '')).toBe(s);
  });

  it('keeps messages after an answer from changing the status', () => {
    const s = sendMessage(acceptQuote(initialQuote(), 'A'), 'Thanks');
    expect(s.status).toBe('accepted');
  });

  it('only turns an accepted quote into a gig', () => {
    expect(createGig(viewQuote(initialQuote())).gig).toBe(false);
    expect(createGig(acceptQuote(initialQuote(), 'A')).gig).toBe(true);
  });

  it('never offers online payment and keeps the calm voice', () => {
    const html = markup();
    expect(html).not.toMatch(/stripe|paypal|card payment|pay now/i);
    expect(html).not.toMatch(/!/);
  });
});
