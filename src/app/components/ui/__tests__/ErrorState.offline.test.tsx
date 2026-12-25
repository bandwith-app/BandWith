import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ErrorState } from '../ErrorState';

/**
 * Offline phase 1 (owner, 12-11): no dead ends with no signal. Something
 * never saved on this phone (a gig opened from a notification) says it shows
 * up once back online, and loads by itself then, instead of "Couldn't load
 * this · check your connection".
 */
const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
afterEach(() => {
  cleanup();
  setOnline(true);
});

describe('an error screen with no signal', () => {
  it('says it isn’t on this phone yet and comes once back online', () => {
    setOnline(false);
    render(<ErrorState body="TypeError: Failed to fetch" onRetry={() => {}} onBack={() => {}} />);
    expect(screen.getByText('Not on this device yet')).toBeInTheDocument();
    expect(screen.getByText('It shows up here as soon as you’re back online.')).toBeInTheDocument();
    expect(screen.queryByText(/Failed to fetch/)).toBeNull();
  });

  it('tries again by itself when the signal comes back', () => {
    setOnline(false);
    const retry = vi.fn();
    render(<ErrorState onRetry={retry} />);
    setOnline(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('online: unchanged', () => {
    render(<ErrorState onRetry={() => {}} />);
    expect(screen.getByText("Couldn't load this")).toBeInTheDocument();
  });

  it('a screen that is not about the network (no Try again) keeps its words offline', () => {
    setOnline(false);
    render(<ErrorState title="This gig was deleted" body="Ask the band leader." onBack={() => {}} />);
    expect(screen.getByText('This gig was deleted')).toBeInTheDocument();
  });
});
