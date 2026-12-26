import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from '../ErrorBoundary';
import { installStaleBuildReload } from '@/lib/staleBuildReload';

const Boom: React.FC<{ value: unknown }> = ({ value }) => <p>{value as React.ReactNode}</p>;

describe('ErrorBoundary', () => {
  // The crash is made on purpose here: the browser doesn't report it as one of the app's.
  const expected = (e: ErrorEvent) => e.preventDefault();
  beforeEach(() => window.addEventListener('error', expected));
  afterEach(() => window.removeEventListener('error', expected));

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
});
