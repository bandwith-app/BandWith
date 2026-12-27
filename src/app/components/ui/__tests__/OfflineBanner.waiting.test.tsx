import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';

// The offline bar counts every change that waits on this phone. It counted
// only the offline queue (gigs and rehearsals edited offline): with two notes
// written in Stage mode and no signal it still said "showing saved info",
// while Stage's own tag said "2 changes waiting for signal".

const sendWaitingNow = vi.fn(async (_userId: string) => ({ left: 0, refused: 0, refusedNotes: 0, busy: false }));
vi.mock('@/app/hooks/useLiveOutbox', async (orig) => ({
  ...(await orig<typeof import('@/app/hooks/useLiveOutbox')>()),
  sendWaitingNow: (userId: string) => sendWaitingNow(userId),
}));

import { AppOfflineBanner } from '../OfflineBanner';
import { flushLiveOutbox, queueLiveOp, writeLiveOutbox, type LiveOutboxApi } from '@/lib/liveOutbox';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { queueNoteOp } from '@/lib/rehearsalNotesOutbox';
import { whileSending } from '@/lib/sendingNow';
import { setLocalePref } from '@/lib/i18n';
import { TRANSLATED, loadAllDictionaries } from '@/test/dictionaries';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const ME = 'u-1';
const note = (id: string) => ({ kind: 'note' as const, id, songId: 's1', anchor: { type: 'song' as const }, body: 'capo 2', isNew: true });

beforeEach(() => {
  localStorage.clear();
  sendWaitingNow.mockClear();
});
afterEach(async () => {
  cleanup();
  await act(() => setLocalePref('en'));
});

describe('the offline bar counts every change waiting on this phone', () => {
  it('two notes written in Stage mode with no signal: "2 changes waiting for signal"', () => {
    queueLiveOp(ME, note('n1'));
    queueLiveOp(ME, note('n2'));
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · 2 changes waiting for signal');
    expect(screen.queryByText(/showing saved info/)).toBeNull();
  });

  // Final review of 1.2.0: 40 and 32 px. Measured in Chrome with these: 45 and 44 px, the bar still 42.
  it('its buttons take a finger: 44 px, the bar as high as before', () => {
    queueLiveOp(ME, note('n1'));
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('button', { name: /waiting for signal/ })).toHaveClass('py-4', '-my-4');
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveClass('p-3.5', '-m-3.5');
  });

  it('what an admin said a client paid, not saved yet, is one of them, and is in the list', async () => {
    localStorage.setItem('bw-money-owed', JSON.stringify([{ eventId: 'e1', values: { kept_amount: 500 }, still: {}, paid: false, as: {}, at: 1 }]));
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · 1 change waiting for signal');
    fireEvent.click(screen.getByRole('button', { name: /waiting for signal/ }));
    expect(await screen.findByText('What a client paid for a gig')).toBeTruthy();
    cleanup();
    // Another account on this device: not theirs.
    localStorage.setItem('bw-money-owed', JSON.stringify([{ eventId: 'e1', owner: 'A', values: { kept_amount: 500 }, still: {}, paid: false, as: {}, at: 1 }]));
    setDeviceAccount('A');
    render(<AppOfflineBanner userId="A" isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('1 change waiting for signal');
    act(() => setDeviceAccount('B'));
    expect(screen.getByRole('status')).not.toHaveTextContent('waiting for signal');
    setDeviceAccount(null);
  });

  it('one waits: singular', () => {
    queueLiveOp(ME, note('n1'));
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · 1 change waiting for signal');
  });

  it('every kind adds up: the offline queue, Stage (note, suggestion, the leader’s order) and rehearsal notes', () => {
    queueLiveOp(ME, note('n1'));
    queueLiveOp(ME, { kind: 'suggestion', id: 'g1', row: { kind: 'note' } });
    queueLiveOp(ME, { kind: 'order', setlistId: 'l1', rows: [], before: [] });
    queueNoteOp(ME, { kind: 'ok', id: 'r1', value: true });
    // Two gig edits in the offline queue (useNetworkStatus's pendingSyncCount).
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} pendingCount={2} />);
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · 6 changes waiting for signal');
  });

  it('another account’s changes on this phone are not mine', () => {
    queueLiveOp('u-2', note('n1'));
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · showing saved info');
  });

  it('nothing waits: "showing saved info"; a note written while the bar shows is counted at once, and leaves when sent', () => {
    render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · showing saved info');
    act(() => queueLiveOp(ME, note('n1')));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · 1 change waiting for signal');
    act(() => writeLiveOutbox(ME, []));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline · showing saved info');
  });

  describe('back online', () => {
    const syncQueue = vi.fn();
    const bar = (online: boolean, pendingCount = 1) => <AppOfflineBanner userId={ME} isOnline={online} wasOffline={online} pendingCount={pendingCount} onSyncNow={syncQueue} page="home" />;
    /** The signal comes back with two waiting: a gig, and a note from Live. */
    const back = () => {
      queueLiveOp(ME, note('n1'));
      const { rerender } = render(bar(false));
      rerender(bar(true));
      return rerender;
    };
    const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const button = () => screen.queryByRole('button', { name: 'Send now' });
    const strip = () => screen.getByRole('status');
    beforeEach(() => {
      vi.useFakeTimers();
      syncQueue.mockReset();
      sendWaitingNow.mockReset().mockResolvedValue({ left: 0, refused: 0, refusedNotes: 0, busy: false });
    });
    afterEach(() => vi.useRealTimers());

    it('while they are really being sent: progress, and nothing to tap, however long it takes', async () => {
      let over = () => {};
      void whileSending(new Promise<void>((r) => (over = r)));
      const rerender = back();
      expect(strip()).toHaveTextContent('Back online · sending 2 changes');
      expect(strip().querySelector('.animate-spin')).toBeTruthy();
      await wait(20_000);
      expect(strip()).toHaveTextContent('Back online · sending 2 changes');
      expect(screen.queryAllByRole('button')).toEqual([]);
      act(() => writeLiveOutbox(ME, []));
      rerender(bar(true, 0));
      over();
      await wait(0);
      expect(strip()).toHaveTextContent('Back online · up to date');
      expect(strip().querySelector('.animate-spin')).toBeNull();
    });

    it('they didn’t go: "Not sent yet", with Send now in words, 44 px; tapped, it is progress until it is over', async () => {
      let over = (_: unknown) => {};
      syncQueue.mockImplementation(() => new Promise((r) => (over = r)));
      back();
      await wait(2000);
      expect(strip()).toHaveTextContent('Not sent yet: 2 changes');
      expect(strip().querySelector('.animate-spin')).toBeNull();
      expect(button()).toHaveTextContent('Send now');
      expect(button()).toHaveClass('py-4', 'min-w-11');
      // Large text: the button goes under a word too long to stand beside it (seen in French: one over the other).
      expect(strip()).toHaveClass('flex-wrap');
      expect(screen.getByText('Not sent yet: 2 changes')).toHaveClass('min-w-min');
      // No arrows while nothing moves: they read as progress.
      const still = strip().querySelector('svg')!.innerHTML;
      fireEvent.click(button()!);
      expect(syncQueue).toHaveBeenCalledTimes(1);
      expect(sendWaitingNow).toHaveBeenCalledWith(ME);
      expect(screen.getByRole('img', { name: 'Sending…' })).toBeTruthy();
      expect(screen.getByRole('img', { name: 'Sending…' }).innerHTML).not.toBe(still);
      expect(screen.getByText('Send now')).toHaveClass('invisible');
      await wait(5000);
      expect(screen.getByRole('img', { name: 'Sending…' })).toBeTruthy();
      over(null);
      await wait(0);
      expect(screen.queryByRole('img', { name: 'Sending…' })).toBeNull();
      expect(screen.getByText('Send now')).not.toHaveClass('invisible');
    });

    it('a tap that never gets an answer: after a minute it can be tapped again', async () => {
      syncQueue.mockImplementation(() => new Promise(() => {}));
      back();
      await wait(2000);
      fireEvent.click(button()!);
      await wait(59_000);
      expect(screen.getByText('Send now')).toHaveClass('invisible');
      await wait(2000);
      expect(screen.getByText('Send now')).not.toHaveClass('invisible');
    });

    it('Live’s change waits for its retry time after a server error: never said as sending', async () => {
      queueLiveOp(ME, note('n1'));
      const api = new Proxy({}, { get: (_t, k) => (k === 'isSessionUser' || k === 'then' ? undefined : async () => ({ error: { status: 503, message: 'busy' } })) }) as LiveOutboxApi;
      await act(async () => void (await flushLiveOutbox(ME, api, { force: true })));
      const { rerender } = render(bar(false, 0));
      rerender(bar(true, 0));
      expect(strip()).toHaveTextContent('Not sent yet: 1 change');
      expect(strip().querySelector('.animate-spin')).toBeNull();
    });

    it('a look at the queue that sends nothing makes nothing blink', async () => {
      back();
      await wait(2000);
      void whileSending(new Promise<void>((r) => setTimeout(r, 200)));
      for (let i = 0; i < 5; i++) {
        await wait(100);
        expect(screen.queryByRole('img', { name: 'Sending…' })).toBeNull();
      }
    });
  });

  it('back online with nothing left: "up to date", no button', () => {
    const { rerender } = render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} onSyncNow={() => {}} />);
    rerender(<AppOfflineBanner userId={ME} isOnline wasOffline onSyncNow={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Back online · up to date');
    expect(screen.queryByRole('button', { name: 'Send now' })).toBeNull();
  });

  it('one and two, in every language', async () => {
    const dicts = await loadAllDictionaries();
    for (const lang of TRANSLATED) {
      const d = dicts[lang];
      await act(() => setLocalePref(lang));
      for (const n of [1, 2]) {
        localStorage.removeItem(`bw:live_outbox:${ME}`);
        for (let i = 0; i < n; i++) queueLiveOp(ME, note(`n${i}`));
        const { unmount } = render(<AppOfflineBanner userId={ME} isOnline={false} wasOffline={false} />);
        const changes = d[n === 1 ? '{count} change' : '{count} changes'].replace('{count}', String(n));
        const want = d['You’re offline · {changes} waiting for signal'].replace('{changes}', changes);
        expect(want, `${lang}: translated`).not.toMatch(/You’re offline|\{/);
        expect(screen.getByRole('status'), `${lang}, ${n}`).toHaveTextContent(want);
        unmount();
      }
    }
  });
});

describe('online, and a change that doesn’t leave', () => {
  afterEach(() => vi.useRealTimers());
  it('a long queue that is leaving is not "not sent yet"', () => {
    vi.useFakeTimers();
    const bar = (n: number) => <AppOfflineBanner userId={ME} isOnline wasOffline={false} pendingCount={n} onSyncNow={() => {}} />;
    const { rerender } = render(bar(9));
    for (let n = 8; n > 4; n--) {
      act(() => void vi.advanceTimersByTime(20_000));
      rerender(bar(n));
    }
    expect(screen.queryByRole('status')).toBeNull();
    act(() => void vi.advanceTimersByTime(31_000));
    expect(screen.getByRole('status')).toHaveTextContent('Not sent yet: 5 changes');
  });
  it('half a minute later the bar says it and stays, with the list and Send now; sent, it goes', () => {
    vi.useFakeTimers();
    const onSyncNow = vi.fn();
    const bar = (n: number) => <AppOfflineBanner userId={ME} isOnline wasOffline={false} pendingCount={n} onSyncNow={onSyncNow} />;
    const { rerender } = render(bar(2));
    expect(screen.queryByRole('status')).toBeNull();
    act(() => void vi.advanceTimersByTime(31_000));
    expect(screen.getByRole('status')).toHaveTextContent('Not sent yet: 2 changes');
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(onSyncNow).toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(600_000));
    expect(document.documentElement.style.getPropertyValue('--offline-h')).not.toBe('');
    rerender(bar(0));
    // The strip it takes from the page is given back (the slide out itself is the animation's).
    expect(document.documentElement.style.getPropertyValue('--offline-h')).toBe('');
  });
});
