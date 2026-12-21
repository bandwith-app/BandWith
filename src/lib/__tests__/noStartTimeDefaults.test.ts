/**
 * Urgent 12-20 #73, review of 15f6cebd9 (LOW 1 and 2): a gig with no start
 * time never gets 20:00 written or announced. The quote paths of
 * AuthenticatedApp wrote `eventTimeStart || '20:00'` on the event, and the
 * invitations of a new or edited gig said "at 20:00".
 */
import { describe, expect, it } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

describe('AuthenticatedApp: no start time stays no start time', () => {
  it('the quote paths write null', () => {
    expect(app).not.toMatch(/start_time:\s*(q|merged)\.eventTimeStart \|\| ['"]20:00['"]/);
    expect(app).toMatch(/start_time:\s*q\.eventTimeStart \|\| null/);
    expect(app).toMatch(/start_time:\s*merged\.eventTimeStart \|\| null/);
  });
  // Second review of 25417754a (LOW): a gig confirmed meanwhile keeps the
  // time it has (an older build saved 20:00; null would ask everyone again).
  it('a quote edit leaves a confirmed gig’s start time alone', () => {
    expect(app).toMatch(/\.\.\.\(gigConfirmed \? \{\} : \{ start_time: merged\.eventTimeStart \|\| null \}\)/);
  });
  // Second review of 25417754a (MEDIUM 2): the full Edit page saved 20:00
  // for a gig with no start time, and 258 asked everyone again.
  it('the event wizard saves no start time as null', () => {
    expect(app).not.toMatch(/const timeFinal = time \|\| ["']20:00["']/);
    expect(app).toMatch(/const timeFinal = time \|\| null;/);
    expect(app).toMatch(/start_time: timeFinal,/);
  });
  it('the invitations pass no time', () => {
    expect(app).not.toMatch(/notifyEventMembersCreated\([^)]*time \|\| ["']20:00["']/);
  });
});
