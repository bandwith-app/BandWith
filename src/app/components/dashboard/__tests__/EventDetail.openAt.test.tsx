/**
 * A notification about one thing on a gig opens the page on it, lit: the to-do,
 * the person who answered, the payout. Made-up gig and people (New York).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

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
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
const mocks = vi.hoisted(() => ({
  members: null as Record<string, unknown>[] | null,
  tasks: [] as Record<string, unknown>[],
  loaded: true,
  membersError: null as string | null,
  membersStale: false,
  payoutsOld: false,
  tasksError: null as string | null,
  toggle: vi.fn(),
  reloadMembers: vi.fn(),
  reloadTasks: vi.fn(),
  reloadStage: vi.fn(),
  stageLoading: false,
  rider: null as Record<string, unknown> | null,
  subs: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: mocks.members, loading: !mocks.members, error: mocks.membersError, stale: mocks.membersStale, payoutsOld: mocks.payoutsOld, paidSupported: true, payoutDetailsSupported: true, receiptsSupported: true,
    markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: mocks.reloadMembers, setPaid: vi.fn(), settingPaid: null,
    confirmReceived: vi.fn(), confirming: false, closeUnconfirmed: vi.fn(), closing: null,
  }),
}));
vi.mock('@/lib/services/eventTasks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/eventTasks')>()),
  useEventTasks: () => ({ tasks: mocks.tasks, loaded: mocks.loaded, loading: !mocks.loaded && !mocks.tasksError, toggle: mocks.toggle, error: mocks.tasksError, reload: mocks.reloadTasks }),
}));
vi.mock('@/app/components/event/rider/useEventStage', async (orig) => {
  const real = await orig<typeof import('@/app/components/event/rider/useEventStage')>();
  return { ...real, useEventStage: (...a: Parameters<typeof real.useEventStage>) => ({ ...real.useEventStage(...a), loading: mocks.stageLoading, available: true, rider: mocks.rider as never, riderRead: !mocks.stageLoading, reload: mocks.reloadStage }) };
});
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: () => Promise.resolve({ data: mocks.subs, error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import { askSpot, clearSpot, onSpotGone, type SpotFocus } from '@/lib/spotlight';

const EVENT = 'evt-a';
const gone = vi.fn();
onSpotGone(gone);
const ask = (focus: SpotFocus, scope = EVENT) => act(() => askSpot(focus, { scope }));
const page = (over: Partial<React.ComponentProps<typeof EventDetail>> = {}) => (
  <EventDetail
    event={{
      id: 1, eventId: EVENT, band_id: 'band-1', title: 'Rooftop wedding', status: 'CONFIRMED', eventType: 'wedding', date: '2099-06-12', time: '19:30',
      location: '230 Fifth Ave, New York', venueName: '230 Fifth', price: '1000', members: [], color: '#000',
    }}
    onClose={vi.fn()}
    isAdmin
    currentUserId="u-1"
    {...over}
  />
);
const person = (n: number, over: Record<string, unknown> = {}) => ({ userId: `u-${n}`, name: `Player ${n}`, initials: 'PL', role: 'Bass', fee: 200, status: 'confirmed', paidAt: null, receivedAt: null, ...over });
const task = (id: string, title: string) => ({ id, event_id: EVENT, title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [], required: false, notes: null });

beforeEach(() => {
  mocks.members = [person(1), person(2), person(3, { status: 'declined' })];
  mocks.tasks = [task('t-1', 'Bring the DI box'), task('t-2', 'Print the setlists')];
  mocks.loaded = true;
  mocks.tasksError = null;
  Object.assign(mocks, { membersError: null, membersStale: false, payoutsOld: false });
  mocks.stageLoading = false;
  mocks.rider = null;
  mocks.subs = [];
  mocks.reloadStage.mockReset();
  mocks.reloadMembers.mockReset();
  mocks.reloadTasks.mockReset().mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  clearSpot();
  vi.clearAllMocks();
});
const lights = () => [...document.querySelectorAll<HTMLElement>('[data-spotlight]')];
const lit = async (n = 1) => {
  await waitFor(() => expect(lights()).toHaveLength(n), { timeout: 3000 });
  return lights()[0];
};
/** Time passes with the page alive (inside one act() nothing is drawn until it ends). */
const pause = async (ms: number) => {
  const end = Date.now() + ms;
  await waitFor(() => expect(Date.now()).toBeGreaterThanOrEqual(end), { timeout: ms + 5000 });
};

describe('EventDetail opened from a notification', () => {
  it('a to-do: its row is lit, its tick box has the focus and ticks', async () => {
    ask({ kind: 'todo', id: 't-2' });
    render(page());
    const row = await lit();
    const box = within(row).getByRole('checkbox', { name: /Print the setlists/ });
    expect(document.activeElement).toBe(box);
    fireEvent.click(box);
    await waitFor(() => expect(within(row).getByRole('checkbox', { name: /Print the setlists/ })).toBeChecked());
    expect(gone).not.toHaveBeenCalled();
  });

  it('for someone outside the lineup: the to-do, without the chat they have no part in', async () => {
    const mine = (over = {}) => page({ isAdmin: false, canRespond: true, onChat: vi.fn(), ...over });
    const { rerender } = render(mine());
    expect(await screen.findByRole('button', { name: /EVENT CHAT/i })).toBeInTheDocument();
    // Their own answer still loading, the lineup has them: as before.
    rerender(mine({ canRespond: false }));
    expect(screen.getByRole('button', { name: /EVENT CHAT/i })).toBeInTheDocument();
    ask({ kind: 'todo', id: 't-2' });
    rerender(mine({ canRespond: false, currentUserId: 'u-9' }));
    expect(await lit()).toHaveTextContent('Print the setlists');
    expect(screen.queryByRole('button', { name: /EVENT CHAT/i })).toBeNull();
    rerender(mine({ isAdmin: true, canRespond: false, currentUserId: 'u-9' }));
    expect(screen.getByRole('button', { name: /EVENT CHAT/i })).toBeInTheDocument();
    // Who created it is in its chat, whatever they are now.
    const made = mine({ canRespond: false, currentUserId: 'u-9' });
    rerender(React.cloneElement(made, { event: { ...made.props.event, createdBy: 'u-9' } }));
    expect(screen.getByRole('button', { name: /EVENT CHAT/i })).toBeInTheDocument();
    // Nobody in the lineup yet: no chat for them either.
    mocks.members = [];
    rerender(mine({ canRespond: false, currentUserId: 'u-9' }));
    expect(screen.queryByRole('button', { name: /EVENT CHAT/i })).toBeNull();
  });

  it('waits for what is still loading, and says nothing meanwhile', async () => {
    mocks.loaded = false;
    mocks.tasks = [];
    ask({ kind: 'todo', id: 't-1' });
    const { rerender } = render(page());
    await pause(500);
    expect(lights()).toHaveLength(0);
    expect(gone).not.toHaveBeenCalled();
    mocks.loaded = true;
    mocks.tasks = [task('t-1', 'Bring the DI box')];
    rerender(page());
    expect(await lit()).toHaveTextContent('Bring the DI box');
  });

  it('a to-do deleted since: one line says it, once, and the page is as usual', async () => {
    ask({ kind: 'todo', id: 't-9' });
    const { rerender } = render(page());
    await waitFor(() => expect(gone).toHaveBeenCalledTimes(1), { timeout: 5000 });
    rerender(page());
    await pause(300);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(gone.mock.calls[0][0]).toBe('This to-do is no longer there.');
    expect(screen.getByRole('checkbox', { name: /Bring the DI box/ })).toBeInTheDocument();
  });

  it('who said no: their row in the lineup sheet, with Find a sub', async () => {
    ask({ kind: 'lineup', id: 'u-3' });
    render(page());
    const row = await lit();
    expect(row).toHaveTextContent('Player 3');
    expect(within(row).getByRole('button', { name: /find a sub/i })).toBeInTheDocument();
  });

  it("a payout: that musician's row in Fee & payouts, with Pay", async () => {
    ask({ kind: 'payout', id: 'u-2' });
    render(settled());
    const row = await lit();
    expect(row).toHaveTextContent('Player 2');
    expect(within(row).getByRole('button', { name: 'Mark as sent: Player 2' })).toBeInTheDocument();
  });

  /** The client has paid in full: the shares are unlocked. */
  const settled = () => {
    const base = page();
    return React.cloneElement(base, { event: { ...base.props.event, paymentStatus: 'paid' } });
  };
  it('the lineup could not be read again: Pay and Mark all wait, also in the sheet already open', async () => {
    ask({ kind: 'payout', id: 'u-2' });
    const { rerender } = render(settled());
    fireEvent.click(within(await lit()).getByRole('button', { name: 'Mark as sent: Player 2' }));
    const send = await screen.findByRole('button', { name: 'Mark as sent' });
    expect(send).toBeEnabled();
    mocks.payoutsOld = true;
    rerender(settled());
    expect(send).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mark as sent: Player 2', hidden: true })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mark all as sent', hidden: true })).toBeDisabled();
  });

  it('someone else paid them while the payout sheet was open: it closes, and stays closed', async () => {
    ask({ kind: 'payout', id: 'u-2' });
    const { rerender } = render(settled());
    fireEvent.click(within(await lit()).getByRole('button', { name: 'Mark as sent: Player 2' }));
    await screen.findByRole('button', { name: 'Mark as sent' });
    mocks.members = [person(1), person(2, { paidAt: '2026-12-22', paidMethod: 'cash' })];
    rerender(settled());
    // The sheet takes about 0.75 s to slide away, more on a busy machine.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull(), { timeout: 5000 });
    mocks.members = [person(1), person(2)];
    rerender(settled());
    await pause(400);
    expect(screen.queryByRole('button', { name: 'Mark as sent' })).toBeNull();
  });

  it('fees that never loaded: no "$0", neither for a member nor in the band\'s totals', async () => {
    mocks.members = [person(1, { fee: 0, feeUnknown: true, feeNotRead: true }), person(2, { fee: 0, feeUnknown: true, feeNotRead: true })];
    const { unmount } = render(page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted' }));
    // Who plays it reads it on the fee's tile.
    await waitFor(() => expect(screen.getByTestId('tile-money')).toHaveTextContent('Your feeNot loaded'));
    expect(screen.queryByText(/^\$0/)).toBeNull();
    expect(screen.queryByLabelText(/^\$0|^TBD/)).toBeNull();
    unmount();
    render(page());
    await screen.findByText('Band fee');
    expect(screen.queryByText(/^Musician payouts/)).toBeNull();
    expect(screen.queryByText(/^Band fund/)).toBeNull();
  });

  it("a member's own payout: with Received", async () => {
    mocks.members = [person(1), person(2, { paidAt: '2026-12-20', paidMethod: 'zelle' })];
    ask({ kind: 'fee' });
    render(page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted' }));
    expect(within(await lit()).getByRole('button', { name: 'Received' })).toBeInTheDocument();
  });

  it('my answer still to give: the bar with the buttons', async () => {
    mocks.members = [person(1), person(2, { status: 'pending' })];
    ask({ kind: 'answer' });
    render(page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'pending', onAccept: vi.fn(), onDecline: vi.fn() }));
    expect(within(await lit()).getByRole('button', { name: "I'm in" })).toBeInTheDocument();
  });

  it('the page already open hears of a new one, and a sheet left open closes', async () => {
    render(page());
    ask({ kind: 'payout', id: 'u-2' });
    expect(await lit()).toHaveTextContent('Player 2');
    ask({ kind: 'todo', id: 't-1' });
    expect(await lit()).toHaveTextContent('Bring the DI box');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark as sent: Player 2' })).toBeNull());
  });

  it('what changed: the tiles of the new times, nothing else', async () => {
    ask({ kind: 'details', parts: ['load-in / soundcheck'] });
    const base = page().props.event;
    // A time nobody wrote has no tile.
    render(page({ event: { ...base, loadInTime: '17:00', soundcheckTime: '18:00' } }));
    // Each once: no second set of tiles left out of sight in the head.
    await lit(2);
    expect(lights().map((el) => el.dataset.spotPart)).toEqual(Array(2).fill('load-in / soundcheck'));
  });

  it('a sheet closed by the reader stays closed', async () => {
    render(page());
    ask({ kind: 'payout', id: 'u-2' });
    await lit();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close sheet' })[0]);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark as sent: Player 2' })).toBeNull());
    await pause(400);
    expect(screen.queryByRole('button', { name: 'Mark as sent: Player 2' })).toBeNull();
  });

  it('another event opened, or a page opened by hand: nothing is lit', async () => {
    ask({ kind: 'todo', id: 't-1' }, 'evt-b');
    render(page());
    await pause(500);
    expect(lights()).toHaveLength(0);
    expect(gone).not.toHaveBeenCalled();
  });

  it('the rest of the page still loading: the to-do is never called gone', async () => {
    mocks.stageLoading = true;
    ask({ kind: 'todo', id: 't-1' });
    const { rerender } = render(page());
    await pause(3200);
    expect(gone).not.toHaveBeenCalled();
    mocks.stageLoading = false;
    rerender(page());
    expect(await lit()).toHaveTextContent('Bring the DI box');
  });

  it('the page was open already: its lists are read again before anything is lit or called gone', async () => {
    const { rerender } = render(page());
    await pause(100);
    let read = () => {};
    mocks.reloadTasks.mockImplementation(() => new Promise<void>((ok) => (read = ok)));
    ask({ kind: 'todo', id: 't-9' });
    await pause(3000);
    expect(mocks.reloadTasks).toHaveBeenCalledTimes(1);
    expect(gone).not.toHaveBeenCalled();
    mocks.tasks = [...mocks.tasks, task('t-9', 'Bring the spare cymbals')];
    rerender(page());
    await act(async () => read());
    expect(await lit()).toHaveTextContent('Bring the spare cymbals');
  });

  it('they said no while the page was open: the sheet, with Find a sub', async () => {
    const { rerender } = render(page());
    await pause(100);
    let read = () => {};
    mocks.reloadMembers.mockImplementation(() => new Promise<void>((ok) => (read = ok)));
    ask({ kind: 'lineup', id: 'u-2' });
    await pause(400);
    expect(lights()).toHaveLength(0);
    mocks.members = [person(1), person(2, { status: 'declined' })];
    rerender(page());
    await act(async () => read());
    expect(within(await lit()).getByRole('button', { name: 'Find a sub' })).toBeInTheDocument();
  });

  it('a possible gig: who said no is lit on the page, with no sub to ask yet (the server refuses it, 178)', async () => {
    ask({ kind: 'lineup', id: 'u-3' });
    const quote = page();
    render(React.cloneElement(quote, { event: { ...quote.props.event, eventType: 'quote', status: 'QUOTE' } }));
    expect(await lit()).toHaveTextContent(/Player 3/);
    expect(screen.queryByRole('button', { name: 'Find a sub' })).toBeNull();
  });

  it("a sub's answer: their row in the sheet", async () => {
    mocks.subs = [{ id: 'r-1', event_id: EVENT, deputy_id: 'd-1', deputy_name: 'Dana Cole', role: 'Bass', status: 'available', replaces_user_id: 'u-3', reply_note: null }];
    ask({ kind: 'sub', id: 'r-1' });
    render(page());
    expect(await lit()).toHaveTextContent('Dana Cole');
  });

  it("a sub's answer on a rehearsal or a gig that is over: the lineup, and nobody is called gone", async () => {
    mocks.subs = [{ id: 'r-1', event_id: EVENT, deputy_id: 'd-1', deputy_name: 'Dana Cole', role: 'Bass', status: 'available', replaces_user_id: 'u-3', reply_note: null }];
    for (const over of [{ eventType: 'rehearsal', status: 'REHEARSAL' }, { date: '2020-06-12' }]) {
      ask({ kind: 'sub', id: 'r-1' });
      const one = page();
      render(React.cloneElement(one, { event: { ...one.props.event, ...over } }));
      expect(await lit()).toHaveAttribute('data-spot', 'lineup');
      expect(gone).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('no longer the stage manager: one line says it', async () => {
    ask({ kind: 'stage' });
    render(page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted' }));
    await waitFor(() => expect(gone).toHaveBeenCalledTimes(1), { timeout: 5000 });
  });

  it.each<[string, Record<string, unknown>, 'accepted' | 'pending']>([
    ['a residency night I said yes to', { eventType: 'gig', seriesId: 'series-1' }, 'accepted'],
    ['a gig that is over, answered', { eventType: 'gig', date: '2020-06-12' }, 'accepted'],
    ['a gig that is over, never answered', { eventType: 'gig', date: '2020-06-12' }, 'pending'],
    ['a canceled gig, never answered', { eventType: 'gig', cancelled: true, status: 'DRAFT' }, 'pending'],
    ['a rehearsal that is over, answered', { eventType: 'rehearsal', status: 'REHEARSAL', date: '2020-06-12' }, 'accepted'],
  ])('an old invitation, nothing left to answer (%s): its date is lit, and nobody is called gone', async (_name, over, userResponse) => {
    const base = page({ isAdmin: false, currentUserId: 'u-2', userResponse, canRespond: true, onAccept: vi.fn(), onDecline: vi.fn() });
    ask({ kind: 'answer' });
    render(React.cloneElement(base, { event: { ...base.props.event, ...over } }));
    expect(await lit()).toHaveAttribute('data-spot-part', 'date');
    await pause(3000);
    expect(gone).not.toHaveBeenCalled();
  });

  it('a pop-up is over the page: the sheet opens once it is closed', async () => {
    const popup = document.body.appendChild(document.createElement('div'));
    popup.setAttribute('data-bw-urgent', '');
    try {
      ask({ kind: 'payout', id: 'u-2' });
      render(page());
      await pause(800);
      expect(screen.queryByRole('button', { name: 'Close sheet' })).toBeNull();
    } finally {
      popup.remove();
    }
    expect(await lit()).toHaveAttribute('data-spot', 'payout');
  });

  it('the sheet closed before anything was lit: it stays closed, and nobody is called gone', async () => {
    mocks.members = [person(1), person(2)];
    render(page());
    ask({ kind: 'payout', id: 'u-9' });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Close sheet' }))[0]);
    await pause(3200);
    expect(gone).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Mark as sent: Player 2' })).toBeNull();
  }, 20_000);

  it('name and notes changed: both are lit', async () => {
    ask({ kind: 'details', parts: ['title', 'notes'] });
    render(page());
    await lit(2);
    expect(lights().map((el) => el.dataset.spotPart).sort()).toEqual(['notes', 'title']);
  });

  const riderSent = { id: 'c-1', title: 'Rider', version: 2, status: 'sent', sentAt: '2026-12-20', viewedAt: null, answer: null };
  const answered = { ...riderSent, answer: { answer: 'ok', name: 'Jo Rivera', role: 'Manager', note: null, version: 2, at: '2026-12-22T15:00:00Z' } };

  it("the venue's answer: Rider & stage opens on it, also when the page was open before it came", async () => {
    mocks.rider = riderSent;
    const { rerender } = render(page());
    await pause(100);
    let read = () => {};
    mocks.reloadStage.mockImplementation(() => new Promise<void>((ok) => (read = ok)));
    ask({ kind: 'rider' });
    await pause(3000);
    expect(mocks.reloadStage).toHaveBeenCalledTimes(1);
    expect(gone).not.toHaveBeenCalled();
    mocks.rider = answered;
    rerender(page());
    await act(async () => read());
    expect(await lit()).toHaveTextContent('Jo Rivera');
  });

  it('no signal, and the tasks can\'t be read: their section is lit soon, nothing is called gone', async () => {
    const signal = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    Object.assign(mocks, { tasks: [], loaded: false, tasksError: 'Could not load the tasks.' });
    ask({ kind: 'todo', id: 't-1' });
    render(page());
    await waitFor(() => expect(document.querySelector('[data-spotlight]')).toHaveAttribute('data-spot', 'todo'), { timeout: 5000 });
    // Nothing went wrong: one quiet line, no button that can't help (it is read again by itself).
    expect(document.querySelector('[data-spotlight] [data-bw-no-signal]')).toHaveTextContent('No signal.');
    expect(document.querySelector('[data-spotlight] [role="alert"]')).toBeNull();
    expect(gone).not.toHaveBeenCalled();
    signal.mockRestore();
  }, 20_000);

  it('the first read of the to-dos fails: their section, with what went wrong, is lit soon', async () => {
    Object.assign(mocks, { tasks: [], loaded: false, tasksError: 'Could not load the to-dos.' });
    mocks.reloadTasks.mockResolvedValue(false);
    ask({ kind: 'todo', id: 't-1' });
    render(page());
    await waitFor(() => expect(document.querySelector('[data-spotlight]')).toHaveAttribute('data-spot', 'todo'), { timeout: 8000 });
    expect(document.querySelector('[data-spotlight]')).toHaveTextContent('Could not load the to-dos.');
    expect(gone).not.toHaveBeenCalled();
  }, 20_000);

  it('the page was open already and its new read fails: the section is lit, nothing is called gone', async () => {
    mocks.reloadTasks.mockResolvedValue(false);
    render(page());
    await pause(100);
    ask({ kind: 'todo', id: 't-9' });
    await waitFor(() => expect(document.querySelector('[data-spotlight]')).toHaveAttribute('data-spot', 'todo'), { timeout: 8000 });
    expect(gone).not.toHaveBeenCalled();
  }, 20_000);

  it('a slow or failed read is never called gone: rider, readiness', async () => {
    mocks.stageLoading = true;
    ask({ kind: 'rider' });
    render(page());
    await pause(7200);
    expect(gone).not.toHaveBeenCalled();
    ask({ kind: 'readiness' });
    await pause(3200);
    expect(gone).not.toHaveBeenCalled();
  }, 20_000);

  it('the Rider & stage page closed before anything was lit: nobody is called gone', async () => {
    mocks.rider = { ...riderSent, sentAt: null, status: 'draft' };
    render(page());
    ask({ kind: 'rider' });
    const heading = await screen.findByRole('heading', { name: 'RIDER & STAGE', level: 1 });
    fireEvent.click(within(heading.closest('.fixed') as HTMLElement).getAllByRole('button', { name: /back/i })[0]);
    await pause(3200);
    expect(gone).not.toHaveBeenCalled();
  });

  it('what is on the event itself is read again first: stage manager, date, notes', async () => {
    let read = () => {};
    const onEventUpdated = vi.fn(() => new Promise<void>((ok) => (read = ok)));
    const mine = { isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted' as const, onEventUpdated };
    const { rerender } = render(page(mine));
    await pause(100);
    ask({ kind: 'stage' });
    await pause(3000);
    expect(onEventUpdated).toHaveBeenCalledTimes(1);
    expect(gone).not.toHaveBeenCalled();
    const one = page(mine);
    rerender(React.cloneElement(one, { event: { ...one.props.event, stageManagerUserId: 'u-2' } }));
    await act(async () => read());
    expect(await lit()).toHaveTextContent('You run playback for this one');
  });

  it('no signal: nothing is read again, what is on the page is lit', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(page());
    await pause(100);
    ask({ kind: 'lineup', id: 'u-2' });
    expect(await lit()).toHaveTextContent('Player 2');
    expect(mocks.reloadMembers).not.toHaveBeenCalled();
    online.mockRestore();
  });

  it("the Repertoire's setlist asked for while this gig still loads: nothing here is lit", async () => {
    mocks.stageLoading = true;
    render(page());
    act(() => askSpot({ kind: 'setlist' }));
    await pause(500);
    expect(lights()).toHaveLength(0);
  });

  it('the rider deleted since: one line says it', async () => {
    ask({ kind: 'rider' });
    render(page());
    await waitFor(() => expect(gone).toHaveBeenCalledTimes(1), { timeout: 6000 });
  });

  it('the answer bar: focus lands on something with a name', async () => {
    mocks.members = [person(1), person(2, { status: 'pending' })];
    ask({ kind: 'answer' });
    render(page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'pending', onAccept: vi.fn(), onDecline: vi.fn() }));
    await lit();
    expect(document.activeElement).toHaveAccessibleName('Are you in?');
  });

  describe('the page was open already', () => {
    const NEW: SpotFocus[] = [{ kind: 'todo', id: 't-9' }, { kind: 'lineup', id: 'u-9' }, { kind: 'rider' }, { kind: 'stage' }];
    const readers = (read: () => Promise<unknown>) => {
      for (const m of [mocks.reloadTasks, mocks.reloadMembers, mocks.reloadStage]) m.mockImplementation(read);
      return { isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted' as const, onEventUpdated: vi.fn(read) };
    };

    it.each(NEW)('read again for more than 4 seconds: not called gone, and lit when it lands ($kind)', async (focus) => {
      let land = (_ok: boolean) => {};
      const mine = readers(() => new Promise((ok) => (land = ok)));
      const { rerender } = render(page(mine));
      await pause(100);
      ask(focus);
      await pause(7500);
      expect(gone).not.toHaveBeenCalled();
      if (focus.kind !== 'todo') return;
      mocks.tasks = [...mocks.tasks, task('t-9', 'Book the van')];
      rerender(page(mine));
      await act(async () => land(true));
      expect(await lit()).toHaveTextContent('Book the van');
    }, 20_000);

    it.each(NEW)('the read fails: not called gone ($kind)', async (focus) => {
      const mine = readers(async () => false);
      render(page(mine));
      await pause(100);
      ask(focus);
      await pause(3500);
      expect(gone).not.toHaveBeenCalled();
    }, 20_000);

    it('someone new said no, and the read takes long: their row in the sheet once it lands', async () => {
      let land = (_ok: boolean) => {};
      mocks.reloadMembers.mockImplementation(() => new Promise((ok) => (land = ok)));
      const { rerender } = render(page());
      await pause(100);
      ask({ kind: 'lineup', id: 'u-9' });
      await pause(4500);
      mocks.members = [...mocks.members!, person(9, { status: 'declined' })];
      rerender(page());
      await act(async () => land(true));
      expect(await lit()).toHaveTextContent('Player 9');
      expect(gone).not.toHaveBeenCalled();
    }, 20_000);

    it("a second notification while the first one's read still runs: its own list is read too", async () => {
      mocks.reloadStage.mockImplementation(() => new Promise(() => {}));
      mocks.reloadTasks.mockImplementation(() => new Promise(() => {}));
      const { rerender } = render(page());
      await pause(100);
      ask({ kind: 'rider' });
      mocks.stageLoading = true;
      rerender(page());
      await pause(200);
      ask({ kind: 'todo', id: 't-9' });
      await pause(200);
      expect(mocks.reloadTasks).toHaveBeenCalledTimes(1);
    });

    it('asked again after a new date: my answer is read before anything is lit', async () => {
      let land = (_ok: boolean) => {};
      const mine = { isAdmin: false, currentUserId: 'u-2', onAccept: vi.fn(), onDecline: vi.fn(), onEventUpdated: async () => true, onReadAnswer: vi.fn(() => new Promise<boolean>((ok) => (land = ok))) };
      const { rerender } = render(page({ ...mine, userResponse: 'accepted' }));
      await pause(100);
      ask({ kind: 'answer' });
      await pause(600);
      expect(mine.onReadAnswer).toHaveBeenCalledTimes(1);
      expect(lights()).toHaveLength(0);
      rerender(page({ ...mine, userResponse: 'pending' }));
      await act(async () => land(true));
      expect(within(await lit()).getByRole('button', { name: "I'm in" })).toBeInTheDocument();
    });

    it('the read breaks off with an error: not called gone', async () => {
      render(page(readers(() => Promise.reject(new Error('down')))));
      await pause(100);
      ask({ kind: 'stage' });
      await pause(3500);
      expect(gone).not.toHaveBeenCalled();
    }, 20_000);

    it('read, and not there: one line says it', async () => {
      render(page(readers(async () => true)));
      await pause(100);
      ask({ kind: 'todo', id: 't-9' });
      await waitFor(() => expect(gone).toHaveBeenCalledTimes(1), { timeout: 5000 });
    });

    it('a sheet the reader opens during the wait is left to them', async () => {
      let land = (_ok: boolean) => {};
      mocks.reloadMembers.mockImplementation(() => new Promise((ok) => (land = ok)));
      render(page());
      await pause(100);
      ask({ kind: 'payout', id: 'u-2' });
      const open = screen.getByRole('button', { name: /Open lineup details/ });
      fireEvent.pointerDown(open);
      fireEvent.click(open);
      expect(await screen.findByRole('dialog', { name: /lineup/i })).toBeInTheDocument();
      await act(async () => land(true));
      await pause(3200);
      expect(screen.getByRole('dialog', { name: /lineup/i })).toBeInTheDocument();
      expect(lights()).toHaveLength(0);
      expect(gone).not.toHaveBeenCalled();
    }, 15_000);
  });

  it('my answer is not known yet: the invitation is not called gone', async () => {
    ask({ kind: 'answer' });
    render(page({ isAdmin: false, currentUserId: 'u-2', userResponse: 'accepted', canRespond: false, onAccept: vi.fn(), onDecline: vi.fn() }));
    await pause(3500);
    expect(gone).not.toHaveBeenCalled();
  });

  it.each(['wedding', 'quote'])('one musician lit in the lineup (%s): the list around them, which has the focus, draws no frame of its own', async (eventType) => {
    const base = page();
    fireEvent.pointerDown(document.body);
    ask({ kind: 'lineup', id: 'u-2' });
    render(React.cloneElement(base, { event: { ...base.props.event, eventType, status: eventType === 'quote' ? 'QUOTE' : 'CONFIRMED' } }));
    const list = (await lit()).closest('button')!;
    await waitFor(() => expect(list).toHaveFocus());
    await waitFor(() => expect(list).toHaveAttribute('data-spot-quiet'));
    // From the first key on, the frame shows where the keyboard is.
    fireEvent.keyDown(list, { key: 'Shift' });
    expect(list).not.toHaveAttribute('data-spot-quiet');
    // Back on it by keyboard while the light is still on: its frame shows at once.
    act(() => list.blur());
    await act(async () => list.focus());
    expect(list).not.toHaveAttribute('data-spot-quiet');
    // No light on it: its frame is its own.
    act(() => list.blur());
    await waitFor(() => expect(lights()).toHaveLength(0), { timeout: 4000 });
    await act(async () => list.focus());
    expect(list).not.toHaveAttribute('data-spot-quiet');
  });

  it('the lineup could not be read again: it stays, with a line, and is not edited from old data', () => {
    mocks.membersError = "Couldn't load the lineup. Trying again in a moment.";
    mocks.membersStale = true;
    const { rerender } = render(page());
    expect(screen.getByText('Player 2')).toBeInTheDocument();
    expect(screen.getAllByText(/Couldn't load the lineup/).length).toBeGreaterThan(0);
    // The next try is on its way: still the old lineup.
    mocks.membersError = null;
    rerender(page());
    expect(screen.getAllByText(/Couldn't load the lineup/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /ADD MUSICIAN/i })).toBeNull();
  });
});
