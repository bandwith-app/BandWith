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
    // Saved to ask the client: its quote, with the question ready. Any other save: the gig.
    expect(save).toMatch(/setEditingLinkedQuote\(null\);\s*\/\/[^\n]*\n\s*if \(opts\?\.ask\) \{[^}]*setQuoteFocus\(editing\.quote\.id\);[^}]*\} else returnToEvent\(editing\.eventId\);/);
    const wizard = block(app, "key={`linked-quote-wizard-", 'onCreate={handleLinkedQuoteSave}');
    expect(wizard).toMatch(/returnToEvent\(back\)/);
  });

  it('a personal gig: saved or cancelled, the gig opens again', () => {
    const modal = block(app, '<PersonalGigModal key="personal-gig-modal"', 'userId={user.id}');
    expect(modal).toMatch(/const back = editingPersonalGig\?\.id;[\s\S]*if \(back\) returnToEvent\(back, savedPersonalGigRef\.current\)/);
  });

  it('the way back waits for the form to be gone, then opens the gig on its date (111)', () => {
    const back = block(app, 'const handOver = useHandOver', 'const closeSelectedEventRef');
    expect(back).toMatch(/=> void navigateToEvent\(id, date, undefined, undefined, saved\)/);
    expect(back).toMatch(/handOver\(\{ id, date: openDateFor\(id, null, editReturnRef\.current\), saved, token: eventOpenSeqRef\.current \}\)/);
    // Somewhere else by then (a notification tapped over the form): not taken back.
    expect(back).toMatch(/eventOpenSeqRef\.current\} \$\{nav\.now\(\)\.seq\} \$\{topOf\(nav\.now\(\)\)\.tab\}/);
  });

  // #743 × the notification PR: only the form's own close cleared it, so after a save or a notification the next one opened filled in.
  it('"Add a rehearsal" on a gig fills only that form: closed any way, the next New rehearsal starts empty', () => {
    // The songs of a setlist's "New rehearsal" the same way.
    expect(app).toMatch(/if \(isCreateEventOpen\) return;\s*setCreateRehearsalForGig\(null\);\s*setCreateRehearsalSongs\(null\);\s*\}, \[isCreateEventOpen\]\)/);
  });

  it('Contracts left any way: the quote it was opened from does not wait for the next opening', () => {
    const left = block(app, 'const [contractForEvent, setContractForEvent]', 'const calendarCovered');
    expect(left).toMatch(/if \(showContracts\) return;\s*setContractForEvent\(null\);[\s\S]*setContractPrefill\(null\);\s*\}, \[showContracts\]\)/);
  });

  it('"Add a rehearsal" still reading its gig when a notification is tapped: the form does not come over it', () => {
    const add = block(app, 'const handleAddRehearsalForGig', 'const handleCreateEvent');
    expect(add).toMatch(/const asked = place\(\);\s*const seed = await[^;]*;[^;]*if \(place\(\) !== asked\) return;/);
  });

  it('The "Tell …" sheet of a rehearsal waits behind what a notification opens, with its notices', () => {
    const waits = block(app, 'const frontOfTell =', 'const [');
    expect(waits).toMatch(/!!holdInSheet \|\| !!declinedSheet \|\| bandFilesOpen;/);
    expect(waits).toMatch(/const rehearsalTell = tellAside\.waits \? null : rehearsalTellNext;/);
    expect(waits).toMatch(/useNoNoticeOverTell\(tellAside\.back \? null : rehearsalTell/);
    expect(app).toMatch(/<TellAfterDeleteHost front=\{frontOfTell\} \/>/);
  });
});
