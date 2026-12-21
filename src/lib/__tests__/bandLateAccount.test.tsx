import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';

// A band request asked for one account and answered after they signed out, or
// after somebody else signed in on the same phone: the second person saw the
// first one's band and members.
const h = vi.hoisted(() => ({
  auth: { isAuthenticated: true, user: { id: 'A' } as { id: string } | null },
  server: [] as ((v: unknown) => void)[],
  saved: {} as Record<string, unknown>,
  written: [] as [string, unknown][],
  roles: [] as string[],
  refresh: null as null | (() => unknown),
  select: null as null | ((id: string) => unknown),
  oneBand: null as null | ((v: unknown) => void),
  seen: [] as string[],
}));
vi.mock('../AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('../offline/storage', () => ({
  getOfflineItem: vi.fn(async (key: string) => h.saved[key] ?? null),
  setOfflineItem: vi.fn(async (key: string, v: unknown) => { h.written.push([key, v]); }),
  getCacheKey: (...parts: unknown[]) => parts.join(':'),
  syncCachedRoles: vi.fn(async (id: string) => { h.roles.push(id); return false; }),
}));
vi.mock('../services/pricing', () => ({ getBandPricing: vi.fn(async () => ({})) }));
vi.mock('../services/bands', () => ({
  getBands: vi.fn(() => new Promise((r) => { h.server.push(r); })),
  getBand: vi.fn(() => new Promise((r) => { h.oneBand = r; })),
}));
vi.mock('../services/notifications', () => ({ subscribeToNotifications: () => () => {} }));
vi.mock('../appResume', () => ({ onAppResume: () => () => {} }));

import { BandProvider, useBand } from '../BandContext';

function Shown() {
  const { bands, selectedBand, loading, isAdmin, refreshBands, selectBand } = useBand();
  h.refresh = refreshBands;
  h.select = selectBand;
  const text = `${loading ? 'loading ' : ''}${selectedBand?.name ?? 'none'} of ${bands.length}${isAdmin ? ' admin' : ''}`;
  h.seen.push(`${h.auth.user?.id ?? '-'}: ${text}`);
  return <p data-testid="shown">{text}</p>;
}
const tree = () => <BandProvider><Shown /></BandProvider>;
const shown = () => screen.getByTestId('shown').textContent;
const band = (id: string, name: string) => ({ id, name, user_role: 'admin', members: [{ user_id: 'x' }] });
const ofA = band('bA', 'Velvet Static');
const ofB = band('bB', 'Harbor Lights');
const settle = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const answer = async (i: number, v: unknown) => { h.server[i](v); await settle(); };
const be = async (view: ReturnType<typeof render>, id: string | null) => {
  h.auth = { isAuthenticated: !!id, user: id ? { id } : null };
  view.rerender(tree());
  await settle();
};
const ok = (...b: unknown[]) => ({ data: b, error: null });
const failed = { data: null, error: new Error('No signal') };

beforeEach(() => {
  Object.assign(h, { auth: { isAuthenticated: true, user: { id: 'A' } }, server: [], saved: {}, written: [], roles: [], oneBand: null, seen: [] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a band list asked for another account', () => {
  it('answered after A signed out, and B’s own request fails: B sees no band of A’s', async () => {
    const view = render(tree());
    await settle();
    await be(view, null);
    await answer(0, ok(ofA));
    expect(shown()).toBe('none of 0');
    await be(view, 'B');
    await answer(1, failed);
    expect(shown()).toBe('none of 0');
    // Nor is it saved again after the sign-out emptied the device.
    expect(h.written.filter(([k]) => k.startsWith('A:'))).toEqual([]);
    expect(h.roles).toEqual([]);
  });

  it('answered after B’s: B keeps their own band and is not left loading', async () => {
    const view = render(tree());
    await settle();
    await be(view, 'B');
    await answer(1, ok(ofB));
    expect(shown()).toBe('Harbor Lights of 1 admin');
    await answer(0, ok(ofA));
    expect(shown()).toBe('Harbor Lights of 1 admin');
  });

  it('that fails after B signed in: no error and no saved band of A’s for B', async () => {
    const view = render(tree());
    await settle();
    await be(view, 'B');
    h.saved['A:global:bands_context'] = [ofA];
    await answer(0, failed);
    expect(shown()).toBe('loading none of 0');
    await answer(1, ok(ofB));
    expect(shown()).toBe('Harbor Lights of 1 admin');
  });

  it('tried again after a lost connection: not asked under B’s session', async () => {
    const view = render(tree());
    await settle();
    await answer(0, { data: null, error: new Error('Failed to fetch') });
    await be(view, 'B');
    const asked = h.server.length;
    await settle(600);
    expect(h.server.length).toBe(asked);
  });

  it('B signs in over A with no sign-out: A’s band is never shown to B', async () => {
    const view = render(tree());
    await settle();
    await answer(0, ok(ofA));
    expect(shown()).toBe('Velvet Static of 1 admin');
    h.saved['B:global:bands_context'] = [ofB];
    await be(view, 'B');
    expect(shown()).toBe('Harbor Lights of 1 admin');
    // Not even in the first drawing after the switch.
    expect(h.seen.filter((s) => s.startsWith('B:') && s.includes('Velvet'))).toEqual([]);
  });

  it('A and B share a band: B opens on the one B had open, not on A’s', async () => {
    const view = render(tree());
    await settle();
    await answer(0, ok(ofA));
    h.saved['B:global:selected_band_id'] = 'bB';
    await be(view, 'B');
    await answer(1, ok(ofA, ofB));
    expect(shown()).toBe('Harbor Lights of 2 admin');
  });

  it('one band opened by A and answered after B signed in: not opened for B', async () => {
    const view = render(tree());
    await settle();
    await answer(0, ok(ofA));
    await act(async () => { void h.select?.('other'); });
    await be(view, 'B');
    await answer(1, ok(ofB));
    h.oneBand?.({ data: band('other', 'A’s other band'), error: null });
    await settle();
    expect(shown()).toBe('Harbor Lights of 1 admin');
  });
});
