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
    expect(between('const [waitingInviteAnswers, setWaitingInviteAnswers]', 'const inboxOpenNowRef')).toMatch(/!isAnswerSending\(r\.requestId\)/);
  });
});
