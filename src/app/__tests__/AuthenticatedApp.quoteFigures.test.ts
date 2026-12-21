import { describe, it, expect } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

// Review 12-20 M1: Home's quote figures read the quotes list (#155), which only the Quotes
// screen refetched. Confirming a quote as a gig from the calendar, or turning the gig back into a
// quote, changes a quote's status: Home's card has to follow it at once.
describe('Home quote figures follow a quote confirmed or reverted from the calendar', () => {
  const body = (name: string, next: string) => {
    const at = app.indexOf(`const ${name} = async`);
    expect(at).toBeGreaterThan(-1);
    return app.slice(at, app.indexOf(next, at));
  };

  it('confirming a quote as a gig refetches the quotes', () => {
    expect(body('handleConfirmQuote', 'const handleRevertQuote')).toMatch(/refetchExpandedQuotes\??\.?\(\)/);
  });

  it('turning a gig back into a quote refetches the quotes', () => {
    const revert = body('handleRevertQuote', "console.error('Failed to revert quote");
    expect(revert).toMatch(/refetchExpandedQuotes\??\.?\(\)/);
  });
});
