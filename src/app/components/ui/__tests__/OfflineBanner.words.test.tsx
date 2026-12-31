import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act, render, screen, cleanup } from '@testing-library/react';
import { OfflineBanner } from '../OfflineBanner';
import { useShowsStageSong } from '@/lib/stageSong';
import { installTextScale } from '@/lib/textScale';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
afterEach(cleanup);

describe('Back online, in plain words', () => {
  it('says everything is up to date, not "synced"', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} />);
    rerender(<OfflineBanner isOnline wasOffline />);
    expect(screen.getByText('Back online · up to date')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sync/i);
  });
});

describe('changes waiting, in plain words', () => {
  it('offline: says the changes wait for signal', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={3} onSyncNow={() => {}} />);
    expect(screen.getByText('You’re offline · 3 changes waiting for signal')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sync/i);
  });

  it('back online: says they are being sent, and there is nothing to tap', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={1} onSyncNow={() => {}} />);
    rerender(<OfflineBanner isOnline wasOffline pendingCount={1} onSyncNow={() => {}} />);
    expect(screen.getByText('Back online · sending 1 change')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.body.innerHTML).not.toMatch(/sync/i);
  });

  it('back online: counts only the changes sent now; one waiting for its retry is not sent yet, with Send now', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={1} retryLaterCount={1} onSyncNow={() => {}} />);
    rerender(<OfflineBanner isOnline wasOffline pendingCount={1} retryLaterCount={1} onSyncNow={() => {}} />);
    expect(screen.getByText('Not sent yet: 1 change')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sending/i);
    expect(screen.getByRole('button', { name: 'Send now' })).toHaveTextContent('Send now');
    cleanup();
    const second = render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={3} retryLaterCount={1} />);
    second.rerender(<OfflineBanner isOnline wasOffline pendingCount={3} retryLaterCount={1} />);
    expect(screen.getByText('Back online · sending 2 changes')).toBeInTheDocument();
  });
});

describe('offline: says how old what you see is (offline phase 1)', () => {
  it('with a last update: "Offline · updated 7:05 PM" (short: one line on a closed Duo)', () => {
    const device = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<OfflineBanner isOnline={false} wasOffline={false} lastSyncedAt={Date.now() - 60_000} />);
    expect(screen.getByText(/^Offline · updated \d{1,2}:\d{2}/)).toBeInTheDocument();
    device.mockRestore();
  });

  it('connected to a Wi-Fi with nothing behind it: "No internet · updated 7:05 PM" (offline study, Dec 24)', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} lastSyncedAt={Date.now() - 60_000} />);
    expect(screen.getByText(/^No internet · updated \d{1,2}:\d{2}/)).toBeInTheDocument();
  });

  it('never updated on this phone: the old words', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} lastSyncedAt={null} />);
    expect(screen.getByText('You’re offline · showing saved info')).toBeInTheDocument();
  });

  it('changes waiting come first', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={2} lastSyncedAt={Date.now()} onSyncNow={() => {}} />);
    expect(screen.getByText('You’re offline · 2 changes waiting for signal')).toBeInTheDocument();
  });
});

// Codex review 12-13 A4: a hung request can leave the app offline on a
// working connection; the offline bar must offer a way back.
describe('offline: a way back', () => {
  it('has a "Try again" button that asks again', async () => {
    const tap = vi.fn();
    render(<OfflineBanner isOnline={false} wasOffline={false} onSyncNow={tap} />);
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(tap).toHaveBeenCalledTimes(1);
  });
});

// GitHub, PR 807: once the words wrapped, a note written with no signal made the bar grow inside
// the observer's own call, and Live answered "ResizeObserver loop completed with undelivered
// notifications" on every phone.
describe('the bar’s height, published', () => {
  it('in the next frame, never inside the observer’s call', () => {
    let observed: () => void = () => {};
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { observed = cb; }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    render(<OfflineBanner isOnline={false} wasOffline={false} />);
    const bar = screen.getByRole('status');
    Object.defineProperty(bar, 'offsetHeight', { value: 70, configurable: true });
    const height = () => document.documentElement.style.getPropertyValue('--offline-h');
    const before = height();
    observed();
    expect(height()).toBe(before);
    frames.forEach((cb) => cb(0));
    expect(height()).not.toBe(before);
  });
});

describe('while it shows, the bar never gets lower', () => {
  const pushed = () => document.documentElement.style.getPropertyValue('--offline-h');
  /** What its words need, as the browser would lay them out: one line 18, two 26. */
  let words = 18;
  /** The status bar's inset, and the 12 px under it. */
  let top = 12;
  let tell: () => void = () => {};
  let size = 20;
  const heights: PropertyDescriptor = {
    configurable: true,
    get(this: HTMLElement) {
      return this.getAttribute('role') === 'status' ? Math.round(top + 12 + Math.max(words, parseFloat(this.style.minHeight) || 0)) : size;
    },
  };
  const was = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  let stop = () => {};
  beforeEach(() => {
    words = 18;
    top = 12;
    size = 20;
    const all = new Set<() => void>();
    tell = () => act(() => all.forEach((f) => f()));
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb: () => void) { all.add(cb); }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (cb(0), 0));
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', heights);
    stop = installTextScale();
    // The status bar's inset is a calc() that jsdom doesn't work out: 12 px above and below, as with none.
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => ({ paddingTop: `${top}px`, paddingBottom: '12px', width: (el as HTMLElement).style.width || '288px', color: 'rgb(255, 255, 255)' }) as CSSStyleDeclaration);
  });
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', was);
  });
  const needs = (n: number) => { words = n; tell(); };

  it('a signal that comes and goes, words on one line or two: the page under it moves once', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} />);
    expect(pushed()).toBe('42px');
    needs(26);
    expect(pushed()).toBe('50px');
    for (const online of [true, false, true, false]) {
      rerender(<OfflineBanner isOnline={online} wasOffline={online} />);
      needs(online ? 18 : 26);
      expect(pushed()).toBe('50px');
      expect(screen.getByRole('status').offsetHeight).toBe(50);
    }
  });
  it.each([0, 24, 24.5, 36.5, 59.36, 47.727, 24.25, 30.499])('an inset of %d: settled at the first look, however many come after', (inset) => {
    top = inset + 12;
    render(<OfflineBanner isOnline={false} wasOffline={false} />);
    for (const need of [18, 26]) {
      needs(need);
      const [height, room] = [screen.getByRole('status').offsetHeight, pushed()];
      expect(Math.abs(height - (inset + 24 + need))).toBeLessThanOrEqual(0.5);
      for (let i = 0; i < 200; i++) tell();
      expect([screen.getByRole('status').offsetHeight, pushed()]).toEqual([height, room]);
    }
  });
  it('another width, or another text size: as high as its words need there', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} />);
    needs(26);
    screen.getByRole('status').style.width = '700px';
    needs(18);
    expect(pushed()).toBe('42px');
    size = 40;
    needs(60);
    expect(pushed()).toBe('84px');
    size = 20;
    needs(18);
    expect(pushed()).toBe('42px');
  });
  it('gone and back: from its words again', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} />);
    needs(26);
    rerender(<OfflineBanner isOnline wasOffline={false} />);
    expect(pushed()).toBe('');
    words = 18;
    rerender(<OfflineBanner isOnline={false} wasOffline={false} />);
    expect(pushed()).toBe('42px');
  });
});

describe('the bar’s own look', () => {
  it('offline and not sent: black with white words, never a warning color', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} />);
    const bar = screen.getByRole('status');
    expect(bar.className).toContain('bg-black text-white');
    expect(bar.className).not.toMatch(/warning/);
    expect(bar.querySelector('svg')).toBeTruthy();
  });
});

describe('in Live, the bar neither comes nor goes', () => {
  const Live = ({ song }: { song: string }) => (useShowsStageSong(song), null);
  const page = (online: boolean, song: string | null) => (
    <>
      <OfflineBanner isOnline={online} wasOffline={false} />
      {song && <Live song={song} />}
    </>
  );
  const pushed = () => document.documentElement.style.getPropertyValue('--offline-h');

  it('signal lost in a song, and still lost at the next ones: nothing ever moves', () => {
    const { rerender } = render(page(true, 'song 1'));
    rerender(page(false, 'song 1'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(pushed()).toBe('');
    // On stage the next song is read at once too: 42 px lower was a line lost (Quiet Live, Dec 26).
    rerender(page(false, 'song 2'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(pushed()).toBe('');
    rerender(page(true, 'song 2'));
    rerender(page(true, 'song 3'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(pushed()).toBe('');
  });
  it('Live opened with no signal: the bar stays to the end, only its words change', () => {
    const { rerender } = render(page(false, 'song 1'));
    const room = pushed();
    expect(room).not.toBe('');
    rerender(page(true, 'song 1'));
    rerender(page(true, 'song 2'));
    expect(screen.getByRole('status')).toHaveTextContent('Back online');
    expect(pushed()).toBe(room);
    rerender(page(true, null));
    expect(pushed()).toBe('');
  });
  it('out of Live it shows at once', () => {
    const { rerender } = render(page(true, 'song 1'));
    rerender(page(false, 'song 1'));
    rerender(page(false, null));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
  });
});

// Run 3 on GitHub (bell-count): "Back online" pushed the Inbox down 42 px for 3.5 s, and a tap on a row missed it.
describe('on every page, the bar waits for the next one', () => {
  const say = vi.fn();
  const bar = (online: boolean, page: string, more: Partial<React.ComponentProps<typeof OfflineBanner>> = {}) => (
    <OfflineBanner isOnline={online} wasOffline={online} page={page} onSay={say} {...more} />
  );
  const room = () => document.documentElement.style.getPropertyValue('--offline-h');
  afterEach(() => { say.mockClear(); vi.useRealTimers(); });

  it('signal lost with a page open: nothing moves, the words are said at once; the next page has the bar', () => {
    const { rerender } = render(bar(true, 'home', { wasOffline: false }));
    rerender(bar(false, 'home'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(room()).toBe('');
    expect(say).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledWith('You’re offline · showing saved info');
    rerender(bar(false, 'inbox'));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
    expect(room()).not.toBe('');
  });

  it('back online with the bar there: its room stays, only the words change; it leaves with the page', () => {
    vi.useFakeTimers();
    const { rerender } = render(bar(false, 'home'));
    const before = room();
    expect(before).not.toBe('');
    rerender(bar(true, 'home'));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('status')).toHaveTextContent('Back online · up to date');
    expect(room()).toBe(before);
    expect(say).not.toHaveBeenCalled();
    rerender(bar(true, 'inbox'));
    expect(room()).toBe('');
  });

  it('lost and back on the same page: both said, nothing ever moves', () => {
    const { rerender } = render(bar(true, 'home', { wasOffline: false }));
    rerender(bar(false, 'home'));
    rerender(bar(true, 'home'));
    expect(say.mock.calls.map((c) => c[0])).toEqual(['You’re offline · showing saved info', 'Back online · up to date']);
    expect(room()).toBe('');
  });

  it('a page opened just after the signal is back has no bar: it was said already', () => {
    const { rerender } = render(bar(false, 'home'));
    rerender(bar(true, 'home'));
    expect(screen.getByRole('status')).toHaveTextContent('Back online');
    rerender(bar(true, 'inbox'));
    expect(room()).toBe('');
    expect(say).not.toHaveBeenCalled();
  });

  it('the message never says the opposite of the bar', () => {
    const { rerender } = render(bar(true, 'home', { wasOffline: false }));
    rerender(bar(false, 'home'));
    rerender(bar(false, 'inbox'));
    // The bar is there: the message over the page goes.
    expect(say).toHaveBeenLastCalledWith(null);
  });

  it('the app comes back to the front: the bar is as it should be', () => {
    const { rerender } = render(bar(true, 'home', { wasOffline: false }));
    rerender(bar(false, 'home'));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
  });

  it('in Live it is Live that says it: no message over the song', () => {
    const Live = () => (useShowsStageSong('song 1'), null);
    const { rerender } = render(<>{bar(true, 'home', { wasOffline: false })}<Live /></>);
    rerender(<>{bar(false, 'home')}<Live /></>);
    expect(say).not.toHaveBeenCalled();
    expect(room()).toBe('');
    // The phone locked and unlocked between two lines: the words stay where they are.
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.queryByRole('status')).toBeNull();
    expect(room()).toBe('');
  });
});

// The list of small defects (12-30): the green bar stayed until the next page, loud, for as long as the page did.
describe('back online, the bar is calm and goes by itself', () => {
  afterEach(() => { vi.useRealTimers(); });
  const bar = (online: boolean, more: Partial<React.ComponentProps<typeof OfflineBanner>> = {}) => <OfflineBanner isOnline={online} wasOffline={online} page="home" {...more} />;
  const el = () => document.querySelector<HTMLElement>('.bw-offline-bar')!;
  const room = () => document.documentElement.style.getPropertyValue('--offline-h');
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  /** A loss just after the app came back is believed only if it lasts (onlineToSay.ts). */
  const lasts = () => wait(11_000);

  it('everything sent: a few seconds, then it is gone, and nothing on the page moves', () => {
    vi.useFakeTimers();
    // Lost on the page before: this one has the bar.
    const { rerender } = render(bar(true, { wasOffline: false, page: 'before' }));
    rerender(bar(false, { page: 'before', pendingCount: 1 }));
    lasts();
    rerender(bar(false, { pendingCount: 1 }));
    const before = room();
    rerender(bar(true, { pendingCount: 1 }));
    wait(1000);
    // Still sending: still said.
    expect(el().dataset.gone).toBeUndefined();
    rerender(bar(true));
    wait(2000);
    expect(el().dataset.gone).toBeUndefined();
    wait(3000);
    expect(el().dataset.gone).toBe('true');
    expect(el().className).toContain('invisible');
    expect(room()).toBe(before);
    // Calm while it is there: the page's own color, not a solid green block.
    expect(el().className).not.toMatch(/(^| )bg-success( |$)/);
    // Lost again on the same page: there again.
    rerender(bar(false));
    lasts();
    expect(el().dataset.gone).toBeUndefined();
  });

  it('rested, then something is sent: the bar is back to say it', () => {
    vi.useFakeTimers();
    const { rerender } = render(bar(true, { wasOffline: false, page: 'before' }));
    rerender(bar(false, { page: 'before' }));
    lasts();
    rerender(bar(false));
    rerender(bar(true));
    wait(5000);
    expect(el().dataset.gone).toBe('true');
    rerender(bar(true, { sent: { words: 'Back online · 1 change sent', at: 1 } }));
    expect(el().dataset.gone).toBeUndefined();
    expect(el()).toHaveTextContent('1 change sent');
    wait(5000);
    expect(el().dataset.gone).toBe('true');
  });

  it('rested, then work that isn’t leaving: the bar is back and stays', () => {
    vi.useFakeTimers();
    const { rerender } = render(bar(true, { wasOffline: false, page: 'before' }));
    rerender(bar(false, { page: 'before' }));
    lasts();
    rerender(bar(false));
    rerender(bar(true));
    wait(5000);
    rerender(bar(true, { pendingCount: 1, retryLaterCount: 1 }));
    wait(31_000);
    expect(el().dataset.gone).toBeUndefined();
    expect(el()).toHaveTextContent('Not sent yet: 1 change');
  });

  it('in Live, over a song: the signal back shows nothing', () => {
    vi.useFakeTimers();
    const Song = () => (useShowsStageSong('song 1'), null);
    const page = (online: boolean, live = true) => <><OfflineBanner isOnline={online} wasOffline={online} />{live && <Song />}</>;
    const { rerender } = render(page(true, false));
    rerender(page(false, false));
    lasts();
    rerender(page(false));
    rerender(page(true));
    expect(el().dataset.gone).toBe('true');
  });
});
