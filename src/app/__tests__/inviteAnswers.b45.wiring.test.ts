/**
 * Review of #734: what AuthenticatedApp does with an invite's answer (too big to mount here; the
 * parts it calls are tested on their own).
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

describe('M3 (77): a yes kept from the gig page', () => {
  it('shows as waiting on the open page', () => {
    const queued = between('const handleEventAccept = async', "if (outcome.kind === 'overtaken')");
    expect(queued).toMatch(/if \(isOpenEvent\(eventId\)\) setRsvpWaiting\('confirmed'\);/);
  });
});

describe('M5 (298): the invite pop-up', () => {
  it('is not asked again for an answer waiting on this phone, live or at launch', () => {
    expect(between('onNewEventInvite: (notif) => {', 'onNewRehearsalPoll:')).toMatch(/answerWaits\(eventId\)/);
    expect(between('const hasPromptedInitialNotifs', '// Look for unread rehearsal poll')).toMatch(/answerWaits\(eventId\)/);
  });
});

describe('M6 (116): the admins\' notice for an answer sent later', () => {
  it('carries the note given with it', () => {
    expect(between('const tellAdminsOfAnswer = async', 'const answerDoneText')).toMatch(/note: r\.note/);
  });
});

describe('low 3: an answer still being sent', () => {
  it('is not listed as waiting for signal', () => {
    expect(between('const [waitingInviteAnswers, setWaitingInviteAnswers]', 'const inboxOpenNowRef')).toMatch(/!isAnswerSending\(r\.requestId\)/);
  });
});
