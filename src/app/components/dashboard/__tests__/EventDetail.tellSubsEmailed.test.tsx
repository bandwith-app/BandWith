import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, waitFor, within } from '@testing-library/react';

// 298 emails a gig's new date, time or place to the subs with no account. The
// "Tell the subs" sheet still listed them all: the admin wrote to people we had
// already emailed. Now only those our email does not reach. Made-up people.
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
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
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useEventCalendarToken: () => ({ token: null, loading: false, legacy: false }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));
const requests = vi.fn();
const subs = vi.fn();
const results = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: (...a: unknown[]) => requests(...a),
  listDeputies: (...a: unknown[]) => subs(...a),
  latestSubEmails: (...a: unknown[]) => results(...a),
}));
// The edit sheet's own save is tested apart: here, what the page does after it.
const edit = vi.hoisted(() => ({ saved: null as null | ((patch: Record<string, unknown>) => boolean | void) }));
vi.mock('@/app/components/event/edit/useOverviewEdit', async (orig) => {
  const mod = await orig<typeof import('@/app/components/event/edit/useOverviewEdit')>();
  return {
    ...mod,
    useOverviewEdit: (opts: Parameters<typeof mod.useOverviewEdit>[0]) => {
      edit.saved = opts.onFieldsSaved ?? null;
      return mod.useOverviewEdit(opts);
    },
  };
});

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev: EventData = {
  id: 1, eventId: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e01', eventType: 'gig', band_id: 'band-1', title: 'Harbor Lights', status: 'CONFIRMED',
  date: '2099-12-12', time: '21:00', location: 'Harbor Lights Bar, Hoboken', price: '3000', members: [], color: '#000',
};
const sam = { id: 'd1', name: 'Sam Okafor', email: null, phone: '+12015550123', user_id: null };
const ivo = { id: 'd2', name: 'Ivo M.', email: 'ivo@example.com', phone: null, user_id: null };
const asked = (id: string, deputy_id: string) => ({ id, deputy_id, status: 'available', closed_reason: null, fee_offered: null, token: null, role: 'Bass' });

const change = async () => {
  const onToast = vi.fn();
  render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev} onToast={onToast} />);
  await waitFor(() => expect(edit.saved).toBeTruthy());
  await act(async () => { edit.saved!({ start_time: '22:00' }); });
  await waitFor(() => expect(onToast).toHaveBeenCalled());
  return onToast.mock.calls[onToast.mock.calls.length - 1][0] as string;
};

afterEach(() => {
  cleanup();
  edit.saved = null;
});

describe('EventDetail · a changed gig lists only the subs our email does not reach', () => {
  it('Ivo is emailed, Sam has no address: the sheet lists Sam and says Ivo is emailed', async () => {
    subs.mockResolvedValue({ data: [sam, ivo], error: null });
    requests.mockResolvedValue({ data: [asked('r1', 'd1'), asked('r2', 'd2')], error: null });
    results.mockResolvedValue(new Map([['r2', { at: new Date().toISOString(), emailed: true }]]));
    expect(await change()).toBe('Event updated! We’re emailing Ivo M. about the change.');
    const sheet = await screen.findByRole('dialog', { name: 'Tell Sam Okafor' });
    expect(within(sheet).getByText('We’re emailing Ivo M. about the change.')).toBeTruthy();
    expect(within(sheet).queryByRole('group', { name: 'Message Ivo M.' })).toBeNull();
  });

  it('everyone is emailed: no sheet, the toast says it', async () => {
    subs.mockResolvedValue({ data: [ivo], error: null });
    requests.mockResolvedValue({ data: [asked('r2', 'd2')], error: null });
    results.mockResolvedValue(new Map([['r2', { at: new Date().toISOString(), emailed: true }]]));
    expect(await change()).toContain('We’re emailing Ivo M.');
    expect(screen.queryByRole('dialog', { name: /^Tell / })).toBeNull();
  });

  it('refused: Ivo is listed, and the toast claims no email', async () => {
    subs.mockResolvedValue({ data: [ivo], error: null });
    requests.mockResolvedValue({ data: [asked('r2', 'd2')], error: null });
    results.mockResolvedValue(new Map([['r2', { at: new Date().toISOString(), emailed: false }]]));
    expect(await change()).toBe('Event updated!');
    const sheet = await screen.findByRole('dialog', { name: 'Tell Ivo M.' });
    expect(within(sheet).getByText('We didn’t email Ivo M. Send them the change.')).toBeTruthy();
  });
});
