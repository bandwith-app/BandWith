import { describe, it, expect } from 'vitest';
import { eventKindOf } from '../EventMark';

// Dec 26: the chat list gives only the kind. A possible gig read as "Gig" there, in the gig's colour.
describe('eventKindOf', () => {
  it('a possible gig is one from its kind or its status, until it is confirmed', () => {
    expect(eventKindOf({ eventType: 'quote' })).toBe('quote');
    expect(eventKindOf({ event_type: 'gig', status: 'quoted' })).toBe('quote');
    expect(eventKindOf({ event_type: 'gig', status: 'tentative' })).toBe('quote');
    expect(eventKindOf({ event_type: 'quote', status: 'confirmed' })).toBe('gig');
    expect(eventKindOf({ event_type: 'quote', status: 'cancelled' })).toBe('past');
  });
});
