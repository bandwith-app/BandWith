import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';

// On launch the band list comes from the copy saved on the device and from
// the server, asked for at the same time. The server's answer wins whichever
// comes first: a member removed from their only band saw it again when the
// saved copy was read last (e2e guided-tour solo, run 50917735629).
type Answer = { data: unknown[] | null; error: Error | null };
const h = vi.hoisted(() => ({
  auth: { isAuthenticated: true, user: { id: 'u' } as { id: string } | null },
  cache: [] as ((v: unknown) => void)[],
  server: [] as ((v: unknown) => void)[],
  refresh: null as null | (() => unknown),
}));
vi.mock('../AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('../offline/storage', () => ({
  getOfflineItem: vi.fn((key: string) =>
    key.includes('bands_context') ? new Promise((r) => { h.cache.push(r); }) : Promise.resolve(null)),
  setOfflineItem: vi.fn(async () => {}),
  getCacheKey: (...parts: unknown[]) => parts.join(':'),
  syncCachedRoles: vi.fn(async () => false),
}));
vi.mock('../services/pricing', () => ({ getBandPricing: vi.fn(async () => ({})) }));
vi.mock('../services/bands', () => ({
  getBands: vi.fn(() => new Promise((r) => { h.server.push(r); })),
  getBand: vi.fn(),
}));
vi.mock('../services/notifications', () => ({ subscribeToNotifications: () => () => {} }));
vi.mock('../appResume', () => ({ onAppResume: () => () => {} }));

import { BandProvider, useBand } from '../BandContext';

function Shown() {
  const { bands, selectedBand, loading, refreshBands } = useBand();
  h.refresh = refreshBands;
  return <p data-testid="shown">{loading ? 'loading' : `${selectedBand?.name ?? 'none'} of ${bands.length}`}</p>;
}
const shown = () => screen.getByTestId('shown').textContent;
const band = (id: string, name: string) => ({ id, name, user_role: 'admin', members: [] });
const saved = [band('old', 'Velvet Static')];

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const cacheRead = async (value: unknown) => {
  h.cache.splice(0).forEach((r) => r(value));
  await settle();
};
const serverAnswers = async (answer: Answer) => {
  h.server.splice(0).forEach((r) => r(answer));
  await settle();
};

beforeEach(() => {
  h.auth = { isAuthenticated: true, user: { id: 'u' } };
  h.cache = [];
  h.server = [];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the saved band list never overrides the server', () => {
  it('no band on the server, then the saved copy: no band', async () => {
    render(<BandProvider><Shown /></BandProvider>);
    await serverAnswers({ data: [], error: null });
    expect(shown()).toBe('none of 0');
    await cacheRead(saved);
    expect(shown()).toBe('none of 0');
  });

  it('the saved copy first shows at once, then the server clears it', async () => {
    render(<BandProvider><Shown /></BandProvider>);
    await cacheRead(saved);
    expect(shown()).toBe('Velvet Static of 1');
    await serverAnswers({ data: [], error: null });
    expect(shown()).toBe('none of 0');
  });

  it('a request that failed is no answer: the saved copy shows while it is tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<BandProvider><Shown /></BandProvider>);
    // Tried again in 500 ms: until then only the launch read can show the band.
    await serverAnswers({ data: null, error: new Error('Failed to fetch') });
    await cacheRead(saved);
    expect(shown()).toBe('Velvet Static of 1');
  });

  it('no network and the request failed before the saved copy was read: it still shows', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<BandProvider><Shown /></BandProvider>);
    await serverAnswers({ data: null, error: new Error('No signal') });
    await cacheRead(saved);
    expect(shown()).toBe('Velvet Static of 1');
  });

  it('no band on the server, then a refresh that fails: an old saved copy stays away', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<BandProvider><Shown /></BandProvider>);
    await serverAnswers({ data: [], error: null });
    await cacheRead(null);
    await act(async () => { void h.refresh?.(); });
    await serverAnswers({ data: null, error: new Error('No signal') });
    // The list saved on the device was not brought up to date in time.
    await cacheRead(saved);
    expect(shown()).toBe('none of 0');
  });

  it('no network, the saved copy first: it shows, and the failed request leaves it there', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<BandProvider><Shown /></BandProvider>);
    await cacheRead(saved);
    expect(shown()).toBe('Velvet Static of 1');
    await serverAnswers({ data: null, error: new Error('No signal') });
    await cacheRead(saved);
    expect(shown()).toBe('Velvet Static of 1');
  });

  it('a request that timed out is no answer: the saved copy read later still shows', async () => {
    vi.useFakeTimers();
    try {
      render(<BandProvider><Shown /></BandProvider>);
      // Past BANDS_WAIT_MS with no answer from the server: the retry screen.
      await act(async () => { await vi.advanceTimersByTimeAsync(12_500); });
      expect(shown()).toBe('none of 0');
      h.cache.splice(0).forEach((r) => r(saved));
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
      expect(shown()).toBe('Velvet Static of 1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('another account on this device still gets its own saved copy', async () => {
    const view = render(<BandProvider><Shown /></BandProvider>);
    await serverAnswers({ data: [], error: null });
    await cacheRead(null);
    h.auth = { isAuthenticated: true, user: { id: 'other' } };
    view.rerender(<BandProvider><Shown /></BandProvider>);
    await settle();
    await cacheRead([band('b2', 'Harbor Lights')]);
    expect(shown()).toBe('Harbor Lights of 1');
  });

  it('signed out and in again, the saved copy shows before the server answers', async () => {
    const view = render(<BandProvider><Shown /></BandProvider>);
    await serverAnswers({ data: [], error: null });
    await cacheRead(null);
    h.auth = { isAuthenticated: false, user: null };
    view.rerender(<BandProvider><Shown /></BandProvider>);
    await settle();
    h.auth = { isAuthenticated: true, user: { id: 'u' } };
    view.rerender(<BandProvider><Shown /></BandProvider>);
    await settle();
    await cacheRead(saved);
    expect(shown()).toBe('Velvet Static of 1');
  });
});
