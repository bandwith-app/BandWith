import { describe, it, expect } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';
import quotes from '@/app/components/dashboard/expanded/QuotesExpanded.tsx?raw';

/**
 * 12-20 case 7: after an edit I stay on what I edited. Saving or cancelling
 * the edit of a quote (from Quotes or from its gig) or of a personal gig
 * landed on the list or on Calendar; it returns to that quote or gig.
 */
const block = (src: string, from: string, to: string) => {
  const at = src.indexOf(from);
  expect(at, from).toBeGreaterThan(-1);
  const end = src.indexOf(to, at + from.length);
  expect(end, to).toBeGreaterThan(at);
  return src.slice(at, end);
};

describe('an edit returns to what was edited', () => {
  it('Quotes: a quote saved from its editor shows again', () => {
    const update = block(quotes, 'setQuotes(prev => prev.map(q => (q.id === existing.id ? saved : q)));', 'if (hold.error)');
    expect(update).toMatch(/setSelectedQuote\(saved\)/);
  });

  it('Quotes: Cancel on an edit goes back to that quote', () => {
    const wizard = block(quotes, '<QuoteCreationWizard', 'onCreate={handleCreateQuote}');
    expect(wizard).toMatch(/const back = editingQuote;[\s\S]*setSelectedQuote\(/);
  });

  it('a gig’s quote: saved or cancelled, the gig opens again', () => {
    const save = block(app, 'const handleLinkedQuoteSave = async', 'republishClientQuote(');
    expect(save).toMatch(/setEditingLinkedQuote\(null\);\s*\/\/[^\n]*\n\s*void navigateToEvent\(editing\.eventId\)/);
    const wizard = block(app, "key={`linked-quote-wizard-", 'onCreate={handleLinkedQuoteSave}');
    expect(wizard).toMatch(/void navigateToEvent\(back\)/);
  });

  it('a personal gig: saved or cancelled, the gig opens again', () => {
    const modal = block(app, '<PersonalGigModal key="personal-gig-modal"', 'userId={user.id}');
    expect(modal).toMatch(/const back = editingPersonalGig\?\.id;[\s\S]*if \(back\) void navigateToEvent\(back\)/);
  });
});
