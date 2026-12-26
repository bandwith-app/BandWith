import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { OfflineBanner } from '../OfflineBanner';
import { useShowsStageSong } from '@/lib/stageSong';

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

  it('back online: says they are being sent, and the button sends them now', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={1} onSyncNow={() => {}} />);
    rerender(<OfflineBanner isOnline wasOffline pendingCount={1} onSyncNow={() => {}} />);
    expect(screen.getByText('Back online · sending 1 change')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send now' })).toBeInTheDocument();
    expect(document.body.innerHTML).not.toMatch(/sync/i);
  });

  it('back online: counts only the changes sent now; one waiting for its retry is "sent shortly"', () => {
    const { rerender } = render(<OfflineBanner isOnline={false} wasOffline={false} pendingCount={1} retryLaterCount={1} onSyncNow={() => {}} />);
    rerender(<OfflineBanner isOnline wasOffline pendingCount={1} retryLaterCount={1} onSyncNow={() => {}} />);
    expect(screen.getByText('Back online · 1 change will be sent shortly')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sending/i);
    // The button still sends it straight away.
    expect(screen.getByRole('button', { name: 'Send now' })).toBeInTheDocument();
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
    expect(screen.getByText('You’re offline · showing what’s saved on this device')).toBeInTheDocument();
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

describe('the bar’s own look', () => {
  it('offline and not sent: black with white words, never a warning color', () => {
    render(<OfflineBanner isOnline={false} wasOffline={false} />);
    const bar = screen.getByRole('status');
    expect(bar.className).toContain('bg-black text-white');
    expect(bar.className).not.toMatch(/warning/);
    expect(bar.querySelector('svg')).toBeTruthy();
  });
});

describe('in Live, the bar waits for the next song', () => {
  const Live = ({ song }: { song: string }) => (useShowsStageSong(song), null);
  const page = (online: boolean, song: string | null) => (
    <>
      <OfflineBanner isOnline={online} wasOffline={false} />
      {song && <Live song={song} />}
    </>
  );
  const pushed = () => document.documentElement.style.getPropertyValue('--offline-h');

  it('signal lost in a song: nothing moves until the next one', () => {
    const { rerender } = render(page(true, 'song 1'));
    rerender(page(false, 'song 1'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(pushed()).toBe('');
    rerender(page(false, 'song 2'));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
    // Back in the middle of song 2: the bar stays where it is, with the true words.
    rerender(page(true, 'song 2'));
    expect(screen.getByRole('status')).toHaveTextContent('Back online');
    expect(pushed()).not.toBe('');
  });
  it('out of Live it shows at once', () => {
    const { rerender } = render(page(true, 'song 1'));
    rerender(page(false, 'song 1'));
    rerender(page(false, null));
    expect(screen.getByRole('status')).toHaveTextContent('You’re offline');
  });
});
