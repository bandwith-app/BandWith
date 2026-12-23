import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { installStaleBuildReload, LEAVING_WAIT_MS, STALE_RELOAD_KEY } from '@/lib/staleBuildReload';
import { ErrorBoundary } from '../ErrorBoundary';
import { lazyLayer, lazyScreen } from '../lazyLayer';

/**
 * CI 2026-12-10 (run 48543407432, duo-book, WebKit): a page reload cancelled
 * AuthenticatedApp while it was loading. The stale build guard asked Vite not
 * to throw, so Vite's import() gave `undefined` and React.lazy broke on it:
 * "i is not an Object. (evaluating '"default"in i')".
 */

/** What Vite's loader does when a file of the app cannot load (vite:preloadError). */
const viteImport = async (file: Promise<unknown>): Promise<any> => {
  try {
    return await file;
  } catch (err) {
    const e = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(e);
    if (!e.defaultPrevented) throw err;
    return undefined;
  }
};
const cancelled = () => viteImport(Promise.reject(new TypeError('Importing a module script failed.')));
const Page: React.FC = () => <p>the page</p>;

let stop: () => void = () => {};
let reloads = 0;
let uncaught: string[] = [];
const onError = (e: ErrorEvent) => {
  uncaught.push(String(e.message));
  e.preventDefault();
};

beforeEach(() => {
  sessionStorage.clear();
  reloads = 0;
  uncaught = [];
  stop = installStaleBuildReload({ reload: () => reloads++, native: false });
  window.addEventListener('error', onError);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  stop();
  window.removeEventListener('error', onError);
  vi.restoreAllMocks();
});

const show = async (Part: React.ComponentType) => {
  const onFail = <p>failed</p>;
  render(
    <ErrorBoundary fallback={onFail}>
      <React.Suspense fallback={<p>loading</p>}>
        <Part />
      </React.Suspense>
    </ErrorBoundary>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
};

/** The reload comes a moment later: a page being left cancels its files the same way. */
const untilReload = () => act(async () => { await new Promise((r) => setTimeout(r, LEAVING_WAIT_MS + 50)); });

describe('a screen whose file fails while the page reloads onto the new build', () => {
  it('lazyScreen keeps its loading state: no error thrown, one reload', async () => {
    await show(lazyScreen<typeof Page>(cancelled));
    expect(uncaught).toEqual([]);
    expect(screen.getByText('loading')).toBeInTheDocument();
    await untilReload();
    expect(reloads).toBe(1);
    expect(uncaught).toEqual([]);
    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('lazyLayer does the same, also when the screen is picked out of its file', async () => {
    const Layer = lazyLayer<typeof Page>(() => cancelled().then((m) => ({ default: m.Page })));
    await show(Layer);
    expect(screen.queryByText('failed')).toBeNull();
    await untilReload();
    expect(reloads).toBe(1);
    expect(uncaught).toEqual([]);
    expect(screen.queryByText('failed')).toBeNull();
  });

  it('failing again right after the reload is a real fault: the error shows', async () => {
    sessionStorage.setItem(STALE_RELOAD_KEY, String(Date.now() - 5_000));
    await show(lazyScreen<typeof Page>(cancelled));
    expect(reloads).toBe(0);
    expect(screen.getByText('failed')).toBeInTheDocument();
  });

  it('a file that loads shows its screen', async () => {
    await show(lazyScreen(() => viteImport(Promise.resolve({ default: Page }))));
    expect(reloads).toBe(0);
    expect(screen.getByText('the page')).toBeInTheDocument();
  });
});
