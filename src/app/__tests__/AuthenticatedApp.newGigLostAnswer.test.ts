import { describe, expect, it } from 'vitest';
import appSrc from '../AuthenticatedApp.tsx?raw';

/**
 * A new gig sent, its answer lost, in the iPhone's own words ("La connessione di rete è stata persa."):
 * taken for a refusal, its setlist was deleted and the wizard stayed open, and Save again made a second
 * gig (each save has its own id). The app shell is too large to mount here: this pins the order.
 */
describe('a new gig whose answer never came', () => {
  it('is kept for the queue, under its id, before anything is undone', () => {
    const src = appSrc as string;
    const sent = src.slice(src.indexOf('createEvent({ ...eventData, id: newEventId })'));
    const kept = sent.search(/else if \(isOfflineError\(error\) \|\| isNoAnswer\(error\)\) \{\s*(\/\/[^\n]*\n\s*)?await saveEventOffline\(false\);/);
    const undone = sent.indexOf('if (setlistId) deleteSetlist(setlistId)');
    expect(kept).toBeGreaterThan(0);
    expect(undone).toBeGreaterThan(kept);
    expect(src).toMatch(/clientId: newEventId,[^\n]*createSent \? \{ sent: true \}/);
  });
});
