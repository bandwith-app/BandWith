/**
 * Urgent 12-20 #73, review of 15f6cebd9 (LOW 1 and 2): a gig with no start
 * time never gets 20:00 written or announced. The quote paths of
 * AuthenticatedApp wrote `eventTimeStart || '20:00'` on the event, and the
 * invitations of a new or edited gig said "at 20:00".
 */
import { editPageRow } from '@/lib/editPageRow';
import { describe, expect, it } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

describe('AuthenticatedApp: no start time stays no start time', () => {
  it('the quote paths write null', () => {
    expect(app).not.toMatch(/start_time:\s*(q|merged)\.eventTimeStart \|\| ['"]20:00['"]/);
    expect(app).toMatch(/start_time:\s*q\.eventTimeStart \|\| null/);
    expect(app).toMatch(/start_time:\s*merged\.eventTimeStart \|\| null/);
  });
  // Third review of 5363f52c3 (LOW 2): the day and start time go through
  // updateLinkedQuoteEvent, written only while the gig is still on hold.
  it('a quote edit moves the day and start time only of a gig on hold', () => {
    expect(app).toMatch(/updateLinkedQuoteEvent\(\s*editing\.eventId,/);
    expect(app).toMatch(/\{ event_date: merged\.eventDate, start_time: merged\.eventTimeStart \|\| null, end_time: merged\.eventTimeEnd \|\| null \}/);
  });
  // Second review of 25417754a (MEDIUM 2): the full Edit page saved 20:00
  // for a gig with no start time, and 258 asked everyone again.
  it('the event wizard saves no start time as null', () => {
    expect(app).not.toMatch(/const timeFinal = time \|\| ["']20:00["']/);
    expect(app).toMatch(/const timeFinal = time \|\| null;/);
    expect(editPageRow({ details: { title: 'Gig', date: '2027-01-23', time: '' } }, { bandId: 'b1', editing: null, rehearsal: false }).start_time).toBeNull();
  });
  it('the invitations pass no time', () => {
    expect(app).not.toMatch(/notifyEventMembersCreated\([^)]*time \|\| ["']20:00["']/);
  });
  // Dec 20 feedback 72: a gig with no start time showed 7 PM on its page and
  // to the sub it asked: the event list made one up.
  it('the event list invents no start time (7 PM)', () => {
    expect(app).not.toMatch(/time: eventStartTime\([^\n]*\|\| ["']19:00["']/);
    expect(app).toMatch(/time: eventStartTime\([^\n]*\|\| ["']["'],/);
  });
});
