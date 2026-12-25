/**
 * Review of #734: what AuthenticatedApp does with an invite's answer (too big to mount here; the
 * parts it calls are tested on their own). M3, M5 and M6 are tested by behaviour: the browser case
 * "77: a yes given with no signal" (e2e/specs/b45-e2-answer.spec.ts), openAnswer.b45 (the pop-up)
 * and answerNoteNotice.b45 (the notice sent later).
 */
import { describe, it, expect } from 'vitest';
import app from '@/app/AuthenticatedApp.tsx?raw';

const between = (from: string, to: string) => {
  const at = app.indexOf(from);
  expect(at, from).toBeGreaterThan(-1);
  const end = app.indexOf(to, at + from.length);
  expect(end, to).toBeGreaterThan(at);
  return app.slice(at, end);
};

describe('H1 and H2: one tap', () => {
  const quick = () => between('const quickAnswerInvite = async', 'const showOwnAnswer = ');
  it('a day or time the notice didn\'t show is never answered in one tap', () => {
    expect(quick()).toMatch(/movedSinceNotice\(n\.data, shown\)\) return false/);
  });
  it('says whether the answer was really sent', () => {
    expect(quick()).toMatch(/return kind === 'sent' \? true : 'unsent';/);
  });
});

describe('low 3: an answer still being sent', () => {
  it('is not listed as waiting for signal', () => {
    expect(between('const [waitingInviteAnswers, setWaitingInviteAnswers]', '// The open inbox shows a snapshot')).toMatch(/!isAnswerSending\(r\.requestId\)/);
  });
});

// Integration review, L1 to L3 (the nav model's own tests show that closing the gig closes its chat).
describe('the open page after an answer', () => {
  const accept = () => between('const handleEventAccept = async', 'const handleNotifyConflict');
  it('L1: a decline that finishes under the gig\'s chat leaves the chat open', () => {
    expect(between('const closeAnswered = () =>', 'const putBack')).toMatch(/if \(isOpenEvent\([^)]*\) && topOf\(nav\.now\(\)\)\.detail\?\.id === 'event'\) \{\s*closeEveryCopy\(nav, 'event'/);
  });
  it('L2: a yes overtaken by a newer answer: the page shows the answer that stands', () => {
    expect(accept()).toMatch(/'overtaken'\) \{[\s\S]*?await pageAnswers\.reload\(eventId\);\s*return true/);
    // A no overtaken by a yes: not hidden, not closed on the no.
    expect(between('const sendDecline = async', 'const handleEventCreate = async')).toMatch(/'overtaken'\) \{\s*setOptimisticallyHiddenEventIds[^\n]*\n\s*setMembersRefreshKey[^\n]*\n\s*if \(eventIdToHide\) await pageAnswers\.reload\(eventIdToHide\);\s*return;/);
  });
  it('L3: a yes sent is no longer said to be waiting for signal', () => {
    expect(accept()).toMatch(/pageAnswers\.change\(eventId, \(\) => \(\{ membership: updated, waiting: null \}\)\)/);
  });
});
