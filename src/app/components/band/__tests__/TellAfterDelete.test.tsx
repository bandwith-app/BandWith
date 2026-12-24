import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React from 'react';
import { cleanup, render, screen, act, fireEvent, waitFor } from '@testing-library/react';

// Review of #736, M3: after a gig is deleted, the booked subs our email did
// not reach are listed; the others are not. Made-up band (New York area).

const emailed = vi.fn();
const requests = vi.fn();
const list = vi.fn();
const results = vi.fn();
const oldOff = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  emailedRequests: (...a: unknown[]) => emailed(...a),
  listDeputyRequests: (...a: unknown[]) => requests(...a),
  listDeputies: (...a: unknown[]) => list(...a),
  latestSubEmails: (...a: unknown[]) => results(...a),
  oldOffEmails: (...a: unknown[]) => oldOff(...a),
}));

const savedGig = vi.fn();
vi.mock('@/lib/services/events', async (orig) => ({ ...(await orig<typeof import('@/lib/services/events')>()), getEvent: (...a: unknown[]) => savedGig(...a) }));

import { TellAfterDeleteHost, armTellAfterDelete, disarmTellAfterDelete, fireTellAfterDelete, readSubsBeforeBackOn, readSubsBeforeBackOnById, readSubsBeforeCancel, subsOfNightsOff, tellSubsNow } from '../TellAfterDelete';
import { __resetDeviceAccount, sameAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { NavProvider, emitNavigate, useNavStore, type Nav } from '@/app/nav/useNav';
import { subsToTell, type SubToTell } from '../TellSubsSheet';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sat, Jan 23' };
const sub = (id: string, name: string) =>
  ({ deputy: { id: `d-${id}`, name, email: `${id}@example.com`, phone: null }, request: { id, fee_offered: null, token: null, role: null } }) as unknown as SubToTell;

beforeEach(() => {
  emailed.mockReset();
  results.mockReset().mockResolvedValue(new Map());
  oldOff.mockReset().mockResolvedValue(new Map());
});

describe('M3: deleting a gig', () => {
  it('lists only the subs not emailed, after this gig is deleted', async () => {
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor'), sub('r2', 'Nina Alvarez')] });
    await act(() => fireTellAfterDelete('another-gig'));
    expect(emailed).not.toHaveBeenCalled();
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2'], new Map());
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    expect(screen.queryByText(/Nina Alvarez/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText(/Sam Okafor/)).toBeNull());
  });

  it('an Undo answered late: its own gig is asked about, though another was deleted since; once', async () => {
    emailed.mockResolvedValue(new Set());
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    armTellAfterDelete({ eventId: 'e2', ctx: { ...ctx, eventId: 'e2' }, subs: [sub('r2', 'Nina Alvarez')] });
    await act(() => fireTellAfterDelete('e1'));
    expect((await screen.findAllByText(/Sam Okafor/)).length).toBeGreaterThan(0);
    // The queue asked about this one already.
    disarmTellAfterDelete('e2');
    await act(() => fireTellAfterDelete('e2'));
    expect(emailed).toHaveBeenCalledTimes(1);
  });

  it('everyone emailed, or nobody to email: no sheet', async () => {
    emailed.mockResolvedValue(new Set(['r1']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    await act(() => fireTellAfterDelete('e1'));
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [] });
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// #731 with #736: Cancel gig (75) keeps the gig; its booked subs still hear it is off (194).
describe('cancelling a gig', () => {
  const deputy = (id: string, name: string, extra: object = {}) => ({ id, name, email: null, phone: null, user_id: null, ...extra });
  const request = (id: string, deputy_id: string, status = 'available') => ({ id, deputy_id, status, closed_reason: null, fee_offered: null, token: null, role: null });
  const booked = () => {
    requests.mockResolvedValue({ data: [request('r1', 'd1'), request('r2', 'd2'), request('r3', 'd3'), request('r4', 'd4', 'declined')], error: null });
    list.mockResolvedValue({
      data: [
        deputy('d1', 'Sam Okafor'), // no address
        deputy('d2', 'Nina Alvarez', { email: 'nina@example.com' }), // our email
        deputy('d3', 'Leo Park', { user_id: 'u-leo' }), // an account: the app tells them
        deputy('d4', 'Ivy Chen'), // said no
      ],
      error: null,
    });
  };

  it('lists the subs our email did not reach once it is off, and says so (no toast over the sheet)', async () => {
    booked();
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeCancel(ctx);
    expect(emailed).not.toHaveBeenCalled(); // decided only once the gig is off
    let said = '';
    await act(async () => { said = await tell(); });
    expect(said).toBe('asked');
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    for (const n of [/Nina Alvarez/, /Leo Park/, /Ivy Chen/]) expect(screen.queryByText(n)).toBeNull();
  });

  // Second integration review, M1: off, back on (told by hand) and off again within 10 minutes: the
  // server sends no second "off", and the first one read as if it had gone now.
  it('off again right after: the email of the first time is not this one', async () => {
    booked();
    oldOff.mockResolvedValue(new Map([['r2', '1']]));
    emailed.mockResolvedValue(new Set(['r2']));
    await (await readSubsBeforeCancel(ctx))();
    expect(emailed).toHaveBeenCalledWith(['r2'], new Map([['r2', '1']]));
    // Unread (or 292 not there yet): the gig is still called off, its subs listed.
    oldOff.mockResolvedValue(null);
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('asked');
  });

  it('everyone reached: no sheet, so the toast has its Undo; unread is never "nobody to tell"', async () => {
    booked();
    emailed.mockResolvedValue(new Set(['r1', 'r2']));
    list.mockResolvedValue({ data: [deputy('d2', 'Nina Alvarez', { email: 'nina@example.com' })], error: null });
    render(<TellAfterDeleteHost />);
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('none');
    requests.mockResolvedValue({ data: [], error: { message: 'x' } });
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('unread');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// Integration review M2: "Put the gig back" and Undo said "The lineup is told" while a
// booked sub whose email was refused went on believing the gig is off.
describe('putting the gig back', () => {
  type Row = { at: string; emailed: boolean };
  const booked = (email: string | null = null) => {
    requests.mockResolvedValue({ data: [{ id: 'r1', deputy_id: 'd1', status: 'available', closed_reason: null, fee_offered: null, token: 'tok', role: 'Bass' }], error: null });
    list.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email, phone: null, user_id: null }], error: null });
  };
  /** What the server has before and after the gig is on. */
  const mails = (before: { changed?: Row; cancelled?: Row }, after: { changed?: Row; cancelled?: Row }) => {
    let on = false;
    results.mockReset().mockImplementation(async (_ids: string[], kinds: string[]) => {
      const row = (on ? after : before)[kinds[0] as 'changed'];
      return new Map(row ? [['r1', row]] : []);
    });
    return () => { on = true; };
  };
  const putBack = async (turnOn: () => void) => {
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeBackOn(ctx);
    turnOn();
    let said = '';
    await act(async () => { said = await tell(); });
    return said;
  };
  const LINE = 'We didn’t email Sam Okafor. Tell them the gig is back on.';

  it('our email refused: listed, with the message ready', async () => {
    booked();
    expect(await putBack(mails({ cancelled: { at: '1', emailed: false } }, { cancelled: { at: '1', emailed: false }, changed: { at: '2', emailed: false } }))).toBe('asked');
    expect(await screen.findByText(LINE)).toBeTruthy();
  });

  // "Put the gig back" on the message of an Edit page whose gig was cancelled meanwhile: only its id is at hand.
  it('from a message, with only the gig’s id: listed too; the gig not read, said', async () => {
    booked();
    const turnOn = mails({ cancelled: { at: '1', emailed: false } }, { cancelled: { at: '1', emailed: false }, changed: { at: '2', emailed: false } });
    savedGig.mockResolvedValue({ data: { id: 'e1', band_id: 'b1', title: 'Rooftop Session', event_date: '2027-01-23', start_time: '20:00:00', venue_name: 'The Loft' }, error: null });
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeBackOnById('e1', () => 'The Hudson Line');
    turnOn();
    await act(async () => { expect(await tell()).toBe('asked'); });
    expect(await screen.findByText(LINE)).toBeTruthy();
    savedGig.mockResolvedValue({ data: null, error: new Error('no') });
    expect(await (await readSubsBeforeBackOnById('e1', () => undefined))()).toBe('unread');
  });

  it('refused again within 10 minutes of the same refusal (not written twice): listed all the same', async () => {
    booked();
    const old = { at: '0', emailed: false };
    expect(await putBack(mails({ changed: old, cancelled: { at: '1', emailed: false } }, { changed: old, cancelled: { at: '1', emailed: false } }))).toBe('asked');
  });

  it('a change refused, then "off" emailed all the same, then back on: listed (second review, L1)', async () => {
    booked('sam@example.com');
    const old = { at: '1', emailed: false };
    expect(await putBack(mails({ changed: old, cancelled: { at: '2', emailed: true } }, { changed: old, cancelled: { at: '2', emailed: true } }))).toBe('asked');
  });

  it('emailed, or the cancel stopped before anyone read it: nothing to do', async () => {
    booked('sam@example.com');
    expect(await putBack(mails({ cancelled: { at: '1', emailed: true } }, { changed: { at: '2', emailed: true } }))).toBe('none');
    expect(await putBack(mails({ changed: { at: '0', emailed: false } }, { changed: { at: '0', emailed: false } }))).toBe('none');
    expect(screen.queryByText(LINE)).toBeNull();
  });

  it('the subs or our emails could not be read: said', async () => {
    booked();
    results.mockReset().mockResolvedValue(null);
    expect(await (await readSubsBeforeBackOn(ctx))()).toBe('unread');
    requests.mockResolvedValue({ data: [], error: { message: 'x' } });
    results.mockResolvedValue(new Map());
    expect(await (await readSubsBeforeBackOn(ctx))()).toBe('unread');
  });
});

// Integration review M3: End early told nobody about the booked subs it could not email.
describe('ending a residency early', () => {
  it('each sub once, with only the nights that are off and not emailed', async () => {
    const req = (id: string, event_id: string) => ({ id, event_id, deputy_id: 'd1', status: 'available', closed_reason: null }) as never;
    list.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email: 'sam@example.com', phone: null, user_id: null }], error: null });
    emailed.mockResolvedValue(new Set(['r2']));
    const off = new Map(['n1', 'n2', 'n3'].map((n) => [n, { title: 'Blue Lantern', dateLabel: n }]));
    const subs = await subsOfNightsOff(await subsToTell('b1', [req('r1', 'n1'), req('r2', 'n2'), req('r3', 'n3'), req('r4', 'kept')], 'called_off'), off);
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2', 'r3'], new Map());
    expect(subs!.map((s) => [s.deputy.name, s.gigs!.map((g) => g.dateLabel)])).toEqual([['Sam Okafor', ['n1', 'n3']]]);
    expect(await subsOfNightsOff({ data: [], error: { message: 'x' } }, off)).toBeNull();
  });
});

// Review of train 2: the sheet lay over what a notification opened, which was read and could not be seen.
describe('a notification tapped over the sheet', () => {
  let nav: Nav;
  const App = ({ front = false }: { front?: boolean }) => {
    nav = useNavStore();
    return <NavProvider value={nav}><TellAfterDeleteHost front={front} /></NavProvider>;
  };
  const SAM = 'We didn’t email Sam Okafor. Tell them the gig is off.';
  const NINA = 'We didn’t email Nina Alvarez. Tell them the gig is off.';
  const sheet = (words = SAM) => screen.queryByText(words);
  const told = (id: string, name: string) => act(async () => tellSubsNow({ same: () => true, ctx, subs: [sub(id, name)] }));
  const start = async (before?: () => void) => {
    const view = render(<App />);
    if (before) act(before);
    await told('r1', 'Sam Okafor');
    expect(sheet()).toBeTruthy();
    return view;
  };
  /** What a notification does: closes what is in front, then opens its page (`open`; a gig: only once it is loaded). */
  const tap = (open?: () => void) => act(() => { emitNavigate('Home'); if (open) nav.inFront(open); });
  const back = () => act(() => void nav.back());
  const gig = (id: string) => () => nav.openDetail('event', id);

  it('its gig is in front, also while it loads; Back brings the message to send back', async () => {
    await start();
    tap();
    expect(sheet()).toBeNull();
    act(gig('a'));
    expect(sheet()).toBeNull();
    back();
    expect(sheet()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(sheet()).toBeNull());
  });

  it('the gig asked for is the one on screen: nothing over it, also with its data read again; it is back once the user leaves it', async () => {
    await start(gig('a'));
    tap(gig('a'));
    act(() => nav.update('event', 'a, read again'));
    expect(sheet()).toBeNull();
    act(() => nav.openHub('members'));
    expect(sheet()).toBeNull();
    back();
    expect(sheet()).toBeTruthy();
  });

  it('two notifications in a row: not over the first gig while the second loads, nor on Back to it', async () => {
    await start();
    tap(gig('a'));
    tap();
    expect(sheet()).toBeNull();
    act(() => nav.inFront(() => nav.openDetail('chat', 'b', 'detail')));
    expect(sheet()).toBeNull();
    back();
    expect(nav.top.detail?.id).toBe('event');
    expect(sheet()).toBeNull();
    back();
    expect(sheet()).toBeTruthy();
  });

  it('a second one for the gig it waits behind does not bring it back over it', async () => {
    await start();
    tap(gig('a'));
    tap(gig('a'));
    expect(sheet()).toBeNull();
  });

  it('left through the menu instead, the message is there in the new section', async () => {
    await start();
    tap(gig('a'));
    act(() => nav.go('Events', { force: true }));
    expect(sheet()).toBeTruthy();
  });

  it('through the menu to where the sheet was, or to Settings: there too', async () => {
    await start();
    tap(gig('a'));
    act(() => nav.go('Home', { force: true }));
    expect(sheet()).toBeTruthy();
    act(() => nav.go('Settings', { force: true }));
    expect(sheet()).toBeTruthy();
  });

  it.each([
    ['read before', () => readSubsBeforeBackOn(ctx)],
    ['the gig can’t be read', () => { savedGig.mockResolvedValue({ data: null }); return readSubsBeforeBackOnById('e1', () => undefined); }],
  ])('put back on meanwhile (%s): "it is off" does not come back', async (_, on) => {
    requests.mockResolvedValue({ data: [], error: null });
    list.mockResolvedValue({ data: [], error: null });
    await start();
    tap(gig('a'));
    await act(async () => void (await (await on())()));
    back();
    expect(sheet()).toBeNull();
    cleanup();
  });

  it('one night of a residency ended early put back: the others are still to be told', async () => {
    requests.mockResolvedValue({ data: [], error: null });
    list.mockResolvedValue({ data: [], error: null });
    render(<App />);
    const nights = ['n1', 'n2', 'n3'].map((eventId) => ({ title: 'Blue Lantern', dateLabel: eventId, eventId }));
    await act(async () => tellSubsNow({ same: () => true, ctx: { ...ctx, eventId: 'n1' }, subs: [{ ...sub('r1', 'Sam Okafor'), gigs: nights }] }));
    expect(sheet('We didn’t email Sam Okafor. Tell them 3 nights are off.')).toBeTruthy();
    await act(async () => void (await (await readSubsBeforeBackOn({ ...ctx, eventId: 'n1' }))()));
    expect(sheet('We didn’t email Sam Okafor. Tell them 2 nights are off.')).toBeTruthy();
  });

  it('another tab is in front too', async () => {
    await start();
    tap(() => nav.openTab('Events'));
    expect(sheet()).toBeNull();
    back();
    expect(sheet()).toBeTruthy();
  });

  it('Band files, a poll or an error on the same page: back once it is closed', async () => {
    const view = await start();
    tap();
    view.rerender(<App front />);
    expect(sheet()).toBeNull();
    view.rerender(<App />);
    expect(sheet()).toBeTruthy();
    // Try again on a gig that did not load: the gig comes in front of the sheet just back.
    act(gig('a'));
    expect(sheet()).toBeNull();
    back();
    expect(sheet()).toBeTruthy();
  });

  it('a second message does not replace the first, nor wait for Back', async () => {
    await start();
    tap(gig('a'));
    await told('r2', 'Nina Alvarez');
    expect(sheet()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(sheet(NINA)).toBeTruthy());
    expect(sheet()).toBeNull();
  });

  it('a page the user opens under no notification changes nothing (a gig just called off)', async () => {
    await start(gig('a'));
    act(() => nav.update('event', 'called off'));
    expect(sheet()).toBeTruthy();
  });
});

// Train 3, with H1 of the audit of Dec 22: a check still under way when the account
// changes opened its sheet, with the subs' names and links, for the next person.
describe('the account leaves while the subs are checked', () => {
  beforeEach(() => {
    __resetDeviceAccount();
    setDeviceAccount('A');
    requests.mockResolvedValue({ data: [{ id: 'r1', deputy_id: 'd1', status: 'available', closed_reason: null, fee_offered: null, token: 'tok', role: 'Bass' }], error: null });
    list.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email: null, phone: null, user_id: null }], error: null });
    savedGig.mockResolvedValue({ data: { id: 'e1', band_id: 'b1', title: 'Rooftop Session', event_date: '2027-01-23', start_time: '20:00:00', venue_name: 'The Loft' }, error: null });
    let read = 0;
    results.mockReset().mockImplementation(async (_ids: string[], kinds: string[]) =>
      new Map(kinds[0] === 'changed' ? (read++ ? [['r1', { at: '2', emailed: false }]] : []) : [['r1', { at: '1', emailed: false }]]));
    emailed.mockResolvedValue(new Set());
  });
  afterEach(() => __resetDeviceAccount());
  const armed = async () => armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });

  it.each<[string, () => Promise<() => Promise<unknown>>]>([
    ['a gig deleted', async () => { await armed(); return () => fireTellAfterDelete('e1'); }],
    ['a gig called off', () => readSubsBeforeCancel(ctx)],
    ['a gig put back', () => readSubsBeforeBackOn(ctx)],
    ['a gig put back from a message', () => readSubsBeforeBackOnById('e1', () => 'The Hudson Line')],
    ['a night of a residency', async () => { const same = sameAccount(); return async () => { await null; tellSubsNow({ ctx, subs: [sub('r1', 'Sam Okafor')], same }); }; }],
  ])('%s: listed for who asked, never for the next one', async (_what, start) => {
    const own = render(<TellAfterDeleteHost />);
    const mine = await start();
    await act(async () => { await mine(); });
    expect(own.getByText(/We didn’t email Sam Okafor/)).toBeTruthy();
    own.unmount();

    results.mockClear();
    requests.mockClear();
    let read = 0;
    results.mockImplementation(async (_ids: string[], kinds: string[]) =>
      new Map(kinds[0] === 'changed' ? (read++ ? [['r1', { at: '2', emailed: false }]] : []) : [['r1', { at: '1', emailed: false }]]));
    const first = render(<TellAfterDeleteHost />);
    const tell = await start();
    const told = tell();
    first.unmount();
    setDeviceAccount('B');
    render(<TellAfterDeleteHost />);
    await act(async () => { await told; });
    expect(screen.queryByText(/Sam Okafor/)).toBeNull();
  });

  it('a delete armed and never fired: not kept for the next one', async () => {
    await armed();
    setDeviceAccount('B');
    render(<TellAfterDeleteHost />);
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).not.toHaveBeenCalled();
    expect(screen.queryByText(/Sam Okafor/)).toBeNull();
  });
});
