import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { registerUnsavedGuard, runGuarded } from '@/lib/unsavedGuard';
import { requestInviteSheet, takeInviteSheetRequest, useSheetRequestsEnd } from '../InviteNoticeActions';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const later = () => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_000);
const place = (hub: [string, number] | null, detail: [string, number] | null = null, tab = 'Home') => ({
  tab, hub: hub && { id: hub[0], key: hub[1] }, detail: detail && { id: detail[0], key: detail[1] }, over: null,
});

/** The question asked on the way to Members, answered by hand. */
function ask() {
  let answer: { proceed: () => void; cancel: () => void } | null = null;
  const off = registerUnsavedGuard((proceed, cancel) => {
    answer = { proceed, cancel };
    return true;
  });
  return { off, get: () => answer! };
}

describe('a request for a sheet of Members ends by what happens, not by the clock', () => {
  it('is served however long the question stayed up', () => {
    const q = ask();
    requestInviteSheet();
    runGuarded(() => {});
    later();
    q.get().proceed();
    expect(takeInviteSheetRequest()).toBe(true);
    q.off();
  });

  it('ends when the question is cancelled', () => {
    const q = ask();
    requestInviteSheet();
    runGuarded(() => {});
    q.get().cancel();
    expect(takeInviteSheetRequest()).toBe(false);
    q.off();
  });

  const run = (from: ReturnType<typeof place>, to: ReturnType<typeof place>) => {
    const h = renderHook((p: ReturnType<typeof place>) => useSheetRequestsEnd(p), { initialProps: from });
    requestInviteSheet();
    h.rerender(to);
    return takeInviteSheetRequest();
  };

  it('stays while the page it was asked from closes, and as Members opens', () => {
    expect(run(place(['inbox', 1], ['notice', 2]), place(['inbox', 1]))).toBe(true);
    expect(run(place(null), place(['members', 3]))).toBe(true);
  });

  it('ends when another page or tab is opened, or Members closes', () => {
    expect(run(place(null), place(['inventory', 4]))).toBe(false);
    expect(run(place(null), place(null, null, 'Calendar'))).toBe(false);
    expect(run(place(['members', 3]), place(null))).toBe(false);
  });
});
