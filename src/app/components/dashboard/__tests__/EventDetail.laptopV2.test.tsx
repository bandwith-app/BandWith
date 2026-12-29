import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, waitFor } from '@testing-library/react';

// Duo in Laptop pose with Stage mode open: live v2 off keeps the floor wedge
// (FloorWedgeMode, unchanged); live v2 on gives Stage mode's own deck instead.
const rows = vi.hoisted(() => ({
  'sl-a': [{ song: { title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m', bpm: 84, lyrics: '# Verse\n[F#m]Avenue lights at closing time' } }],
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import { computePosture, updatePosture, LAPTOP_POSE_PREF, SETTLE_MS } from '@/lib/posture';
import { LIVE_V2_DEVICE_KEY } from '@/lib/liveV2';
import type { EventData } from '../EventCard';


const gig = (eventId: string, setlistId: string): EventData => ({
  id: 1,
  eventId,
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'The Loft, Brooklyn',
  price: '2400',
  members: [],
  color: '#000',
  setlistId,
});

afterEach(() => {
  cleanup();
  act(() => {
    updatePosture(computePosture({ viewport: { w: 393, h: 852 } }));
  });
  localStorage.removeItem(LAPTOP_POSE_PREF);
  localStorage.removeItem(LIVE_V2_DEVICE_KEY);
});

/** The iPhone Duo folded like a laptop (as StageMode.voicesOffline.test). */
const tabletop = () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => {
    updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' }));
  });
  act(() => {
    vi.advanceTimersByTime(SETTLE_MS);
  });
  vi.useRealTimers();
};

const wedge = () => document.querySelector('.bw-fold-display[aria-label="Now playing"]');
const v2Deck = () => document.querySelector('.bw-fold-deck [data-v2-laptop-deck]');
const splits = () => document.querySelectorAll('.bw-fold-split').length;

describe('EventDetail in Laptop pose', () => {
  it('live v2 off: the floor wedge, as before', async () => {
    localStorage.setItem(LIVE_V2_DEVICE_KEY, 'off');
    tabletop();
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={gig('evt-a', 'sl-a')} startInStage />);
    await waitFor(() => expect(wedge()).not.toBeNull());
    expect(v2Deck()).toBeNull();
    expect(splits()).toBe(1);
  });

  it('live v2 on: no floor wedge; Stage mode\'s own deck (one fold split only)', async () => {
    tabletop();
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={gig('evt-a', 'sl-a')} startInStage />);
    await waitFor(() => expect(v2Deck()).not.toBeNull());
    expect(wedge()).toBeNull();
    expect(splits()).toBe(1);
  });

  it('the head of a gig is the one of every screen, and its times are said once, on its day and before', () => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const loadIns = () => screen.queryAllByText('LOAD-IN').length;
    tabletop();
    const { unmount } = render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={{ ...gig('evt-a', 'sl-a'), date: today, time: '23:59' }} />);
    expect(document.querySelector('[data-testid="gig-day-card"]')).not.toBeNull();
    expect(document.querySelector('.bw-ed-times-hero')).toBeNull();
    expect(loadIns()).toBeLessThanOrEqual(1);
    unmount();
    render(<EventDetail onClose={vi.fn()} isAdmin={false} currentUserId="u-1" event={{ ...gig('evt-a', 'sl-a'), loadInTime: '17:00' }} />);
    // Another day: the big date, as on a phone, and the times once, with the setlist on the flat half.
    expect(document.querySelector('.bw-ed-hero [data-big-date], .bw-ed-hero [aria-label*="2099"]')).not.toBeNull();
    expect(document.querySelector('.bw-ed-times-hero')).toBeNull();
    expect(loadIns()).toBe(1);
  });
});
