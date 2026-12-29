/**
 * 307 (owner, Dec 22): the gig page folds Rider & stage when the gig goes
 * without it, and never hides what this gig has: a stage made on it, or a rider
 * the page could not read.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, waitFor, fireEvent } from '@testing-library/react';

type Reply = { data: unknown; error: { message: string } | null };
const server = vi.hoisted(() => ({ stage: null as unknown, rider: null as unknown, down: false, stageDown: false, hold: null as Promise<void> | null }));
vi.mock('@/lib/supabase', () => {
  const chain = (answer: () => Promise<Reply>) => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' ? (ok: any, no: any) => answer().then(ok, no) : b),
      apply: () => b,
    });
    return b;
  };
  const reply = async (data: unknown, down = false): Promise<Reply> => {
    await server.hold;
    return server.down || down ? { data: null, error: { message: 'Failed to fetch' } } : { data, error: null };
  };
  const api: Record<string, unknown> = {
    from: (table: string) => chain(() => (table === 'event_stage' ? reply(server.stage, server.stageDown) : Promise.resolve({ data: null, error: null }))),
    rpc: (fn: string) => chain(() => (fn === 'bw_event_rider' ? reply(server.rider) : Promise.resolve({ data: null, error: null }))),
  };
  const other = chain(() => Promise.resolve({ data: null, error: null }));
  return { supabase: new Proxy(api, { get: (t, p) => (p in t ? t[p as string] : other) }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: [{ userId: 'u-1', name: 'Marcus Reed', initials: 'MR', role: 'Drums', fee: 450, status: 'confirmed', paidAt: null }],
    loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));
const createContract = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/contracts', async (real) => ({ ...(await real<object>()), createContract }));
const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/eventEdits', async (real) => ({ ...(await real<object>()), saveEventFields: save }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const MADE = '2026-11-02T10:00:00.123456+00:00';
const gig = (notNeeded?: string[]): EventData => ({
  id: 1, eventId: 'evt-1', eventType: 'gig', band_id: 'band-1', title: 'Harbor Lights', status: 'CONFIRMED', date: '2099-12-12', time: '21:00',
  location: 'Harbor Lights Bar, Hoboken', price: '3000', members: [], color: '#000', createdAt: MADE, notNeeded,
});
const stage = (updated_at: string | null, revision = 0) => ({
  plots: [{ id: 'a', name: 'Harbor plot', width_m: 7.3, depth_m: 4.9, items: [{ id: 'i', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.2 }] }],
  inputs: [], input_details: {}, plot_extras: {}, monitor_mixes: [], show_info: {}, mixer: 'XR18', band_brings: [], venue_provides: [], venue_agreed: false,
  revision, agreed_reset_at: null, updated_at,
});
const show = (notNeeded?: string[], isAdmin = true) => render(<EventDetail onClose={vi.fn()} isAdmin={isAdmin} currentUserId="u-1" event={gig(notNeeded)} />);
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const section = () => screen.queryByRole('button', { name: 'OPEN: RIDER & STAGE', hidden: true });
const folded = () => screen.queryByTestId('rider-folded');
const check = () => document.querySelector<HTMLElement>('[data-readiness="rider"]');

beforeEach(() => {
  Object.assign(server, { stage: null, rider: null, down: false, stageDown: false, hold: null });
  save.mockReset().mockImplementation(async (_id: string, e: { updates: object }) => ({ error: null, row: e.updates }));
});
afterEach(cleanup);

describe('Rider & stage on a gig that goes without', () => {
  it('nothing of this gig’s in it: it folds after Skip', async () => {
    show();
    await settle();
    expect(section()).not.toBeNull();
    // 2.0: the list of what is open is behind the page's button.
    fireEvent.click(screen.getByRole('button', { name: /See what’s open$/ }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Skip: Rider & stage/ })));
    await waitFor(() => expect(folded()).not.toBeNull());
    expect(section()).toBeNull();
  });

  it('a stage plot made on this gig (its first save, revision 0) stays visible after Skip', async () => {
    server.stage = stage('2026-11-05T18:00:00+00:00');
    show();
    await settle();
    // 2.0: the list of what is open is behind the page's button.
    fireEvent.click(screen.getByRole('button', { name: /See what’s open$/ }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Skip: Rider & stage/ })));
    await settle();
    expect(check()?.dataset.state).toBe('not-needed');
    expect(section()).not.toBeNull();
    expect(folded()).toBeNull();
  });

  it('…and a member still sees it', async () => {
    server.stage = stage('2026-11-05T18:00:00+00:00');
    show(['rider'], false);
    await settle();
    // Who plays it has it as a row of "The band".
    expect(screen.getByTestId('row-rider')).toBeTruthy();
  });

  it('only the band rider’s copy, made with the gig: it folds', async () => {
    server.stage = stage(MADE);
    show(['rider']);
    await settle();
    expect(folded()).not.toBeNull();
    expect(section()).toBeNull();
  });

  it('the copy changed since, or a time that can’t be told: it stays', async () => {
    server.stage = stage(MADE, 1);
    show(['rider']);
    await settle();
    expect(section()).not.toBeNull();
    cleanup();
    server.stage = stage(null);
    show(['rider']);
    await settle();
    expect(section()).not.toBeNull();
  });

  it('no signal: a rider that may exist is never called "not needed", and the section stays', async () => {
    server.down = true;
    show(['rider']);
    await settle();
    expect(section()).not.toBeNull();
    expect(folded()).toBeNull();
    expect(screen.queryByText(/not needed/i)).toBeNull();
    expect(check()).toBeNull();
  });

  it.each([
    ['only the stage could not be read', { stageDown: true }],
    ['nothing could be read', { down: true }],
  ])('%s, then Create rider: the section stays while it saves and with the rider in it', async (_what, off) => {
    Object.assign(server, off);
    show(['rider']);
    await settle();
    Object.assign(server, { down: false, stageDown: false });
    let made!: () => void;
    createContract.mockReset().mockImplementation(() => new Promise((r) => (made = () => r({ data: { id: 'r1' }, error: null }))));
    // A phone opens it in its own page.
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'OPEN: RIDER & STAGE' })));
    // Not read is not "none": a second rider is never offered before the first one is looked for again.
    if ('down' in off) {
      expect(screen.queryByRole('button', { name: 'CREATE RIDER' })).toBeNull();
      await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]));
    }
    await act(async () => void fireEvent.click((await screen.findAllByRole('button', { name: 'CREATE RIDER' }))[0]));
    expect(createContract).toHaveBeenCalledTimes(1);
    // Read again, this gig really has none yet: the page behind folds until the rider is in it.
    if (!('down' in off)) expect(section()).not.toBeNull();
    server.rider = { id: 'r1', title: 'Technical rider', version: 1, status: 'draft' };
    await act(async () => made());
    await settle();
    expect(section()).not.toBeNull();
    expect(folded()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /See what’s open$/ }));
    expect(check()?.textContent).toContain('Rider v1 · not sent yet');
  });

  it('while it loads neither shows, so nothing jumps', async () => {
    let go!: () => void;
    server.hold = new Promise((r) => (go = r));
    show(['rider']);
    expect([section(), folded()]).toEqual([null, null]);
    await settle();
    expect([section(), folded()]).toEqual([null, null]);
    await act(async () => void go());
    await waitFor(() => expect(folded()).not.toBeNull());
  });
});
