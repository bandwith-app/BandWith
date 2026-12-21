/**
 * Urgent 12-20 #73, fourth review of 838eae09f (MEDIUM 2): when a quote and
 * its gig have different dates or times, the client page is not updated
 * (GIG_MISMATCH). The advice was "save the right ones (the gig follows)",
 * but a confirmed gig never follows a quote: saving again looped. It now
 * says to change the gig from the gig, or the quote to the gig's.
 */
import { describe, expect, it } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';
import quotes from '@/app/components/dashboard/expanded/QuotesExpanded.tsx?raw';
import share from '@/app/components/quotes/QuoteShareModal.tsx?raw';
import it_ from '@/lib/i18n/locales/it';
import es from '@/lib/i18n/locales/es';
import fr from '@/lib/i18n/locales/fr';
import de from '@/lib/i18n/locales/de';
import pt from '@/lib/i18n/locales/pt';

const ADVICE = 'This quote and its gig have different dates or times. Change the date or time from the gig itself, or set the quote to the gig’s, then send it again.';

describe('quote and gig on different dates: the advice', () => {
  it('never says the gig follows a save', () => {
    for (const [name, src] of Object.entries({ app, quotes, share })) {
      expect(src, name).not.toMatch(/the gig follows/);
      expect(src, name).toContain(`t('${ADVICE}')`);
    }
  });
  it('translated in every language, French with tu', () => {
    for (const [lang, dict] of Object.entries({ it: it_, es, fr, de, pt })) expect((dict as Record<string, string>)[ADVICE], lang).toBeTruthy();
    expect((fr as Record<string, string>)[ADVICE]).not.toMatch(/\bvous\b|changez|envoyez|modifiez/);
    // Fifth review: Italian says "gig", never "concerto".
    expect((it_ as Record<string, string>)[ADVICE]).toMatch(/\bgig\b/);
    expect((it_ as Record<string, string>)[ADVICE]).not.toMatch(/concert/i);
  });
  // Final audit 12-20 (LOW): the old advice is used nowhere, so no locale keeps it.
  it('the old advice is gone from every locale', () => {
    for (const [lang, dict] of Object.entries({ it: it_, es, fr, de, pt }))
      expect(Object.keys(dict).filter((k) => k.includes('the gig follows')), lang).toEqual([]);
  });
});
