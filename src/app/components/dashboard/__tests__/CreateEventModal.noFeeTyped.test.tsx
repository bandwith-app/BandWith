import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, act } from '@testing-library/react';

/**
 * Dec 22: a new band, New gig, a date, Create, no money typed: the gig was saved with
 * a fee of 250 (the app's starting rate, which nobody set) and Home counted it as revenue.
 * A rate becomes a fee only when it is the band's: saved in its price list, or the
 * musician's own. Made-up band (New York), read through the real pricing service.
 */
const db = vi.hoisted(() => ({ settings: { currency: 'USD' } as Record<string, unknown> | null, down: false }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: true }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/bandPrivate', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/bandPrivate')>()),
  getBandPrivate: vi.fn(async () => {
    if (db.down) throw new Error('Failed to fetch');
    return { data: [{ band_id: 'band-1', private: { pricing_settings: db.settings } }], error: null };
  }),
}));
vi.mock('@/lib/services/songs', async (orig) => ({
  setlistOrder: (await orig<typeof import('@/lib/services/songs')>()).setlistOrder,
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateEventModal } from '../CreateEventModal';
import { listEventDrafts, type EventDraft } from '@/lib/wizardDrafts';
import { getBandPrivate } from '@/lib/services/bandPrivate';

const person = (id: string, name: string, fee = '') => ({ id, user_id: id === 'bm-me' ? 'me' : `u-${id}`, name, role: id === 'bm-me' ? 'admin' : 'member', fee, initials: 'XX', instrument: 'Guitar' });
const draftAt = (step: number) => ({
  id: 'draft-1', userId: 'me', bandId: 'band-1', title: '', savedAt: '2099-01-01T00:00:00.000Z',
  state: { step, wizard: 4, eventType: 'club', titleManuallyEdited: true,
    details: { title: 'Hudson Room Night', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Hudson Room' } },
});
const open = async (step: number, members = [person('bm-me', 'Nina O.')]) => {
  const onCreate = vi.fn(async () => true);
  render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(step) as any} currentUserId="me" bandMembers={members} />);
  await waitFor(() => expect(getBandPrivate).toHaveBeenCalled(), { timeout: 5000 });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return onCreate;
};
const create = async (onCreate: ReturnType<typeof vi.fn>) => {
  if (!screen.queryByText('Create gig')) fireEvent.click(screen.getAllByRole('button', { name: /^Next/ }).slice(-1)[0]);
  fireEvent.click(screen.getByText('Create gig'));
  await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  const sent = (onCreate.mock.calls[0] as unknown[])[0] as { details: { pay: string }; members: { memberId: string; fee: string }[] };
  return { pay: sent.details.pay, fees: Object.fromEntries(sent.members.map((m) => [m.memberId, m.fee])) };
};

beforeEach(() => {
  db.settings = { currency: 'USD' };
  db.down = false;
  vi.mocked(getBandPrivate).mockClear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('a gig with no money typed, in a band that never set its rates', () => {
  it('is saved without a fee, and none is shown', async () => {
    const onCreate = await open(3);
    expect(document.body.textContent).not.toMatch(/[$€]\s?250/);
    expect(await create(onCreate)).toEqual({ pay: '0', fees: { 'bm-me': '0' } });
  });

  it('a band from before, with no settings at all: the same', async () => {
    db.settings = null;
    expect(await create(await open(3))).toEqual({ pay: '0', fees: { 'bm-me': '0' } });
  });

  it('its prices can’t be read (no signal, no copy here): no fee either', async () => {
    db.down = true;
    expect(await create(await open(3))).toEqual({ pay: '0', fees: { 'bm-me': '0' } });
  });

  it('Who and fees says so, and a fee typed there is saved', async () => {
    const onCreate = await open(2);
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    expect(screen.getByText('No fees yet. Type them here, or set your usual rates in Settings.')).toBeTruthy();
    const fee = screen.getByRole('spinbutton', { name: 'Fee for Nina O.' });
    expect(fee).toHaveProperty('value', '');
    expect(fee.getAttribute('placeholder')).toBe('0');
    fireEvent.change(fee, { target: { value: '180' } });
    expect(screen.queryByText(/No fees yet/)).toBeNull();
    expect(await create(onCreate)).toEqual({ pay: '180', fees: { 'bm-me': '180' } });
  });

  it('Solo, Duo and a musician added by hand bring no fee', async () => {
    const onCreate = await open(2, [person('bm-me', 'Nina O.'), person('b2', 'Marta C.'), person('b3', 'Leo R.')]);
    fireEvent.click(screen.getByRole('button', { name: 'Solo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
    fireEvent.click(screen.getAllByRole('checkbox').find((el) => /Leo R\./.test(el.textContent || ''))!);
    expect(await create(onCreate)).toEqual({ pay: '0', fees: { 'bm-me': '0', b3: '0' } });
  });
});

describe('rates somebody did set stay as they are', () => {
  it('the band’s saved price list', async () => {
    db.settings = { band_id: 'band-1', currency: 'USD', base_musician_rate: 250, core_member_rate: 250 };
    expect(await create(await open(3))).toEqual({ pay: '250', fees: { 'bm-me': '250' } });
  });

  it('a musician’s own fee, also with no price list', async () => {
    const onCreate = await open(3, [person('bm-me', 'Nina O.', '320'), person('b2', 'Marta C.')]);
    expect(await create(onCreate)).toEqual({ pay: '320', fees: { 'bm-me': '320', b2: '0' } });
  });
});

describe('a musician added to a gig being edited before the band’s rates came', () => {
  it('takes the band’s rate as soon as it does', async () => {
    let arrive = () => {};
    const wait = new Promise<void>((r) => { arrive = r; });
    db.settings = { band_id: 'band-1', currency: 'USD', core_members_count: 4, base_musician_rate: 400, core_member_rate: 400 };
    vi.mocked(getBandPrivate).mockImplementation(async () => (await wait, { data: [{ band_id: 'band-1', private: { pricing_settings: db.settings } }], error: null }) as any);
    const gig = { id: 7, eventId: 'evt-1', title: 'Hudson Room Night', status: 'CONFIRMED', eventType: 'club', date: '2099-12-01', time: '20:00', location: 'Hudson Room', price: '200', memberUserIds: ['me'], memberFeeMap: { me: '200' } };
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={gig as any} currentUserId="me" bandMembers={[person('bm-me', 'Nina O.'), person('b2', 'Marta C.')]} />);
    if (!screen.queryAllByRole('checkbox').length) fireEvent.click(screen.getByText('Band & compensation'));
    fireEvent.click((await screen.findAllByRole('checkbox')).find((el) => /Marta C\./.test(el.textContent || ''))!);
    const fee = () => screen.getByRole('spinbutton', { name: 'Fee for Marta C.' }) as HTMLInputElement;
    expect(fee().value).toBe('');
    await act(async () => { arrive(); });
    await waitFor(() => expect(fee().value).toBe('400'));
    expect((screen.getByRole('spinbutton', { name: 'Fee for Nina O.' }) as HTMLInputElement).value).toBe('200');
  });
});

describe('left to set the rates, then back on the draft (review, Dec 22)', () => {
  const two = [person('bm-me', 'Nina O.'), person('b2', 'Marta C.')];
  const draftAfter = async (typed?: string) => {
    await open(2, two);
    fireEvent.click(screen.getByRole('button', { name: 'Solo' }));
    if (typed !== undefined) {
      fireEvent.click(screen.getByRole('button', { name: 'Customize' }));
      const fee = screen.getByRole('spinbutton', { name: 'Fee for Nina O.' });
      fireEvent.change(fee, { target: { value: '90' } });
      fireEvent.change(fee, { target: { value: typed } });
    }
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    const [kept] = listEventDrafts('me', 'band-1');
    cleanup();
    return kept;
  };
  const backOn = async (kept: EventDraft) => {
    db.settings = { band_id: 'band-1', currency: 'USD', base_musician_rate: 400, core_member_rate: 400 };
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={{ ...kept, state: { ...kept.state, step: 3 } }} currentUserId="me" bandMembers={two} />);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    return create(onCreate);
  };

  it('a fee nobody typed takes the rates saved meanwhile', async () => {
    expect(await backOn(await draftAfter())).toEqual({ pay: '400', fees: { 'bm-me': '400' } });
  });

  it('a fee typed, or emptied by hand, stays as it was left', async () => {
    expect(await backOn(await draftAfter('180'))).toEqual({ pay: '180', fees: { 'bm-me': '180' } });
    localStorage.clear();
    db.settings = { currency: 'USD' };
    expect(await backOn(await draftAfter(''))).toEqual({ pay: '0', fees: { 'bm-me': '0' } });
  });
});
