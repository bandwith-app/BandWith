import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from '../ErrorBoundary';
import { ErrorState } from '../ErrorState';
import { installStaleBuildReload } from '@/lib/staleBuildReload';

const Boom: React.FC<{ value: unknown }> = ({ value }) => <p>{value as React.ReactNode}</p>;

describe('ErrorBoundary', () => {
  // The crash is made on purpose here: the browser doesn't report it as one of the app's.
  const expected = (e: ErrorEvent) => e.preventDefault();
  beforeEach(() => window.addEventListener('error', expected));
  afterEach(() => {
    window.removeEventListener('error', expected);
    vi.restoreAllMocks();
  });

  it('shows the fallback instead of blanking, and tries again on new data', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(
      <ErrorBoundary resetKey="bad" fallback={<span>fallback shown</span>}>
        <Boom value={{ en: 'Verse' }} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('fallback shown')).toBeTruthy();
    rerender(
      <ErrorBoundary resetKey="good" fallback={<span>fallback shown</span>}>
        <Boom value="Verse" />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Verse')).toBeTruthy();
  });

  it('reloading onto a new web release: no "Something went wrong" flash', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const stop = installStaleBuildReload({ reload: () => {}, now: () => 1_000_000, native: false });
    window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    render(
      <ErrorBoundary fallback="app">
        <Boom value={{ en: 'Verse' }} />
      </ErrorBoundary>,
    );
    expect(screen.queryByText('Something went wrong')).toBeNull();
    stop();
    sessionStorage.clear();
  });

  const page = (error: Error) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Page = () => {
      throw error;
    };
    render(
      <ErrorBoundary fallback="app">
        <Page />
      </ErrorBoundary>,
    );
  };

  it('a page whose file did not arrive is the shared "did not load" screen, with Reload', () => {
    page(new TypeError('Failed to fetch dynamically imported module: https://app.example/assets/Money.js'));
    expect(screen.getByRole('heading', { name: 'Couldn\'t load this' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });

  it('with no signal it says so, and Reload is still there', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    page(new TypeError('Importing a module script failed.'));
    expect(screen.getByText('It shows up here as soon as you’re back online.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('a page that broke is not blamed on the signal', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    page(new Error('Cannot read properties of undefined'));
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.queryByText('It shows up here as soon as you’re back online.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('back online: it tries again by itself only for what did not arrive', () => {
    const again = vi.fn();
    const { rerender } = render(<ErrorState onRetry={again} anySignal />);
    window.dispatchEvent(new Event('online'));
    expect(again).not.toHaveBeenCalled();
    rerender(<ErrorState onRetry={again} />);
    window.dispatchEvent(new Event('online'));
    expect(again).toHaveBeenCalledTimes(1);
  });
});
