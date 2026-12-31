/**
 * 12-20 #288: a member who drops out saw green "You dropped out of this
 * event." even when the admins' notice failed (they heard nothing). The
 * answer and the notice now go together: the app learns whether the notice
 * went, says so when it didn't ("Your answer is saved. Emma wasn't told
 * yet.") and sends it again on Try again (the same request id: told once,
 * 265's unique index).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

const svc = vi.hoisted(() => ({
  notifyAdminsOfAnswer: vi.fn(async (..._a: unknown[]) => ({ error: null as Error | null })),
  notifyMemberDroppedOut: vi.fn(async (..._a: unknown[]) => ({ error: null as Error | null })),
  notifyMemberDeclined: vi.fn(async (..._a: unknown[]) => ({ error: null as Error | null })),
}));
// The real rule for which notice a no is (B-13), the senders mocked.
vi.mock('@/lib/services/notifications', () => ({
  ...svc,
  declineNotice: (previous: string | null | undefined) => (String(previous || '').toLowerCase() === 'confirmed' ? 'dropout' : 'declined'),
}));

const inv = vi.hoisted(() => ({ getOwnInviteStatus: vi.fn(async (..._a: unknown[]): Promise<string | null | undefined> => undefined) }));
vi.mock('@/lib/services/inviteResponse', () => inv);

import { sendAnswerNotice, answerNoticeFailedText, answerDoneToast, adminNamesToTell, forgetUntoldFor, resendUntold, untoldAnswers, type AnswerNoticeInput } from '../answerNotice';

import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';

const t = (k: string, v?: Record<string, string | number>) => k.replace(/\{(\w+)\}/g, (_m, x) => String(v?.[x] ?? ''));

const base: AnswerNoticeInput = {
  bandId: 'band-1',
  eventId: 'ev-1',
  title: 'Rooftop Session',
  eventType: 'gig',
  date: '2027-01-15',
  memberName: 'Jonah R.',
  memberUserId: 'jonah',
  status: 'declined',
  previousStatus: 'confirmed',
  requestId: 'req-1',
};

beforeEach(() => {
  localStorage.clear();
  for (const f of Object.values(svc)) {
    f.mockReset();
    f.mockResolvedValue({ error: null });
  }
  inv.getOwnInviteStatus.mockReset();
  inv.getOwnInviteStatus.mockResolvedValue(undefined);
});

describe('the admins hear the answer, or the member hears they did not (#288)', () => {
  it('dropped out after a Going: the dropout notice, told once for this request', async () => {
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'told' });
    expect(svc.notifyMemberDroppedOut).toHaveBeenCalledWith('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah', { answerRequest: 'req-1' });
  });

  it('the notice is refused: failed (the answer itself stays saved)', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValue({ error: new Error('new row violates row-level security policy') });
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'failed' });
  });

  it('the notice throws (no signal): failed', async () => {
    svc.notifyMemberDroppedOut.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'failed' });
  });

  it("a no to an invite never accepted: the calm decline, same rule", async () => {
    svc.notifyMemberDeclined.mockResolvedValue({ error: new Error('offline') });
    expect(await sendAnswerNotice({ ...base, previousStatus: 'pending' })).toEqual({ kind: 'failed' });
    expect(svc.notifyMemberDeclined).toHaveBeenCalledWith('band-1', 'ev-1', 'Rooftop Session', '2027-01-15', 'Jonah R.', 'jonah', undefined, { answerRequest: 'req-1' });
  });

  it('a yes after a no shares the path', async () => {
    svc.notifyAdminsOfAnswer.mockResolvedValue({ error: new Error('offline') });
    expect(await sendAnswerNotice({ ...base, status: 'confirmed', previousStatus: 'declined' })).toEqual({ kind: 'failed' });
    expect(svc.notifyAdminsOfAnswer).toHaveBeenCalledWith('band-1', 'ev-1', 'Rooftop Session', 'gig', 'Jonah R.', 'jonah', 'confirmed', { answerRequest: 'req-1' });
  });

  it('the same answer again: nothing to tell', async () => {
    expect(await sendAnswerNotice({ ...base, previousStatus: 'declined' })).toEqual({ kind: 'none' });
    expect(await sendAnswerNotice({ ...base, status: 'confirmed', previousStatus: 'confirmed' })).toEqual({ kind: 'none' });
    expect(svc.notifyMemberDroppedOut).not.toHaveBeenCalled();
    expect(svc.notifyAdminsOfAnswer).not.toHaveBeenCalled();
  });

  it('Try again sends the same request again (told once on the server)', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValueOnce({ error: new Error('offline') });
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'failed' });
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'told' });
    expect(svc.notifyMemberDroppedOut.mock.calls.map((c) => c[6])).toEqual([{ answerRequest: 'req-1' }, { answerRequest: 'req-1' }]);
  });
});

describe('what the member reads when the notice failed (#288)', () => {
  it('one admin: by first name', () => {
    expect(answerNoticeFailedText(t, ['Emma'])).toBe("Your answer is saved. Emma wasn't told yet.");
  });

  it('several admins, or not known on this phone: the admins', () => {
    expect(answerNoticeFailedText(t, ['Emma', 'Leo'])).toBe("Your answer is saved. The admins weren't told yet.");
    expect(answerNoticeFailedText(t, [])).toBe("Your answer is saved. The admins weren't told yet.");
  });

  it("the admins to tell: the band's active admins, never the member", () => {
    const members = [
      { user_id: 'emma', role: 'admin', is_active: true, profile: { full_name: 'Emma Parker' } },
      { user_id: 'jonah', role: 'admin', is_active: true, profile: { full_name: 'Jonah R.' } },
      { user_id: 'leo', role: 'admin', is_active: false, profile: { full_name: 'Leo M.' } },
      { user_id: 'lena', role: 'member', is_active: true, profile: { full_name: 'Lena P.' } },
    ];
    expect(adminNamesToTell(members, 'jonah')).toEqual(['Emma']);
  });

  it('an admin with no name here: "the admins", never one name for two', () => {
    const members = [
      { user_id: 'emma', role: 'admin', is_active: true, profile: { full_name: 'Emma Parker' } },
      { user_id: 'x', role: 'admin', is_active: true, profile: null },
    ];
    expect(adminNamesToTell(members, 'jonah')).toEqual([]);
  });

  it('an admin known only by email: "the admins", never the address', () => {
    expect(adminNamesToTell([{ user_id: 'm', role: 'admin', is_active: true, profile: { email: 'marta@example.com' } }], 'jonah')).toEqual([]);
  });

  it('no band known: still sent (the event\'s creator is told), only no event means nobody', async () => {
    expect(await sendAnswerNotice({ ...base, bandId: '' })).toEqual({ kind: 'told' });
    expect(svc.notifyMemberDroppedOut).toHaveBeenCalledTimes(1);
    expect(await sendAnswerNotice({ ...base, eventId: '' })).toEqual({ kind: 'none' });
    expect(svc.notifyMemberDroppedOut).toHaveBeenCalledTimes(1);
  });
});

describe('a notice that did not go is kept and sent again (#288)', () => {
  it('kept on this device when it fails, forgotten once told', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice(base);
    expect(untoldAnswers('jonah')).toHaveLength(1);
    expect(untoldAnswers('someone-else')).toHaveLength(0);
    await sendAnswerNotice(base);
    expect(untoldAnswers('jonah')).toHaveLength(0);
  });

  it('missed Try again: sent again on reconnect or launch, with the same request (told once)', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice(base);
    expect(await resendUntold('jonah')).toEqual({ told: 1, failed: 0 });
    expect(svc.notifyMemberDroppedOut.mock.calls.map((c) => c[6])).toEqual([{ answerRequest: 'req-1' }, { answerRequest: 'req-1' }]);
    expect(untoldAnswers('jonah')).toHaveLength(0);
  });

  it('the newest answer wins: a Going not told, then a drop out told, sends nothing old later', async () => {
    svc.notifyAdminsOfAnswer.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice({ ...base, status: 'confirmed', previousStatus: 'pending', requestId: 'req-yes' });
    expect(untoldAnswers('jonah')).toHaveLength(1);
    await sendAnswerNotice({ ...base, requestId: 'req-out' });
    expect(untoldAnswers('jonah')).toHaveLength(0);
    svc.notifyAdminsOfAnswer.mockClear();
    expect(await resendUntold('jonah')).toEqual({ told: 0, failed: 0 });
    expect(svc.notifyAdminsOfAnswer).not.toHaveBeenCalled();
  });

  it('a resend settles only itself: a newer answer kept meanwhile stays to be told', async () => {
    const yes = { ...base, status: 'confirmed' as const, previousStatus: 'pending', requestId: 'req-yes' };
    svc.notifyAdminsOfAnswer.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice(yes);
    // The resend of the Going hangs a moment; meanwhile a drop out is given, and its notice fails.
    let release: (v: { error: Error | null }) => void = () => {};
    svc.notifyAdminsOfAnswer.mockImplementationOnce(() => new Promise((res) => { release = res; }));
    const resend = resendUntold('jonah');
    await Promise.resolve();
    svc.notifyMemberDroppedOut.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice({ ...base, requestId: 'req-out' });
    release({ error: null });
    await resend;
    expect(untoldAnswers('jonah').map((x) => x.requestId)).toEqual(['req-out']);
  });

  it('an answer that moved on since (date moved, answered elsewhere) is dropped, never resent', async () => {
    svc.notifyAdminsOfAnswer.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice({ ...base, status: 'confirmed', previousStatus: 'pending', requestId: 'req-yes' });
    svc.notifyAdminsOfAnswer.mockClear();
    inv.getOwnInviteStatus.mockResolvedValueOnce('pending');
    expect(await resendUntold('jonah')).toEqual({ told: 0, failed: 0 });
    expect(svc.notifyAdminsOfAnswer).not.toHaveBeenCalled();
    expect(untoldAnswers('jonah')).toEqual([]);
    // Still the same answer: sent.
    svc.notifyAdminsOfAnswer.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice({ ...base, status: 'confirmed', previousStatus: 'pending', requestId: 'req-yes2' });
    inv.getOwnInviteStatus.mockResolvedValueOnce('confirmed');
    expect(await resendUntold('jonah')).toEqual({ told: 1, failed: 0 });
  });

  it('an older answer replaced before its resend is not sent at all', async () => {
    svc.notifyAdminsOfAnswer.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice({ ...base, status: 'confirmed', previousStatus: 'pending', requestId: 'req-yes' });
    // A drop out waits on this phone (no signal): the Going's notice goes.
    forgetUntoldFor('jonah', 'ev-1');
    svc.notifyAdminsOfAnswer.mockClear();
    expect(await resendUntold('jonah')).toEqual({ told: 0, failed: 0 });
    expect(svc.notifyAdminsOfAnswer).not.toHaveBeenCalled();
  });

  it('the same answer again (nothing to tell) keeps the one still untold', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValueOnce({ error: new Error('offline') });
    await sendAnswerNotice(base);
    expect(await sendAnswerNotice({ ...base, previousStatus: 'declined', requestId: 'req-2' })).toEqual({ kind: 'none' });
    expect(untoldAnswers('jonah').map((x) => x.requestId)).toEqual(['req-1']);
  });

  it('refused for good (no longer allowed): not kept, nothing to resend forever', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValueOnce({ error: Object.assign(new Error('new row violates row-level security policy'), { code: '42501' }) });
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'failed' });
    expect(untoldAnswers('jonah')).toHaveLength(0);
  });

  it('kept per account, and not past its week or its day', () => {
    localStorage.setItem('bw:untold_answers:jonah', JSON.stringify([
      { ...base, eventId: 'old', keptAt: new Date(Date.now() - 8 * 86_400_000).toISOString() },
      { ...base, eventId: 'past', date: '2020-01-01', keptAt: new Date().toISOString() },
      { ...base, eventId: 'ok', date: '2999-01-01', keptAt: new Date().toISOString() },
    ]));
    expect(untoldAnswers('jonah').map((x) => x.eventId)).toEqual(['ok']);
    expect(untoldAnswers('emma')).toEqual([]);
  });

  it('a notice that hangs counts as not told (kept), never an endless wait', async () => {
    vi.useFakeTimers();
    try {
      svc.notifyMemberDroppedOut.mockImplementationOnce(() => new Promise(() => {}));
      const out = sendAnswerNotice(base);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(await out).toEqual({ kind: 'failed' });
      expect(untoldAnswers('jonah')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still failing: stays kept, nothing claimed', async () => {
    svc.notifyMemberDroppedOut.mockResolvedValue({ error: new Error('offline') });
    await sendAnswerNotice(base);
    expect(await resendUntold('jonah')).toEqual({ told: 0, failed: 1 });
    expect(untoldAnswers('jonah')).toHaveLength(1);
  });
});

describe('the toast after an answer (#288)', () => {
  const done = 'You dropped out of this event.';
  it('told, or nobody to tell: the green message, no Try again', () => {
    expect(answerDoneToast(t, [{ kind: 'told' }], done, ['Emma'])).toEqual({ message: done, type: 'success', retry: false });
    expect(answerDoneToast(t, [{ kind: 'none' }], done, ['Emma'])).toEqual({ message: done, type: 'success', retry: false });
  });

  it('not told: never the green message; the admin by name, with Try again', () => {
    expect(answerDoneToast(t, [{ kind: 'failed' }], done, ['Emma'])).toEqual({
      message: "Your answer is saved. Emma wasn't told yet.", type: 'error', duration: 30000, retry: true,
    });
  });

  it('several answers sent on reconnect, some not told: one message for all, the admins', () => {
    const toast = answerDoneToast(t, [{ kind: 'failed' }, { kind: 'failed' }], 'The admins were told.', ['Emma']);
    expect(toast).toMatchObject({ message: "Your answer is saved. The admins weren't told yet.", type: 'error', retry: true });
  });
});

describe('the app says "dropped out" only once the admins were told (#288)', () => {
  const src = appSource;
  const body = (name: string) => {
    const start = src.indexOf(`const ${name} = `);
    return src.slice(start, src.indexOf('\n  };\n', start));
  };

  // Accept says "You're going" for a rehearsal, "You're in" for a gig (Dec 20 feedback, case 77).
  for (const [name, green] of [
    ['handleEventAccept', `eventTypeOf(ev) === 'rehearsal' ? (seriesSeen(ev)?.repeats ? t("You're in for all its dates") : t("You're going")) : eventTypeOf(ev) === 'quote' ? answerDoneText('confirmed', undefined, told.bandId, true) : t("You're in")`],
  ] as const) {
    it(`${name}: the toast is the notice's outcome (no green before it)`, () => {
      const fn = body(name);
      expect(fn).toContain(`sayAnswerDone([await tellAdminsOfAnswer(told)], ${green}, told.bandId`);
      expect(fn).not.toMatch(/setSaveToast\(\{ message: [^}]*(You dropped out of this event\.|You're confirmed!|You're going|You're in\b)/);
    });
  }

  // App 2.0: a no from the event's page waits for its Undo; then only a notice that failed speaks.
  it('sendDecline: nothing more once the admins were told, "wasn\'t told yet" with Try again when not', () => {
    const fn = body('sendDecline');
    expect(fn).toMatch(/const notice = await tellAdminsOfAnswer\(told\);\s*if \(notice\.kind === 'failed'\) sayAnswerDone\(\[notice\], answerDoneText\('declined', told\.previousStatus, told\.bandId\), told\.bandId/);
    expect(body('handleEventDecline')).not.toContain('tellAdminsOfAnswer');
    expect(body('handleEventDecline')).toContain('giveAnswer(id, \'no\'');
  });

  it('the toast comes from answerDoneToast; the replay of answers given offline makes one toast', () => {
    expect(body('sayAnswerDone')).toContain('answerDoneToast(t, outcomes, done, names)');
    expect(src).toMatch(/Promise\.all\(sent\.map\(\(r\) => tellAdminsOfAnswer\(r\)\)\)/);
    expect(src).not.toMatch(/sent\.forEach\(\(r\) => \{ void tellAdminsOfAnswer/);
  });

  it('every answer to an invitation, one tap included, says it when the admins were not told (cases 76 and 115)', () => {
    expect(body('answerInvite')).toContain('noticeFailed = await tellInboxAnswer(');
    expect(body('quickAnswerInvite')).toMatch(/if \(noticeFailed\) sayAnswerDone\(\[noticeFailed\.outcome\]/);
    expect(src.match(/const \{ kind, noticeFailed \} = await answerInvite\(/g)).toHaveLength(4);
  });

  it('kept notices are sent again at launch, on reconnect and when the app comes back in front', () => {
    const at = src.indexOf('void resendUntold(me)');
    expect(at).toBeGreaterThan(-1);
    const effect = src.slice(at, src.indexOf('}, [user?.id, t]);', at));
    expect(effect).toMatch(/^\s*resend\(\);$/m);
    expect(effect).toMatch(/window\.addEventListener\('online', resend\)/);
    expect(effect).toMatch(/visibilityState === 'visible'\) resend\(\)[\s\S]*document\.addEventListener\('visibilitychange', onFront\)/);
  });
});

describe('an answer not told, and the account changes on this phone (2.0)', () => {
  afterEach(() => __resetDeviceAccount());

  it('Try again pressed once B is in: nothing goes as B, it stays kept for its own account', async () => {
    setDeviceAccount('jonah');
    svc.notifyMemberDroppedOut.mockResolvedValue({ error: new Error('Failed to fetch') });
    await sendAnswerNotice(base);
    svc.notifyMemberDroppedOut.mockClear();
    setDeviceAccount(null);
    setDeviceAccount('B');
    expect(await sendAnswerNotice(base)).toEqual({ kind: 'failed' });
    expect(await resendUntold('jonah')).toEqual({ told: 0, failed: 1 });
    expect(svc.notifyMemberDroppedOut).not.toHaveBeenCalled();
    expect(untoldAnswers('jonah')).toHaveLength(1);
    expect(untoldAnswers('B')).toEqual([]);
    // Back in: sent now, once.
    svc.notifyMemberDroppedOut.mockResolvedValue({ error: null });
    setDeviceAccount('jonah');
    expect(await resendUntold('jonah')).toEqual({ told: 1, failed: 0 });
    expect(untoldAnswers('jonah')).toEqual([]);
  });

  it('signed out while it was being sent again: an answer that can’t be read as nobody is not dropped', async () => {
    setDeviceAccount('jonah');
    svc.notifyMemberDroppedOut.mockResolvedValue({ error: new Error('Failed to fetch') });
    await sendAnswerNotice(base);
    svc.notifyMemberDroppedOut.mockClear();
    inv.getOwnInviteStatus.mockImplementation(async () => { setDeviceAccount(null); return null; });
    await resendUntold('jonah');
    expect(untoldAnswers('jonah')).toHaveLength(1);
    expect(svc.notifyMemberDroppedOut).not.toHaveBeenCalled();
  });
});
