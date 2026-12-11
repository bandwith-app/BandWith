import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { BandsLoadError } from '../BandsLoadError';

// Owner, 12-11: opened with no internet on a phone where the bands were never
// saved, the screen said "Can’t load your bands · Check your connection", and
// its "Sign out" was the way to the sign-in screen. Now it says what happens
// and opens by itself once the signal is back.

let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the bands screen with no internet', () => {
  it('says the bands come once back online, not to check the connection', () => {
    online = false;
    render(<BandsLoadError onRetry={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByText('No internet')).toBeTruthy();
    expect(screen.getByText(/as soon as you’re back online/)).toBeTruthy();
  });

  it('tries again by itself when the signal comes back', async () => {
    online = false;
    const retry = vi.fn();
    render(<BandsLoadError onRetry={retry} onSignOut={vi.fn()} />);
    expect(retry).not.toHaveBeenCalled();
    online = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('online: the server problem text, as before', () => {
    render(<BandsLoadError onRetry={vi.fn()} onSignOut={vi.fn()} />);
    expect(screen.getByText('Can’t load your bands')).toBeTruthy();
  });
});
